/**
 * ui-science.js
 * Integrated Science Tab UI:
 *  - Navigable 45-node Science Tree graph (DOM buttons + SVG edge routing + AND/OR badges)
 *  - Read-only inspection mode & Synthesis Planning draft editor (with Undo / Reset / Cascade removal preview)
 *  - Automation & Transistor Presets subtab (editable during active runs)
 * Reuses TES design tokens and CSS classes. No external frameworks or remote fonts.
 */

import { formatEnergy, formatNumber, formatInteger, formatDuration, formatRate, big } from "./numeric.js";
import {
  SCIENCE_BRANCHES,
  SCIENCE_NODES,
  SCIENCE_NODE_MAP,
  hasSciencePerk,
  getActivePerkSet,
  isNodeRevealed,
  areNodePrerequisitesMet,
  computeBuildCost,
  canAddNode,
  computeCascadeRemoval,
  validateScienceBuild,
  getAncestorClosure,
  getNodeMinQuarks,
  getNodeDisplayInfo,
} from "./science-tree.js";
import {
  calculateNextSpRequirement,
  calculateQuantumBonuses,
  calculateSynthesisPreview,
  calculateEffectiveConversionFactor,
  calculatePowerCellCapacity,
  calculatePowerCellCost,
  calculateBulkPowerCellCost,
  calculateMaxAffordablePowerCells,
  calculateOverflowDecayRate,
  calculateOverflowEquilibrium,
} from "./science-economy.js";
import { calculateEnergyProduction } from "./formulas.js";
import {
  AUTOMATION_DEVICE_ORDER,
  STUDY_TIE_BREAK,
  getAutomationIntervalSources,
  computePresetAllocation,
} from "./automation-controller.js";
import { getElement } from "./component-registry.js";

// Layout constants in graph coordinate space (px)
const NODE_W = 166;
const NODE_H = 68;
const COL_STEP = 192;
const ROW_STEP = 104;
const PAD_X = 64;
const PAD_Y = 56;
const GRAPH_W = PAD_X * 2 + COL_STEP * 7 + NODE_W;
const GRAPH_H = PAD_Y * 2 + ROW_STEP * 9 + NODE_H;

