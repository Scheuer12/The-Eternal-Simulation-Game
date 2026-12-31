/**
 * ui-science.js
 * Integrated Science Tab UI:
 *  - Spacious full-width navigable Science Tree graph (compact DOM cards + SVG edge routing)
 *  - Direct SP allocation via double-click (or single-click toggle)
 *  - "Reset SP allocation on next Synthesis" toggle
 *  - Hover tooltip box with full effect, formula, prerequisites & projected values (no side inspector)
 *  - Branch tabs show ONLY the selected branch:
 *      All | Life Quality | Computation | Power House | ??? (before Quantum) / Quantum (after)
 *  - Simplified Power Cell strip (Current Capacity + Cost for next Power Cell)
 *  - Synthesis confirmation modal (no planning step)
 *  - Automation & Transistor Presets subtab (editable during active runs)
 */

import { isPtBr, translateCopy, translateMessage } from "./i18n.js";
import { formatEnergy, formatNumber, big } from "./numeric.js";
import { calculateEnergyEraProgress } from "./formulas.js";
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
  getAncestorClosure,
  getNodeMinQuarks,
  getNodePeakEnergyReq,
  getNodeChallengeReq,
  getNodeDisplayInfo,
} from "./science-tree.js";
import {
  calculateNextSpRequirement,
  calculateQuantumBonuses,
  calculateSynthesisPreview,
  calculateEffectiveConversionFactor,
  calculatePowerCellCapacity,
  calculatePowerCellCost,
  calculateMaxAffordablePowerCells,
} from "./science-economy.js";
import { calculatePlayedTimeStudyMultiplier } from "./formulas.js";
import {
  AUTOMATION_DEVICE_ORDER,
  STUDY_TIE_BREAK,
  RULE_TRIGGER_TYPES,
  RULE_SCOPES,
  getAutomationIntervalSources,
  computePresetAllocation,
  evaluateBackpropagatorAutoBuy,
} from "./automation-controller.js";
import { getElement } from "./component-registry.js";

// Compact card & spacing constants in graph coordinate space (px)
const NODE_W = 142;
const NODE_H = 56;
const COL_STEP = 158;
const ROW_STEP = 78;
const PAD_X = 40;
const PAD_Y = 34;

const BRANCH_LABEL_MAP = new Map(SCIENCE_BRANCHES.map((b) => [b.id, b.label]));

const FILTER_TABS = [
  { id: "all", label: "All" },
  { id: "automation", label: "Life Quality" },
  { id: "studies", label: "Computation" },
  { id: "energy", label: "Power House" },
  { id: "quantum", label: "Quantum" },
];