function getNodePos(node) {
  return {
    x: PAD_X + node.col * COL_STEP,
    y: PAD_Y + node.row * ROW_STEP,
  };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Builds SVG path strings for every dependency edge without cutting through cards.
 * Uses clean orthogonal/bezier routing and explicit outer bypass rails for q1/q2 -> gen.
 */
function buildGraphEdgesSvg(selectedId, activeSet, effectiveSet, revealCtx) {
  const ancestors = selectedId ? getAncestorClosure(selectedId) : new Set();
  const paths = [];
  const badges = [];

  for (const node of SCIENCE_NODES) {
    if (!node.requires || node.requires.length === 0) continue;
    const to = getNodePos(node);
    const tx = to.x + NODE_W / 2;
    const ty = to.y;
    const isHighlighted = selectedId === node.id || ancestors.has(node.id);
    const targetRev = isNodeRevealed(node, revealCtx);

    // Special outer bypass lanes for q1 & q2 -> gen so it is unmistakably clear q5 is NOT required!
    if (node.id === "gen") {
      const q1 = getNodePos(SCIENCE_NODE_MAP.get("q1"));
      const q2 = getNodePos(SCIENCE_NODE_MAP.get("q2"));
      const leftRail = q1.x - 24;
      const rightRail = q2.x + NODE_W + 24;
      const q1Met = effectiveSet.has("q1");
      const q2Met = effectiveSet.has("q2");

      const d1 = `M ${q1.x} ${q1.y + NODE_H / 2} L ${leftRail} ${q1.y + NODE_H / 2} L ${leftRail} ${ty - 24} L ${tx - 16} ${ty - 24} L ${tx - 16} ${ty}`;
      const d2 = `M ${q2.x + NODE_W} ${q2.y + NODE_H / 2} L ${rightRail} ${q2.y + NODE_H / 2} L ${rightRail} ${ty - 24} L ${tx + 16} ${ty - 24} L ${tx + 16} ${ty}`;

      paths.push(`<path d="${d1}" class="sci-edge sci-edge--quantum ${q1Met ? "sci-edge--active" : ""} ${isHighlighted ? "sci-edge--hl" : ""}" />`);
      paths.push(`<path d="${d2}" class="sci-edge sci-edge--quantum ${q2Met ? "sci-edge--active" : ""} ${isHighlighted ? "sci-edge--hl" : ""}" />`);
      badges.push({
        x: tx,
        y: ty - 24,
        label: "AND",
        met: q1Met && q2Met,
        branch: "quantum",
      });
      continue;
    }

    const reqCount = node.requires.length;
    const junctionY = ty - 18;
    let allMet = true;
    let anyMet = false;

    for (const reqId of node.requires) {
      const reqNode = SCIENCE_NODE_MAP.get(reqId);
      if (!reqNode) continue;
      const from = getNodePos(reqNode);
      const fx = from.x + NODE_W / 2;
      const fy = from.y + NODE_H;
      const met = effectiveSet.has(reqId);
      if (met) anyMet = true;
      else allMet = false;

      const edgeClass = [
        "sci-edge",
        `sci-edge--${node.branch}`,
        met ? "sci-edge--active" : "",
        !targetRev ? "sci-edge--hidden" : "",
        isHighlighted && (selectedId === node.id || (ancestors.has(node.id) && ancestors.has(reqId)))
          ? "sci-edge--hl"
          : "",
      ]
        .filter(Boolean)
        .join(" ");

      let d;
      if (node.id === "a14" && reqId === "a12") {
        // Skip row 8 cleanly on right side of Automation column
        const railX = from.x + NODE_W + 18;
        d = `M ${from.x + NODE_W} ${from.y + NODE_H / 2} L ${railX} ${from.y + NODE_H / 2} L ${railX} ${junctionY} L ${tx} ${junctionY} L ${tx} ${ty}`;
      } else if (Math.abs(fx - tx) < 2) {
        d = `M ${fx} ${fy} L ${tx} ${ty}`;
      } else if (reqId === "root") {
        const midY = fy + 20;
        d = `M ${fx} ${fy} L ${fx} ${midY} L ${tx} ${midY} L ${tx} ${ty}`;
      } else {
        const midY = reqCount > 1 ? junctionY : fy + (ty - fy) * 0.5;
        d = `M ${fx} ${fy} L ${fx} ${midY} L ${tx} ${midY} L ${tx} ${ty}`;
      }

      paths.push(`<path d="${d}" class="${edgeClass}" />`);
    }

    if (reqCount > 1) {
      badges.push({
        x: tx,
        y: junctionY,
        label: node.requiresMode === "OR" ? "OR" : "AND",
        met: node.requiresMode === "OR" ? anyMet : allMet,
        branch: node.branch,
      });
    }
  }

  const badgeMarkup = badges
    .map(
      (b) => `
      <g class="sci-junction ${b.met ? "sci-junction--met" : ""}" transform="translate(${b.x}, ${b.y})">
        <rect x="-15" y="-8" width="30" height="16" rx="8" />
        <text text-anchor="middle" dominant-baseline="central">${b.label}</text>
      </g>`
    )
    .join("");

  return `<svg class="sci-edges-svg" viewBox="0 0 ${GRAPH_W} ${GRAPH_H}" width="${GRAPH_W}" height="${GRAPH_H}" aria-hidden="true">${paths.join("")}${badgeMarkup}</svg>`;
}

export function createScienceController(engine, rootContainer) {
  let subtab = "perks"; // 'perks' | 'automation'
  let branchFilter = "all";
  let selectedId = "root";
  let planningMode = false;
  let planningPreview = null;
  let plannedCellsToBuy = 0;
  let draftSet = new Set();
  let originalSet = new Set();
  let removedSinceOpen = new Set();
  let undoStack = [];
  let pendingCascade = null; // { nodeId, removed, refund, nextSet }
  let confirmModalOpen = false;
  let lastActionError = "";
  let mobileInspectorOpen = false;

  // Camera state (NEVER reset on ticks!)
  let panX = 0;
  let panY = 0;
  let zoom = 0.78;
  let hasInitializedCamera = false;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let panStartX = 0;
  let panStartY = 0;

  let mounted = false;
  let hostEl = null;

  function getProjectedQuarksAfterCells() {
    const state = engine.state;
    const curQ = big(state.science?.quarks ?? 0);
    if (!planningMode) return curQ;
    const preview = calculateSynthesisPreview(state, engine.config, { plannedCellsToBuy });
    return preview.projectedQuarksAfterCells;
  }

  function getRetainedPerksForCheck() {
    const retained = new Set();
    for (const id of originalSet) {
      if (!removedSinceOpen.has(id)) retained.add(id);
    }
    return retained;
  }

  function getRevealContext() {
    const state = engine.state;
    const totalBudget = planningMode && planningPreview
      ? planningPreview.projectedTotalSp
      : Math.max(0, Math.floor(state.science?.totalSp ?? 0));
    const milestone1e62 = Boolean(
      state.science?.milestone1e62Reached ||
        (planningMode && planningPreview?.milestone1e62) ||
        big(state.energy ?? 0).gte(engine.config.science?.generatorEnergyThreshold ?? 1e62)
    );
    return {
      totalSp: totalBudget,
      milestone1e62,
      config: engine.config,
      currentQuarks: getProjectedQuarksAfterCells(),
      retainedPerks: planningMode ? getRetainedPerksForCheck() : originalSet,
    };
  }

  function getBudgetInfo() {
    const state = engine.state;
    const total = planningMode && planningPreview
      ? planningPreview.projectedTotalSp
      : Math.max(0, Math.floor(state.science?.totalSp ?? 0));
    const activeSet = planningMode ? draftSet : getActivePerkSet(state);
    const invested = computeBuildCost(activeSet);
    return { total, invested, free: Math.max(0, total - invested), activeSet };
  }

  function fitCamera(viewport) {
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = rect.width / GRAPH_W;
    const scaleY = rect.height / GRAPH_H;
    zoom = Math.max(0.32, Math.min(1.15, Math.min(scaleX, scaleY) * 0.94));
    panX = (rect.width - GRAPH_W * zoom) / 2;
    panY = (rect.height - GRAPH_H * zoom) / 2;
    hasInitializedCamera = true;
    applyCameraTransform();
  }

  function focusReadableRoot(viewport) {
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0) return;
    if (rect.width >= 760) {
      // Fit full width of all 4 columns cleanly at readable scale
      fitCamera(viewport);
      return;
    }
    zoom = 0.52;
    const rootPos = getNodePos(SCIENCE_NODE_MAP.get("root"));
    panX = rect.width / 2 - (rootPos.x + NODE_W / 2) * zoom;
    panY = 20 - rootPos.y * zoom;
    hasInitializedCamera = true;
    applyCameraTransform();
  }

  function focusNode(nodeId, viewport) {
    const node = SCIENCE_NODE_MAP.get(nodeId);
    if (!node || !viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pos = getNodePos(node);
    panX = rect.width / 2 - (pos.x + NODE_W / 2) * zoom;
    panY = rect.height / 2 - (pos.y + NODE_H / 2) * zoom;
    applyCameraTransform();
  }

  function applyCameraTransform() {
    if (!hostEl) return;
    const canvas = hostEl.querySelector(".sci-graph-canvas");
    if (canvas) {
      canvas.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`;
    }
    const zoomLabel = hostEl.querySelector('[data-sci-field="zoom-pct"]');
    if (zoomLabel) zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  }

  function enterPlanningMode() {
    const res = engine.openSynthesisPlanning();
    if (!res.ok) return res;
    planningMode = true;
    planningPreview = res.preview;
    plannedCellsToBuy = 0;
    originalSet = getActivePerkSet(engine.state);
    removedSinceOpen = new Set();
    draftSet = new Set(originalSet);
    lastActionError = "";
    // Root is mandatory from first synthesis; pre-select it by 1 SP clearly
    if (!draftSet.has("root") && planningPreview.projectedTotalSp >= 1) {
      draftSet.add("root");
    }
    undoStack = [];
    pendingCascade = null;
    confirmModalOpen = false;
    subtab = "perks";
    engine.state.ui.activeTab = "science";
    render(true);
    return { ok: true };
  }

  function cancelPlanning() {
    engine.cancelSynthesisPlanning();
    planningMode = false;
    planningPreview = null;
    plannedCellsToBuy = 0;
    removedSinceOpen = new Set();
    lastActionError = "";
    pendingCascade = null;
    confirmModalOpen = false;
    if (!engine.state.science?.unlocked && engine.state.ui.activeTab === "science") {
      engine.state.ui.activeTab = "devices";
    }
    render(true);
  }

  function pushUndo() {
    undoStack.push({ draft: new Set(draftSet), removed: new Set(removedSinceOpen) });
    if (undoStack.length > 50) undoStack.shift();
  }

  function getProjectedEffectDelta(node) {
    const state = engine.state;
    const curQuarks = big(state.science?.quarks ?? 0);
    const projQuarks = planningMode ? getProjectedQuarksAfterCells() : curQuarks;
    const activeNow = getActivePerkSet(state);
    const qNow = calculateQuantumBonuses(curQuarks, activeNow, engine.config);
    const qProj = calculateQuantumBonuses(projQuarks, planningMode ? draftSet : activeNow, engine.config);

    switch (node.id) {
      case "root":
        return `Micro Base: ${activeNow.has("root") ? "1.21" : "1.12"} → 1.21`;
      case "s1":
        return `Base Study Dur: ${activeNow.has("s1") ? "0.40s" : "0.50s"} → 0.40s`;
      case "s10":
        return `Conv. Cost: ${calculateEffectiveConversionFactor(state, engine.config)} → max(8, base − 2 − q3)`;
      case "e10": {
        const sp = planningMode && planningPreview ? planningPreview.projectedTotalSp : (state.science?.totalSp ?? 0);
        return `Mult at ${sp} SP: ${formatNumber(big(1.12).pow(sp), 2)}x`;
      }
      case "q1":
        return `Current Q: ${qNow.q1StudyMult.toFixed(3)}x · Projected Q: ${qProj.q1StudyMult.toFixed(3)}x`;
      case "q2":
        return `Current Q: ${qNow.q2ProdMult.toFixed(3)}x · Projected Q: ${qProj.q2ProdMult.toFixed(3)}x`;
      case "q3":
        return `Current disc: −${qNow.q3Discount} · Projected disc: −${qProj.q3Discount}`;
      case "q5":
        return `Current cost: ×${qNow.q5CostMult.toFixed(4)} · Projected: ×${qProj.q5CostMult.toFixed(4)}`;
      default:
        return "";
    }
  }

  function renderNodeButton(node, budget, revealCtx) {
    const pos = getNodePos(node);
    const revealed = isNodeRevealed(node, revealCtx);
    const ownedInCurrent = hasSciencePerk(engine.state, node.id);
    const inDraft = budget.activeSet.has(node.id);
    const addedInDraft = planningMode && inDraft && !originalSet.has(node.id);
    const removedInDraft = planningMode && !inDraft && originalSet.has(node.id);
    const prereqsMet = areNodePrerequisitesMet(node, budget.activeSet);
    const minQ = getNodeMinQuarks(node, engine.config);
    const addCheck = canAddNode(node.id, budget.activeSet, budget.total, revealCtx);
    const isDimmed = branchFilter !== "all" && node.branch !== branchFilter && node.id !== "root" && node.id !== "gen";
    const isSelected = selectedId === node.id;

    let statusKey = "locked";
    let statusText = "LOCKED";
    if (!revealed) {
      statusKey = "hidden";
      statusText = "HIDDEN";
    } else if (addedInDraft) {
      statusKey = "added";
      statusText = "DRAFT +";
    } else if (removedInDraft) {
      statusKey = "removed";
      statusText = "DRAFT −";
    } else if (inDraft || ownedInCurrent) {
      statusKey = "owned";
      statusText = "OWNED";
    } else if (addCheck.ok) {
      statusKey = "available";
      statusText = planningMode ? "AVAILABLE" : "UNLOCKED";
    } else if (addCheck.blockType === "sp_and_quarks") {
      statusKey = "nosp";
      statusText = "SP + Q";
    } else if (addCheck.blockType === "quarks") {
      statusKey = "lowq";
      statusText = "LOW Q";
    } else if (prereqsMet && addCheck.blockType === "sp") {
      statusKey = "nosp";
      statusText = "NO SP";
    }

    const displayInfo = getNodeDisplayInfo(node, engine.config);
    const title = revealed ? node.name : "???";
    const qReqText = minQ > 0 ? ` · Hold ${formatNumber(minQ, 0)} Q` : "";
    const tip = revealed
      ? `${node.name} (${node.cost} SP${qReqText}) — ${displayInfo.effectSummary}`
      : `Hidden: ${node.revealCondition || "Conditions not met"}`;

    return `
      <button
        type="button"
        class="sci-node sci-node--${node.branch} sci-node--${statusKey} ${isSelected ? "sci-node--selected" : ""} ${isDimmed ? "sci-node--dimmed" : ""}"
        style="left:${pos.x}px; top:${pos.y}px; width:${NODE_W}px; height:${NODE_H}px;"
        data-sci-action="select-node"
        data-node-id="${node.id}"
        title="${escapeHtml(tip)}"
        aria-label="${escapeHtml(tip)}"
        aria-pressed="${isSelected ? "true" : "false"}"
      >
        <div class="sci-node-top">
          <span class="sci-node-cost tabular">${revealed ? `${node.cost} SP${minQ > 0 ? ` · ${formatNumber(minQ, 0)}Q` : ""}` : "—"}</span>
          <span class="sci-node-badge">${statusText}</span>
        </div>
        <div class="sci-node-name">${escapeHtml(title)}</div>
      </button>
    `;
  }

  function renderInspector(budget, revealCtx) {
    const node = SCIENCE_NODE_MAP.get(selectedId) || SCIENCE_NODE_MAP.get("root");
    const revealed = isNodeRevealed(node, revealCtx);
    const inDraft = budget.activeSet.has(node.id);
    const isOwnedNow = hasSciencePerk(engine.state, node.id);
    const addCheck = canAddNode(node.id, budget.activeSet, budget.total, revealCtx);
    const displayInfo = getNodeDisplayInfo(node, engine.config);
    const minQ = getNodeMinQuarks(node, engine.config);
    const projQ = getProjectedQuarksAfterCells();
    const projDelta = revealed ? getProjectedEffectDelta(node) : "";

    const prereqHtml = node.requires.length === 0
      ? `<span class="muted">None (starting node)</span>`
      : node.requires
          .map((reqId) => {
            const rn = SCIENCE_NODE_MAP.get(reqId);
            const rRev = isNodeRevealed(rn, revealCtx);
            const rMet = budget.activeSet.has(reqId);
            return `<button type="button" class="sci-prereq-chip ${rMet ? "sci-prereq-chip--met" : ""}" data-sci-action="focus-node" data-node-id="${reqId}">${escapeHtml(rRev ? rn.name : "???")} (${rMet ? "✓" : "✗"})</button>`;
          })
          .join(`<span class="sci-prereq-op">${node.requiresMode}</span>`);

    let actionArea = "";
    if (!planningMode) {
      actionArea = `<div class="sci-readonly-banner">Edit during Particle Synthesis</div>`;
    } else if (pendingCascade && pendingCascade.nodeId === node.id) {
      const removedNames = pendingCascade.removed.map((id) => escapeHtml(SCIENCE_NODE_MAP.get(id)?.name ?? id)).join(", ");
      actionArea = `
        <div class="sci-cascade-box">
          <div class="sci-cascade-title">Confirm cascade removal</div>
          <p>Removing <strong>${escapeHtml(node.name)}</strong> also removes: ${removedNames}.</p>
          <p>Total refund: <strong>+${pendingCascade.refund} SP</strong></p>
          <div class="sci-btn-row">
            <button type="button" class="btn-secondary" data-sci-action="cancel-cascade">Keep</button>
            <button type="button" class="btn-primary" data-sci-action="confirm-cascade">Remove all (+${pendingCascade.refund} SP)</button>
          </div>
        </div>
      `;
    } else if (node.id === "root" && inDraft) {
      actionArea = `<div class="sci-readonly-banner">Required core technology (1 SP)</div>`;
    } else if (inDraft) {
      actionArea = `
        <button type="button" class="btn-secondary sci-full-btn" data-sci-action="remove-node" data-node-id="${node.id}">
          Remove (+${node.cost} SP)
        </button>
      `;
    } else if (addCheck.ok) {
      actionArea = `
        <button type="button" class="btn-primary sci-full-btn" data-sci-action="invest-node" data-node-id="${node.id}">
          Invest (${node.cost} SP)
        </button>
      `;
    } else {
      actionArea = `
        <button type="button" class="btn-secondary sci-full-btn" disabled>
          ${escapeHtml(addCheck.reason)}
        </button>
      `;
    }

    return `
      <aside class="sci-inspector ${mobileInspectorOpen ? "sci-inspector--open" : ""}" aria-label="Selected technology details">
        <div class="sci-inspector-header">
          <div>
            <div class="sci-inspector-branch sci-branch-text--${node.branch}">${escapeHtml(node.branch.toUpperCase())}</div>
            <h3 class="sci-inspector-title">${escapeHtml(revealed ? node.name : "???")}</h3>
          </div>
          <button type="button" class="btn-icon-only sci-mobile-close" data-sci-action="toggle-mobile-inspector" aria-label="Close inspector">✕</button>
        </div>

        <div class="sci-inspector-meta">
          <span class="sci-pill tabular">${revealed ? `${node.cost} SP` : "Locked"}</span>
          <span class="sci-pill">${inDraft ? "Selected" : isOwnedNow ? "Owned" : revealed ? "Unowned" : "Hidden"}</span>
        </div>

        ${revealed ? `
          <p class="sci-inspector-desc">${escapeHtml(displayInfo.effectSummary)}</p>
          <div class="sci-inspector-block">
            <div class="sci-inspector-label">Formula</div>
            <code class="sci-code">${escapeHtml(displayInfo.formulaText)}</code>
          </div>
          ${minQ > 0 ? `
            <div class="sci-inspector-block">
              <div class="sci-inspector-label">Quarks Held Requirement (not spent)</div>
              <div class="tabular">Min: <strong>${formatNumber(minQ, 0)} Q</strong> · ${planningMode ? "Projected" : "Current"}: <strong style="color:${projQ.gte(minQ) ? "var(--tes-teal)" : "var(--tes-danger)"};">${formatNumber(projQ, 2)} Q</strong></div>
            </div>
          ` : ""}
          <div class="sci-inspector-block">
            <div class="sci-inspector-label">Target</div>
            <div>${escapeHtml(node.target)}</div>
          </div>
          ${projDelta ? `
            <div class="sci-inspector-block">
              <div class="sci-inspector-label">Current → Projected</div>
              <div class="sci-proj-text tabular">${escapeHtml(projDelta)}</div>
            </div>
          ` : ""}
          ${node.requiresMilestone === "energy1e62" ? `
            <div class="sci-inspector-block">
              <div class="sci-inspector-label">Era Milestone</div>
              <div>100e60 J (1e62 J): ${revealCtx.milestone1e62 ? "Reached ✓" : "Not yet reached"}</div>
            </div>
          ` : ""}
          <div class="sci-inspector-block">
            <div class="sci-inspector-label">Prerequisites (${node.requiresMode})</div>
            <div class="sci-prereq-list">${prereqHtml}</div>
          </div>
        ` : `
          <p class="sci-inspector-desc">This technology has not been revealed yet.</p>
          <div class="sci-inspector-block">
            <div class="sci-inspector-label">Reveal Condition</div>
            <div>${escapeHtml(node.revealCondition || "Progress further in the Science Era.")}</div>
          </div>
        `}

        <div class="sci-inspector-actions">${actionArea}</div>
      </aside>
    `;
  }

  function renderAutomationSubtab() {
    const state = engine.state;
    const auto = state.scienceAutomation;
    const hasA1 = hasSciencePerk(state, "a1");
    const hasA2 = hasSciencePerk(state, "a2");
    const hasA3 = hasSciencePerk(state, "a3");
    const hasA4 = hasSciencePerk(state, "a4");
    const hasA5 = hasSciencePerk(state, "a5");
    const hasA6 = hasSciencePerk(state, "a6");
    const hasA7 = hasSciencePerk(state, "a7");
    const hasA8 = hasSciencePerk(state, "a8");
    const hasA9 = hasSciencePerk(state, "a9");
    const hasA12 = hasSciencePerk(state, "a12");
    const hasS12 = hasSciencePerk(state, "s12");
    const intervalInfo = getAutomationIntervalSources(state, engine.config);
    const pct = intervalInfo.intervalSeconds > 0
      ? Math.min(100, ((auto.cycleAccumulator ?? 0) / intervalInfo.intervalSeconds) * 100)
      : 0;

    if (!hasA1 && !hasS12) {
      return `
        <div class="sci-auto-empty">
          <h3>Automation Locked</h3>
          <p>Invest in <strong>Auto Buyer (a1)</strong> during Particle Synthesis to unlock cycle-based automation and Transistor presets.</p>
        </div>
      `;
    }

    const deviceRows = auto.buyOrder
      .map((deviceId, idx) => {
        const el = getElement(deviceId);
        if (!el) return "";
        const checked = auto.buyEnabled[deviceId] !== false;
        const limitVal = auto.buyLimits[deviceId] ?? "";
        return `
          <div class="sci-auto-device-row">
            <label class="sci-auto-check">
              <input type="checkbox" data-sci-auto-device-enable="${deviceId}" ${checked ? "checked" : ""} />
              <span>${escapeHtml(el.name)}</span>
            </label>
            <input
              type="number"
              min="0"
              placeholder="${el.unique ? "1 (Unique)" : "No limit"}"
              value="${limitVal}"
              class="sci-input sci-input--sm"
              data-sci-auto-device-limit="${deviceId}"
              ${el.unique ? "disabled" : ""}
            />
            <div class="sci-btn-row">
              <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="move-auto-device" data-device-id="${deviceId}" data-dir="-1" ${idx === 0 ? "disabled" : ""} aria-label="Move up">↑</button>
              <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="move-auto-device" data-device-id="${deviceId}" data-dir="1" ${idx === auto.buyOrder.length - 1 ? "disabled" : ""} aria-label="Move down">↓</button>
            </div>
          </div>
        `;
      })
      .join("");

    const presetCards = auto.presets
      .map((p, idx) => {
        const plan = computePresetAllocation(p.weights, state);
        const isActive = auto.activePresetIndex === idx;
        return `
          <div class="sci-preset-card ${isActive ? "sci-preset-card--active" : ""}">
            <div class="sci-preset-head">
              <input type="text" maxlength="32" value="${escapeHtml(p.name)}" class="sci-input" data-sci-preset-name="${idx}" aria-label="Preset ${idx + 1} name" />
              <button type="button" class="btn-primary sci-btn-xs" data-sci-action="apply-preset" data-preset-idx="${idx}" ${hasA3 ? "" : "disabled"}>Apply</button>
            </div>
            <div class="sci-preset-weights">
              ${STUDY_TIE_BREAK.map((t) => `
                <label class="sci-weight-field">
                  <span>${t}</span>
                  <input type="number" min="0" step="1" value="${p.weights[t] ?? 0}" class="sci-input sci-input--sm" data-sci-preset-weight="${idx}:${t}" />
                </label>
              `).join("")}
            </div>
            <div class="sci-preset-preview tabular">
              ${plan.ok
                ? `Preview: ${STUDY_TIE_BREAK.map((t) => `${t} ${plan.allocations[t] ?? 0}`).join(" · ")} (Reserved: ${plan.reserved})`
                : `<span class="sci-warn-text">${escapeHtml(plan.reason)}</span>`}
            </div>
          </div>
        `;
      })
      .join("");

    const routingRows = [0, 1, 2, 3]
      .map((so) => {
        const rule = auto.routingRules?.[String(so)] ?? { presetIndex: 0, microTarget: "AImp" };
        return `
          <div class="sci-routing-row">
            <span class="tabular">SO ${so}${so === 3 ? "+" : ""}</span>
            <select class="sci-input sci-input--sm" data-sci-routing-preset="${so}">
              ${auto.presets.map((p, i) => `<option value="${i}" ${rule.presetIndex === i ? "selected" : ""}>${escapeHtml(p.name)}</option>`).join("")}
            </select>
            <select class="sci-input sci-input--sm" data-sci-routing-target="${so}">
              ${STUDY_TIE_BREAK.map((t) => `<option value="${t}" ${rule.microTarget === t ? "selected" : ""}>${t}</option>`).join("")}
            </select>
          </div>
        `;
      })
      .join("");

    return `
      <div class="sci-auto-grid">
        <section class="sci-auto-card">
          <div class="sci-auto-card-head">
            <h3>Automation Controller</h3>
            <label class="sci-toggle">
              <input type="checkbox" data-sci-auto-toggle="masterEnabled" ${auto.masterEnabled ? "checked" : ""} ${hasA1 ? "" : "disabled"} />
              <span>${auto.masterEnabled ? "ON" : "OFF"}</span>
            </label>
          </div>
          <div class="sci-auto-status-row tabular">
            <span>Cycle: <strong>${intervalInfo.intervalMs} ms</strong> (${escapeHtml(intervalInfo.source)})</span>
            <span>Orders/cycle: <strong>${hasA12 ? 4 : 1}</strong></span>
          </div>
          <div class="sci-cycle-bar"><div class="sci-cycle-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
          <div class="sci-last-results">
            <div>Buyer: <strong>${escapeHtml(auto.lastResults.buyer)}</strong></div>
            <div>Allocation: <strong>${escapeHtml(auto.lastResults.allocation)}</strong></div>
            <div>Routing: <strong>${escapeHtml(auto.lastResults.routing)}</strong></div>
            <div>ML: <strong>${escapeHtml(auto.lastResults.ml)}</strong> · SO: <strong>${escapeHtml(auto.lastResults.so)}</strong></div>
          </div>
        </section>

        ${hasS12 ? `
          <section class="sci-auto-card">
            <h3>Artificial Intelligence (s12)</h3>
            <p class="muted">Select a second distinct Microprocessor target (receives full direct bonus using its own Transistors).</p>
            <select class="sci-input" data-sci-s12-target>
              <option value="">None</option>
              ${STUDY_TIE_BREAK.filter((t) => t !== state.devices?.microprocessor?.target && (t === "AImp" || t === "AUpg" || state.unlocks?.[t])).map((t) => `
                <option value="${t}" ${state.devices?.microprocessor?.secondaryTarget === t ? "selected" : ""}>${t}</option>
              `).join("")}
            </select>
          </section>
        ` : ""}

        ${hasA1 ? `
          <section class="sci-auto-card sci-auto-card--wide">
            <div class="sci-auto-card-head">
              <h3>Auto Buyer (a1)</h3>
              <label class="sci-toggle">
                <input type="checkbox" data-sci-auto-toggle="autoBuyerEnabled" ${auto.autoBuyerEnabled ? "checked" : ""} />
                <span>${auto.autoBuyerEnabled ? "ON" : "OFF"}</span>
              </label>
            </div>
            <div class="sci-btn-row" style="margin-bottom:10px; flex-wrap:wrap;">
              <button type="button" class="btn-secondary sci-btn-xs ${auto.buyMode === "unit" ? "sci-chip-active" : ""}" data-sci-action="set-buy-mode" data-mode="unit">Unit (1)</button>
              <button type="button" class="btn-secondary sci-btn-xs ${auto.buyMode === "bulk10" ? "sci-chip-active" : ""}" data-sci-action="set-buy-mode" data-mode="bulk10" ${hasA2 ? "" : "disabled"}>Bulk 10 ${hasA2 ? "" : "(a2)"}</button>
              <button type="button" class="btn-secondary sci-btn-xs ${auto.buyMode === "max" ? "sci-chip-active" : ""}" data-sci-action="set-buy-mode" data-mode="max" ${hasA4 ? "" : "disabled"}>Buy Max ${hasA4 ? "" : "(a4)"}</button>
              ${hasA6 ? `
                <label class="sci-toggle" style="margin-left:auto;">
                  <input type="checkbox" data-sci-auto-toggle="energyReserveEnabled" ${auto.energyReserveEnabled ? "checked" : ""} />
                  <span>Reserve (a6):</span>
                </label>
                <select class="sci-input sci-input--sm" data-sci-reserve-device>
                  <option value="">None</option>
                  ${AUTOMATION_DEVICE_ORDER.map((id) => `<option value="${id}" ${auto.energyReserveDeviceId === id ? "selected" : ""}>${escapeHtml(getElement(id)?.name ?? id)}</option>`).join("")}
                </select>
              ` : ""}
            </div>
            <div class="sci-auto-device-list">${deviceRows}</div>
          </section>
        ` : ""}

        ${hasA3 ? `
          <section class="sci-auto-card sci-auto-card--wide">
            <div class="sci-auto-card-head">
              <h3>Transistor Presets (a3)</h3>
              ${hasA5 ? `
                <label class="sci-toggle">
                  <input type="checkbox" data-sci-auto-toggle="autoAllocationEnabled" ${auto.autoAllocationEnabled ? "checked" : ""} />
                  <span>Auto Allocate (a5)</span>
                </label>
              ` : ""}
            </div>
            <div class="sci-presets-grid">${presetCards}</div>
          </section>
        ` : ""}

        ${hasA7 || hasA8 || hasA9 ? `
          <section class="sci-auto-card sci-auto-card--wide">
            <h3>Reset & Routing Controllers</h3>
            <div class="sci-reset-auto-grid">
              ${hasA8 ? `
                <div class="sci-mini-ctrl">
                  <label class="sci-toggle">
                    <input type="checkbox" data-sci-auto-toggle="autoMlEnabled" ${auto.autoMlEnabled ? "checked" : ""} />
                    <span>Auto ML (a8)</span>
                  </label>
                  <label class="sci-weight-field">
                    <span>Max Level</span>
                    <input type="number" min="1" value="${auto.targetMlLevel}" class="sci-input sci-input--sm" data-sci-auto-num="targetMlLevel" />
                  </label>
                </div>
              ` : ""}
              ${hasA9 ? `
                <div class="sci-mini-ctrl">
                  <label class="sci-toggle">
                    <input type="checkbox" data-sci-auto-toggle="autoSoEnabled" ${auto.autoSoEnabled ? "checked" : ""} />
                    <span>Auto SO (a9)</span>
                  </label>
                  <label class="sci-weight-field">
                    <span>Max SO</span>
                    <input type="number" min="0" value="${auto.targetSoLevel}" class="sci-input sci-input--sm" data-sci-auto-num="targetSoLevel" />
                  </label>
                </div>
              ` : ""}
            </div>
            ${hasA7 ? `
              <div style="margin-top:12px;">
                <label class="sci-toggle" style="margin-bottom:8px;">
                  <input type="checkbox" data-sci-auto-toggle="autoRoutingEnabled" ${auto.autoRoutingEnabled ? "checked" : ""} />
                  <span>Auto Routing by SO Stage (a7)</span>
                </label>
                <div class="sci-routing-list">${routingRows}</div>
              </div>
            ` : ""}
          </section>
        ` : ""}
      </div>
    `;
  }

  function renderPowerCellsBar(budget, revealCtx) {
    const state = engine.state;
    const sc = state.science;
    if (!sc?.unlocked && !planningMode) return "";

    const owned = Math.max(0, Math.floor(sc?.powerCells ?? 0));
    const maxCells = Math.max(0, Math.floor(Number(engine.config.science?.powerCells?.maxCells ?? 48) || 48));
    const cap = calculatePowerCellCapacity(owned, engine.config);
    const curE = big(state.energy ?? 0);
    const excess = curE.gt(cap) ? curE.sub(cap) : big(0);
    const prodRate = calculateEnergyProduction(state, engine.config, engine.statResolver);
    const decayActive = Boolean(sc?.decayActive);
    const decayRate = decayActive ? calculateOverflowDecayRate(curE, cap, engine.config) : big(0);
    const netRate = prodRate.sub(decayRate);
    const eq = calculateOverflowEquilibrium(prodRate, cap, engine.config);
    const nextSpReq = calculateNextSpRequirement(budget.total, engine.config);
    const eqWarning = decayActive && nextSpReq.gt(eq);

    const curQ = big(sc?.quarks ?? 0);
    const nextCost = owned < maxCells ? calculatePowerCellCost(owned, engine.config) : big(0);
    const maxBuyLive = calculateMaxAffordablePowerCells(owned, curQ, engine.config);

    // Affected perks summary when spending Q
    const qPerks = ["q1", "q2", "q3", "q5"].filter((id) => hasSciencePerk(state, id));
    const affectedText = qPerks.length > 0 ? `Q spend updates: ${qPerks.join(", ")}` : "Q spend lowers current Q (lifetime unchanged)";

    if (planningMode && planningPreview) {
      const planPreview = calculateSynthesisPreview(state, engine.config, { plannedCellsToBuy });
      const maxPlan = calculateMaxAffordablePowerCells(owned, planPreview.projectedQuarks, engine.config);
      const qAfter = planPreview.projectedQuarksAfterCells;
      const projCap = planPreview.projectedCapacity;
      const afterText = `${formatNumber(planPreview.projectedQuarks, 2)} → ${formatNumber(qAfter, 2)} Q`;
      return `
        <section class="sci-cells-bar sci-cells-bar--plan" aria-label="Power Cells planning">
          <div class="sci-cells-meta tabular">
            <div><strong>Power Cells</strong>: ${owned} ${plannedCellsToBuy > 0 ? `→ <strong>${owned + plannedCellsToBuy}</strong>` : ""} / ${maxCells}</div>
            <div>Protected Cap: <strong>${formatEnergy(cap)}</strong>${plannedCellsToBuy > 0 ? ` → <strong style="color:var(--tes-teal);">${formatEnergy(projCap)}</strong>` : ""}</div>
            <div>Cost: <strong>${formatNumber(planPreview.plannedCellsCost, 2)} Q</strong> · Balance: <strong>${afterText}</strong></div>
            <div class="muted" style="font-size:11px;">${escapeHtml(affectedText)} · Permanent in Science Era</div>
          </div>
          <div class="sci-btn-row" style="flex-wrap:wrap;">
            <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="plan-cells-sub" ${plannedCellsToBuy <= 0 ? "disabled" : ""}>−1</button>
            <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="plan-cells-add" ${owned + plannedCellsToBuy >= maxCells || plannedCellsToBuy >= maxPlan ? "disabled" : ""}>+1</button>
            <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="plan-cells-max" ${maxPlan <= plannedCellsToBuy ? "disabled" : ""}>Max (${maxPlan})</button>
            <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="plan-cells-zero" ${plannedCellsToBuy <= 0 ? "disabled" : ""}>0</button>
          </div>
        </section>
      `;
    }

    const eqNote = eqWarning
      ? `<span class="sci-warn-text">⚠ Next SP (${formatEnergy(nextSpReq)}) exceeds est. equilibrium (${formatEnergy(eq)}) at constant P.</span>`
      : `Est. equilibrium (const. P): <strong>${formatEnergy(eq)}</strong>`;

    return `
      <section class="sci-cells-bar" aria-label="Power Cells and Overflow Decay">
        <div class="sci-cells-meta tabular">
          <div>
            <strong>Power Cells</strong>: ${owned} / ${maxCells} · Protected: <strong>${formatEnergy(cap)}</strong>
            ${excess.gt(0) ? ` · Excess: <strong style="color:var(--tes-danger);">${formatEnergy(excess)}</strong>` : " · Excess: 0 J"}
          </div>
          <div>
            Gross: <strong>${formatRate(prodRate)}</strong> · Decay: <strong style="color:${decayRate.gt(0) ? "var(--tes-danger)" : "var(--tes-text-secondary)"};">${decayRate.gt(0) ? formatRate(decayRate.neg()) : "0 J/s"}</strong> · Net: <strong>${formatRate(netRate)}</strong>
          </div>
          <div>${eqNote}</div>
          <div class="muted" style="font-size:11px;">
            Next Cell: ${owned >= maxCells ? "MAXED" : `${formatNumber(nextCost, 2)} Q (${formatNumber(curQ, 2)} → ${formatNumber(curQ.sub(nextCost), 2)} Q)`} · ${escapeHtml(affectedText)}
          </div>
        </div>
        <div class="sci-btn-row" style="flex-wrap:wrap;">
          <button type="button" class="btn-primary sci-btn-xs" data-sci-action="buy-cell-1" ${owned >= maxCells || curQ.lt(nextCost) ? "disabled" : ""}>Buy 1 Cell</button>
          <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="buy-cell-max" ${maxBuyLive <= 0 ? "disabled" : ""}>Buy Max (${maxBuyLive})</button>
          <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="go-energy">Energy Tab</button>
        </div>
      </section>
    `;
  }

  function renderConfirmModal(budget) {
    if (!confirmModalOpen || !planningMode || !planningPreview) return "";
    const planPreview = calculateSynthesisPreview(engine.state, engine.config, { plannedCellsToBuy });
    const added = Array.from(draftSet).filter((id) => !originalSet.has(id));
    const removed = Array.from(originalSet).filter((id) => !draftSet.has(id));
    const validation = validateScienceBuild(draftSet, planPreview.projectedTotalSp, {
      milestone1e62: planPreview.milestone1e62,
      requireRoot: true,
      config: engine.config,
      currentQuarks: planPreview.projectedQuarksAfterCells,
      retainedPerks: getRetainedPerksForCheck(),
    });
    const unlocksGen = draftSet.has("gen") && !engine.state.science?.particlesUnlocked;
    const allErrors = [...validation.errors];
    if (!planPreview.cellsAffordable) {
      allErrors.push("Insufficient Quarks for planned Power Cells.");
    }
    const isValid = validation.valid && planPreview.cellsAffordable;

    return `
      <div class="tes-modal-overlay tes-modal-overlay--active" data-sci-overlay="confirm">
        <div class="tes-modal-card sci-confirm-card" role="dialog" aria-modal="true" aria-labelledby="sci-confirm-title">
          <div class="tes-modal-header">
            <h3 id="sci-confirm-title">Confirm Particle Synthesis</h3>
            <button type="button" class="btn-icon-only" data-sci-action="close-confirm" aria-label="Close">✕</button>
          </div>
          <div class="sci-confirm-body">
            <div class="sci-confirm-stats tabular">
              <div><span>Stored Energy (will reset)</span><strong>${formatEnergy(planPreview.energy)}</strong></div>
              <div><span>SP Gained</span><strong style="color:var(--tes-cyan);">+${planPreview.spGain} SP</strong></div>
              <div><span>New Total / Free SP</span><strong>${planPreview.projectedTotalSp} / ${budget.free}</strong></div>
              <div><span>Quarks Gained</span><strong style="color:var(--tes-purple-light);">+${formatNumber(planPreview.quarksGain, 2)}</strong></div>
              <div><span>Power Cells Planned</span><strong>+${planPreview.plannedCellsToBuy} (cost ${formatNumber(planPreview.plannedCellsCost, 2)} Q)</strong></div>
              <div><span>Projected Quarks After Cells</span><strong>${formatNumber(planPreview.projectedQuarksAfterCells, 2)} Q</strong></div>
            </div>
            <div class="sci-confirm-diff">
              <div><strong>Added:</strong> ${added.length > 0 ? added.map((id) => escapeHtml(SCIENCE_NODE_MAP.get(id)?.name ?? id)).join(", ") : "None"}</div>
              <div><strong>Removed:</strong> ${removed.length > 0 ? removed.map((id) => escapeHtml(SCIENCE_NODE_MAP.get(id)?.name ?? id)).join(", ") : "None"}</div>
            </div>
            ${unlocksGen ? `<div class="sci-gen-notice">Activating <strong>Particle Generator</strong> permanently unlocks the <strong>Particles Era</strong>. Production systems are not yet ready.</div>` : ""}
            <p class="muted" style="font-size:12px;">This resets Stored Energy, Algorithms, Computer Level, Setup Optimizations, and Energy Era Devices (including RAM). Science Points, Quarks, Power Cells, Automation settings, Records, and Statistics Display access are preserved.</p>
            ${planPreview.spGain === 0 ? `<div class="sci-warn-text">Note: 0 new SP will be gained at this Energy balance (respec &amp; Quarks only).</div>` : ""}
            ${!isValid ? `<div class="sci-warn-text">${escapeHtml(allErrors.join(" "))}</div>` : ""}
            ${lastActionError ? `<div class="sci-warn-text">${escapeHtml(lastActionError)}</div>` : ""}
          </div>
          <div class="tes-modal-footer sci-btn-row" style="justify-content:flex-end;">
            <button type="button" class="btn-secondary" data-sci-action="close-confirm">Back to Planning</button>
            <button type="button" class="btn-primary" data-sci-action="execute-synthesis" ${isValid ? "" : "disabled"}>Confirm Synthesis</button>
          </div>
        </div>
      </div>
    `;
  }

  function render(force = false) {
    hostEl = rootContainer.querySelector("#tab-science");
    if (!hostEl) return;

    const state = engine.state;
    const sc = state.science;
    const isVisible = state.ui?.activeTab === "science";
    if (!isVisible && !force) return;

    const budget = getBudgetInfo();
    const revealCtx = getRevealContext();
    const livePreview = calculateSynthesisPreview(state, engine.config);
    const nextReq = calculateNextSpRequirement(budget.total, engine.config);

    const nodesHtml = SCIENCE_NODES.map((n) => renderNodeButton(n, budget, revealCtx)).join("");
    const edgesHtml = buildGraphEdgesSvg(selectedId, getActivePerkSet(state), budget.activeSet, revealCtx);

    hostEl.innerHTML = `
      <div class="sci-shell">
        <header class="sci-header">
          <div class="sci-header-left">
            <h2 class="sci-title">Science</h2>
            <div class="sci-subtabs" role="tablist">
              <button type="button" class="sci-subtab ${subtab === "perks" ? "sci-subtab--active" : ""}" data-sci-action="set-subtab" data-subtab="perks">Perks</button>
              <button type="button" class="sci-subtab ${subtab === "automation" ? "sci-subtab--active" : ""}" data-sci-action="set-subtab" data-subtab="automation">Automation</button>
            </div>
          </div>
          <div class="sci-header-stats tabular">
            <span>Available SP: <strong>${budget.free}</strong></span>
            <span>Invested: <strong>${budget.invested}</strong></span>
            <span>Total: <strong>${budget.total}</strong></span>
            <span>Quarks: <strong>${formatNumber(sc?.quarks ?? 0, 2)}</strong></span>
          </div>
        </header>

        <div class="sci-status-bar tabular">
          <div class="sci-mode-tag ${planningMode ? "sci-mode-tag--edit" : ""}">
            ${planningMode ? "Planning next run" : "Current build (read-only)"}
          </div>
          <div class="sci-next-sp">
            ${planningMode
              ? `Synthesis gain: <strong>+${planningPreview.spGain} SP</strong> · <strong>+${formatNumber(planningPreview.quarksGain, 2)} Q</strong>`
              : `Next SP at: <strong>${formatEnergy(nextReq)}</strong> · Now: <strong>+${livePreview.spGain} SP</strong>`}
          </div>
          ${!planningMode && livePreview.canSynthesize ? `
            <button type="button" class="btn-primary tes-pulse-btn sci-btn-xs" data-sci-action="open-planning">Synthesize</button>
          ` : ""}
        </div>

        ${renderPowerCellsBar(budget, revealCtx)}

        ${subtab === "perks" ? `
          <div class="sci-toolbar">
            <div class="sci-filters">
              ${["all", "automation", "studies", "energy", "quantum"].map((f) => `
                <button type="button" class="sci-filter-btn ${branchFilter === f ? "sci-filter-btn--active" : ""}" data-sci-action="set-filter" data-filter="${f}">
                  ${f[0].toUpperCase() + f.slice(1)}
                </button>
              `).join("")}
            </div>
            <div class="sci-zoom-controls">
              <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="zoom-out" aria-label="Zoom out">−</button>
              <span class="sci-zoom-pct tabular" data-sci-field="zoom-pct">${Math.round(zoom * 100)}%</span>
              <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="zoom-in" aria-label="Zoom in">+</button>
              <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="zoom-fit">Fit</button>
              <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="zoom-center">Center</button>
              <button type="button" class="btn-secondary sci-btn-xs sci-mobile-only" data-sci-action="toggle-mobile-inspector">Details</button>
            </div>
          </div>

          <div class="sci-workspace">
            <div class="sci-graph-viewport" tabindex="0" aria-label="Science technology tree graph">
              <div class="sci-graph-canvas" style="width:${GRAPH_W}px; height:${GRAPH_H}px;">
                ${edgesHtml}
                ${nodesHtml}
              </div>
            </div>
            ${renderInspector(budget, revealCtx)}
          </div>

          ${planningMode ? `
            <footer class="sci-planning-footer">
              <div class="sci-planning-summary tabular">
                <span>Planning only</span>
                <span>Free: <strong>${budget.free} SP</strong></span>
                <span>Gain: <strong>+${planningPreview.spGain} SP</strong> / <strong>+${formatNumber(planningPreview.quarksGain, 2)} Q</strong></span>
              </div>
              <div class="sci-btn-row" style="flex-wrap:wrap;">
                <button type="button" class="btn-secondary" data-sci-action="undo-draft" ${undoStack.length === 0 ? "disabled" : ""}>Undo</button>
                <button type="button" class="btn-secondary" data-sci-action="clear-to-root">Clear to root</button>
                <button type="button" class="btn-secondary" data-sci-action="reset-draft">Reset draft</button>
                <button type="button" class="btn-secondary" data-sci-action="cancel-planning">Cancel</button>
                <button type="button" class="btn-primary" data-sci-action="open-confirm">Confirm synthesis</button>
              </div>
            </footer>
          ` : ""}
        ` : renderAutomationSubtab()}

        ${renderConfirmModal(budget)}
      </div>
    `;

    const vp = hostEl.querySelector(".sci-graph-viewport");
    if (vp) {
      if (!hasInitializedCamera) {
        focusReadableRoot(vp);
      } else {
        applyCameraTransform();
      }
    }
  }

  function updateCycleBarOnly() {
    if (!hostEl || engine.state.ui?.activeTab !== "science" || subtab !== "automation") return;
    const fill = hostEl.querySelector(".sci-cycle-bar-fill");
    if (!fill) return;
    const auto = engine.state.scienceAutomation;
    const info = getAutomationIntervalSources(engine.state, engine.config);
    const pct = info.intervalSeconds > 0 ? Math.min(100, ((auto.cycleAccumulator ?? 0) / info.intervalSeconds) * 100) : 0;
    fill.style.width = `${pct.toFixed(1)}%`;
  }

  function bindEvents() {
    if (mounted) return;
    mounted = true;

    rootContainer.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sci-action]");
      if (!btn || btn.disabled) return;
      const action = btn.dataset.sciAction;
      const vp = hostEl?.querySelector(".sci-graph-viewport");

      switch (action) {
        case "set-subtab":
          subtab = btn.dataset.subtab || "perks";
          render(true);
          break;
        case "set-filter":
          branchFilter = btn.dataset.filter || "all";
          render(true);
          break;
        case "select-node":
          selectedId = btn.dataset.nodeId;
          pendingCascade = null;
          mobileInspectorOpen = true;
          render(true);
          break;
        case "focus-node":
          selectedId = btn.dataset.nodeId;
          pendingCascade = null;
          render(true);
          focusNode(selectedId, hostEl?.querySelector(".sci-graph-viewport"));
          break;
        case "toggle-mobile-inspector":
          mobileInspectorOpen = !mobileInspectorOpen;
          render(true);
          break;
        case "zoom-in":
          zoom = Math.min(1.6, zoom * 1.18);
          applyCameraTransform();
          break;
        case "zoom-out":
          zoom = Math.max(0.32, zoom / 1.18);
          applyCameraTransform();
          break;
        case "zoom-fit":
          fitCamera(vp);
          break;
        case "zoom-center":
          focusReadableRoot(vp);
          break;
        case "open-planning":
          enterPlanningMode();
          break;
        case "cancel-planning":
          cancelPlanning();
          break;
        case "invest-node": {
          if (!planningMode) break;
          const id = btn.dataset.nodeId;
          const res = canAddNode(id, draftSet, planningPreview.projectedTotalSp, getRevealContext());
          if (res.ok) {
            pushUndo();
            draftSet.add(id);
            selectedId = id;
            render(true);
          }
          break;
        }
        case "remove-node": {
          if (!planningMode) break;
          const id = btn.dataset.nodeId;
          if (id === "root") break;
          const cascade = computeCascadeRemoval(id, draftSet);
          if (cascade.removed.length > 1) {
            pendingCascade = { nodeId: id, ...cascade };
            render(true);
          } else if (cascade.removed.length === 1) {
            pushUndo();
            draftSet.delete(id);
            removedSinceOpen.add(id);
            render(true);
          }
          break;
        }
        case "confirm-cascade":
          if (planningMode && pendingCascade) {
            pushUndo();
            for (const rid of pendingCascade.removed) {
              removedSinceOpen.add(rid);
            }
            draftSet = pendingCascade.nextSet;
            pendingCascade = null;
            render(true);
          }
          break;
        case "cancel-cascade":
          pendingCascade = null;
          render(true);
          break;
        case "undo-draft":
          if (planningMode && undoStack.length > 0) {
            const snap = undoStack.pop();
            draftSet = snap.draft ?? snap;
            removedSinceOpen = snap.removed ?? new Set();
            pendingCascade = null;
            render(true);
          }
          break;
        case "clear-to-root":
          if (planningMode) {
            pushUndo();
            for (const id of draftSet) {
              if (id !== "root") removedSinceOpen.add(id);
            }
            draftSet = new Set(["root"]);
            pendingCascade = null;
            render(true);
          }
          break;
        case "reset-draft":
          if (planningMode) {
            pushUndo();
            draftSet = new Set(originalSet);
            removedSinceOpen = new Set();
            plannedCellsToBuy = 0;
            if (!draftSet.has("root") && planningPreview.projectedTotalSp >= 1) draftSet.add("root");
            pendingCascade = null;
            render(true);
          }
          break;
        case "plan-cells-add":
          if (planningMode) {
            const plan = calculateSynthesisPreview(engine.state, engine.config, { plannedCellsToBuy });
            const maxPlan = calculateMaxAffordablePowerCells(plan.currentCells, plan.projectedQuarks, engine.config);
            if (plannedCellsToBuy < maxPlan) {
              plannedCellsToBuy += 1;
              render(true);
            }
          }
          break;
        case "plan-cells-sub":
          if (planningMode && plannedCellsToBuy > 0) {
            plannedCellsToBuy -= 1;
            render(true);
          }
          break;
        case "plan-cells-max":
          if (planningMode) {
            const plan = calculateSynthesisPreview(engine.state, engine.config, { plannedCellsToBuy });
            plannedCellsToBuy = calculateMaxAffordablePowerCells(plan.currentCells, plan.projectedQuarks, engine.config);
            render(true);
          }
          break;
        case "plan-cells-zero":
          if (planningMode) {
            plannedCellsToBuy = 0;
            render(true);
          }
          break;
        case "buy-cell-1": {
          const res = engine.purchasePowerCells(1);
          lastActionError = res.ok ? "" : (res.reason || "Purchase failed.");
          window.__TES_RENDERER__?.render?.();
          render(true);
          break;
        }
        case "buy-cell-max": {
          const res = engine.purchaseMaxPowerCells();
          lastActionError = res.ok ? "" : (res.reason || "Purchase failed.");
          window.__TES_RENDERER__?.render?.();
          render(true);
          break;
        }
        case "go-energy":
          engine.state.ui.activeTab = "energy";
          window.__TES_RENDERER__?.render?.();
          break;
        case "open-confirm":
          if (planningMode) {
            lastActionError = "";
            confirmModalOpen = true;
            render(true);
          }
          break;
        case "close-confirm":
          confirmModalOpen = false;
          render(true);
          break;
        case "execute-synthesis": {
          if (!planningMode) break;
          const result = engine.confirmParticleSynthesis(Array.from(draftSet), { plannedCellsToBuy });
          if (result.ok) {
            planningMode = false;
            planningPreview = null;
            plannedCellsToBuy = 0;
            removedSinceOpen = new Set();
            lastActionError = "";
            confirmModalOpen = false;
            pendingCascade = null;
            if (result.unlockedGeneratorNow) {
              subtab = "perks";
              window.__TES_RENDERER__?.showNarrativeModal?.("particle-generator", false);
            }
            window.__TES_RENDERER__?.render?.();
            render(true);
          } else {
            lastActionError = result.reason || "Synthesis failed.";
            render(true);
          }
          break;
        }
        case "set-buy-mode":
          engine.setAutomationConfig({ buyMode: btn.dataset.mode });
          render(true);
          break;
        case "move-auto-device":
          engine.moveAutomationDevice(btn.dataset.deviceId, Number(btn.dataset.dir));
          render(true);
          break;
        case "apply-preset": {
          const idx = Number(btn.dataset.presetIdx);
          engine.applyTransistorPreset(idx);
          render(true);
          break;
        }
      }
    });

    rootContainer.addEventListener("change", (e) => {
      const el = e.target;
      const auto = engine.state.scienceAutomation;
      if (!auto) return;

      if (el.dataset.sciAutoToggle) {
        auto[el.dataset.sciAutoToggle] = el.checked;
        engine.save();
        engine.notify();
        render(true);
      } else if (el.dataset.sciAutoDeviceEnable) {
        auto.buyEnabled[el.dataset.sciAutoDeviceEnable] = el.checked;
        engine.save();
        engine.notify();
      } else if (el.dataset.sciAutoDeviceLimit !== undefined) {
        const val = el.value.trim();
        auto.buyLimits[el.dataset.sciAutoDeviceLimit] = val === "" ? null : Math.max(0, Math.floor(Number(val) || 0));
        engine.save();
      } else if (el.dataset.sciReserveDevice !== undefined) {
        auto.energyReserveDeviceId = el.value || null;
        engine.save();
      } else if (el.dataset.sciAutoNum) {
        const key = el.dataset.sciAutoNum;
        auto[key] = Math.max(key === "targetMlLevel" ? 1 : 0, Math.floor(Number(el.value) || 0));
        engine.save();
      } else if (el.dataset.sciPresetName !== undefined) {
        const idx = Number(el.dataset.sciPresetName);
        if (auto.presets[idx]) {
          auto.presets[idx].name = el.value.trim() || `Preset ${idx + 1}`;
          engine.save();
          render(true);
        }
      } else if (el.dataset.sciPresetWeight) {
        const [idxStr, study] = el.dataset.sciPresetWeight.split(":");
        const idx = Number(idxStr);
        if (auto.presets[idx]) {
          auto.presets[idx].weights[study] = Math.max(0, Math.floor(Number(el.value) || 0));
          engine.save();
          render(true);
        }
      } else if (el.dataset.sciRoutingPreset !== undefined) {
        const so = el.dataset.sciRoutingPreset;
        auto.routingRules[so] = auto.routingRules[so] || { presetIndex: 0, microTarget: "AImp" };
        auto.routingRules[so].presetIndex = Number(el.value) || 0;
        engine.save();
      } else if (el.dataset.sciRoutingTarget !== undefined) {
        const so = el.dataset.sciRoutingTarget;
        auto.routingRules[so] = auto.routingRules[so] || { presetIndex: 0, microTarget: "AImp" };
        auto.routingRules[so].microTarget = el.value;
        engine.save();
      } else if (el.dataset.sciS12Target !== undefined) {
        engine.setMicroprocessorSecondaryTarget(el.value || null);
        render(true);
      }
    });

    // Pan & Zoom strictly scoped to .sci-graph-viewport
    rootContainer.addEventListener("pointerdown", (e) => {
      const vp = e.target.closest(".sci-graph-viewport");
      if (!vp || e.target.closest(".sci-node")) return;
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      panStartX = panX;
      panStartY = panY;
      vp.setPointerCapture?.(e.pointerId);
    });
    rootContainer.addEventListener("pointermove", (e) => {
      if (!isDragging) return;
      panX = panStartX + (e.clientX - dragStartX);
      panY = panStartY + (e.clientY - dragStartY);
      applyCameraTransform();
    });
    rootContainer.addEventListener("pointerup", () => {
      isDragging = false;
    });
    rootContainer.addEventListener("wheel", (e) => {
      const vp = e.target.closest(".sci-graph-viewport");
      if (!vp) return;
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const oldZoom = zoom;
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      zoom = Math.max(0.32, Math.min(1.6, zoom * factor));
      const worldX = (mx - panX) / oldZoom;
      const worldY = (my - panY) / oldZoom;
      panX = mx - worldX * zoom;
      panY = my - worldY * zoom;
      applyCameraTransform();
    }, { passive: false });
  }

  bindEvents();

  return {
    render,
    updateCycleBarOnly,
    enterPlanningMode,
    cancelPlanning,
    isPlanning: () => planningMode,
    setSubtab: (st) => {
      subtab = st;
      render(true);
    },
    setSelectedNode: (id) => {
      selectedId = id;
      render(true);
    },
    setBranchFilter: (f) => {
      branchFilter = f;
      render(true);
    },
    fit: () => fitCamera(hostEl?.querySelector(".sci-graph-viewport")),
  };
}