function getNodeRawPos(node) {
  return {
    x: node.col * COL_STEP,
    y: node.row * ROW_STEP,
  };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getBranchLabel(branchId, quantumRevealed) {
  if (branchId === "quantum" && !quantumRevealed) return "???";
  return translateCopy(BRANCH_LABEL_MAP.get(branchId) || (branchId ? branchId[0].toUpperCase() + branchId.slice(1) : ""));
}

/**
 * Returns ONLY the nodes that should currently be rendered on the graph.
 * - Hidden Quantum nodes & unrevealed Particle Generator are NOT rendered at all.
 * - When a specific branch filter is active, ONLY that branch's revealed nodes appear.
 */
function getVisibleNodes(branchFilter, revealCtx) {
  const revealedNodes = SCIENCE_NODES.filter((n) => isNodeRevealed(n, revealCtx));
  if (branchFilter === "all") return revealedNodes;
  if (branchFilter === "quantum") {
    return revealedNodes.filter((n) => n.branch === "quantum" || n.id === "gen");
  }
  return revealedNodes.filter((n) => n.branch === branchFilter);
}

/**
 * Computes a tight world coordinate transform & bounding box for the visible node set
 * so filtered branches and pre-Quantum trees fill the canvas generously.
 */
function computeLayout(visibleNodes) {
  if (!visibleNodes.length) {
    return {
      offsetX: PAD_X,
      offsetY: PAD_Y,
      width: 400,
      height: 240,
      posMap: new Map(),
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of visibleNodes) {
    const raw = getNodeRawPos(node);
    if (raw.x < minX) minX = raw.x;
    if (raw.y < minY) minY = raw.y;
    if (raw.x + NODE_W > maxX) maxX = raw.x + NODE_W;
    if (raw.y + NODE_H > maxY) maxY = raw.y + NODE_H;
  }

  // Extra margin on Quantum outer bypass rails when gen is visible
  const hasGen = visibleNodes.some((n) => n.id === "gen");
  const hasA14 = visibleNodes.some((n) => n.id === "a14");
  const extraLeft = hasGen ? 28 : 0;
  const extraRight = Math.max(hasGen ? 28 : 0, hasA14 ? 22 : 0);

  const offsetX = PAD_X + extraLeft - minX;
  const offsetY = PAD_Y - minY;
  const width = maxX - minX + PAD_X * 2 + extraLeft + extraRight;
  const height = maxY - minY + PAD_Y * 2;

  const posMap = new Map();
  for (const node of visibleNodes) {
    const raw = getNodeRawPos(node);
    posMap.set(node.id, { x: raw.x + offsetX, y: raw.y + offsetY });
  }

  // Center `root` cleanly over the visible first-row branches (pre- and post-Quantum)
  if (posMap.has("root")) {
    const row1 = visibleNodes.filter((n) => n.row === 1 && n.id !== "root");
    if (row1.length > 0) {
      let r1Min = Infinity;
      let r1Max = -Infinity;
      for (const n of row1) {
        const p = posMap.get(n.id);
        if (p.x < r1Min) r1Min = p.x;
        if (p.x + NODE_W > r1Max) r1Max = p.x + NODE_W;
      }
      const rootPos = posMap.get("root");
      rootPos.x = (r1Min + r1Max - NODE_W) / 2;
      if (posMap.has("played-time")) posMap.get("played-time").x = rootPos.x;
    }
  }

  return { offsetX, offsetY, width, height, posMap };
}

/**
 * Builds SVG edge paths strictly between currently visible nodes.
 * No dangling edges, no hidden Quantum lines, clean outer bypass lanes for q1/q2 -> gen.
 */
function buildGraphEdgesSvg(visibleNodes, layout, hoveredId, activeSet) {
  const visibleIds = new Set(visibleNodes.map((n) => n.id));
  const ancestors = hoveredId ? getAncestorClosure(hoveredId) : new Set();
  const paths = [];
  const badges = [];

  for (const node of visibleNodes) {
    if (!node.requires || node.requires.length === 0) continue;
    const to = layout.posMap.get(node.id);
    if (!to) continue;
    const tx = to.x + NODE_W / 2;
    const ty = to.y;
    const isHighlighted = hoveredId === node.id || ancestors.has(node.id);

    // Special outer bypass lanes for q1 & q2 -> gen so it is clear q5 is NOT required
    if (node.id === "gen" && visibleIds.has("q1") && visibleIds.has("q2")) {
      const q1 = layout.posMap.get("q1");
      const q2 = layout.posMap.get("q2");
      const leftRail = q1.x - 20;
      const rightRail = q2.x + NODE_W + 20;
      const q1Met = activeSet.has("q1");
      const q2Met = activeSet.has("q2");

      const d1 = `M ${q1.x} ${q1.y + NODE_H / 2} L ${leftRail} ${q1.y + NODE_H / 2} L ${leftRail} ${ty - 20} L ${tx - 14} ${ty - 20} L ${tx - 14} ${ty}`;
      const d2 = `M ${q2.x + NODE_W} ${q2.y + NODE_H / 2} L ${rightRail} ${q2.y + NODE_H / 2} L ${rightRail} ${ty - 20} L ${tx + 14} ${ty - 20} L ${tx + 14} ${ty}`;

      paths.push(`<path d="${d1}" class="sci-edge sci-edge--quantum ${q1Met ? "sci-edge--active" : ""} ${isHighlighted ? "sci-edge--hl" : ""}" />`);
      paths.push(`<path d="${d2}" class="sci-edge sci-edge--quantum ${q2Met ? "sci-edge--active" : ""} ${isHighlighted ? "sci-edge--hl" : ""}" />`);
      badges.push({
        x: tx,
        y: ty - 20,
        label: translateCopy("AND"),
        met: q1Met && q2Met,
      });
      continue;
    }

    const drawnReqs = node.requires.filter((reqId) => visibleIds.has(reqId));
    if (drawnReqs.length === 0) continue;

    const minFromBottom = Math.max(
      ...drawnReqs.map((reqId) => (layout.posMap.get(reqId)?.y ?? 0) + NODE_H)
    );
    // Keep multi-row convergences (e.g. a4/a6 -> a8) cleanly joined right below the parents
    const junctionY = (ty - minFromBottom) > 40 ? minFromBottom + 16 : ty - 11;
    let allMet = true;
    let anyMet = false;

    for (const reqId of drawnReqs) {
      const from = layout.posMap.get(reqId);
      if (!from) continue;
      const fx = from.x + NODE_W / 2;
      const fy = from.y + NODE_H;
      const met = activeSet.has(reqId);
      if (met) anyMet = true;
      else allMet = false;

      const edgeClass = [
        "sci-edge",
        `sci-edge--${node.branch}`,
        met ? "sci-edge--active" : "",
        isHighlighted && (hoveredId === node.id || (ancestors.has(node.id) && ancestors.has(reqId)))
          ? "sci-edge--hl"
          : "",
      ]
        .filter(Boolean)
        .join(" ");

      let d;
      if (Math.abs(fx - tx) < 2) {
        d = `M ${fx} ${fy} L ${tx} ${ty}`;
      } else if (reqId === "root") {
        const midY = fy + 11;
        d = `M ${fx} ${fy} L ${fx} ${midY} L ${tx} ${midY} L ${tx} ${ty}`;
      } else {
        const midY = drawnReqs.length > 1 ? junctionY : fy + (ty - fy) * 0.5;
        d = `M ${fx} ${fy} L ${fx} ${midY} L ${tx} ${midY} L ${tx} ${ty}`;
      }

      paths.push(`<path d="${d}" class="${edgeClass}" />`);
    }

    if (drawnReqs.length > 1) {
      badges.push({
        x: tx,
        y: junctionY,
        label: node.requiresMode === "OR" ? translateCopy("OR") : translateCopy("AND"),
        met: node.requiresMode === "OR" ? anyMet : allMet,
      });
    }
  }

  const badgeMarkup = badges
    .map(
      (b) => `
      <g class="sci-junction ${b.met ? "sci-junction--met" : ""}" transform="translate(${b.x}, ${b.y})">
        <rect x="-14" y="-7" width="28" height="14" rx="7" />
        <text text-anchor="middle" dominant-baseline="central">${b.label}</text>
      </g>`
    )
    .join("");

  return `<svg class="sci-edges-svg" viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}" aria-hidden="true">${paths.join("")}${badgeMarkup}</svg>`;
}

export function createScienceController(engine, rootContainer) {
  let subtab = "perks"; // 'perks' | 'automation'
  let branchFilter = "all";
  let confirmModalOpen = false;
  let lastFeedback = null;
  let lastFeedbackTone = ""; // 'ok' | 'err' | ''
  let hoveredNodeId = null;

  // Camera state (preserved across ticks; refits when branch filter changes!)
  let panX = 0;
  let panY = 0;
  let zoom = 0.9;
  let hasInitializedCamera = false;
  let lastLayoutSig = "";
  let isDragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let panStartX = 0;
  let panStartY = 0;

  let mounted = false;
  let hostEl = null;
  let tooltipEl = null;
  let lastLayout = { width: 800, height: 600, posMap: new Map() };

  function ensureTooltipEl() {
    if (tooltipEl && document.body.contains(tooltipEl)) return tooltipEl;
    if (typeof document === "undefined") return null;
    tooltipEl = document.createElement("div");
    tooltipEl.className = "sci-hover-tooltip";
    tooltipEl.setAttribute("role", "tooltip");
    tooltipEl.style.display = "none";
    document.body.appendChild(tooltipEl);
    return tooltipEl;
  }

  function hideTooltip() {
    hoveredNodeId = null;
    if (tooltipEl) tooltipEl.style.display = "none";
  }

  function positionTooltip(clientX, clientY, anchorEl) {
    const el = ensureTooltipEl();
    if (!el || el.style.display === "none") return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const rect = el.getBoundingClientRect();
    const pad = 12;

    let x = clientX + 16;
    let y = clientY + 14;
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      if (anchorEl) {
        const ar = anchorEl.getBoundingClientRect();
        x = ar.right + 10;
        y = ar.top;
      } else {
        x = pad;
        y = pad;
      }
    }

    if (x + rect.width + pad > vw) {
      x = Math.max(pad, (Number.isFinite(clientX) ? clientX - rect.width - 14 : vw - rect.width - pad));
    }
    if (y + rect.height + pad > vh) {
      y = Math.max(pad, vh - rect.height - pad);
    }
    if (y < pad) y = pad;

    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
  }

  function getRevealContext() {
    const state = engine.state;
    const totalSp = Math.max(0, Math.floor(state.science?.totalSp ?? 0));
    const milestone1e62 = Boolean(
      state.science?.milestone1e62Reached ||
        big(state.energy ?? 0).gte(engine.config.science?.generatorEnergyThreshold ?? 1e62) ||
        big(state.peakEnergy ?? 0).gte(engine.config.science?.generatorEnergyThreshold ?? 1e62)
    );
    return {
      totalSp,
      milestone1e62,
      config: engine.config,
      currentQuarks: big(state.science?.quarks ?? 0),
      retainedPerks: getActivePerkSet(state),
      peakEnergy: big(state.science?.peakEnergySinceSynthesis ?? state.peakEnergy ?? 0),
      completedChallenges: state.challenges?.completed ?? {},
    };
  }

  function getBudgetInfo() {
    const state = engine.state;
    const total = Math.max(0, Math.floor(state.science?.totalSp ?? 0));
    const activeSet = getActivePerkSet(state);
    const invested = computeBuildCost(activeSet);
    return { total, invested, free: Math.max(0, total - invested), activeSet };
  }

  function getProjectedEffectDelta(node) {
    const state = engine.state;
    const curQuarks = big(state.science?.quarks ?? 0);
    const activeNow = getActivePerkSet(state);
    const qNow = calculateQuantumBonuses(curQuarks, activeNow, engine.config);

    switch (node.id) {
      case "played-time":
        return translateCopy`Current bonus: ${calculatePlayedTimeStudyMultiplier(state, ["played-time"]).toFixed(3)}x`;
      case "root":
        return translateCopy`Micro Base: ${activeNow.has("root") ? "1.21" : "1.12"} → 1.21`;
      case "s1":
        return translateCopy`Base Study Dur: ${activeNow.has("s1") ? "0.40s" : "0.50s"} → 0.40s`;
      case "s10":
        return translateCopy`Conv. Cost: ${calculateEffectiveConversionFactor(state, engine.config)} → max(8, base − 2 − q3)`;
      case "e10": {
        const sp = state.science?.totalSp ?? 0;
        return translateCopy`Mult at ${sp} SP: ${formatNumber(big(1.12).pow(sp), 2)}x`;
      }
      case "q1":
        return translateCopy`Current bonus: ${qNow.q1StudyMult.toFixed(3)}x`;
      case "q2":
        return translateCopy`Current bonus: ${qNow.q2ProdMult.toFixed(3)}x`;
      case "q3":
        return translateCopy`Current discount: −${qNow.q3Discount}`;
      case "q5":
        return translateCopy`Current cost mult: ×${qNow.q5CostMult.toFixed(4)}`;
      default:
        return "";
    }
  }

  function showNodeTooltip(nodeId, clientX, clientY, anchorEl) {
    const node = SCIENCE_NODE_MAP.get(nodeId);
    if (!node) return;
    const el = ensureTooltipEl();
    if (!el) return;

    hoveredNodeId = nodeId;
    const state = engine.state;
    const budget = getBudgetInfo();
    const revealCtx = getRevealContext();
    const quantumRevealed = revealCtx.totalSp >= (engine.config.science?.quantumRevealSp ?? 5);
    const owned = budget.activeSet.has(node.id);
    const addCheck = canAddNode(node.id, budget.activeSet, budget.total, revealCtx);
    const displayInfo = getNodeDisplayInfo(node, engine.config);
    const minQ = getNodeMinQuarks(node, engine.config);
    const reqPeak = getNodePeakEnergyReq(node, engine.config);
    const reqCh = getNodeChallengeReq(node);
    const curQ = big(state.science?.quarks ?? 0);
    const peakE = big(state.science?.peakEnergySinceSynthesis ?? state.peakEnergy ?? 0);
    const singleClick = Boolean(state.science?.singleClickAllocate);

    const statusLabel = owned
      ? `<span class="sci-tip-badge sci-tip-badge--owned">${translateCopy("OWNED")}</span>`
      : addCheck.ok
        ? `<span class="sci-tip-badge sci-tip-badge--avail">${translateCopy("AVAILABLE")}</span>`
        : `<span class="sci-tip-badge">${escapeHtml(addCheck.blockType === "quarks" ? translateCopy("LOW Q") : addCheck.blockType === "sp" || addCheck.blockType === "sp_and_quarks" ? translateCopy("NO SP") : translateCopy("LOCKED"))}</span>`;

    const prereqHtml =
      node.requires.length === 0
        ? `<span class="muted">${translateCopy("None (core node)")}</span>`
        : node.requires
            .map((reqId) => {
              const rn = SCIENCE_NODE_MAP.get(reqId);
              const rMet = budget.activeSet.has(reqId);
              const rRev = isNodeRevealed(rn, revealCtx);
              return `<span class="sci-tip-prereq ${rMet ? "sci-tip-prereq--met" : ""}">${escapeHtml(rRev ? translateCopy(rn.name) : "???")} ${rMet ? "✓" : "✗"}</span>`;
            })
            .join(`<span class="sci-prereq-op">${translateCopy(node.requiresMode)}</span>`);

    const actionHint = owned
      ? `<div class="sci-tip-hint sci-tip-hint--owned">${translateCopy("Already allocated")}</div>`
      : !state.science?.unlocked
        ? `<div class="sci-tip-hint">${translateCopy("Complete a Particle Synthesis to allocate SP")}</div>`
        : addCheck.ok
          ? `<div class="sci-tip-hint sci-tip-hint--ready">${translateCopy`${singleClick ? translateCopy("Click to allocate") : translateCopy("Double-click to allocate")} (${node.cost} SP)`}</div>`
          : `<div class="sci-tip-hint sci-tip-hint--blocked">${escapeHtml(translateMessage(addCheck.reason))}</div>`;

    el.innerHTML = `
      <div class="sci-tip-head">
        <span class="sci-branch-text--${node.branch} sci-tip-branch">${escapeHtml(getBranchLabel(node.branch, quantumRevealed).toUpperCase())}</span>
        ${statusLabel}
      </div>
      <div class="sci-tip-title">${escapeHtml(translateMessage(node.name))} <span class="sci-tip-cost tabular">${translateCopy`(${node.cost} SP)`}</span></div>
      <div class="sci-tip-block">
        <div class="sci-tip-label">${translateCopy("Description")}</div>
        <p class="sci-tip-desc">${escapeHtml(translateMessage(displayInfo.effectSummary))}</p>
      </div>
      ${minQ > 0 ? `
        <div class="sci-tip-block tabular">
          <div class="sci-tip-label">${translateCopy("Required Quarks")}</div>
          <div>${translateCopy("Min:")} <strong>${formatNumber(minQ, 0)} Q</strong> ${translateCopy("· Current:")} <strong style="color:${curQ.gte(minQ) ? "var(--tes-teal)" : "var(--tes-danger)"};">${formatNumber(curQ, 2)} Q</strong></div>
        </div>
      ` : ""}
      ${reqPeak > 0 ? `
        <div class="sci-tip-block tabular">
          <div class="sci-tip-label">${translateCopy("Peak Energy Gate (since Synthesis)")}</div>
          <div>${translateCopy("Req:")} <strong>${formatEnergy(reqPeak)}</strong> ${translateCopy("· Peak:")} <strong style="color:${peakE.gte(reqPeak) || owned ? "var(--tes-teal)" : "var(--tes-danger)"};">${formatEnergy(peakE)}</strong></div>
        </div>
      ` : ""}
      ${reqCh ? `
        <div class="sci-tip-block">
          <div class="sci-tip-label">${translateCopy("Challenge Requirement")}</div>
          <div>${reqCh.toUpperCase()}: <strong style="color:${state.challenges?.completed?.[reqCh] ? "var(--tes-teal)" : "var(--tes-danger)"};">${state.challenges?.completed?.[reqCh] ? translateCopy("Completed ✓") : translateCopy("Not completed")}</strong></div>
        </div>
      ` : ""}
      ${node.requiresMilestone === "energy1e62" ? `
        <div class="sci-tip-block">
          <div class="sci-tip-label">${translateCopy("Era Milestone")}</div>
          <div>100e60 J (1e62 J): ${revealCtx.milestone1e62 ? translateCopy("Reached ✓") : translateCopy("Not yet reached")}</div>
        </div>
      ` : ""}
      <div class="sci-tip-block">
        <div class="sci-tip-label">${translateCopy`Prerequisites (${translateCopy(node.requiresMode)})`}</div>
        <div class="sci-tip-prereqs">${prereqHtml}</div>
      </div>
      ${actionHint}
    `;
    el.style.display = "block";
    positionTooltip(clientX, clientY, anchorEl);
  }

  function fitCamera(viewport) {
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const scaleX = rect.width / lastLayout.width;
    const scaleY = rect.height / lastLayout.height;
    zoom = Math.max(0.38, Math.min(1.35, Math.min(scaleX, scaleY) * 0.94));
    panX = (rect.width - lastLayout.width * zoom) / 2;
    panY = (rect.height - lastLayout.height * zoom) / 2;
    hasInitializedCamera = true;
    applyCameraTransform();
  }

  function focusReadableCamera(viewport) {
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width <= 0) return;
    fitCamera(viewport);
    if (rect.width < 680 && branchFilter === "all") {
      zoom = Math.max(zoom, 0.62);
      panX = Math.max(8, (rect.width - lastLayout.width * zoom) / 2);
      panY = 16;
      applyCameraTransform();
    }
  }

  function applyCameraTransform() {
    if (!hostEl) return;
    const pan = hostEl.querySelector(".sci-graph-pan");
    const canvas = hostEl.querySelector(".sci-graph-canvas");
    if (pan) {
      pan.style.transform = `translate(${Math.round(panX)}px, ${Math.round(panY)}px)`;
    }
    if (canvas) {
      // Native CSS zoom re-rasterizes vector text & borders crisply at every zoom level (no GPU bitmap blur)
      canvas.style.zoom = String(zoom);
    }
    const zoomLabel = hostEl.querySelector('[data-sci-field="zoom-pct"]');
    if (zoomLabel) zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  }

  function openSynthesisModal() {
    const res = engine.openSynthesisPlanning();
    if (!res.ok) return res;
    confirmModalOpen = true;
    lastFeedback = null;
    lastFeedbackTone = "";
    hideTooltip();
    render(true);
    return { ok: true };
  }

  function closeSynthesisModal() {
    engine.cancelSynthesisPlanning();
    confirmModalOpen = false;
    lastFeedback = null;
    lastFeedbackTone = "";
    render(true);
  }

  function tryAllocateNode(nodeId) {
    const res = engine.allocateSciencePerk(nodeId);
    if (res.ok) {
      const nodeName = SCIENCE_NODE_MAP.get(nodeId)?.name ?? nodeId;
      lastFeedback = () => translateCopy`Allocated: ${translateCopy(nodeName)}`;
      lastFeedbackTone = "ok";
      hideTooltip();
      if (res.unlockedGeneratorNow) {
        window.__TES_RENDERER__?.showNarrativeModal?.("particle-generator", false);
      }
      window.__TES_RENDERER__?.render?.();
      render(true);
    } else {
      lastFeedback = () => res.reason ? translateMessage(res.reason) : translateCopy("Cannot allocate perk.");
      lastFeedbackTone = "err";
      const fb = hostEl?.querySelector('[data-sci-field="feedback"]');
      if (fb) {
        fb.textContent = lastFeedback?.() ?? "";
        fb.className = "sci-feedback sci-feedback--err";
        fb.style.display = "inline-flex";
      }
    }
  }

  function renderNodeButton(node, budget, revealCtx, pos) {
    const owned = budget.activeSet.has(node.id);
    const prereqsMet = areNodePrerequisitesMet(node, budget.activeSet);
    const minQ = getNodeMinQuarks(node, engine.config);
    const reqCh = getNodeChallengeReq(node);
    const reqPeak = getNodePeakEnergyReq(node, engine.config);
    const addCheck = canAddNode(node.id, budget.activeSet, budget.total, revealCtx);

    let statusKey = "locked";
    let statusText = translateCopy("LOCKED");
    if (owned) {
      statusKey = "owned";
      statusText = translateCopy("OWNED");
    } else if (addCheck.ok) {
      statusKey = "available";
      statusText = translateCopy("OPEN");
    } else if (addCheck.blockType === "challenge") {
      statusKey = "locked";
      statusText = reqCh ? reqCh.toUpperCase() : translateCopy("CHAL");
    } else if (addCheck.blockType === "peak_energy") {
      statusKey = "locked";
      statusText = translateCopy("PEAK E");
    } else if (addCheck.blockType === "sp_and_quarks") {
      statusKey = "nosp";
      statusText = "SP+Q";
    } else if (addCheck.blockType === "quarks") {
      statusKey = "lowq";
      statusText = translateCopy("LOW Q");
    } else if (prereqsMet && addCheck.blockType === "sp") {
      statusKey = "nosp";
      statusText = translateCopy("NO SP");
    }

    const qPart = minQ > 0 ? ` · ${formatNumber(minQ, 0)}Q` : "";
    const extraBadge = reqCh && !owned
      ? ` · ${reqCh.toUpperCase()}`
      : reqPeak > 0 && !owned && addCheck.blockType === "peak_energy"
        ? ` · ${formatEnergy(reqPeak)}`
        : "";

    return `
      <button
        type="button"
        class="sci-node sci-node--${node.branch} sci-node--${statusKey}"
        style="left:${pos.x}px; top:${pos.y}px; width:${NODE_W}px; height:${NODE_H}px;"
        data-sci-action="node-click"
        data-node-id="${node.id}"
        aria-label="${escapeHtml(translateCopy`${translateCopy(node.name)} (${node.cost} SP${qPart}${extraBadge}) — ${statusText}`)}"
      >
        <div class="sci-node-top">
          <span class="sci-node-cost tabular">${node.cost} SP${qPart}${extraBadge}</span>
          <span class="sci-node-badge">${statusText}</span>
        </div>
        <div class="sci-node-bottom">
          <div class="sci-node-name">${escapeHtml(translateMessage(node.name))}</div>
          <span class="sci-node-id" aria-hidden="true">${escapeHtml(node.id)}</span>
        </div>
      </button>
    `;
  }

  function renderAutomationSubtab() {
    const state = engine.state;
    const auto = state.scienceAutomation;
    const hasA1 = hasSciencePerk(state, "a1");
    const hasA2 = hasSciencePerk(state, "a2");
    const hasA3 = hasSciencePerk(state, "a3");
    const hasA5 = hasSciencePerk(state, "a5");
    const hasA6 = hasSciencePerk(state, "a6") && Boolean(state.challenges?.completed?.ec01);
    const hasA8 = hasSciencePerk(state, "a8") && Boolean(state.challenges?.completed?.ec07);
    const hasA9 = hasSciencePerk(state, "a9");
    const hasA11 = hasSciencePerk(state, "a11");
    const hasA12 = hasSciencePerk(state, "a12") && Boolean(state.challenges?.completed?.ec08);
    const hasA13 = hasSciencePerk(state, "a13") && Boolean(state.challenges?.completed?.ec09);
    const hasEC01 = Boolean(state.challenges?.completed?.ec01);
    const hasS12 = hasSciencePerk(state, "s12");
    const intervalInfo = getAutomationIntervalSources(state, engine.config);
    const pct = intervalInfo.intervalSeconds > 0
      ? Math.min(100, ((auto.cycleAccumulator ?? 0) / intervalInfo.intervalSeconds) * 100)
      : 0;

    if (!hasA1 && !hasS12) {
      return `
        <div class="sci-auto-empty">
          <h3>${translateCopy("Automation Locked")}</h3>
          <p>${translateCopy("Allocate")} <strong>${translateCopy("Auto Buyer (a1)")}</strong> ${translateCopy("in the Life Quality branch to unlock cycle-based automation.")}</p>
        </div>
      `;
    }

    const deviceRows = auto.buyOrder
      .map((deviceId, idx) => {
        const el = getElement(deviceId);
        if (!el) return "";
        const checked = auto.buyEnabled[deviceId] !== false;
        const limitVal = auto.buyLimits[deviceId] ?? "";
        const curMode = auto.buyModes?.[deviceId] ?? "unit";
        return `
          <div class="sci-auto-device-row">
            <label class="sci-auto-check">
              <input type="checkbox" data-sci-auto-device-enable="${deviceId}" ${checked ? "checked" : ""} />
              <span>${escapeHtml(translateMessage(el.name))}</span>
            </label>
            ${hasA2 && !el.unique ? `
              <select class="sci-input sci-input--sm" data-sci-auto-device-mode="${deviceId}">
                <option value="unit" ${curMode === "unit" ? "selected" : ""}>${translateCopy("Buy 1")}</option>
                <option value="bulk10" ${curMode === "bulk10" ? "selected" : ""}>${translateCopy("Buy 10")}</option>
                <option value="max" ${curMode === "max" ? "selected" : ""}>${translateCopy("Buy Max")}</option>
              </select>
            ` : `<span class="muted" style="font-size:0.75rem;">${el.unique ? translateCopy("Unique") : translateCopy("1 / cycle")}</span>`}
            <input
              type="number"
              min="0"
              placeholder="${el.unique ? "1" : translateCopy("No limit")}"
              value="${limitVal}"
              class="sci-input sci-input--sm"
              data-sci-auto-device-limit="${deviceId}"
              ${el.unique ? "disabled" : ""}
            />
            <div class="sci-btn-row">
              <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="move-auto-device" data-device-id="${deviceId}" data-dir="-1" ${idx === 0 ? "disabled" : ""} aria-label="${translateCopy("Move up")}">↑</button>
              <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="move-auto-device" data-device-id="${deviceId}" data-dir="1" ${idx === auto.buyOrder.length - 1 ? "disabled" : ""} aria-label="${translateCopy("Move down")}">↓</button>
            </div>
          </div>
        `;
      })
      .join("");

    const bpPreview = hasA8 ? evaluateBackpropagatorAutoBuy(state, engine.config, auto) : null;

    const rulesRows = (auto.rules ?? []).map((r, idx) => {
      const waitMsg = auto.ruleWaitReasons?.[r.id] || translateCopy("Pending next cycle");
      return `
        <div class="sci-routing-row" style="grid-template-columns: auto 1fr auto auto auto auto;">
          <input type="checkbox" data-sci-rule-toggle="${r.id}" ${r.enabled ? "checked" : ""} aria-label="${translateCopy`Enable rule ${idx + 1}`}" />
          <span class="tabular" style="font-size:0.78rem;">
            <strong>${idx + 1}.</strong> ${translateCopy("If")} <em>${escapeHtml(isPtBr() ? translateCopy(RULE_TRIGGER_TYPES.find(type => type.id === r.trigger)?.label ?? r.trigger) : r.trigger)}</em> ${escapeHtml(r.op)} ${r.value} →
            <strong>${r.action === "switchPreset" ? translateCopy`Preset ${Number(r.targetValue) + 1}` : `${r.action === "switchSecondaryTarget" ? translateCopy("2nd Target") : translateCopy("Target")} ${escapeHtml(r.targetValue)}`}</strong>
            <span class="muted">(${escapeHtml(isPtBr() ? translateCopy(RULE_SCOPES.find(scope => scope.id === r.scope)?.label ?? r.scope) : r.scope)} · ${escapeHtml(translateMessage(waitMsg))})</span>
          </span>
          <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="move-rule" data-rule-id="${r.id}" data-dir="-1" ${idx === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="move-rule" data-rule-id="${r.id}" data-dir="1" ${idx === auto.rules.length - 1 ? "disabled" : ""}>↓</button>
          <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="delete-rule" data-rule-id="${r.id}">✕</button>
        </div>
      `;
    }).join("");

    return `
      <div class="sci-auto-grid">
        <section class="sci-auto-card">
          <div class="sci-auto-card-head">
            <h3>${translateCopy("Automation Controller")}</h3>
            <label class="sci-toggle">
              <input type="checkbox" data-sci-auto-toggle="masterEnabled" ${auto.masterEnabled ? "checked" : ""} ${hasA1 ? "" : "disabled"} />
              <span>${auto.masterEnabled ? "ON" : "OFF"}</span>
            </label>
          </div>
          <div class="sci-auto-status-row tabular">
            <span>${translateCopy("Cycle:")} <strong>${intervalInfo.intervalMs} ms</strong> (${escapeHtml(translateMessage(intervalInfo.source))})</span>
            <span>${translateCopy("Global:")} <strong>${intervalInfo.globalIntervalMs} ms</strong></span>
          </div>
          <div class="sci-btn-row" style="margin-top:6px; gap:8px; align-items:center;">
            <span class="muted" style="font-size:0.75rem;">${translateCopy`Slow override (ms, min ${intervalInfo.globalIntervalMs}):`}</span>
            <input type="number" min="${intervalInfo.globalIntervalMs}" step="100" placeholder="${translateCopy`Global (${intervalInfo.globalIntervalMs})`}" value="${auto.cycleOverrideMs != null && auto.cycleOverrideMs > intervalInfo.globalIntervalMs ? auto.cycleOverrideMs : ""}" title="${translateCopy`Minimum ${intervalInfo.globalIntervalMs} ms. Unlock Clock Divider (a4), Servo Motors (a7), Photonics (a10), or Singularity (a14) to run faster.`}" class="sci-input sci-input--sm" data-sci-auto-override />
          </div>
          <div class="sci-cycle-bar"><div class="sci-cycle-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
          <div class="sci-last-results">
            <div>${translateCopy("Buyer:")} <strong>${escapeHtml(translateMessage(auto.lastResults.buyer))}</strong></div>
            <div>${translateCopy("Allocation:")} <strong>${escapeHtml(translateMessage(auto.lastResults.allocation))}</strong></div>
            <div>${translateCopy("Rules:")} <strong>${escapeHtml(translateMessage(auto.lastResults.rules ?? translateCopy("Idle")))}</strong></div>
            <div>BP: <strong>${escapeHtml(translateMessage(auto.lastResults.backprop ?? translateCopy("Idle")))}</strong></div>
            <div>ML: <strong>${escapeHtml(translateMessage(auto.lastResults.ml))}</strong> · SO: <strong>${escapeHtml(translateMessage(auto.lastResults.so))}</strong></div>
          </div>
        </section>

        ${hasA11 ? `
          <section class="sci-auto-card">
            <h3>${translateCopy("Automation Presets (a11)")}</h3>
            <p class="muted">${translateCopy("Save or load 5 complete automation profiles.")}</p>
            <div style="display:flex; flex-direction:column; gap:6px;">
              ${(auto.profiles ?? []).map((p, i) => `
                <div class="sci-btn-row" style="justify-content:space-between; align-items:center;">
                  <span>${i === auto.activeProfileIndex ? "● " : ""}${escapeHtml(p.name === `Profile ${i + 1}` ? translateCopy`Profile ${i + 1}` : p.name)}</span>
                  <div class="sci-btn-row">
                    <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="save-profile" data-idx="${i}">${translateCopy("Save")}</button>
                    <button type="button" class="btn-primary sci-btn-xs" data-sci-action="load-profile" data-idx="${i}">${translateCopy("Load")}</button>
                  </div>
                </div>
              `).join("")}
            </div>
          </section>
        ` : ""}

        ${hasS12 ? `
          <section class="sci-auto-card">
            <h3>${translateCopy("Artificial Intelligence (s12)")}</h3>
            <p class="muted">${translateCopy("Select a second Overclock Study for presets and automation.")}</p>
            <select class="sci-input" data-sci-s12-target>
              <option value="">${translateCopy("None")}</option>
              ${STUDY_TIE_BREAK.filter((t) => t !== state.devices?.microprocessor?.target && (t === "AImp" || t === "AUpg" || state.unlocks?.[t])).map((t) => `
                <option value="${t}" ${state.devices?.microprocessor?.secondaryTarget === t ? "selected" : ""}>${t}</option>
              `).join("")}
            </select>
          </section>
        ` : ""}

        ${hasA1 ? `
          <section class="sci-auto-card sci-auto-card--wide">
            <div class="sci-auto-card-head">
              <h3>${translateCopy`Auto Buyer (a1${hasA2 ? ", a2" : ""}${hasA5 ? ", a5" : ""})`}</h3>
              <label class="sci-toggle">
                <input type="checkbox" data-sci-auto-toggle="autoBuyerEnabled" ${auto.autoBuyerEnabled ? "checked" : ""} />
                <span>${auto.autoBuyerEnabled ? "ON" : "OFF"}</span>
              </label>
            </div>
            ${hasA5 ? `
              <div class="sci-btn-row" style="margin-bottom:10px; flex-wrap:wrap; align-items:center;">
                <label class="sci-toggle">
                  <input type="checkbox" data-sci-auto-toggle="energyReserveEnabled" ${auto.energyReserveEnabled ? "checked" : ""} />
                  <span>${translateCopy("Priority Reserve (a5):")}</span>
                </label>
                <select class="sci-input sci-input--sm" data-sci-reserve-device>
                  <option value="">${translateCopy("None")}</option>
                  ${AUTOMATION_DEVICE_ORDER.map((id) => `<option value="${id}" ${auto.energyReserveDeviceId === id ? "selected" : ""}>${escapeHtml(translateMessage(getElement(id)?.name ?? id))}</option>`).join("")}
                </select>
              </div>
            ` : ""}
            <div class="sci-auto-device-list">${deviceRows}</div>
          </section>
        ` : ""}

        ${hasA3 ? `
          <section class="sci-auto-card sci-auto-card--wide">
            <div class="sci-auto-card-head">
              <h3>${translateCopy("Auto-Allocation &amp; Transistors (a3)")}</h3>
              <div class="sci-btn-row" style="gap:12px;">
                <label class="sci-toggle">
                  <input type="checkbox" data-sci-auto-toggle="transistorBuyEnabled" ${auto.transistorBuyEnabled ? "checked" : ""} />
                  <span>${translateCopy("Buy Transistors")}</span>
                </label>
                <label class="sci-toggle">
                  <input type="checkbox" data-sci-auto-toggle="transistorAllocEnabled" ${auto.transistorAllocEnabled ? "checked" : ""} />
                  <span>${translateCopy("Allocate Preset")}</span>
                </label>
              </div>
            </div>
            <div class="sci-btn-row" style="flex-wrap:wrap; gap:10px; align-items:center;">
              ${hasA2 ? `
                <label class="sci-weight-field"><span>${translateCopy("Buy Mode")}</span>
                  <select class="sci-input sci-input--sm" data-sci-auto-select="transistorBuyMode">
                    <option value="unit" ${auto.transistorBuyMode === "unit" ? "selected" : ""}>${translateCopy("Buy 1")}</option>
                    <option value="bulk10" ${auto.transistorBuyMode === "bulk10" ? "selected" : ""}>${translateCopy("Buy 10")}</option>
                    <option value="max" ${auto.transistorBuyMode === "max" ? "selected" : ""}>${translateCopy("Buy Max")}</option>
                  </select>
                </label>
              ` : ""}
              <label class="sci-weight-field"><span>${translateCopy("Cap")}</span>
                <input type="number" min="0" placeholder="${translateCopy("No cap")}" value="${auto.transistorCap ?? ""}" class="sci-input sci-input--sm" data-sci-auto-optnum="transistorCap" />
              </label>
              ${!hasEC01 ? `
                <label class="sci-weight-field"><span>${translateCopy("Target Study")}</span>
                  <select class="sci-input sci-input--sm" data-sci-auto-select="transistorSingleTarget">
                    ${STUDY_TIE_BREAK.map((t) => `<option value="${t}" ${auto.transistorSingleTarget === t ? "selected" : ""}>${t}</option>`).join("")}
                  </select>
                </label>
              ` : `<span class="muted" style="font-size:0.78rem;">${translateCopy("Using Device Preset")} <strong>${escapeHtml(state.devicePresets?.[auto.activePresetIndex]?.name ?? translateCopy`Preset ${auto.activePresetIndex + 1}`)}</strong> ${translateCopy("(manage in Devices tab).")}</span>`}
            </div>
          </section>
        ` : ""}

        ${hasA8 && bpPreview ? `
          <section class="sci-auto-card sci-auto-card--wide">
            <div class="sci-auto-card-head">
              <h3>${translateCopy("Auto Backpropagation (a8)")}</h3>
              <label class="sci-toggle">
                <input type="checkbox" data-sci-auto-toggle="backpropEnabled" ${auto.backpropEnabled ? "checked" : ""} />
                <span>${auto.backpropEnabled ? "ON" : "OFF"}</span>
              </label>
            </div>
            <div class="sci-btn-row" style="flex-wrap:wrap; gap:10px; align-items:center;">
              <label class="sci-weight-field"><span>${translateCopy("Mode")}</span>
                <select class="sci-input sci-input--sm" data-sci-auto-select="backpropMode">
                  <option value="safe" ${auto.backpropMode === "safe" ? "selected" : ""}>${translateCopy("Safe (default)")}</option>
                  <option value="immediate" ${auto.backpropMode === "immediate" ? "selected" : ""}>${translateCopy("Immediate")}</option>
                  <option value="reserved" ${auto.backpropMode === "reserved" ? "selected" : ""}>${translateCopy("Reserved")}</option>
                </select>
              </label>
              <label class="sci-weight-field"><span>${translateCopy("Max Level")}</span>
                <input type="number" min="0" max="12" value="${auto.backpropCap ?? 12}" class="sci-input sci-input--sm" data-sci-auto-num="backpropCap" />
              </label>
              ${auto.backpropMode === "reserved" ? `
                <label class="sci-weight-field"><span>${translateCopy("Reserve ARed")}</span>
                  <input type="number" min="0" value="${auto.backpropReserveARed ?? 1500}" class="sci-input sci-input--sm" data-sci-auto-num="backpropReserveARed" />
                </label>
              ` : ""}
            </div>
            <div class="tabular muted" style="margin-top:8px; font-size:0.8rem;">
              ${translateCopy`Preview Lv. ${bpPreview.level} → ${bpPreview.nextLevel}: ARed ${bpPreview.curARed} → ${bpPreview.afterARed} · Mult ${bpPreview.beforeMult.toNumber().toFixed(2)}× → ${bpPreview.afterMult.toNumber().toFixed(2)}× —`} <strong>${escapeHtml(translateMessage(bpPreview.reason))}</strong>
            </div>
          </section>
        ` : ""}

        ${hasA6 || hasA9 ? `
          <section class="sci-auto-card sci-auto-card--wide">
            <div class="sci-auto-card-head">
              <h3>${translateCopy`Rules Editor (${hasA6 ? translateCopy("a6 Presets") : ""}${hasA6 && hasA9 ? " · " : ""}${hasA9 ? translateCopy("a9 Targets") : ""})`}</h3>
              <label class="sci-toggle">
                <input type="checkbox" data-sci-auto-toggle="rulesEnabled" ${auto.rulesEnabled ? "checked" : ""} />
                <span>${auto.rulesEnabled ? "ON" : "OFF"}</span>
              </label>
            </div>
            <div class="sci-routing-list">${rulesRows || `<div class="muted" style="font-size:0.8rem;">${translateCopy("No rules configured yet.")}</div>`}</div>
            <div class="sci-btn-row" style="margin-top:10px; flex-wrap:wrap; gap:6px; align-items:center;" id="sci-rule-builder">
              <select class="sci-input sci-input--sm" data-rule-new="trigger">
                ${RULE_TRIGGER_TYPES.map((t) => `<option value="${t.id}">${escapeHtml(translateMessage(t.label))}</option>`).join("")}
              </select>
              <select class="sci-input sci-input--sm" data-rule-new="op">
                <option value=">=">${translateCopy("&gt;=")}</option><option value="<=">${translateCopy("&lt;=")}</option><option value=">">${translateCopy("&gt;")}</option><option value="<">${translateCopy("&lt;")}</option><option value="==">==</option>
              </select>
              <input type="number" value="1" class="sci-input sci-input--sm" style="width:90px;" data-rule-new="value" placeholder="${translateCopy("Value")}" />
              <select class="sci-input sci-input--sm" data-rule-new="action">
                ${hasA6 ? `<option value="switchPreset">${translateCopy("Switch Preset")}</option>` : ""}
                ${hasA9 ? `<option value="switchMicroTarget">${translateCopy("Switch Overclock Study")}</option>` : ""}
                ${hasA9 && hasS12 ? `<option value="switchSecondaryTarget">${translateCopy("Switch secondary Overclock Study")}</option>` : ""}
              </select>
              <input type="text" value="0" class="sci-input sci-input--sm" style="width:80px;" data-rule-new="targetValue" placeholder="${translateCopy("0-4 or AImp")}" />
              <select class="sci-input sci-input--sm" data-rule-new="scope">
                ${RULE_SCOPES.map((s) => `<option value="${s.id}">${escapeHtml(translateMessage(s.label))}</option>`).join("")}
              </select>
              <button type="button" class="btn-primary sci-btn-xs" data-sci-action="add-rule">${translateCopy("Add Rule")}</button>
            </div>
          </section>
        ` : ""}

        ${hasA12 || hasA13 ? `
          <section class="sci-auto-card sci-auto-card--wide">
            <h3>${translateCopy("Reset Autobuyers")}</h3>
            <div class="sci-reset-auto-grid">
              ${hasA12 ? `
                <div class="sci-mini-ctrl">
                  <label class="sci-toggle">
                    <input type="checkbox" data-sci-auto-toggle="autoMlEnabled" ${auto.autoMlEnabled ? "checked" : ""} />
                    <span>${translateCopy("Auto ML (a12)")}</span>
                  </label>
                  <label class="sci-weight-field"><span>${translateCopy("Min Interval (s)")}</span>
                    <input type="number" min="0" step="1" value="${auto.autoMlMinInterval ?? 0}" class="sci-input sci-input--sm" data-sci-auto-num="autoMlMinInterval" />
                  </label>
                  <div class="sci-btn-row" style="flex-wrap:wrap; gap:6px;">
                    ${["0", "1", "2", "3"].map((so) => `
                      <label class="sci-weight-field"><span>${translateCopy`SO${so}${so === "3" ? "+" : ""} Max`}</span>
                        <input type="number" min="1" value="${auto.autoMlMaxBySo?.[so] ?? 6}" class="sci-input sci-input--sm" style="width:58px;" data-sci-ml-by-so="${so}" />
                      </label>
                    `).join("")}
                  </div>
                </div>
              ` : ""}
              ${hasA13 ? `
                <div class="sci-mini-ctrl">
                  <label class="sci-toggle">
                    <input type="checkbox" data-sci-auto-toggle="autoSoEnabled" ${auto.autoSoEnabled ? "checked" : ""} />
                    <span>${translateCopy("Auto SO (a13)")}</span>
                  </label>
                  <div class="sci-btn-row" style="flex-wrap:wrap; gap:6px;">
                    <label class="sci-weight-field"><span>${translateCopy("Max SO")}</span>
                      <input type="number" min="0" value="${auto.autoSoMax ?? 3}" class="sci-input sci-input--sm" style="width:58px;" data-sci-auto-num="autoSoMax" />
                    </label>
                    <label class="sci-weight-field"><span>${translateCopy("Min ML")}</span>
                      <input type="number" min="1" value="${auto.autoSoMinMl ?? 6}" class="sci-input sci-input--sm" style="width:58px;" data-sci-auto-num="autoSoMinMl" />
                    </label>
                    <label class="sci-weight-field"><span>${translateCopy("Min Int (s)")}</span>
                      <input type="number" min="0" value="${auto.autoSoMinInterval ?? 0}" class="sci-input sci-input--sm" style="width:64px;" data-sci-auto-num="autoSoMinInterval" />
                    </label>
                  </div>
                </div>
              ` : ""}
            </div>
          </section>
        ` : ""}
      </div>
    `;
  }

  /**
   * Simplified Power Cell strip: Power Cell Amount, Current Capacity & Cost for next Power Cell.
   */
  function renderPowerCellsBar() {
    const state = engine.state;
    const sc = state.science;
    if (!sc?.unlocked) return "";

    const owned = Math.max(0, Math.floor(sc?.powerCells ?? 0));
    const maxCells = Math.max(0, Math.floor(Number(engine.config.science?.powerCells?.maxCells ?? 48) || 48));
    const cap = calculatePowerCellCapacity(owned, engine.config);
    const curQ = big(sc?.quarks ?? 0);
    const nextCost = owned < maxCells ? calculatePowerCellCost(owned, engine.config) : big(0);
    const maxBuyLive = calculateMaxAffordablePowerCells(owned, curQ, engine.config);
    const costLabel = owned >= maxCells ? translateCopy("MAXED") : translateCopy`${formatNumber(nextCost, 2)} Quarks`;

    return `
      <section class="sci-cells-bar" aria-label="${translateCopy("Power Cells")}">
        <div class="sci-cells-simple tabular">
          <span class="sci-cells-label">${translateCopy("Power Cell Amount:")} <strong data-sci-field="cell-amount">${owned}</strong></span>
          <span class="sci-cells-sep">·</span>
          <span>${translateCopy("Current Capacity:")} <strong data-sci-field="cell-capacity">${formatEnergy(cap)}</strong></span>
          <span class="sci-cells-sep">·</span>
          <span>${translateCopy("Cost for next Power Cell:")} <strong data-sci-field="cell-next-cost">${costLabel}</strong></span>
        </div>
        <div class="sci-btn-row">
          <button type="button" class="btn-primary sci-btn-xs" data-sci-action="buy-cell-1" data-sci-field="buy-cell-1" ${owned >= maxCells || curQ.lt(nextCost) ? "disabled" : ""}>${translateCopy("Buy 1")}</button>
          <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="buy-cell-max" data-sci-field="buy-cell-max" ${maxBuyLive <= 0 ? "disabled" : ""}>${translateCopy`Buy Max (${maxBuyLive})`}</button>
        </div>
      </section>
    `;
  }

  /**
   * Synthesis confirmation modal (no planning step).
   * Shows resources gained and lets user confirm directly.
   */
  function renderConfirmModal(budget) {
    if (!confirmModalOpen) return "";
    const sc = engine.state.science;
    const preview = calculateSynthesisPreview(engine.state, engine.config);
    const resetSp = Boolean(sc?.resetSpOnNextSynthesis);
    const freeAfter = resetSp ? preview.projectedTotalSp : Math.max(0, preview.projectedTotalSp - budget.invested);

    return `
      <div class="tes-modal-overlay tes-modal-overlay--active" data-sci-overlay="confirm">
        <div class="tes-modal-card sci-confirm-card" role="dialog" aria-modal="true" aria-labelledby="sci-confirm-title">
          <div class="tes-modal-header">
            <h3 id="sci-confirm-title">${translateCopy("Confirm Particle Synthesis")}</h3>
            <button type="button" class="btn-icon-only" data-sci-action="close-confirm" aria-label="${translateCopy("Close")}">✕</button>
          </div>
          <div class="sci-confirm-body">
            <div class="sci-confirm-stats tabular">
              <div><span>${translateCopy("Stored Energy (will reset)")}</span><strong>${formatEnergy(preview.energy)}</strong></div>
              <div><span>${translateCopy("SP Gained")}</span><strong style="color:var(--tes-cyan);">+${preview.spGain} SP</strong></div>
              <div><span>${translateCopy("New Total / Free SP")}</span><strong>${preview.projectedTotalSp} / ${freeAfter}</strong></div>
              <div><span>${translateCopy("Quarks Gained")}</span><strong style="color:var(--tes-purple-light);">+${formatNumber(preview.quarksGain, 2)} Q</strong></div>
            </div>
            <label class="sci-toggle sci-modal-toggle">
              <input type="checkbox" data-sci-pref="resetSpOnNextSynthesis" ${resetSp ? "checked" : ""} />
              <span>${translateCopy("Reset SP allocation on next Synthesis")}</span>
            </label>
            <p class="muted" style="font-size:12px; margin:0;">
              ${resetSp
                ? `${translateCopy("All current perk allocations will be cleared so")} <strong>${preview.projectedTotalSp} SP</strong> ${translateCopy("are free to allocate directly on the tree.")}`
                : translateCopy`Your existing perk build will be kept. Allocate new SP directly on the Science Tree (double-click a card).`}
            </p>
            <p class="muted" style="font-size:12px; margin:0;">
              ${translateCopy("Resets Stored Energy, Algorithms, Computer Level, Setup Optimizations, and Energy Era Devices (including RAM). Science Points, Quarks, Power Cells, Automation settings, Records, and Statistics Display access are preserved.")}
            </p>
            ${preview.spGain === 0 ? `<div class="sci-warn-text">${translateCopy`Note: 0 new SP will be gained at this Energy balance (Quarks${resetSp ? translateCopy(" &amp; SP reset") : ""} only).`}</div>` : ""}
            ${lastFeedback && lastFeedbackTone === "err" ? `<div class="sci-warn-text">${escapeHtml(lastFeedback?.() ?? "")}</div>` : ""}
          </div>
          <div class="tes-modal-footer sci-btn-row" style="justify-content:flex-end;">
            <button type="button" class="btn-secondary" data-sci-action="close-confirm">${translateCopy("Cancel")}</button>
            <button type="button" class="btn-primary" data-sci-action="execute-synthesis" ${preview.canSynthesize ? "" : "disabled"}>${translateCopy("Confirm Synthesis")}</button>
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
    const quantumRevealed = revealCtx.totalSp >= (engine.config.science?.quantumRevealSp ?? 5);

    // If Quantum becomes unrevealed (e.g. fresh save/dev reset), fall back to "all"
    if (branchFilter === "quantum" && !quantumRevealed) {
      branchFilter = "all";
    }

    const livePreview = calculateSynthesisPreview(state, engine.config);
    const nextReq = livePreview.nextAfterGainReq;
    const visibleNodes = getVisibleNodes(branchFilter, revealCtx);
    lastLayout = computeLayout(visibleNodes);

    const layoutSig = `${branchFilter}:${quantumRevealed ? 1 : 0}:${revealCtx.milestone1e62 ? 1 : 0}`;
    const shouldRefit = !hasInitializedCamera || layoutSig !== lastLayoutSig;
    lastLayoutSig = layoutSig;

    const nodesHtml = visibleNodes
      .map((n) => renderNodeButton(n, budget, revealCtx, lastLayout.posMap.get(n.id)))
      .join("");
    const edgesHtml = buildGraphEdgesSvg(visibleNodes, lastLayout, hoveredNodeId, budget.activeSet);

    const singleClick = Boolean(sc?.singleClickAllocate);
    const resetNext = Boolean(sc?.resetSpOnNextSynthesis);

    const bindingTarget = big(engine.config.science?.generatorEnergyThreshold ?? 1e62);
    const bindingEnergy = sc?.milestone1e62Reached ? bindingTarget : big(state.energy ?? 0);
    const bindingRatio = calculateEnergyEraProgress(bindingEnergy, {
      energyEraProgress: {
        targetStoredEnergy: bindingTarget,
        logScale: engine.config.energyEraProgress?.logScale ?? 1e-12,
      },
    });
    const bindingPct = bindingRatio >= 1.0 ? 100.0 : Math.floor(bindingRatio * 1000) / 10;

    hostEl.innerHTML = `
      <div class="sci-shell">
        <header class="sci-header">
          <div class="sci-header-left">
            <h2 class="sci-title">${translateCopy("Science")}</h2>
            <div class="sci-subtabs" role="tablist">
              <button type="button" class="sci-subtab ${subtab === "perks" ? "sci-subtab--active" : ""}" data-sci-action="set-subtab" data-subtab="perks">${translateCopy("Perks")}</button>
              <button type="button" class="sci-subtab ${subtab === "automation" ? "sci-subtab--active" : ""}" data-sci-action="set-subtab" data-subtab="automation">${translateCopy("Automation")}</button>
            </div>
          </div>
          <div class="sci-header-stats tabular">
            <span>${translateCopy("Available SP:")} <strong data-sci-field="free-sp">${budget.free}</strong></span>
            <span>${translateCopy("Invested:")} <strong data-sci-field="invested-sp">${budget.invested}</strong></span>
            <span>${translateCopy("Total:")} <strong data-sci-field="total-sp">${budget.total}</strong></span>
            <span>${translateCopy("Quarks:")} <strong data-sci-field="quarks">${formatNumber(sc?.quarks ?? 0, 2)}</strong></span>
          </div>
        </header>

        <div class="sci-binding-card">
          <div class="tes-energy-era-header">
            <span class="tes-energy-era-label">${translateCopy("Required Energy for Particles Binding")}</span>
            <span class="tes-energy-era-percent tabular" data-sci-field="binding-pct">${bindingPct.toFixed(1)}%</span>
          </div>
          <div class="tes-energy-era-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${bindingPct.toFixed(1)}" aria-label="${translateCopy("Required Energy for Particles Binding")}" data-sci-field="binding-track">
            <div class="tes-energy-era-fill" data-sci-field="binding-fill" style="width: ${bindingPct.toFixed(1)}%;"></div>
          </div>
        </div>

        <div class="sci-status-bar tabular">
          <div class="sci-next-sp" data-sci-field="next-sp-text">
            ${translateCopy("Next SP at:")} <strong>${formatEnergy(nextReq)}</strong> ${translateCopy("· Now:")} <strong>+${livePreview.spGain} SP</strong>
          </div>
          <div class="sci-status-controls">
            <label class="sci-toggle sci-toggle--compact" title="${translateCopy("Allocate perks with a single click instead of double-clicking")}">
              <input type="checkbox" data-sci-pref="singleClickAllocate" ${singleClick ? "checked" : ""} />
              <span>${translateCopy("Single-click allocate")}</span>
            </label>
            <label class="sci-toggle sci-toggle--compact" title="${translateCopy("Refund all allocated SP on your next Particle Synthesis")}">
              <input type="checkbox" data-sci-pref="resetSpOnNextSynthesis" ${resetNext ? "checked" : ""} />
              <span>${translateCopy("Reset SP allocation on next Synthesis")}</span>
            </label>
            <button type="button" class="btn-primary tes-pulse-btn sci-btn-xs" data-sci-action="open-synthesis" data-sci-field="synthesize-btn" style="${livePreview.canSynthesize ? "" : "display:none;"}">${translateCopy("Synthesize")}</button>
          </div>
        </div>

        ${renderPowerCellsBar()}

        ${subtab === "perks" ? `
          <div class="sci-toolbar">
            <div class="sci-filters">
              ${FILTER_TABS.map((f) => {
                const isQuantumLocked = f.id === "quantum" && !quantumRevealed;
                const label = isQuantumLocked ? "???" : translateCopy(f.label);
                return `
                  <button
                    type="button"
                    class="sci-filter-btn ${branchFilter === f.id ? "sci-filter-btn--active" : ""}"
                    data-sci-action="set-filter"
                    data-filter="${f.id}"
                    ${isQuantumLocked ? `disabled title="${translateCopy("Reach 5 historical SP to reveal")}"` : ""}
                  >
                    ${label}
                  </button>
                `;
              }).join("")}
            </div>
            <div class="sci-toolbar-right">
              <span class="sci-feedback ${lastFeedbackTone === "err" ? "sci-feedback--err" : lastFeedbackTone === "ok" ? "sci-feedback--ok" : ""}" data-sci-field="feedback" style="${lastFeedback ? "display:inline-flex;" : "display:none;"}">${escapeHtml(lastFeedback?.() ?? "")}</span>
              <span class="sci-alloc-hint muted">${singleClick ? translateCopy("Click card to allocate · Hover for details") : translateCopy("Double-click card to allocate · Hover for details")}</span>
              <div class="sci-zoom-controls">
                <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="zoom-out" aria-label="${translateCopy("Zoom out")}">−</button>
                <span class="sci-zoom-pct tabular" data-sci-field="zoom-pct">${Math.round(zoom * 100)}%</span>
                <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="zoom-in" aria-label="${translateCopy("Zoom in")}">+</button>
                <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="zoom-fit">${translateCopy("Fit")}</button>
                <button type="button" class="btn-secondary sci-btn-xs" data-sci-action="zoom-center">${translateCopy("Center")}</button>
              </div>
            </div>
          </div>

          <div class="sci-workspace">
            <div class="sci-graph-viewport" tabindex="0" aria-label="${translateCopy("Science technology tree graph")}">
              <div class="sci-graph-pan">
                <div class="sci-graph-canvas" style="width:${lastLayout.width}px; height:${lastLayout.height}px;">
                  ${edgesHtml}
                  ${nodesHtml}
                </div>
              </div>
            </div>
          </div>
        ` : renderAutomationSubtab()}

        ${renderConfirmModal(budget)}
      </div>
    `;

    const vp = hostEl.querySelector(".sci-graph-viewport");
    if (vp) {
      if (shouldRefit) {
        focusReadableCamera(vp);
      } else {
        applyCameraTransform();
      }
    }
  }

  /**
   * Lightweight tick updater that NEVER rebuilds the SVG graph DOM
   * so hover tooltips and double-clicks stay rock-solid.
   */
  function updateLiveSummary() {
    if (!hostEl || engine.state.ui?.activeTab !== "science") return;
    const state = engine.state;
    const sc = state.science;
    const budget = getBudgetInfo();
    const livePreview = calculateSynthesisPreview(state, engine.config);
    const nextReq = livePreview.nextAfterGainReq;

    const setTxt = (sel, txt) => {
      const el = hostEl.querySelector(sel);
      if (el && el.textContent !== txt) el.textContent = txt;
    };

    setTxt('[data-sci-field="free-sp"]', String(budget.free));
    setTxt('[data-sci-field="invested-sp"]', String(budget.invested));
    setTxt('[data-sci-field="total-sp"]', String(budget.total));
    setTxt('[data-sci-field="quarks"]', formatNumber(sc?.quarks ?? 0, 2));

    const bindingTarget = big(engine.config.science?.generatorEnergyThreshold ?? 1e62);
    const bindingEnergy = sc?.milestone1e62Reached ? bindingTarget : big(state.energy ?? 0);
    const bindingRatio = calculateEnergyEraProgress(bindingEnergy, {
      energyEraProgress: {
        targetStoredEnergy: bindingTarget,
        logScale: engine.config.energyEraProgress?.logScale ?? 1e-12,
      },
    });
    const bindingPct = bindingRatio >= 1.0 ? 100.0 : Math.floor(bindingRatio * 1000) / 10;
    const bindingPctText = `${bindingPct.toFixed(1)}%`;
    setTxt('[data-sci-field="binding-pct"]', bindingPctText);
    const bindingFill = hostEl.querySelector('[data-sci-field="binding-fill"]');
    if (bindingFill && bindingFill.style.width !== bindingPctText) {
      bindingFill.style.width = bindingPctText;
    }
    const bindingTrack = hostEl.querySelector('[data-sci-field="binding-track"]');
    if (bindingTrack) {
      bindingTrack.setAttribute("aria-valuenow", bindingPct.toFixed(1));
    }

    const nextEl = hostEl.querySelector('[data-sci-field="next-sp-text"]');
    if (nextEl) {
      const html = `${translateCopy("Next SP at:")} <strong>${formatEnergy(nextReq)}</strong> ${translateCopy("· Now:")} <strong>+${livePreview.spGain} SP</strong>`;
      if (nextEl.innerHTML !== html) nextEl.innerHTML = html;
    }

    const synBtn = hostEl.querySelector('[data-sci-field="synthesize-btn"]');
    if (synBtn) {
      const want = livePreview.canSynthesize ? "" : "none";
      if (synBtn.style.display !== want) synBtn.style.display = want;
    }

    const owned = Math.max(0, Math.floor(sc?.powerCells ?? 0));
    const maxCells = Math.max(0, Math.floor(Number(engine.config.science?.powerCells?.maxCells ?? 48) || 48));
    const cap = calculatePowerCellCapacity(owned, engine.config);
    const curQ = big(sc?.quarks ?? 0);
    const nextCost = owned < maxCells ? calculatePowerCellCost(owned, engine.config) : big(0);
    const maxBuyLive = calculateMaxAffordablePowerCells(owned, curQ, engine.config);

    setTxt('[data-sci-field="cell-amount"]', String(owned));
    setTxt('[data-sci-field="cell-capacity"]', formatEnergy(cap));
    setTxt('[data-sci-field="cell-next-cost"]', owned >= maxCells ? translateCopy("MAXED") : translateCopy`${formatNumber(nextCost, 2)} Quarks`);

    const buy1 = hostEl.querySelector('[data-sci-field="buy-cell-1"]');
    if (buy1) buy1.disabled = owned >= maxCells || curQ.lt(nextCost);
    const buyMax = hostEl.querySelector('[data-sci-field="buy-cell-max"]');
    if (buyMax) {
      buyMax.disabled = maxBuyLive <= 0;
      const lbl = translateCopy`Buy Max (${maxBuyLive})`;
      if (buyMax.textContent !== lbl) buyMax.textContent = lbl;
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
          hideTooltip();
          render(true);
          break;
        case "set-filter":
          branchFilter = btn.dataset.filter || "all";
          hideTooltip();
          render(true);
          break;
        case "node-click": {
          if (dragMoved) break;
          const id = btn.dataset.nodeId;
          if (engine.state.science?.singleClickAllocate) {
            tryAllocateNode(id);
          } else {
            // Keep tooltip updated on single click (helpful for touch/keyboard users)
            showNodeTooltip(id, e.clientX, e.clientY, btn);
          }
          break;
        }
        case "zoom-in":
          zoom = Math.min(1.65, zoom * 1.18);
          applyCameraTransform();
          break;
        case "zoom-out":
          zoom = Math.max(0.35, zoom / 1.18);
          applyCameraTransform();
          break;
        case "zoom-fit":
          fitCamera(vp);
          break;
        case "zoom-center":
          focusReadableCamera(vp);
          break;
        case "open-synthesis":
        case "open-planning":
          openSynthesisModal();
          break;
        case "close-confirm":
          closeSynthesisModal();
          break;
        case "execute-synthesis": {
          const result = engine.confirmParticleSynthesis(null, { plannedCellsToBuy: 0 });
          if (result.ok) {
            confirmModalOpen = false;
            subtab = "perks";
            lastFeedback = () => translateCopy`Synthesis complete: +${result.spGain} SP, +${formatNumber(result.quarksGain, 2)} Q`;
            lastFeedbackTone = "ok";
            hideTooltip();
            if (result.unlockedGeneratorNow) {
              window.__TES_RENDERER__?.showNarrativeModal?.("particle-generator", false);
            } else if ((engine.state.science?.synthesisCount ?? 0) === 1 && !engine.state.narrative?.firstSynthesisCompleted) {
              window.__TES_RENDERER__?.showNarrativeModal?.("first-synthesis", false);
            }
            window.__TES_RENDERER__?.render?.();
            render(true);
          } else {
            lastFeedback = () => result.errors?.length
              ? result.errors.map(translateMessage).join(" ")
              : translateMessage(result.reason) || translateCopy("Synthesis failed.");
            lastFeedbackTone = "err";
            render(true);
          }
          break;
        }
        case "buy-cell-1": {
          const res = engine.purchasePowerCells(1);
          lastFeedback = () => res.ok ? translateCopy("Purchased 1 Power Cell") : (translateMessage(res.reason) || translateCopy("Purchase failed."));
          lastFeedbackTone = res.ok ? "ok" : "err";
          window.__TES_RENDERER__?.render?.();
          render(true);
          break;
        }
        case "buy-cell-max": {
          const res = engine.purchaseMaxPowerCells();
          lastFeedback = () => res.ok ? translateCopy`Purchased ${res.bought ?? "max"} Power Cell(s)` : (translateMessage(res.reason) || translateCopy("Purchase failed."));
          lastFeedbackTone = res.ok ? "ok" : "err";
          window.__TES_RENDERER__?.render?.();
          render(true);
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
          engine.applyDevicePreset(idx);
          render(true);
          break;
        }
        case "save-profile": {
          engine.saveAutomationProfile(Number(btn.dataset.idx));
          render(true);
          break;
        }
        case "load-profile": {
          engine.loadAutomationProfile(Number(btn.dataset.idx));
          render(true);
          break;
        }
        case "add-rule": {
          const box = hostEl?.querySelector("#sci-rule-builder");
          if (!box) break;
          engine.upsertAutomationRule({
            trigger: box.querySelector('[data-rule-new="trigger"]')?.value || "soStage",
            op: box.querySelector('[data-rule-new="op"]')?.value || ">=",
            value: Number(box.querySelector('[data-rule-new="value"]')?.value ?? 1),
            action: box.querySelector('[data-rule-new="action"]')?.value || "switchPreset",
            targetValue: box.querySelector('[data-rule-new="targetValue"]')?.value ?? "0",
            scope: box.querySelector('[data-rule-new="scope"]')?.value || "so",
          });
          render(true);
          break;
        }
        case "delete-rule":
          engine.deleteAutomationRule(btn.dataset.ruleId);
          render(true);
          break;
        case "move-rule":
          engine.moveAutomationRule(btn.dataset.ruleId, Number(btn.dataset.dir));
          render(true);
          break;
      }
    });

    // Double-click allocates perks when single-click mode is OFF
    rootContainer.addEventListener("dblclick", (e) => {
      const btn = e.target.closest('.sci-node[data-node-id]');
      if (!btn || btn.disabled) return;
      if (engine.state.science?.singleClickAllocate) return; // Already handled by single click
      e.preventDefault();
      tryAllocateNode(btn.dataset.nodeId);
    });

    // Hover tooltip events on tree nodes
    rootContainer.addEventListener("pointerover", (e) => {
      const nodeEl = e.target.closest(".sci-node[data-node-id]");
      if (!nodeEl || isDragging) return;
      showNodeTooltip(nodeEl.dataset.nodeId, e.clientX, e.clientY, nodeEl);
    });
    rootContainer.addEventListener("pointermove", (e) => {
      if (!hoveredNodeId || isDragging) return;
      positionTooltip(e.clientX, e.clientY, null);
    });
    rootContainer.addEventListener("pointerout", (e) => {
      const nodeEl = e.target.closest(".sci-node[data-node-id]");
      if (!nodeEl) return;
      if (e.relatedTarget && nodeEl.contains(e.relatedTarget)) return;
      hideTooltip();
    });
    rootContainer.addEventListener("focusin", (e) => {
      const nodeEl = e.target.closest?.(".sci-node[data-node-id]");
      if (!nodeEl) return;
      showNodeTooltip(nodeEl.dataset.nodeId, NaN, NaN, nodeEl);
    });
    rootContainer.addEventListener("focusout", (e) => {
      const nodeEl = e.target.closest?.(".sci-node[data-node-id]");
      if (!nodeEl) return;
      hideTooltip();
    });

    rootContainer.addEventListener("change", (e) => {
      const el = e.target;

      if (el.dataset.sciPref) {
        const key = el.dataset.sciPref;
        engine.setSciencePreference({ [key]: el.checked });
        render(true);
        return;
      }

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
      } else if (el.dataset.sciAutoDeviceMode !== undefined) {
        if (!auto.buyModes) auto.buyModes = {};
        auto.buyModes[el.dataset.sciAutoDeviceMode] = el.value;
        engine.save();
      } else if (el.dataset.sciAutoOverride !== undefined) {
        const val = el.value.trim();
        const minMs = getAutomationIntervalSources(engine.state, engine.config).globalIntervalMs;
        if (val === "") {
          auto.cycleOverrideMs = null;
        } else {
          const parsed = Math.floor(Number(val));
          if (!Number.isFinite(parsed) || parsed <= minMs) {
            auto.cycleOverrideMs = null;
            el.value = "";
            if (Number.isFinite(parsed) && parsed < minMs) {
              lastFeedback = () => translateCopy`Minimum cycle interval is ${minMs} ms until a faster clock perk is unlocked.`;
              lastFeedbackTone = "err";
            }
          } else {
            auto.cycleOverrideMs = parsed;
            lastFeedback = null;
            lastFeedbackTone = "";
          }
        }
        engine.save();
        render(true);
      } else if (el.dataset.sciAutoSelect) {
        auto[el.dataset.sciAutoSelect] = el.value;
        engine.save();
        render(true);
      } else if (el.dataset.sciAutoOptnum) {
        const val = el.value.trim();
        auto[el.dataset.sciAutoOptnum] = val === "" ? null : Math.max(0, Math.floor(Number(val) || 0));
        engine.save();
      } else if (el.dataset.sciMlBySo !== undefined) {
        if (!auto.autoMlMaxBySo) auto.autoMlMaxBySo = {};
        auto.autoMlMaxBySo[el.dataset.sciMlBySo] = Math.max(1, Math.floor(Number(el.value) || 1));
        engine.save();
      } else if (el.dataset.sciRuleToggle) {
        const r = (auto.rules ?? []).find((x) => x.id === el.dataset.sciRuleToggle);
        if (r) {
          r.enabled = el.checked;
          engine.save();
          render(true);
        }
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
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      panStartX = panX;
      panStartY = panY;
      hideTooltip();
      vp.setPointerCapture?.(e.pointerId);
    });
    rootContainer.addEventListener("pointermove", (e) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
      panX = panStartX + dx;
      panY = panStartY + dy;
      applyCameraTransform();
    });
    rootContainer.addEventListener("pointerup", () => {
      isDragging = false;
      setTimeout(() => { dragMoved = false; }, 0);
    });
    rootContainer.addEventListener("wheel", (e) => {
      const vp = e.target.closest(".sci-graph-viewport");
      if (!vp) return;
      e.preventDefault();
      hideTooltip();
      const rect = vp.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const oldZoom = zoom;
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      zoom = Math.max(0.35, Math.min(1.65, zoom * factor));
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
    refreshLanguage: () => {
      if (engine.state.ui?.activeTab !== "science" && !confirmModalOpen) {
        hideTooltip();
        return;
      }
      const nodeId = hoveredNodeId;
      render(true);
      if (nodeId) {
        const anchor = hostEl?.querySelector(`.sci-node[data-node-id="${nodeId}"]`);
        if (anchor) showNodeTooltip(nodeId, NaN, NaN, anchor);
        else hideTooltip();
      }
    },
    updateLiveSummary,
    updateCycleBarOnly,
    enterPlanningMode: openSynthesisModal,
    cancelPlanning: closeSynthesisModal,
    isPlanning: () => confirmModalOpen,
    setSubtab: (st) => {
      subtab = st;
      hideTooltip();
      render(true);
    },
    setSelectedNode: (id) => {
      // Compatibility no-op (no side inspector); show tooltip if mounted
      const btn = hostEl?.querySelector(`.sci-node[data-node-id="${id}"]`);
      if (btn) showNodeTooltip(id, NaN, NaN, btn);
    },
    setBranchFilter: (f) => {
      branchFilter = f;
      hideTooltip();
      render(true);
    },
    fit: () => fitCamera(hostEl?.querySelector(".sci-graph-viewport")),
  };
}
