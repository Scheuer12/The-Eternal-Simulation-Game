/**
 * ui.js
 * The Eternal Simulation — Modern Sci-Fi Frontend Implementation
 * Adheres to Antigravity_TES_UI_Frontend_Prompt.md:
 * - Reduced element density, intentional empty spaces, dark sci-fi aesthetic
 * - Persistent sticky Facility Level & Currency Rail across all tabs
 * - Compact horizontal CRC and A-Feature study rows (64-74px)
 * - Two independent columns on Devices screen with section headers
 * - Slide-out drawers and contextual popovers
 */

import { formatEnergy, formatRate, formatInteger, formatNumber, formatDuration, formatStudyDuration, getEnergyEquivalenceText, big } from "./numeric.js";
import { t, getLanguage, setLanguage, SUPPORTED_LANGUAGES, applyI18nAttributes, isPtBr, translateCopy, translateMessage } from "./i18n.js";
import { selectNextNews } from "./news.js";
import { ACHIEVEMENTS } from "./achievements.js";
import { isDevicesUnlocked, isEnergyObjectiveRevealed, isMachineLearningRevealed, OPENING_STUDY_UNLOCK_COUNT, OPENING_ML_ENERGY, createInitialDiscoveryState } from "./state.js";
import {
  MECHANICS_CATEGORIES,
  getMechanicsCategoryLabel,
  getMechanicsArticleTitle,
  getTutorialArticleMeta,
  renderTutorialContentHtml,
  getDiscoveredMechanicsArticles,
  renderMechanicsArticleHtml,
  syncDiscoveredMechanics,
  mapTooltipTopicToArticleId,
} from "./mechanics-info.js";
import { getTooltipContent } from "./ui-tooltip-content.js";
import { getNarrative, getDiscoveredNarratives, recordStoryDiscovery } from "./narratives.js";
import { getHotkey, HOTKEY_ACTIONS } from "./hotkeys.js";
import { OFFLINE_ACCURACIES, normalizeOfflineAccuracy } from "./offline-settings.js";
import { createScienceController } from "./ui-science.js";
import { createChallengesController } from "./ui-challenges.js";
import { ENERGY_CHALLENGES, formatChallengeClock } from "./challenges.js";
import { SCIENCE_NODE_MAP, hasSciencePerk, computeBuildCost, computeBranchCosts } from "./science-tree.js";
import { calculateSynthesisPreview, calculateNextSpRequirement, calculatePowerCellCapacity, calculateOverflowDecayRate, calculateQuantumBonuses } from "./science-economy.js";
import { getAutomationIntervalSources } from "./automation-controller.js";
import {
  getElement,
  evaluateElement,
  getAllElements,
} from "./component-registry.js";
import {
  calculateAvailableData,
  calculateEffectiveAvailableData,
  calculateDataFromAlgorithms,
  calculateRequiredDataForNextComputerLevel,
  calculateFacilityOptimizationRequirement,
  calculateFacilityDeviceMultiplier,
  calculateProcessorDeviceMultiplier,
  calculateStudySpeedDeviceMultiplier,
  calculateTotalDeviceMultiplier,
  calculateCapacitorMultiplier,
  calculateCrcMultiplier,
  getDirectMicroMultiplierForTarget,
  calculatePlayedTimeStudyMultiplier,
  calculateTransistorStudySpeedMultiplier,
  calculateAlgorithmBaseStrengths,
  calculateAlgorithmPerformance,
  calculateComputerPerformanceMultiplier,
  calculateEnergyProduction,
  calculateBackpropagatorDetails,
  calculateBackpropagatorARedCost,
  calculateBackpropagatorMultiplier,
  calculateEffectiveStudyDuration,
  calculateEffectiveStudySpeed,
  calculateOverclockPreview,
  calculateEffectiveConversionFactor,
  calculateBulkDeviceCost,
  calculateRamAImpBonus,
  calculateRamBonusCap,
  calculateRamExtraData,
  calculateRamMaxUsefulUnits,
  calculateOverclockDuration,
  calculateOverclockBonusMultiplier,
  calculateStudyImproveMilestone,
  calculateStudyImproveMultiplier,
  calculateEnergyEraProgress,
  calculateEnergyEraPercent,
} from "./formulas.js";

export const TES_ICON_ROOT = "icons/";
export const tesIconPath = (name) =>
  name === "icon-info" ? `${TES_ICON_ROOT}icon-question.svg` : `${TES_ICON_ROOT}${name}.png`;

function buildMeasureBodyHtml(state, config, engine) {
  const resolver = engine?.statResolver || null;
  const perks = config.science?.perks ?? {};
  const compLevel = state.computerLevel ?? 1;
  const so = Math.max(0, Math.floor(state.facilityOptimizations ?? 0));
  const caps = Math.max(0, Math.floor(state.devices?.capacitors ?? 0));
  const procs = Math.max(0, Math.floor(state.devices?.processors ?? 0));
  const deviceMult = resolver
    ? resolver.resolve("devices.globalMultiplier", { state, config })
    : calculateTotalDeviceMultiplier(state, config);
  const studySpeedDeviceMult = resolver
    ? resolver.resolve("devices.studySpeedMultiplier", { state, config })
    : calculateStudySpeedDeviceMultiplier(state, config);
  const capMult = resolver
    ? resolver.resolve("algorithms.AImp.capacitorMultiplier", { state, config })
    : calculateCapacitorMultiplier(caps, config, deviceMult, state);
  const crcMult = resolver
    ? resolver.resolve("devices.crc.multiplier", { state, config })
    : calculateCrcMultiplier(state, config, deviceMult);
  const bp = calculateBackpropagatorDetails(state, config, resolver);
  const ap = calculateAlgorithmPerformance(state, config, resolver);
  const grossProd = calculateEnergyProduction(state, config, resolver);
  const decayActive = Boolean(state.science?.decayActive);
  const cellCap = calculatePowerCellCapacity(state.science?.powerCells ?? 0, config);
  const decayRate = decayActive ? calculateOverflowDecayRate(state.energy, cellCap, config) : big(0);
  const netProd = grossProd.sub(decayRate);
  const qBonuses = calculateQuantumBonuses(state.science?.quarks ?? 0, state, config);

  const hasE1 = hasSciencePerk(state, "e1");
  const hasE2 = hasSciencePerk(state, "e2");
  const hasE5 = hasSciencePerk(state, "e5");
  const hasE6 = hasSciencePerk(state, "e6");
  const hasE8 = hasSciencePerk(state, "e8");
  const hasE10 = hasSciencePerk(state, "e10");
  const hasE11 = hasSciencePerk(state, "e11");
  const hasE12 = hasSciencePerk(state, "e12");
  const hasQ1 = hasSciencePerk(state, "q1");
  const hasQ2 = hasSciencePerk(state, "q2");
  const hasQ4 = hasSciencePerk(state, "q4");
  const hasS1 = hasSciencePerk(state, "s1");
  const hasS2 = hasSciencePerk(state, "s2");
  const hasS4 = hasSciencePerk(state, "s4");
  const hasS11 = hasSciencePerk(state, "s11");
  const totalSp = Math.max(0, Math.floor(state.science?.totalSp ?? 0));
  const procMult = calculateProcessorDeviceMultiplier(procs, config);
  const e10Mult = hasE10 && totalSp > 0 ? big(perks.e10EnergyRecursionBase ?? 1.12).pow(totalSp) : big(1);
  const e11Mult = hasE11 && so > 0 ? big(perks.e11VacuumEnergyBase ?? 10).pow(so) : big(1);

  const energyRows = [
    [translateCopy("Algorithm Performance (AP)"), `${formatEnergy(ap)}/s`, `AImp: ${formatInteger(state.algorithms?.AImp?.owned ?? 0)} · AUpg: ${formatInteger(state.algorithms?.AUpg?.owned ?? 0)} · ARec: ${formatInteger(state.algorithms?.ARec?.owned ?? 0)} · ARed: ${formatInteger(state.algorithms?.ARed?.owned ?? 0)}`],
    [translateCopy`Capacitor Cascade${hasE2 ? " (Flyback)" : ""}`, `${formatNumber(capMult, 2)}x`, translateCopy`${formatInteger(caps)} owned · SO/Dev mult ${deviceMult.toFixed(2)}x${hasE2 ? (hasE8 ? " · Supercaps (e8)" : " · Flyback (e2)") : ""}${hasE6 ? " · Induction (e6)" : ""}`],
    [translateCopy("CRC Gadget"), `${crcMult.toFixed(2)}x`, (state.devices?.crcGadget?.owned ?? 0) > 0 ? translateCopy`${hasSciencePerk(state, "e3") ? "CRC Resonance (e3) · " : ""}SO/Dev mult ${deviceMult.toFixed(2)}x` : translateCopy("Not owned")],
    ["Backpropagation", `${formatNumber(bp.activeMult, 2)}x`, bp.level > 0 ? translateCopy`Lv. ${bp.level} · R_eff ${bp.effectiveR.toFixed(1)} · Cap ${formatNumber(bp.capMult, 0)}x` : translateCopy("Not built (Lv. 0)")],
  ];
  if (hasE1) energyRows.push([translateCopy("Energy Conservation (e1)"), `${(perks.e1GrossProductionMult ?? 2).toFixed(2)}x`, translateCopy("Flat gross multiplier")]);
  if (hasE5) energyRows.push([translateCopy("Amplification (e5)"), `${procMult.toFixed(2)}x`, translateCopy`Processor mult (${formatInteger(procs)} owned)`]);
  if (hasE10) energyRows.push([translateCopy("Energy Recursion (e10)"), `${formatNumber(e10Mult, 2)}x`, translateCopy`1.12^${totalSp} total SP`]);
  if (hasE11) energyRows.push([translateCopy("Vacuum Energy (e11)"), `${formatNumber(e11Mult, 2)}x`, translateCopy`10^${so} SO in run`]);
  if (hasQ2) energyRows.push([translateCopy("Quantum Superposition (q2)"), `${qBonuses.q2ProdMult.toFixed(2)}x`, translateCopy`log10(Q) = ${qBonuses.logQ.toFixed(2)}`]);
  if (hasE12) energyRows.push([translateCopy("Zero Point Energy (e12)"), `^${(perks.e12ZeroPointExponent ?? 1.15).toFixed(2)}`, grossProd.gt(1) ? translateCopy("Applied above 1 J/s") : translateCopy("Inactive (<= 1 J/s)")]);

  const baseStudyDur = hasS1
    ? (perks.s1EfficientStudyBaseDuration ?? 0.4)
    : (config.studies?.baseDurationSeconds ?? 0.5);
  const s11Mult = hasS11 ? Math.pow(perks.s11RecursiveAiBase ?? 1.15, Math.max(0, compLevel - 1)) : 1;
  const q4Mult = hasQ4 ? Math.pow(Math.max(1, Number(bp.activeMult ?? 1)), perks.q4BackpropagatorExponent ?? 0.15) : 1;
  const microOwned = (state.devices?.microprocessor?.owned ?? 0) > 0;
  const oc = state.devices?.overclocker;

  const studyTargets = ["AImp", "AUpg", "ARec", "ARed"].filter((t) => t === "AImp" || state.unlocks?.[t]);
  const studyRowsHtml = studyTargets.map((t) => {
    const tAlloc = Math.max(0, Math.floor(state.devices?.transistorAllocations?.[t] ?? 0));
    const tMult = calculateTransistorStudySpeedMultiplier(tAlloc, config, studySpeedDeviceMult, state);
    const impClaimed = state.studyImproves?.[t]?.claimed ?? 0;
    const impMult = calculateStudyImproveMultiplier(impClaimed, config);
    const effSpeed = calculateEffectiveStudySpeed(t, state, config, resolver);
    const effDur = calculateEffectiveStudyDuration(t, state, config, resolver);
    const tags = [];
    if (microOwned && (tAlloc > 0 || (oc?.active && oc.target === t))) tags.push("Micro");
    else if (hasS4 && microOwned) tags.push("s4 check");
    if (oc?.active && oc.target === t) tags.push("OC Active");
    return `
      <tr>
        <td data-label="Study" style="font-weight: 600;">${t}${tags.length ? ` <span style="font-size:10px; color:var(--tes-cyan);">(${tags.join(", ")})</span>` : ""}</td>
        <td data-label="Transistors" class="tabular">${formatInteger(tAlloc)} T (${formatNumber(tMult, 2)}x)</td>
        <td data-label="Study Improve" class="tabular">${translateCopy`Lv.${impClaimed} (${formatNumber(impMult, 2)}x)`}</td>
        <td data-label="Total Speed" class="tabular" style="color:var(--tes-teal); font-weight:600;">${formatNumber(effSpeed, 2)}x</td>
        <td data-label="Duration" class="tabular">${formatStudyDuration(effDur)}</td>
      </tr>
    `;
  }).join("");

  return `
    <div>
      <div class="tes-section-header">
        <span class="tes-section-title">${translateCopy("1. ENERGY PRODUCTION COMPOSITION")}</span>
        <div class="tes-section-line"></div>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px;">
        ${energyRows.map(([label, val, note]) => `
          <div class="tes-stat-box" style="flex-direction: column; align-items: flex-start; gap: 2px;">
            <div style="display: flex; width: 100%; justify-content: space-between; align-items: baseline; gap: 8px;">
              <span class="muted" style="font-size: 11.5px;">${label}</span>
              <strong class="tabular" style="color: var(--tes-cyan);">${val}</strong>
            </div>
            <span style="font-size: 10.5px; color: var(--tes-text-dim);">${note}</span>
          </div>
        `).join("")}
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; margin-top: 10px;">
        <div class="tes-stat-box"><span class="muted">${translateCopy("Gross Rate:")}</span><strong class="tabular" style="color: var(--tes-cyan);">${formatRate(grossProd)}</strong></div>
        ${decayActive ? `<div class="tes-stat-box"><span class="muted">${translateCopy("Overflow Decay:")}</span><strong class="tabular" style="color: var(--tes-danger);">${decayRate.gt(0) ? formatRate(decayRate.neg()) : "0 J/s"}</strong></div>` : ""}
        <div class="tes-stat-box"><span class="muted">${translateCopy("Net Rate:")}</span><strong class="tabular" style="color: ${netProd.lt(0) ? "var(--tes-danger)" : "var(--tes-teal)"};">${formatRate(netProd)}</strong></div>
      </div>
    </div>

    <div>
      <div class="tes-section-header">
        <span class="tes-section-title">${translateCopy("2. STUDY SPEED BONUSES")}</span>
        <div class="tes-section-line"></div>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 8px; margin-bottom: 10px;">
        <div class="tes-stat-box"><span class="muted">${translateCopy("Base Duration:")}</span><strong class="tabular">${baseStudyDur.toFixed(2)} s${hasS1 ? " (s1)" : ""}</strong></div>
        <div class="tes-stat-box"><span class="muted">${translateCopy("Device Speed Mult:")}</span><strong class="tabular">${studySpeedDeviceMult.toFixed(2)}x</strong></div>
        ${hasSciencePerk(state, "played-time") ? `<div class="tes-stat-box"><span class="muted">${translateCopy("Accumulated Experience")}</span><strong class="tabular">${calculatePlayedTimeStudyMultiplier(state).toFixed(2)}x</strong></div>` : ""}
        ${hasS2 ? `<div class="tes-stat-box"><span class="muted">${translateCopy("Microarch. (s2):")}</span><strong class="tabular">+20% / T</strong></div>` : ""}
        ${hasS11 ? `<div class="tes-stat-box"><span class="muted">${translateCopy("Recursive AI (s11):")}</span><strong class="tabular">${formatNumber(s11Mult, 2)}x</strong></div>` : ""}
        ${hasQ1 ? `<div class="tes-stat-box"><span class="muted">${translateCopy("Quantum Calc (q1):")}</span><strong class="tabular">${qBonuses.q1StudyMult.toFixed(2)}x</strong></div>` : ""}
        ${hasQ4 ? `<div class="tes-stat-box"><span class="muted">${translateCopy("Entanglement (q4):")}</span><strong class="tabular">${formatNumber(q4Mult, 2)}x</strong></div>` : ""}
      </div>
      <div class="tes-measure-table-wrap" tabindex="0" role="region" aria-label="${translateCopy("Study Speed Breakdown")}">
        <table class="tes-table tes-measure-table" style="font-size: 12px; width: 100%;">
          <thead>
            <tr><th>${translateCopy("Study")}</th><th>${translateCopy("Transistors")}</th><th>${translateCopy("Study Improve")}</th><th>${translateCopy("Total Speed")}</th><th>${translateCopy("Duration")}</th></tr>
          </thead>
          <tbody>${studyRowsHtml}</tbody>
        </table>
      </div>
    </div>
  `;
}

class CrcGrowthTracker {
  constructor() {
    this.history = [];
    this.lastMlCount = null;
    this.lastSoCount = null;
  }

  reset() {
    this.history = [];
  }

  update(prodRate, nowMs, mlCount = 0, soCount = 0) {
    if (this.lastMlCount !== null && (this.lastMlCount !== mlCount || this.lastSoCount !== soCount)) {
      this.reset();
    }
    this.lastMlCount = mlCount;
    this.lastSoCount = soCount;

    const rate = big(prodRate || 0);
    this.history.push({ time: nowMs, rate });

    const cutoff = nowMs - 2500;
    while (this.history.length > 2 && this.history[0].time < cutoff) {
      this.history.shift();
    }

    const targetTime = nowMs - 1000;
    let closest = null;
    let minDiff = Infinity;

    for (const entry of this.history) {
      const diff = Math.abs(entry.time - targetTime);
      if (diff < minDiff) {
        minDiff = diff;
        closest = entry;
      }
    }

    if (!closest) {
      return { text: "(+0.00%/sec)", percentage: 0, isNegative: false };
    }

    const dt = (nowMs - closest.time) / 1000;
    if (dt < 0.4) {
      return { text: "(+0.00%/sec)", percentage: 0, isNegative: false };
    }

    const pastRate = closest.rate;
    if (pastRate.eq(0)) {
      if (rate.eq(0)) {
        return { text: "(+0.00%/sec)", percentage: 0, isNegative: false };
      }
      return { text: "(---/sec)", percentage: 0, isNegative: false };
    }

    if (rate.eq(pastRate)) {
      return { text: "(+0.00%/sec)", percentage: 0, isNegative: false };
    }

    let percentNum;
    try {
      const ratio = rate.div(pastRate);
      const change = ratio.minus(1);
      percentNum = change.div(dt).mul(100).toNumber();
    } catch {
      percentNum = 0;
    }

    if (!Number.isFinite(percentNum) || Number.isNaN(percentNum)) {
      return { text: "(+0.00%/sec)", percentage: 0, isNegative: false };
    }

    if (Math.abs(percentNum) < 0.005) {
      return { text: "(+0.00%/sec)", percentage: 0, isNegative: false };
    }

    const isNegative = percentNum < 0;
    const sign = isNegative ? "" : "+";
    const formatted = `${sign}${percentNum.toFixed(2)}%/sec`;
    return { text: `(${formatted})`, percentage: percentNum, isNegative };
  }
}

export function getNextMilestoneInfo(state, config) {
  const pt = isPtBr();
  const header = t("milestone.label", null, "Next Milestone");
  const card = (label, value) => ({ header, label, value });
  const level = state.computerLevel ?? 1;
  const so = state.facilityOptimizations ?? 0;
  const count = OPENING_STUDY_UNLOCK_COUNT;
  const levelTarget = (n) => (pt ? `Alcance o nível ${n}` : `Reach Facility Level ${n}`);
  if (state.science?.unlocked) {
    if (state.science.milestone1e62Reached) return null;
    const next = config.science?.generatorEnergyThreshold ?? 1e62;
    return card(formatEnergy(next, 2, state.settings?.notation), pt ? "Novo perk na árvore de Ciência" : "New Science Tree perk");
  }
  const eraTarget = big(config.energyEraProgress?.targetStoredEnergy ?? 1e11);
  if (big(state.energy ?? 0).gte(eraTarget)) {
    return state.narrative?.energy100e9Completed
      ? card(pt ? "Realize a primeira síntese" : "Perform your first synthesis", pt ? "Uma nova era" : "A new era")
      : null;
  }
  if (!isEnergyObjectiveRevealed(state)) {
    if (isMachineLearningRevealed(state)) {
      return card(levelTarget(2), pt ? "Dispositivos e automação" : "Devices and automation");
    }
    if (!state.unlocks?.AUpg || !state.unlocks?.ARec) {
      const tier = state.unlocks?.AUpg ? "Upgrades" : "Improvements";
      return card(`${count} Algorithm ${tier}`, pt ? "Novo tipo de estudo" : "New Study tier");
    }
    const hasEnergy = big(state.stats?.highestStoredEnergy ?? 0).gte(OPENING_ML_ENERGY) || big(state.energy ?? 0).gte(OPENING_ML_ENERGY);
    const hasStudy = (state.algorithms?.ARec?.produced ?? 0) > 0 || (state.algorithms?.ARec?.owned ?? 0) > 0 || (state.stats?.studiesCompleted?.ARec ?? 0) > 0 || Boolean(state.discovery?.firstStudiesPurchased?.ARec);
    const goal = [!hasStudy && "1 Algorithm Recalculation", !hasEnergy && formatEnergy(OPENING_ML_ENERGY, 0, state.settings?.notation)].filter(Boolean);
    return goal.length ? card(goal.join(" + "), pt ? "Um novo painel" : "A new panel") : null;
  }
  if (level < 3 && so === 0) return card(levelTarget(3), pt ? "Nova forma de otimização" : "New optimization system");
  if (so < 2) {
    const required = calculateFacilityOptimizationRequirement(so, config);
    const goal = pt ? `Realize a ${so + 1}ª SO` : `Perform SO ${so + 1}`;
    const reward = (so === 0 || state.unlocks?.ARed)
      ? (pt ? "Dispositivos mais eficientes" : "More efficient Devices")
      : (pt ? "Novo tipo de estudo" : "New Study tier");
    return card(level < required ? levelTarget(required) + " · " + goal : goal, reward);
  }
  return card(pt ? "Alcance 100% de energia armazenada" : "Reach 100% Stored Energy",
    pt ? "Acesso a uma nova área" : "Access to a new area");
}

export function createRenderer(container, engine) {
  let isMounted = false;
  let activeDrawer = null;
  let scienceController = null;
  let challengesController = null;
  let activePopover = null; // { title, content, x, y }
  let currentNewsItem = null;
  let newsHistory = [];
  let newsTimer = null;
  let isNewsPaused = false;
  let batchPopoverTarget = null; // target feature id or device id for batch menu
  const crcGrowthTracker = new CrcGrowthTracker();
  let activeNarrativeMilestone = null;
  let narrativePage = 0;
  let storySelection = null;
  let achievementToastActive = false;
  let achievementCount = -1;
  let activeTutorialArticleId = null;
  let isNarrativePreview = false;
  let showingNarrativeEpilogue = false;
  let narrativeOpenedAt = 0;
  let hotkeyHintTimer = null;
  let mechanicsArticleId = "energy";
  let mechanicsSearchQuery = "";
  let mechanicsSidebarOpenMobile = false;
  const activeHighlightTimers = new Map();
  const studyImprovePulsedKeys = new Set();
  const studyImprovePulseTimers = new Map();
  const productionPopTimers = new WeakMap();
  let firstStudyLevelTip = null;
  let firstStudyLevelTipTimer = null;
  let lastEnergyBarRevealed = null;
  let lastMlEligibleLevel = null;
  const mlEligibilityPulsedLevels = new Set();
  let mlPulseTimer = null;
  let energyPulseTimer = null;
  let isMlOffscreenListenerBound = false;
  let mlOffscreenRafPending = false;

  const STUDY_HINT_META = {
    AImp: { key: "A", plural: "Algorithm Improvements" },
    AUpg: { key: "U", plural: "Algorithm Upgrades" },
    ARec: { key: "R", plural: "Algorithm Recalculations" },
    ARed: { key: "G", plural: "Algorithm Redesigns" },
  };
  const studyInfoTopics = new Set(["aimp", "aupg", "arec", "ared"]);

  function getOpeningGuidance(state, requiredData, currentData = 0) {
    if (!state.narrative?.introCompleted) {
      return t("voice.silent", null, "The mysterious voice remains silent...");
    }
    const { unlocks, discovery, algorithms, stats, narrative } = state;
    const count = OPENING_STUDY_UNLOCK_COUNT;
    const energyTargetStr = formatEnergy(OPENING_ML_ENERGY, 0, state.settings?.notation);
    const hasAUpgCompleted = (algorithms?.AUpg?.produced ?? 0) > 0 || (algorithms?.AUpg?.owned ?? 0) > 0 || (stats?.studiesCompleted?.AUpg ?? 0) > 0 || Boolean(discovery?.firstStudiesPurchased?.AUpg);
    const hasARecCompleted = (algorithms?.ARec?.produced ?? 0) > 0 || (algorithms?.ARec?.owned ?? 0) > 0 || (stats?.studiesCompleted?.ARec ?? 0) > 0 || Boolean(discovery?.firstStudiesPurchased?.ARec);

    if (!isEnergyObjectiveRevealed(state)) {
      if (isMachineLearningRevealed(state)) {
        if (currentData >= requiredData) {
          return t("voice.mlReady", null, "Machine Learning is ready.");
        }
        return t("voice.ml", { data: formatInteger(requiredData) }, "Accumulate {data} Data and perform Machine Learning.");
      }
      if (unlocks.ARec) {
        if (!hasARecCompleted) {
          return t("voice.arecOnly", null, "Perform an Algorithm Recalculation.");
        }
        return t("voice.energyOnly", { energy: energyTargetStr }, "Reach {energy} Stored Energy.");
      }
      if (unlocks.AUpg) {
        if (!hasAUpgCompleted) {
          return t("voice.aupgOnly", null, "Perform an Algorithm Upgrade.");
        }
        return t("voice.accumulateAupg", { count }, "Accumulate {count} Algorithm Upgrades.");
      }
      if (discovery.firstImprovementCompleted) {
        return t("voice.accumulateAimp", { count }, "Accumulate {count} Algorithm Improvements.");
      }
      return t("voice.first", null, "Improve the algorithm.");
    }

    if (isDevicesUnlocked(state) && !discovery.devicesVisited) {
      return t("voice.devices", null, "Take a look at your Devices.");
    }
    if (narrative?.ml3NarrativeCompleted && (state.facilityOptimizations ?? 0) === 0 && (stats?.totalFacilityOptimizations ?? 0) === 0) {
      return t("voice.firstSo", null, "Perform your first Setup Optimization.");
    }
    return t("voice.silent", null, "The mysterious voice remains silent...");
  }

  function dismissHotkeyHint() {
    if (hotkeyHintTimer) {
      clearTimeout(hotkeyHintTimer);
      hotkeyHintTimer = null;
    }
    const hintEl = container.querySelector("#tes-hotkey-hint");
    if (hintEl) {
      hintEl.classList.remove("tes-hotkey-hint-toast--visible");
      hintEl.style.display = "none";

    }
  }

  function showHotkeyHint(target = "AImp") {
    const meta = STUDY_HINT_META[target] || STUDY_HINT_META.AImp;
    const hintEl = container.querySelector("#tes-hotkey-hint");
    if (!hintEl) return;
    const isMobile = (typeof window !== "undefined" && (window.innerWidth || 1280) <= 860);
    const plural = t(`hint.plural.${target}`, null, meta.plural);
    const key = getHotkey(engine.state, meta.key);
    const keyHtml = `<kbd class="tes-hotkey-hint">${key}</kbd>`;
    const msgHtml = isMobile
      ? t("hint.mobile", { key: keyHtml, plural }, `Hint: Press and hold ${keyHtml} on the bottom bar to continuously perform ${meta.plural}.`)
      : t("hint.desktop", { key: keyHtml, plural }, `Hint: You can also hold ${keyHtml} to continuously perform ${meta.plural}.`);
    const msgEl = hintEl.querySelector('[data-field="hotkey-hint-text"]');
    if (msgEl) msgEl.innerHTML = msgHtml;

    hintEl.style.display = "flex";
    hintEl.classList.add("tes-hotkey-hint-toast--visible");
    hintEl.classList.toggle("tes-hotkey-hint-toast--mobile-top", isMobile);
    hintEl.classList.toggle("tes-hotkey-hint-toast--anchored", !isMobile);

    // Clear previous positioning before measuring
    hintEl.style.top = "";
    hintEl.style.left = "";
    hintEl.style.right = "";
    hintEl.style.bottom = "";

    if (!isMobile && typeof window !== "undefined") {
      const slug = String(target || "AImp").toLowerCase();
      const anchorEl =
        container.querySelector(`[data-field="${slug}-study-btn"]`) ||
        container.querySelector(`#study-row-${slug}`);
      if (anchorEl && typeof anchorEl.getBoundingClientRect === "function") {
        const rect = anchorEl.getBoundingClientRect();
        const hintRect = hintEl.getBoundingClientRect();
        const hintW = hintRect.width || 320;
        const hintH = hintRect.height || 44;
        const margin = 10;
        let top = rect.top - hintH - 10;
        if (top < margin) {
          top = Math.min(window.innerHeight - hintH - margin, rect.bottom + 10);
        }
        const left = Math.max(margin, Math.min(window.innerWidth - hintW - margin, rect.right - hintW));
        hintEl.style.top = `${Math.round(top)}px`;
        hintEl.style.left = `${Math.round(left)}px`;
        hintEl.style.right = "auto";
        hintEl.style.bottom = "auto";
      }
    }

    if (hotkeyHintTimer) clearTimeout(hotkeyHintTimer);
    hotkeyHintTimer = setTimeout(() => {
      dismissHotkeyHint();
    }, 8000);
    engine._emitMilestone?.("hotkey_hint_shown", { target, key, device: isMobile ? "mobile" : "desktop" });
  }

  function flushPendingHotkeyHint() {
    if (!engine.pendingHotkeyHintTarget) return;
    if (activeNarrativeMilestone || activeTutorialArticleId || activeDrawer || storySelection ||
        scienceController?.isPlanning() || challengesController?.hasOpenModal() ||
        globalThis.__TES_TELEMETRY__?.isModalOpen?.() || document.querySelector("dialog[open]")) {
      return;
    }
    const target = engine.pendingHotkeyHintTarget;
    engine.pendingHotkeyHintTarget = null;
    showHotkeyHint(target);
  }

  function recordManualStudyClick() {
    // Hotkey hint now counts successfully completed manual Studies in GameEngine._executeSingleStudyCompletion.
    flushPendingHotkeyHint();
  }

  function triggerDiscoveryHighlight(el, badgeText = "NEW", duration = 2600) {
    if (!el || !el.classList) return;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const prev = activeHighlightTimers.get(el);
    if (prev) clearTimeout(prev);
    el.classList.remove("tes-discovery-highlight", "tes-discovery-highlight--reduced");
    if (!reduced && el.offsetWidth !== undefined) void el.offsetWidth;
    if (duration !== 2600) el.style.setProperty("--tes-discovery-duration", `${duration}ms`);
    el.classList.add(reduced ? "tes-discovery-highlight--reduced" : "tes-discovery-highlight");

    let badge = null;
    if (badgeText && typeof document !== "undefined") {
      const existing = el.querySelector?.(":scope > .tes-discovery-badge");
      if (existing) existing.remove();
      badge = document.createElement("span");
      badge.className = "tes-discovery-badge";
      badge.textContent = badgeText;
      el.appendChild(badge);
    }

    const timer = setTimeout(() => {
      el.classList.remove("tes-discovery-highlight", "tes-discovery-highlight--reduced");
      if (duration !== 2600) el.style.removeProperty("--tes-discovery-duration");
      if (badge && badge.parentNode === el) badge.remove();
      activeHighlightTimers.delete(el);
    }, duration);
    activeHighlightTimers.set(el, timer);
  }

  function isMlCardInViewport() {
    if (!dom?.mlCard || typeof window === "undefined") return false;
    const rect = dom.mlCard.getBoundingClientRect?.();
    if (!rect || (rect.width === 0 && rect.height === 0)) return false;
    const vh = window.innerHeight || 768;
    return rect.top < vh - 40 && rect.bottom > 40;
  }

  function updateMlOffscreenIndicators(state) {
    if (!dom || !state) return;
    const config = engine.config;
    const compLevel = state.computerLevel ?? 1;
    const currentData = calculateEffectiveAvailableData(state, config);
    const reqData = calculateRequiredDataForNextComputerLevel(compLevel, config, state);
    const canML = isMachineLearningRevealed(state) && currentData >= reqData;
    const activeTab = state.ui?.activeTab || "energy";
    const hideForModal = Boolean(activeNarrativeMilestone || isPendingFirstMlNarrative(state));
    const showOffscreen = canML && !hideForModal && (activeTab !== "energy" || !isMlCardInViewport());
    const wantDesk = showOffscreen ? "inline-flex" : "none";
    const wantMob = showOffscreen ? "inline-flex" : "none";
    if (dom.railMlReadyBtn && dom.railMlReadyBtn.style.display !== wantDesk) {
      dom.railMlReadyBtn.style.display = wantDesk;
    }
    if (dom.mobileMlReadyToast && dom.mobileMlReadyToast.style.display !== wantMob) {
      dom.mobileMlReadyToast.style.display = wantMob;
    }
  }

  function ensureMlOffscreenListeners() {
    if (isMlOffscreenListenerBound || typeof window === "undefined") return;
    isMlOffscreenListenerBound = true;
    const scheduleCheck = () => {
      if (mlOffscreenRafPending) return;
      mlOffscreenRafPending = true;
      window.requestAnimationFrame(() => {
        mlOffscreenRafPending = false;
        updateMlOffscreenIndicators(engine.state);
      });
    };
    window.addEventListener("scroll", scheduleCheck, { passive: true });
    window.addEventListener("resize", scheduleCheck, { passive: true });
  }

  function isPendingFirstMlNarrative(state) {
    return Boolean(
      state?.narrative &&
      !state.narrative.firstMlCompleted &&
      (state.computerLevel ?? 1) >= 2 &&
      (state.stats?.totalMachineLearnings ?? 0) >= 1
    );
  }

  function checkDiscoveryHighlights(state, config) {
    if (!state) return;
    // Wait until narrative modal (especially first-ML SYSTEM UPDATE) is dismissed so highlights are actually seen
    if (activeNarrativeMilestone || activeTutorialArticleId || isPendingFirstMlNarrative(state) || ((state.computerLevel ?? 1) >= 3 && !state.narrative?.ml3NarrativeCompleted)) return;
    if (!state.discovery) state.discovery = createInitialDiscoveryState();
    const d = state.discovery;
    const convCost = calculateEffectiveConversionFactor(state, config);
    const aImpOwned = state.algorithms?.AImp?.owned ?? 0;
    const aUpgOwned = state.algorithms?.AUpg?.owned ?? 0;
    const aRecOwned = state.algorithms?.ARec?.owned ?? 0;
    const compLvl = state.computerLevel ?? 1;
    const activeTab = state.ui?.activeTab || "energy";
    const devicesUnlocked = isDevicesUnlocked(state);
    const aUpgUnlocked = Boolean(state.unlocks?.AUpg || compLvl >= 2 || (state.facilityOptimizations ?? 0) >= 1);
    const aRecUnlocked = Boolean(state.unlocks?.ARec || compLvl >= 2 || (state.facilityOptimizations ?? 0) >= 1);
    const aRedUnlocked = Boolean(state.unlocks?.ARed || (state.facilityOptimizations ?? 0) >= 2);
    const soVisible = compLvl >= 3 || (state.facilityOptimizations ?? 0) > 0;
    if (activeTab === "energy" && !activeTutorialArticleId && !activeDrawer) {
      for (const [tier, badge] of [["AImp", dom?.aimpAutoBadge], ["AUpg", dom?.aupgAutoBadge], ["ARec", dom?.arecAutoBadge], ["ARed", dom?.aredAutoBadge]]) {
        if (d.autoCalculatorHighlights?.[tier] === 1 && (state.devices?.chips?.allocations?.[tier] ?? 0) > 0 && badge) {
          d.autoCalculatorHighlights[tier] = 2;
          triggerDiscoveryHighlight(badge, "");
          engine.save?.();
        }
      }
    }

    // Prevent overlapping storm of highlights by triggering at most one new highlight per frame when visible
    let triggeredThisFrame = false;
    const tryFire = (flagKey, condition, el, badgeText) => {
      if (d[flagKey] || !condition || triggeredThisFrame || !el) return;
      triggerDiscoveryHighlight(el, t(badgeText === "NEW" ? "common.new" : "common.available", null, badgeText));
      d[flagKey] = true;
      triggeredThisFrame = true;
    };

    const upgWasHighlighted = d.aUpgUnlocked;
    const recWasHighlighted = d.aRecUnlocked;
    const aUpgReadyToHighlight = aUpgUnlocked && (state.challenges?.active || state.narrative?.aUpgDiscoveryCompleted);
    const aRecReadyToHighlight = aRecUnlocked;
    tryFire("aUpgUnlocked", aUpgReadyToHighlight, activeTab === "energy" ? dom?.aupgRow : null, "NEW");
    tryFire("aRecUnlocked", aRecReadyToHighlight, activeTab === "energy" ? dom?.arecRow : null, "NEW");
    if (!upgWasHighlighted && d.aUpgUnlocked && aImpOwned >= convCost) d.aUpgAfforded = true;
    if (!recWasHighlighted && d.aRecUnlocked && aUpgOwned >= convCost) d.aRecAfforded = true;
    tryFire("aUpgAfforded", aUpgReadyToHighlight && aImpOwned >= convCost, activeTab === "energy" ? container.querySelector("#study-row-aupg") : null, "AVAILABLE");
    tryFire("aRecAfforded", aRecReadyToHighlight && aUpgOwned >= convCost, activeTab === "energy" ? dom?.arecRow : null, "AVAILABLE");
    tryFire("soVisible", soVisible, activeTab === "energy" ? dom?.foCard : null, "NEW");
    tryFire("aRedUnlocked", aRedUnlocked, activeTab === "energy" ? dom?.aredRow : null, "NEW");
    tryFire("aRedAfforded", aRedUnlocked && aRecOwned >= convCost, activeTab === "energy" ? dom?.aredRow : null, "AVAILABLE");
  }

  function showPendingBackpropagationHighlight(state) {
    if (!state.narrative.backpropagationHighlightPending || activeNarrativeMilestone ||
        storySelection || activeTutorialArticleId || activeDrawer ||
        (state.ui?.activeTab ?? "energy") !== "energy") return;
    const row = dom.bpStudyRow;
    if (!row?.getClientRects().length) return;

    const bounds = row.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      row.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    }
    triggerDiscoveryHighlight(row, t("common.new", null, "NEW"), 5000);
    state.narrative.backpropagationHighlightPending = false;
    engine.save();
  }

  // Fallback news items if __TES_NEWS__ is missing or empty
  const defaultNews = [
    {
      id: "fallback_clock",
      text: "The lab bought a second clock. We now have two different times and a meeting about it.",
      category: "EASTER EGG",
      rarity: 1,
      weight: 100,
    },
    {
      id: "fallback_rainbow",
      text: "A rainbow is a full circle. From the ground, the horizon usually hides the bottom half.",
      category: "PHYSICS",
      rarity: 1,
      weight: 100,
    },
    {
      id: "fallback_sunlight",
      text: "Sunlight takes about eight minutes to reach Earth. Moonlight makes the last leg in just 1.3 seconds.",
      category: "ASTROPHYSICS",
      rarity: 1,
      weight: 100,
    },
  ];

  function getNewsList() {
    if (
      globalThis.__TES_NEWS__ &&
      Array.isArray(globalThis.__TES_NEWS__) &&
      globalThis.__TES_NEWS__.length > 0
    ) {
      return globalThis.__TES_NEWS__.map((item, idx) =>
        typeof item === "string"
          ? { id: `news_${idx}`, text: item, weight: 1 }
          : {
              ...item,
              id: item.id ?? `news_${idx}`,
              weight: Number.isFinite(Number(item.weight)) && Number(item.weight) > 0 ? Number(item.weight) : 1,
            },
      );
    }
    return defaultNews;
  }

  function advanceWeightedNews() {
    const list = getNewsList();
    if (currentNewsItem) {
      newsHistory.push(currentNewsItem);
      if (newsHistory.length > 30) newsHistory.shift();
    }
    currentNewsItem = selectNextNews(list, currentNewsItem?.id ?? null);
    updateNewsDisplay();
  }

  function startNewsCarousel() {
    if (newsTimer) {
      clearInterval(newsTimer);
      newsTimer = null;
    }
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (!currentNewsItem) {
      currentNewsItem = selectNextNews(getNewsList(), null);
    }
    updateNewsDisplay();
    if (reduced) {
      newsTimer = setInterval(() => {
        if (!isNewsPaused) {
          advanceWeightedNews();
        }
      }, 20000);
    }
  }

  const setText = (field, val) => {
    const el = container.querySelector(`[data-field="${field}"]`);
    if (el && el.textContent !== String(val)) el.textContent = String(val);
  };

  function updateNewsDisplay() {
    const el = container.querySelector('[data-field="news-content"]');
    const track = container.querySelector(".tes-news-track");
    if (!el) return;
    if (!currentNewsItem) {
      currentNewsItem = selectNextNews(getNewsList(), null);
    }
    el.textContent = currentNewsItem?.text ?? "";

    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced || !track) {
      el.classList.remove("tes-news-content--marquee");
      el.style.removeProperty("--tes-marquee-from");
      el.style.removeProperty("--tes-marquee-to");
      el.style.removeProperty("animation-duration");
      return;
    }

    // Restart marquee from right edge to completely past left edge over ~15s on any screen width
    el.classList.remove("tes-news-content--marquee");
    void el.offsetWidth;
    const trackWidth = track.clientWidth || (typeof window !== "undefined" ? window.innerWidth : 1000);
    const textWidth = el.scrollWidth || 400;
    el.style.setProperty("--tes-marquee-from", `${trackWidth}px`);
    el.style.setProperty("--tes-marquee-to", `${-textWidth - 24}px`);
    el.style.animationDuration = "20s";
    el.classList.add("tes-news-content--marquee");
  }

  function isNarrativeModalOpen() {
    return Boolean(activeNarrativeMilestone);
  }

  function showNarrativeModal(milestone, isPreview = false) {
    if (!getNarrative(milestone) || storySelection || (activeNarrativeMilestone && !isPreview)) return;
    activeNarrativeMilestone = milestone;
    narrativePage = 0;
    isNarrativePreview = isPreview;
    showingNarrativeEpilogue = false;
    narrativeOpenedAt = Date.now();
    // Clear held hotkeys & pointer holds so holding A/U/R/G/T/M or a Study button stops immediately and never dismisses modal
    if (!isPreview) {
      render.stopStudyPointerHolds?.();
      engine.clearAllHotkeys?.();
      if (milestone === "arec-discovery" && engine.state?.narrative && engine.state.narrative.aRecVariant == null) {
        const alreadyEnough = big(engine.state.energy ?? 0).gte(OPENING_ML_ENERGY) ||
          big(engine.state.stats?.highestStoredEnergy ?? 0).gte(OPENING_ML_ENERGY);
        engine.state.narrative.aRecVariant = alreadyEnough ? "energy-already-reached" : "default";
        engine.save?.();
      }
      if (milestone === "backpropagation") {
        engine.state.narrative.backpropagationPending = false;
        engine.save();
      }
    }

    // Narrative modals always have priority over instructional tutorial modals
    if (activeTutorialArticleId) {
      closeTutorialModal();
    }
    if (milestone === "ml2-automation" && !isPreview) {
      engine._emitMilestone?.("ml2_narrative_shown", { level: engine.state?.computerLevel ?? 2 });
    }
    renderNarrativeModal(milestone);
    dom.narrativeModal.scrollTop = 0;
  }

  function renderNarrativeModal(milestone) {
    const overlay = dom?.narrativeOverlay || container.querySelector("#narrative-overlay");
    const titleEl = dom?.narrativeTitle || container.querySelector("#narrative-title");
    const bodyEl = dom?.narrativeBody || container.querySelector("#narrative-body");
    const actionsEl = dom?.narrativeActions || container.querySelector("#narrative-actions");
    if (!overlay || !titleEl || !bodyEl || !actionsEl) return;

    const entry = getNarrative(milestone);
    const canContinue = narrativePage < entry.pages.length - 1;
    titleEl.textContent = entry.title();
    bodyEl.innerHTML = entry.pages[narrativePage](engine.state);
    if (milestone === "energy100e9") {
      actionsEl.innerHTML = `
          <button class="btn-primary tes-pulse-btn" data-action="open-synthesis-from-modal">${translateCopy("Activate Synthesizer")}</button>
          <button class="btn-secondary" data-action="close-narrative" data-milestone="energy100e9">${translateCopy("Later")}</button>
        `;
    } else {
      const label = canContinue ? t("common.continue", null, "Continue")
        : entry.closeLabel?.() ?? t("common.continue", null, "Continue");
      const action = canContinue ? "advance-narrative" : "close-narrative";
      const target = showingNarrativeEpilogue ? "energy100e9" : milestone;
      actionsEl.innerHTML = `<button class="btn-primary${entry.pulseButton ? " tes-pulse-btn" : ""}" data-action="${action}" data-milestone="${target}">${label}</button>`;
    }

    overlay.classList.add("tes-narrative-overlay--active");
    overlay.setAttribute("aria-hidden", "false");
    const primaryBtn = actionsEl.querySelector("button");
    if (primaryBtn) primaryBtn.focus({ preventScroll: entry.pages.length > 1 });
  }

  function advanceNarrativePage() {
    const entry = getNarrative(activeNarrativeMilestone);
    if (!entry || narrativePage >= entry.pages.length - 1) return;
    narrativePage += 1;
    narrativeOpenedAt = Date.now();
    renderNarrativeModal(activeNarrativeMilestone);
    dom.narrativeModal.scrollTop = 0;
  }

  function transitionNarrativeComingSoon() {
    if (!isNarrativePreview && engine.state.narrative) {
      engine.state.narrative.energy100e9Completed = true;
      engine.state.narrative.synthTeaserUnlocked = true;
    }
    showingNarrativeEpilogue = true;
    renderNarrativeModal("coming-soon");
  }

  function closeNarrativeModal(milestone) {
    const targetMilestone = milestone || activeNarrativeMilestone;
    if (narrativePage < (getNarrative(activeNarrativeMilestone)?.pages.length ?? 1) - 1) return;
    const overlay = dom?.narrativeOverlay || container.querySelector("#narrative-overlay");
    if (overlay) {
      overlay.classList.remove("tes-narrative-overlay--active");
      overlay.setAttribute("aria-hidden", "true");
    }

    if (!isNarrativePreview && engine.state.narrative) {
      const completedFlag = getNarrative(targetMilestone)?.completedFlag;
      if (completedFlag) engine.state.narrative[completedFlag] = true;
      if (targetMilestone === "energy100e9" || targetMilestone === "coming-soon") {
        engine.state.narrative.energy100e9Completed = true;
        engine.state.narrative.synthTeaserUnlocked = true;
      }
      const completedStory = recordStoryDiscovery(
        engine.state,
        showingNarrativeEpilogue ? "coming-soon" : activeNarrativeMilestone,
      );
      if (targetMilestone === "backpropagation") engine.state.narrative.backpropagationHighlightPending = true;
      if (completedStory || targetMilestone === "backpropagation") {
        engine.save();
      }
    }

    const wasPreview = isNarrativePreview;
    const finishedMilestone = targetMilestone;
    activeNarrativeMilestone = null;
    narrativePage = 0;
    isNarrativePreview = false;

    if (!wasPreview) {
      const disc = ensureTutorialMaps(engine.state);
      let discChanged = false;
      if (finishedMilestone === "first-ml") {
        disc.energyPulsePending = true;
        discChanged = true;
      }
      if (finishedMilestone === "intro" && !disc.tutorialsUnlocked.gettingStarted) {
        disc.tutorialsUnlocked.gettingStarted = true;
        disc.tutorialsAutoOpened.gettingStarted = true;
        discChanged = true;
      } else if (finishedMilestone === "first-ml" && !disc.tutorialsUnlocked.energyOrData) {
        disc.tutorialsUnlocked.energyOrData = true;
        disc.tutorialsAutoOpened.energyOrData = true;
        discChanged = true;
      } else if (finishedMilestone === "first-devices" && !disc.tutorialsUnlocked.infrastructure) {
        disc.tutorialsUnlocked.infrastructure = true;
        disc.tutorialsAutoOpened.infrastructure = true;
        discChanged = true;
      } else if (finishedMilestone === "first-transistor-board" && !disc.tutorialsUnlocked.transistors) {
        disc.tutorialsUnlocked.transistors = true;
        disc.tutorialsAutoOpened.transistors = true;
        discChanged = true;
      } else if (finishedMilestone === "ml3-reveal") {
        disc.tutorialsUnlocked.beyondMl = true;
        disc.tutorialsAutoOpened.beyondMl = true;
        discChanged = true;
        triggerDiscoveryHighlight(dom?.foCard, t("common.new", null, "NEW"));
      } else if (finishedMilestone === "ml-online") {
        if (dom?.mlCard) {
          const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
          dom.mlCard.scrollIntoView?.({ behavior: reduced ? "auto" : "smooth", block: "center" });
          triggerDiscoveryHighlight(dom.mlCard, t("common.new", null, "NEW"));
        }
      }
      if (discChanged) {
        syncDiscoveredMechanics(engine.state, engine.config);
        engine.save?.();
      }
    }
  }

  function checkNarrativeTriggers(state) {
    if (activeNarrativeMilestone || storySelection || activeTutorialArticleId || activeDrawer ||
        scienceController?.isPlanning() || challengesController?.hasOpenModal() ||
        globalThis.__TES_TELEMETRY__?.isModalOpen?.()) return;
    if (!state.narrative) return;

    if (!state.narrative.introCompleted) {
      showNarrativeModal("intro");
      return;
    }
    if (state.discovery?.firstImprovementCompleted && !state.narrative.firstAImpCompleted) {
      showNarrativeModal("first-aimp");
      return;
    }
    if (state.unlocks?.AUpg && !state.narrative.aUpgDiscoveryCompleted && !state.challenges?.active) {
      showNarrativeModal("aupg-discovery");
      return;
    }
    // Silent ARec discovery: persist completion and unlock Story entry without opening a modal.
    if (state.unlocks?.ARec && !state.narrative.aRecDiscoveryCompleted && !state.challenges?.active) {
      if (state.narrative.aRecVariant == null) {
        const alreadyEnough = big(state.energy ?? 0).gte(OPENING_ML_ENERGY) ||
          big(state.stats?.highestStoredEnergy ?? 0).gte(OPENING_ML_ENERGY);
        state.narrative.aRecVariant = alreadyEnough ? "energy-already-reached" : "default";
      }
      state.narrative.aRecDiscoveryCompleted = true;
      recordStoryDiscovery(state, "arec-discovery");
      engine.save?.();
    }
    if (
      isMachineLearningRevealed(state) &&
      !state.narrative.mlOnlineCompleted &&
      !isEnergyObjectiveRevealed(state) &&
      !state.challenges?.active
    ) {
      showNarrativeModal("ml-online");
      return;
    }
    if (isPendingFirstMlNarrative(state) && isEnergyObjectiveRevealed(state)) {
      showNarrativeModal("first-ml");
      return;
    }
    if (
      isDevicesUnlocked(state) &&
      state.discovery?.devicesVisited &&
      !state.narrative.firstDevicesCompleted
    ) {
      showNarrativeModal("first-devices");
      return;
    }
    if (
      state.devices?.transistorBoard?.owned &&
      state.discovery?.firstTransistorBoardGranted &&
      !state.narrative.firstTransistorBoardCompleted
    ) {
      showNarrativeModal("first-transistor-board");
      return;
    }
    if (
      !state.narrative.ml2AutomationCompleted &&
      state.discovery?.arecAutoPurchased &&
      !state.devices?.chips?.freePersistent?.ARec
    ) {
      showNarrativeModal("ml2-automation");
      return;
    }
    if ((state.computerLevel ?? 1) >= 3 && !state.narrative.ml3NarrativeCompleted) {
      showNarrativeModal("ml3-reveal");
      return;
    }
    if ((state.facilityOptimizations ?? 0) === 1 && !state.narrative.so1Completed) {
      showNarrativeModal("so1");
      return;
    }
    if ((state.facilityOptimizations ?? 0) >= 2 && !state.narrative.so2Completed) {
      showNarrativeModal("so2");
      return;
    }
    if (state.narrative.backpropagationPending && !activeTutorialArticleId && !activeDrawer &&
        !scienceController?.isPlanning() && !challengesController?.hasOpenModal() &&
        !globalThis.__TES_TELEMETRY__?.isModalOpen?.()) {
      showNarrativeModal("backpropagation");
      return;
    }
    if (state.science?.records?.iAmSpeedUnlocked && !state.narrative.iAmSpeedNotified) {
      showNarrativeModal("i-am-speed");
      return;
    }
    if ((state.science?.synthesisCount ?? 0) >= 1 && !state.narrative.firstSynthesisCompleted) {
      showNarrativeModal("first-synthesis");
      return;
    }
    if ((state.science?.totalSp ?? 0) >= (engine.config.science?.quantumRevealSp ?? 5) && !state.narrative.quantumRevealCompleted) {
      showNarrativeModal("quantum-reveal");
      return;
    }
    if (big(state.energy ?? 0).gte(100e9) && !state.narrative.energy100e9Completed) {
      showNarrativeModal("energy100e9");
      return;
    }
  }

  function renderStory() {
    const state = engine.state;
    const history = state.narrative.storyHistory;
    const selectedId = storySelection.id;
    if (!history.includes(selectedId)) {
      storySelection.id = history.at(-1) ?? null;
      storySelection.page = 0;
    }
    storySelection.historyKey = history.join(",");
    const entry = getNarrative(storySelection.id);
    const page = storySelection.page;
    setElHtml(dom.storyEntries, getDiscoveredNarratives(state).map((scene) => `
      <button type="button" class="btn-secondary tes-story-entry" data-action="select-story"
        data-story-id="${scene.id}" aria-current="${scene === entry}">${scene.title()}</button>
    `).join(""));
    dom.storyTitle.hidden = !entry;
    setElText(dom.storyTitle, entry?.title() ?? "");
    setElHtml(dom.storyBody, entry?.pages[page](state) ?? "");
    dom.storyPagination.hidden = (entry?.pages.length ?? 0) < 2;
    dom.storyPagination.querySelector('[data-action="story-previous"]').disabled = page === 0;
    dom.storyPagination.querySelector('[data-action="story-next"]').disabled = page >= (entry?.pages.length ?? 1) - 1;
  }

  function openStory() {
    if (storySelection || activeNarrativeMilestone || activeTutorialArticleId || activeDrawer ||
        scienceController?.isPlanning() || challengesController?.hasOpenModal() ||
        globalThis.__TES_TELEMETRY__?.isModalOpen?.()) return;
    render.stopStudyPointerHolds?.();
    engine.clearAllHotkeys?.();

    storySelection = { id: engine.state.narrative.storyHistory.at(-1) ?? null, page: 0 };
    renderStory();
    dom.storyOverlay.classList.add("tes-narrative-overlay--active");
    dom.storyOverlay.setAttribute("aria-hidden", "false");
    dom.storyReader.scrollTop = 0;
    dom.storyOverlay.querySelector('.tes-story-header button').focus({ preventScroll: true });
  }

  function closeStory() {
    if (!storySelection) return;
    storySelection = null;
    dom.storyOverlay.classList.remove("tes-narrative-overlay--active");
    dom.storyOverlay.setAttribute("aria-hidden", "true");
    dom.storyButton.focus({ preventScroll: true });
  }

  function selectStory(id) {
    if (!storySelection || !engine.state.narrative.storyHistory.includes(id)) return;
    storySelection.id = id;
    storySelection.page = 0;
    renderStory();
    dom.storyReader.scrollTop = 0;
    dom.storyEntries.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
  }

  function changeStoryPage(direction) {
    if (!storySelection) return;
    const entry = getNarrative(storySelection.id);
    const page = storySelection.page + direction;
    if (!entry || page < 0 || page >= entry.pages.length) return;
    storySelection.page = page;
    renderStory();
    dom.storyReader.scrollTop = 0;
    if (document.activeElement?.disabled) dom.storyReader.focus({ preventScroll: true });
  }

  function handleStoryKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeStory();
    } else if (event.key === "Tab") {
      const focusable = Array.from(dom.storyOverlay.querySelectorAll('button:not(:disabled), [tabindex="0"]'))
        .filter((el) => el.getClientRects().length);
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!focusable.includes(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  }

  function ensureTutorialMaps(state) {
    if (!state.discovery) state.discovery = createInitialDiscoveryState();
    if (!state.discovery.tutorialsUnlocked) {
      state.discovery.tutorialsUnlocked = { beyondMl: false, gettingStarted: false, energyOrData: false, infrastructure: false, transistors: false };
    }
    if (!state.discovery.tutorialsViewed) {
      state.discovery.tutorialsViewed = { beyondMl: false, gettingStarted: false, energyOrData: false, infrastructure: false, transistors: false };
    }
    if (!state.discovery.tutorialsAutoOpened) {
      state.discovery.tutorialsAutoOpened = { beyondMl: false, gettingStarted: false, energyOrData: false, infrastructure: false, transistors: false };
    }
    return state.discovery;
  }

  function showTutorialModal(articleId) {
    const meta = getTutorialArticleMeta(articleId);
    if (!meta) return false;
    // Never overlap narrative modals; narrative always has priority
    if (activeNarrativeMilestone || storySelection || isPendingFirstMlNarrative(engine.state)) return false;
    render.stopStudyPointerHolds?.();
    engine.clearAllHotkeys?.();
    const overlay = dom?.tutorialOverlay || container.querySelector("#tutorial-modal-overlay");
    const titleEl = dom?.tutorialTitle || container.querySelector("#tutorial-modal-title");
    const pillEl = dom?.tutorialPill || container.querySelector("#tutorial-modal-pill");
    const bodyEl = dom?.tutorialBody || container.querySelector("#tutorial-modal-body");
    const checkboxEl = dom?.tutorialCheckbox || container.querySelector("#tutorial-modal-checkbox");
    const checkLabelEl = dom?.tutorialCheckboxLabel || container.querySelector("#tutorial-modal-checkbox-label");
    const gotItEl = dom?.tutorialGotIt || container.querySelector("#tutorial-modal-got-it");
    if (!overlay || !titleEl || !bodyEl) return false;

    const disc = ensureTutorialMaps(engine.state);
    if (meta.tutorialKey) {
      disc.tutorialsUnlocked[meta.tutorialKey] = true;
      disc.tutorialsViewed[meta.tutorialKey] = true;
    }
    syncDiscoveredMechanics(engine.state, engine.config);

    if (pillEl) pillEl.textContent = t("common.tutorial", null, "TUTORIAL");
    titleEl.textContent = meta.title;
    bodyEl.innerHTML = renderTutorialContentHtml(articleId, engine.state, engine.config, engine.statResolver);
    if (checkboxEl) checkboxEl.checked = engine.state.settings?.autoOpenTutorials === false;
    if (checkLabelEl) checkLabelEl.textContent = t("mech.dontAutoOpenTutorials", null, "Don't automatically show new tutorials");
    if (gotItEl) gotItEl.textContent = t("common.gotIt", null, "Got it");

    activeTutorialArticleId = articleId;
    overlay.classList.add("tes-tutorial-overlay--active");
    overlay.setAttribute("aria-hidden", "false");
    return true;
  }

  function closeTutorialModal() {
    const overlay = dom?.tutorialOverlay || container.querySelector("#tutorial-modal-overlay");
    if (overlay) {
      overlay.classList.remove("tes-tutorial-overlay--active");
      overlay.setAttribute("aria-hidden", "true");
    }
    const highlightSo = activeTutorialArticleId === "tutorial-beyond-ml";
    activeTutorialArticleId = null;
    if (highlightSo) {
      engine.state.discovery.soVisible = true;
      triggerDiscoveryHighlight(dom?.foCard, "");
      engine.save?.();
    }
  }

  function isTutorialModalOpen() {
    return activeTutorialArticleId !== null;
  }

  const NARRATIVE_REPLACED_TUTORIALS = new Set([
    "gettingStarted",
    "energyOrData",
    "infrastructure",
    "transistors",
    "beyondMl",
  ]);

  function checkTutorialTriggers(state) {
    if (!state || !state.narrative) return;
    // Never overlap active or pending narrative modals, or another open tutorial modal
    if (activeNarrativeMilestone || storySelection || isPendingFirstMlNarrative(state) || activeTutorialArticleId ||
        scienceController?.isPlanning() || challengesController?.hasOpenModal() ||
        globalThis.__TES_TELEMETRY__?.isModalOpen?.()) return;
    const disc = ensureTutorialMaps(state);
    const autoEnabled = state.settings?.autoOpenTutorials !== false;

    const maybeUnlock = (tutKey, articleId, condition) => {
      if (!condition) return false;
      let changed = false;
      if (!disc.tutorialsUnlocked[tutKey]) {
        disc.tutorialsUnlocked[tutKey] = true;
        changed = true;
        syncDiscoveredMechanics(state, engine.config);
      }
      if (NARRATIVE_REPLACED_TUTORIALS.has(tutKey)) {
        // Replaced by narrative scenes: unlock article in Mechanics Guide without auto-opening a modal or marking viewed.
        if (!disc.tutorialsAutoOpened[tutKey]) {
          disc.tutorialsAutoOpened[tutKey] = true;
          changed = true;
        }
        if (changed) engine.save?.();
        return false;
      }
      if (!disc.tutorialsAutoOpened[tutKey] && autoEnabled && !activeDrawer) {
        disc.tutorialsAutoOpened[tutKey] = true;
        disc.tutorialsViewed[tutKey] = true;
        const shown = showTutorialModal(articleId);
        engine.save?.();
        return shown;
      }
      if (changed) {
        engine.save?.();
      }
      return false;
    };

    maybeUnlock("gettingStarted", "tutorial-getting-started", Boolean(state.narrative.introCompleted));
    maybeUnlock(
      "energyOrData",
      "tutorial-energy-or-data",
      Boolean(
        state.narrative.firstMlCompleted &&
        ((state.computerLevel ?? 1) >= 2 || (state.stats?.highestComputerLevel ?? 1) >= 2 || (state.stats?.totalMachineLearnings ?? 0) >= 1)
      ),
    );
    maybeUnlock(
      "infrastructure",
      "tutorial-infrastructure",
      Boolean(state.narrative.firstDevicesCompleted || state.discovery?.devicesVisited),
    );
    maybeUnlock(
      "transistors",
      "tutorial-transistors",
      Boolean(state.narrative.firstTransistorBoardCompleted || state.discovery?.firstTransistorBoardGranted || state.devices?.transistorBoard?.owned),
    );
    maybeUnlock(
      "beyondMl",
      "tutorial-beyond-ml",
      Boolean(state.narrative.ml3NarrativeCompleted),
    );
  }

  function render() {
    const state = engine.state;
    const language = state.settings?.language ?? "en";
    const languageChanged = renderedLanguage !== language;
    if (languageChanged) renderedLanguage = setLanguage(language);
    if (!isMounted) {
      mountStructure();
      startNewsCarousel();
    } else if (languageChanged) {
      applyI18nAttributes(container);
      if (activeNarrativeMilestone) {
        renderNarrativeModal(showingNarrativeEpilogue ? "coming-soon" : activeNarrativeMilestone);
      } else if (activeTutorialArticleId) {
        showTutorialModal(activeTutorialArticleId);
      }
      if (activePopover) refreshInfoPopover();
      const achievementToast = document.querySelector(".tes-achievement-toast[data-achievement-id]");
      if (achievementToast) updateAchievementToastCopy(achievementToast);
      scienceController?.refreshLanguage();
      challengesController?.renderDevicePresetsSection(true);
      globalThis.__TES_TELEMETRY__?.refreshConsentModal?.();
    }
    if (languageChanged || lastRenderedState !== state) {
      clearDomWriteCaches();
      lastActiveDrawer = null;
      dom._lastChSig = null;
      dom._lastSciSig = null;
      dom.migrationBannerLanguage = null;
      lastRenderedState = state;
    }
    updateDynamicValues(state);
    updateFirstStudyLevelTip(state);
    showPendingBackpropagationHighlight(state);
    if (storySelection && (languageChanged || storySelection.historyKey !== state.narrative.storyHistory.join(","))) {
      renderStory();
    }
  }

  function mountStructure() {
    const boardOwned = Boolean(engine.state.devices?.transistorBoard?.owned || engine.state.devMode);
    container.innerHTML = `
      <div class="tes-shell">
        <!-- TOP HEADER (Section 4) -->
        <header class="tes-header">
          <div class="tes-top-bar">
            <!-- Brand -->
            <div class="tes-brand">
              <img src="${tesIconPath("brand-orbit")}" alt="" class="tes-brand-icon" aria-hidden="true" onerror="this.style.display='none'" />
              <span class="tes-brand-title">The Eternal Simulation</span>
              <span data-i18n-text class="tes-beta-tag">(BETA V0)</span>
            </div>

            <!-- Utility Controls -->
            <div class="tes-utilities">
              <button class="btn-utility btn-utility--active" data-action="open-drawer" data-drawer="dev" data-field="dev-mode-btn" title="Developer SandBox & Cheats">
                <img src="${tesIconPath("icon-settings")}" alt="" class="btn-utility-icon" aria-hidden="true" />
                <span data-field="dev-btn-label">DEV MODE</span>
              </button>
              <button type="button" class="btn-utility" id="btn-story" data-action="open-story" aria-haspopup="dialog">
                <img src="${TES_ICON_ROOT}icon-book.svg" alt="" class="btn-utility-icon" aria-hidden="true" />
                <span data-i18n="nav.story">Story</span>
              </button>
              <button data-i18n-title class="btn-utility" id="btn-mechanics-info" data-action="open-mechanics" title="Mechanics Guide">
                <img src="${tesIconPath("icon-info")}" alt="" class="btn-utility-icon" aria-hidden="true" />
                <span data-i18n="nav.mechanicsGuide">Mechanics Guide</span>
              </button>
              <button data-i18n-title class="btn-utility" data-action="open-drawer" data-drawer="settings" title="System Settings">
                <img src="${tesIconPath("icon-power")}" alt="" class="btn-utility-icon" aria-hidden="true" />
                <span data-i18n="nav.settings">Config</span>
              </button>
            </div>
          </div>

          <!-- News Sub-Bar (Part 1.1) -->
          <div class="tes-news-bar" id="news-bar">
            <div class="tes-news-ticker" id="news-ticker" title="Galactic Newsfeed (hover to pause)">
              <img src="${tesIconPath("news")}" alt="" class="tes-news-icon" aria-hidden="true" onerror="this.style.display='none'" />
              <div class="tes-news-track">
                <span class="tes-news-content" data-field="news-content">
                  The universe keeps expanding, and somehow apartments on big cities keeps getting smaller...
                </span>
              </div>
            </div>
          </div>

          <!-- Layer Navigation Bar (Section 4) -->
          <nav class="tes-nav-bar" data-i18n-aria-label aria-label="Layer Navigation">
            <button class="tes-nav-tab tes-nav-tab--active" data-action="set-tab" data-tab="energy">
              <img src="${tesIconPath("nav-energy")}" alt="" class="tes-nav-icon" aria-hidden="true" />
              <span data-i18n="nav.energy">Energy</span>
            </button>
            <button class="tes-nav-tab tes-nav-tab--devices" id="nav-tab-devices" data-action="set-tab" data-tab="devices">
              <img src="${tesIconPath("nav-devices")}" alt="" class="tes-nav-icon" aria-hidden="true" />
              <span data-i18n="nav.devices">Devices</span>
              <span class="tes-nav-indicator" data-field="devices-nav-indicator" style="display: none;" aria-hidden="true"></span>
            </button>
            <button data-i18n-aria-label data-i18n-title class="tes-nav-tab tes-nav-tab--disabled" id="nav-tab-science" data-action="set-tab" data-tab="science" disabled aria-label="Unknown locked system" title="Unlock via Particle Synthesis">
              <img src="${tesIconPath("nav-science")}" alt="" class="tes-nav-icon" aria-hidden="true" />
              <span data-field="nav-science-label">???</span>
            </button>
            <button data-i18n-aria-label data-i18n-title class="tes-nav-tab tes-nav-tab--disabled" id="nav-tab-particles" data-action="set-tab" data-tab="particles" disabled aria-label="Unknown locked system" title="Locked">
              <img src="${tesIconPath("nav-particles")}" alt="" class="tes-nav-icon" aria-hidden="true" />
              <span data-field="nav-particles-label">???</span>
            </button>
            <button data-i18n-aria-label data-i18n-title class="tes-nav-tab tes-nav-tab--disabled" id="nav-tab-challenges" data-action="set-tab" data-tab="challenges" disabled aria-label="Unknown locked system" title="Unlock via Particle Synthesis">
              <img src="${tesIconPath("icon-target")}" alt="" class="tes-nav-icon" aria-hidden="true" />
              <span data-field="nav-challenges-label">???</span>
            </button>
            <button data-i18n-aria-label data-i18n-title class="tes-nav-tab" id="nav-btn-measure" data-action="open-drawer" data-drawer="measure" aria-label="Measure" title="Telemetry & Measurement">
              <img src="${tesIconPath("icon-measure")}" alt="" class="tes-nav-icon" aria-hidden="true" />
              <span data-i18n="nav.measure">Measure</span>
            </button>
            <button data-i18n-aria-label data-i18n-title class="tes-nav-tab" id="btn-stats" data-action="open-drawer" data-drawer="stats" aria-label="Stats" title="Simulation Statistics">
              <img src="${tesIconPath("icon-statistics")}" alt="" class="tes-nav-icon" aria-hidden="true" />
              <span data-i18n="nav.stats">Stats</span>
            </button>
            <button data-i18n-aria-label data-i18n-title class="tes-nav-tab" id="nav-btn-settings" data-action="open-drawer" data-drawer="settings" aria-label="Settings" title="Settings">
              <img src="${tesIconPath("icon-settings")}" alt="" class="tes-nav-icon" aria-hidden="true" />
              <span data-i18n="nav.settings">Settings</span>
            </button>
          </nav>
          <div data-i18n-aria-label class="ch-active-banner" id="ch-active-banner" style="display: none;" role="region" aria-label="Active Challenge"></div>
        </header>

        <!-- MAIN SHELL: Sticky Rail + Content (Section 5) -->
        <main class="tes-main-layout">
          <!-- 1. PERSISTENT STICKY FACILITY & CURRENCY RAIL (Section 5) -->
          <div class="tes-rail-column">
          <aside data-i18n-aria-label class="tes-rail" id="facility-rail" aria-label="Facility Status Rail">
            <!-- Facility Level -->
            <div class="tes-rail-header">
              <img src="${tesIconPath("facility-level")}" alt="" class="tes-rail-level-icon" aria-hidden="true" />
              <div>
                <span class="eyebrow" data-i18n="rail.facilityLevel">FACILITY LEVEL</span>
                <div data-i18n-text class="tes-rail-level-title" data-field="rail-facility-level">Level 1</div>
              </div>
            </div>

            <!-- Machine Learning Progress -->
            <div data-i18n-title class="tes-rail-progress-section" data-field="rail-data-card" style="cursor: pointer;" data-action="show-info" data-topic="data-xp" title="Click for Data (XP) details">
              <div class="tes-rail-progress-label">
                <span data-i18n="rail.dataXp">Data (XP)</span>
                <span data-field="rail-data-fraction"></span>
              </div>
              <div class="tes-rail-progress-bar">
                <div class="tes-rail-progress-fill" data-field="rail-data-bar" style="width: 0%;"></div>
              </div>
            </div>
            <button class="tes-achievements-button" data-action="open-drawer" data-drawer="achievements"><span aria-hidden="true">🏆</span> <span data-i18n="achievements.button">Achievements</span> <span data-field="achievements-count">0/20</span></button>
            <button type="button" class="tes-rail-ml-ready-btn" id="rail-ml-ready-btn" data-action="scroll-to-ml" style="display: none;">
              <span class="tes-ml-ready-dot" aria-hidden="true"></span>
              <span data-i18n="rail.mlAvailable">Machine Learning available</span>
            </button>

            <div class="tes-rail-divider"></div>

            <!-- Currencies Stack -->
            <div class="tes-rail-currencies">
              <div class="tes-rail-currency-item">
                <img src="${tesIconPath("resource-energy")}" alt="" class="tes-rail-currency-icon" aria-hidden="true" />
                <div class="tes-rail-currency-details">
                  <span class="tes-rail-currency-label" data-i18n="rail.storedEnergy">Stored Energy</span>
                  <span data-i18n-text class="tes-rail-currency-val" data-field="rail-energy">0.00 pJ</span>
                </div>
              </div>
              <!-- Optional additional unlocked currencies -->
              <div class="tes-rail-currency-item" id="rail-row-sp" style="display: none; cursor: pointer;" data-action="show-info" data-topic="science-sp">
                <img src="${tesIconPath("resource-science-points")}" alt="" class="tes-rail-currency-icon" aria-hidden="true" />
                <div class="tes-rail-currency-details">
                  <span data-i18n-text class="tes-rail-currency-label">Science Points</span>
                  <span class="tes-rail-currency-val tabular" data-field="rail-sp" style="color: var(--tes-purple-light);">0 SP</span>
                </div>
              </div>
              <div class="tes-rail-currency-item" id="rail-row-quarks" style="display: none; cursor: pointer;" data-action="show-info" data-topic="science-quarks">
                <img src="${tesIconPath("nav-particles")}" alt="" class="tes-rail-currency-icon" aria-hidden="true" />
                <div class="tes-rail-currency-details">
                  <span data-i18n-text class="tes-rail-currency-label">Quarks</span>
                  <span class="tes-rail-currency-val tabular" data-field="rail-quarks" style="color: var(--tes-cyan);">0</span>
                </div>
              </div>
            </div>
          </aside>

          <section class="tes-milestones-card" id="guidance-card" data-field="guidance-card" aria-labelledby="guidance-header-label">
            <button type="button" class="tes-milestones-header" data-action="toggle-guidance" data-field="guidance-toggle" aria-expanded="true" aria-controls="guidance-body">
              <span class="tes-milestones-title" id="guidance-header-label" data-field="guidance-header-label">Mysterious Guidance</span>
              <svg class="tes-milestones-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="4 6 8 10 12 6"></polyline>
              </svg>
            </button>
            <div class="tes-milestones-body-wrap" id="guidance-body">
              <div class="tes-milestones-body">
                <p class="tes-voice-guidance" data-field="voice-guidance" role="status"></p>
              </div>
            </div>
          </section>

          <section class="tes-milestones-card" id="milestones-card" data-field="milestones-card" aria-labelledby="milestones-header-label">
            <button type="button" class="tes-milestones-header" data-action="toggle-milestones" data-field="milestones-toggle" aria-expanded="true" aria-controls="milestones-body">
              <span class="tes-milestones-title" id="milestones-header-label" data-field="milestones-header-label">Next Milestone</span>
              <svg class="tes-milestones-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="4 6 8 10 12 6"></polyline>
              </svg>
            </button>
            <div class="tes-milestones-body-wrap" id="milestones-body">
              <div class="tes-milestones-body">
                <div class="tes-next-milestone" data-field="next-milestone">
                  <span data-field="next-milestone-label"></span>
                  <strong data-field="next-milestone-value"></strong>
                </div>
              </div>
            </div>
          </section>
          </div>

          <!-- 2. ACTIVE TAB CONTAINER -->
          <div class="tes-tab-viewport">
            <!-- TAB 1: ENERGY (Section 6) -->
            <section class="tes-energy-tab" id="tab-energy">
              <!-- First Row: Stored Energy (Left) + Cosmic Radiation Condenser (Right) -->
              <div class="tes-energy-header-row">
                <!-- A. Stored Energy Card (Accumulated resource + progressive Era bar) -->
                <article class="tes-stored-energy-card">
                  <div class="tes-card-top-row">
                    <div class="tes-card-category-label">
                      <img src="${tesIconPath("stored-energy")}" alt="" class="tes-card-icon-mini" aria-hidden="true" />
                      <span data-i18n="energy.storedTitle">Stored Energy</span>
                    </div>
                    <button data-i18n-aria-label data-i18n-title class="btn-icon-only" data-action="show-info" data-topic="energy-summary" aria-label="Energy Telemetry details" title="Energy Dynamics: Learn about Gross Production, Active Drain, and Net Production">
                      <img src="${tesIconPath("icon-info")}" alt="" />
                    </button>
                  </div>

                  <div data-i18n-text class="tes-big-energy-val tabular" data-field="stored-energy-main">0.00 pJ</div>

                  <!-- Energy Era Progression Bar (Progressive disclosure: hidden until first ML) -->
                  <div class="tes-energy-era-section tes-energy-era-section--hidden">
                    <div class="tes-energy-era-header">
                      <span class="tes-energy-era-label" data-i18n="energy.requiredLabel">Total Stored Energy Required</span>
                      <span class="tes-energy-era-percent tabular" data-field="energy-era-percent">0.0%</span>
                    </div>
                    <div data-i18n-aria-label class="tes-energy-era-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Total Stored Energy Required">
                      <div class="tes-energy-era-fill" data-field="energy-era-fill" style="width: 0%;"></div>
                    </div>
                    <div class="tes-synth-energy-cta" id="energy-synth-cta" style="display: none; margin-top: 6px; justify-content: space-between; align-items: center; gap: 8px;">
                      <span data-i18n-text class="tabular" data-field="energy-synth-preview" style="font-size: 12px; color: var(--tes-purple-light);">Ready for synthesis</span>
                      <button data-i18n-text type="button" class="btn-primary tes-pulse-btn sci-btn-xs" data-action="activate-synth-teaser">Synthesize</button>
                    </div>
                  </div>
                </article>

                <!-- B. Cosmic Radiation Condenser (CRC) Card (Production & Decay telemetry) -->
                <article class="tes-crc-row">
                  <div class="tes-crc-top-row">
                    <div class="tes-crc-left">
                      <img src="${tesIconPath("crc")}" alt="" class="tes-crc-icon" aria-hidden="true" />
                      <div class="tes-crc-meta">
                        <div class="tes-crc-title-line">
                          <h3 data-i18n-text class="tes-crc-title">Cosmic Radiation Condenser</h3>
                          <span data-i18n-text class="badge-status badge-status--active" data-field="crc-level-mult">Level 1</span>
                        </div>
                        <span class="tes-crc-desc" data-i18n="energy.crcDesc">Converts algorithmic performance into Energy.</span>
                      </div>
                    </div>
                    <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="crc" aria-label="CRC Breakdown details">
                      <img src="${tesIconPath("icon-info")}" alt="" />
                    </button>
                  </div>

                  <div class="tes-crc-rates-block">
                    <div class="tes-crc-rate-line" id="crc-gross-line">
                      <span data-i18n-text class="telemetry-label" data-field="crc-gross-label" style="display: none;">Gross:</span>
                      <div data-i18n-text class="tes-crc-production tabular" data-field="crc-rate">+0.00 pJ/s</div>
                      <span data-i18n-title data-i18n-text class="tes-crc-growth tabular" data-field="crc-growth" title="Measures the percentage change in gross Energy production per second.">(+0.00%/sec)</span>
                    </div>
                    <div data-i18n-title class="tes-crc-rate-line" id="energy-net-item" data-action="show-info" data-topic="energy-summary" style="display: none; cursor: pointer;" title="Net Production = Gross Production − Overflow Decay. Click for details.">
                      <span data-i18n-text class="telemetry-label">Net:</span>
                      <span data-i18n-text class="telemetry-val--net tabular" data-field="energy-net">+0.00 pJ/s</span>
                    </div>
                    <div data-i18n-title class="telemetry-item tes-crc-decay-line" id="energy-decay-item" data-action="set-tab" data-tab="science" style="display: none; cursor: pointer;" title="Overflow Decay is active after your first Particle Synthesis. Click to manage Power Cells in Science.">
                      <span data-i18n-text class="telemetry-label">Cap:</span>
                      <span data-i18n-text class="tabular" data-field="energy-cap">100.00 TJ</span>
                      <span data-i18n-text class="telemetry-label" style="margin-left: 8px;">Decay:</span>
                      <span class="tabular" data-field="energy-decay" style="color: var(--tes-danger);">−0 J/s</span>
                    </div>
                  </div>
                </article>
              </div>

              <!-- C. Algorithm Features Compact Stack (Section 6.3) -->
              <div class="tes-studies-stack">
                <div class="ch-reward-strip" id="auto-study-levels-strip" style="display: none;">
                  <label class="ch-toggle-row">
                    <input type="checkbox" data-ch-action="toggle-auto-study-levels" data-field="auto-study-levels-checkbox" />
                    <span><strong data-i18n-text>Automatic Study Levels</strong> <span data-i18n-text class="muted">(EC06 Reward — instantly claims eligible Study Levels on state changes, including offline)</span></span>
                  </label>
                </div>
                <!-- 1. Algorithm Improvement (AImp) -->
                <div class="tes-study-unit" id="study-unit-aimp">
                  <article class="tes-study-row" id="study-row-aimp">
                    <div class="tes-study-left">
                      <img src="${tesIconPath("algorithm-improvement")}" alt="" class="tes-study-icon" aria-hidden="true" />
                      <div class="tes-study-info">
                        <div class="tes-study-title-line">
                          <div data-i18n-text class="tes-study-name" data-field="aimp-title">Algorithm Improvement (0)</div>
                        </div>
                      </div>
                    </div>

                    <div class="tes-study-center">
                      <button data-i18n-aria-label data-i18n-title class="btn-study-improve btn-study-improve--disabled" data-action="claim-study-improve" data-target="AImp" data-field="aimp-improve-btn" aria-disabled="true" aria-label="Improve Algorithm Improvement study speed" title="Study Improve: Accelerate study speed">
                        <span class="improve-arrow">▲</span>
                        <span class="improve-level-badge" data-field="aimp-improve-badge" style="display: none;">0</span>
                        <span class="improve-milestone-hint tabular" data-field="aimp-improve-milestone">0/21</span>
                      </button>
                      <span class="tes-study-duration" data-field="aimp-dur">0.50s</span>
                      <div data-i18n-title class="tes-progress-circle-wrap" title="Study Progress">
                        <svg class="tes-progress-svg" width="22" height="22" viewBox="0 0 24 24">
                          <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.12)" stroke-width="2.5" fill="none"></circle>
                          <circle cx="12" cy="12" r="9" stroke="var(--tes-cyan)" stroke-width="2.5" fill="none"
                            stroke-dasharray="56.5" stroke-dashoffset="56.5" data-field="aimp-progress-ring"></circle>
                        </svg>
                      </div>
                    </div>

                    <div class="tes-study-right">
                      <button data-i18n-title data-i18n-text class="btn-primary" data-action="study-feature" data-target="AImp" data-count="1" data-field="aimp-study-btn" title="Study Algorithm Improvement (Hotkey: A)">
                        Study <kbd class="tes-hotkey-hint">A</kbd>
                      </button>
                      <!-- Auto Toggle -->
                      <div data-i18n-text class="badge-auto" data-action="toggle-auto-study" data-target="AImp" data-field="aimp-auto-badge">
                        Auto: Locked
                      </div>
                      <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="aimp" aria-label="A.Imp info">
                        <img src="${tesIconPath("icon-info")}" alt="" />
                      </button>
                    </div>
                  </article>

                  <!-- Install Transistor Card (Section 3) -->
                  <button data-i18n-aria-label data-i18n-title class="tes-install-transistor-card" data-action="install-transistor" data-target="AImp" data-field="aimp-install-transistor" style="${boardOwned ? '' : 'display: none;'}" aria-label="Install Transistor into Algorithm Improvement" title="Install Transistor into Algorithm Improvement (Hotkey: T)">
                    <span data-i18n-text class="tes-install-transistor-label">Install Transistor <kbd class="tes-hotkey-hint">T</kbd></span>
                    <span data-i18n-text class="tes-install-transistor-cost tabular" data-field="aimp-transistor-cost">250 pJ</span>
                  </button>
                </div>

                <!-- 2. Algorithm Upgrade (AUpg) — shown on discovery -->
                <div class="tes-study-unit" id="study-unit-aupg" style="display: none;">
                  <article class="tes-study-row tes-study-row--locked" id="study-row-aupg">
                    <div class="tes-study-left">
                      <img src="${tesIconPath("algorithm-upgrade")}" alt="" class="tes-study-icon" aria-hidden="true" />
                      <div class="tes-study-info">
                        <div class="tes-study-title-line">
                          <div data-i18n-text class="tes-study-name" data-field="aupg-title">Algorithm Upgrade</div>
                          <span class="tes-study-cost" data-field="aupg-cost"></span>
                        </div>
                      </div>
                    </div>

                    <div class="tes-study-center">
                      <button data-i18n-aria-label data-i18n-title class="btn-study-improve btn-study-improve--disabled" data-action="claim-study-improve" data-target="AUpg" data-field="aupg-improve-btn" aria-disabled="true" aria-label="Improve Algorithm Upgrade study speed" title="Study Improve: Accelerate study speed">
                        <span class="improve-arrow">▲</span>
                        <span class="improve-level-badge" data-field="aupg-improve-badge" style="display: none;">0</span>
                        <span class="improve-milestone-hint tabular" data-field="aupg-improve-milestone">0/21</span>
                      </button>
                      <span class="tes-study-duration" data-field="aupg-dur">0.50s</span>
                      <div data-i18n-title class="tes-progress-circle-wrap" title="Study Progress">
                        <svg class="tes-progress-svg" width="22" height="22" viewBox="0 0 24 24">
                          <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.12)" stroke-width="2.5" fill="none"></circle>
                          <circle cx="12" cy="12" r="9" stroke="var(--tes-purple-light)" stroke-width="2.5" fill="none"
                            stroke-dasharray="56.5" stroke-dashoffset="56.5" data-field="aupg-progress-ring"></circle>
                        </svg>
                      </div>
                    </div>

                    <div class="tes-study-right">
                      <span data-i18n-text class="tes-study-locked-slot" data-field="aupg-locked-hint">Study locked</span>
                      <button data-i18n-title data-i18n-text class="btn-primary" data-action="study-feature" data-target="AUpg" data-count="1" data-field="aupg-study-btn" style="display: none;" title="Study Algorithm Upgrade (Hotkey: U)">
                        Study <kbd class="tes-hotkey-hint">U</kbd>
                      </button>
                      <div data-i18n-text class="badge-auto" data-action="toggle-auto-study" data-target="AUpg" data-field="aupg-auto-badge" style="display: none;">
                        Auto: Locked
                      </div>
                      <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="aupg" aria-label="A.Upg info">
                        <img src="${tesIconPath("icon-info")}" alt="" />
                      </button>
                    </div>
                  </article>

                  <!-- Install Transistor Card (Section 3) -->
                  <button data-i18n-aria-label class="tes-install-transistor-card" data-action="install-transistor" data-target="AUpg" data-field="aupg-install-transistor" style="${boardOwned ? '' : 'display: none;'}" aria-label="Install Transistor into Algorithm Upgrade">
                    <span data-i18n-text class="tes-install-transistor-label">Install Transistor</span>
                    <span data-i18n-text class="tes-install-transistor-cost tabular" data-field="aupg-transistor-cost">250 pJ</span>
                  </button>
                </div>

                <!-- 3. Algorithm Recalculation (ARec) - Visible from start, locked until ML2 -->
                <div class="tes-study-unit" id="study-unit-arec" style="display: none;">
                  <article class="tes-study-row tes-study-row--locked" id="study-row-arec">
                    <div class="tes-study-left">
                      <img src="${tesIconPath("algorithm-recalculation")}" alt="" class="tes-study-icon" aria-hidden="true" />
                      <div class="tes-study-info">
                        <div class="tes-study-title-line">
                          <div data-i18n-text class="tes-study-name" data-field="arec-title">Algorithm Recalculation (0)</div>
                          <span class="tes-study-cost" data-field="arec-cost"></span>
                        </div>
                      </div>
                    </div>

                    <div class="tes-study-center">
                      <button data-i18n-aria-label data-i18n-title class="btn-study-improve btn-study-improve--disabled" data-action="claim-study-improve" data-target="ARec" data-field="arec-improve-btn" aria-disabled="true" aria-label="Improve Algorithm Recalculation study speed" title="Study Improve: Accelerate study speed">
                        <span class="improve-arrow">▲</span>
                        <span class="improve-level-badge" data-field="arec-improve-badge" style="display: none;">0</span>
                        <span class="improve-milestone-hint tabular" data-field="arec-improve-milestone">0/21</span>
                      </button>
                      <span class="tes-study-duration" data-field="arec-dur">0.50s</span>
                      <div data-i18n-title class="tes-progress-circle-wrap" title="Study Progress">
                        <svg class="tes-progress-svg" width="22" height="22" viewBox="0 0 24 24">
                          <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.12)" stroke-width="2.5" fill="none"></circle>
                          <circle cx="12" cy="12" r="9" stroke="var(--tes-teal)" stroke-width="2.5" fill="none"
                            stroke-dasharray="56.5" stroke-dashoffset="56.5" data-field="arec-progress-ring"></circle>
                        </svg>
                      </div>
                    </div>

                    <div class="tes-study-right">
                      <span data-i18n-text class="tes-study-locked-slot" data-field="arec-locked-hint">Study locked</span>
                      <button data-i18n-title data-i18n-text class="btn-primary" data-action="study-feature" data-target="ARec" data-count="1" data-field="arec-study-btn" style="display: none;" title="Study Algorithm Recalculation (Hotkey: R)">
                        Study <kbd class="tes-hotkey-hint">R</kbd>
                      </button>
                      <div data-i18n-text class="badge-auto" data-action="toggle-auto-study" data-target="ARec" data-field="arec-auto-badge" style="display: none;">
                        Auto: Locked
                      </div>
                      <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="arec" aria-label="A.Rec info">
                        <img src="${tesIconPath("icon-info")}" alt="" />
                      </button>
                    </div>
                  </article>

                  <!-- Install Transistor Card (Section 3) -->
                  <button data-i18n-aria-label class="tes-install-transistor-card" data-action="install-transistor" data-target="ARec" data-field="arec-install-transistor" style="${boardOwned ? '' : 'display: none;'}" aria-label="Install Transistor into Algorithm Recalculation">
                    <span data-i18n-text class="tes-install-transistor-label">Install Transistor</span>
                    <span data-i18n-text class="tes-install-transistor-cost tabular" data-field="arec-transistor-cost">250 pJ</span>
                  </button>
                </div>

                <!-- 4. Algorithm Redesign (ARed) - Revealed only if unlocks.ARed -->
                <div class="tes-study-unit" id="study-unit-ared" style="display: none;">
                  <article class="tes-study-row" id="study-row-ared">
                    <div class="tes-study-left">
                      <img src="${tesIconPath("algorithm-redesign")}" alt="" class="tes-study-icon" aria-hidden="true" />
                      <div class="tes-study-info">
                        <div class="tes-study-title-line">
                          <div data-i18n-text class="tes-study-name" data-field="ared-title">Algorithm Redesign (0)</div>
                          <span class="tes-study-cost" data-field="ared-cost"></span>
                        </div>
                      </div>
                    </div>

                    <div class="tes-study-center">
                      <button data-i18n-aria-label data-i18n-title class="btn-study-improve btn-study-improve--disabled" data-action="claim-study-improve" data-target="ARed" data-field="ared-improve-btn" aria-disabled="true" aria-label="Improve Algorithm Redesign study speed" title="Study Improve: Accelerate study speed">
                        <span class="improve-arrow">▲</span>
                        <span class="improve-level-badge" data-field="ared-improve-badge" style="display: none;">0</span>
                        <span class="improve-milestone-hint tabular" data-field="ared-improve-milestone">0/21</span>
                      </button>
                      <span class="tes-study-duration" data-field="ared-dur">0.50s</span>
                      <div data-i18n-title class="tes-progress-circle-wrap" title="Study Progress">
                        <svg class="tes-progress-svg" width="22" height="22" viewBox="0 0 24 24">
                          <circle cx="12" cy="12" r="9" stroke="rgba(255,255,255,0.12)" stroke-width="2.5" fill="none"></circle>
                          <circle cx="12" cy="12" r="9" stroke="var(--tes-teal)" stroke-width="2.5" fill="none"
                            stroke-dasharray="56.5" stroke-dashoffset="56.5" data-field="ared-progress-ring"></circle>
                        </svg>
                      </div>
                    </div>

                    <div class="tes-study-right">
                      <button data-i18n-title data-i18n-text class="btn-primary" data-action="study-feature" data-target="ARed" data-count="1" data-field="ared-study-btn" title="Study Algorithm Redesign (Hotkey: G)">
                        Study <kbd class="tes-hotkey-hint">G</kbd>
                      </button>
                      <div data-i18n-text class="badge-auto" data-action="toggle-auto-study" data-target="ARed" data-field="ared-auto-badge">
                        Auto: Locked
                      </div>
                      <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="ared" aria-label="A.Red info">
                        <img src="${tesIconPath("icon-info")}" alt="" />
                      </button>
                    </div>
                  </article>

                  <!-- Install Transistor Card (Section 3) -->
                  <button data-i18n-aria-label class="tes-install-transistor-card" data-action="install-transistor" data-target="ARed" data-field="ared-install-transistor" style="${boardOwned ? '' : 'display: none;'}" aria-label="Install Transistor into Algorithm Redesign">
                    <span data-i18n-text class="tes-install-transistor-label">Install Transistor</span>
                    <span data-i18n-text class="tes-install-transistor-cost tabular" data-field="ared-transistor-cost">250 pJ</span>
                  </button>
                </div>

                <!-- 5. Backpropagation (Study revealed at 3,000 A.Red, paid in A.Red) -->
                <div class="tes-study-unit" id="study-unit-backpropagator" style="display: none;">
                  <article class="tes-study-row" id="study-row-backpropagator">
                    <div class="tes-study-left">
                      <img src="${tesIconPath("backpropagator")}" alt="" class="tes-study-icon" aria-hidden="true" />
                      <div class="tes-study-info">
                        <span data-i18n-text class="eyebrow">COMPUTATIONAL STUDY</span>
                        <div class="tes-study-title-line">
                          <div data-i18n-text class="tes-study-name" data-field="bp-study-title">Backpropagation (Lv. 0)</div>
                        </div>
                        <span data-i18n-text class="tes-study-desc" data-field="bp-study-desc" style="font-size: 11px; color: var(--tes-text-secondary);">Boosts ARed-based energy production. Each level raises the cap.</span>
                        <span data-i18n-text class="tes-study-cost-hint" data-field="bp-study-cost-hint">Req 1,024 A.Red</span>
                      </div>
                    </div>

                    <div class="tes-study-right">
                      <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="backpropagator" data-count="1" data-field="bp-study-btn">
                        Build (1,024 A.Red)
                      </button>
                      <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-backpropagator" aria-label="Backpropagation info">
                        <img src="${tesIconPath("icon-info")}" alt="" />
                      </button>
                    </div>
                  </article>
                </div>
              </div>

              <!-- Prestige Actions Row (Side-by-Side: Machine Learning & Setup Optimization) -->
              <div class="tes-prestige-row">
                <!-- D. Machine Learning (Computer Learning) Card (Section 6.4) -->
                <article class="tes-ml-card" id="ml-card" hidden>
                  <div class="tes-ml-header">
                    <div class="tes-ml-title-group">
                      <img src="${tesIconPath("run-machine-learning")}" alt="" class="tes-ml-icon" aria-hidden="true" />
                      <div class="tes-ml-heading">
                        <div class="tes-ml-heading-meta">
                          <span class="eyebrow" data-field="ml-panel-status">COMPUTER LEARNING</span>
                          <span class="tes-ml-level tabular" data-field="ml-level-range"></span>
                        </div>
                        <h4 class="tes-ml-title" data-i18n="ml.title">Machine Learning (Soft Reset)</h4>
                      </div>
                    </div>
                    <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="ml" aria-label="Machine Learning info">
                      <img src="${tesIconPath("icon-info")}" alt="" />
                    </button>
                  </div>

                  <p class="tes-ml-desc"><strong data-i18n="ml.levelUp">Level up:</strong> <span data-i18n="ml.desc">Resets studies for making them stronger.</span></p>

                  <div class="tes-rail-progress-section">
                    <div class="tes-rail-progress-label tes-ml-progress-label">
                      <span data-i18n="ml.availableData">Available Data (XP)</span>
                      <span data-i18n-text class="tes-ml-data-text tabular" data-field="ml-progress-text"><span class="tes-ml-data-cur" data-field="ml-data-current">0</span> / <span data-field="ml-data-req"></span> Data</span>
                    </div>
                    <div class="tes-rail-progress-bar">
                      <div class="tes-rail-progress-fill" data-field="ml-progress-bar" style="width: 0%;"></div>
                    </div>
                  </div>

                  <button data-i18n-title data-i18n-text class="btn-primary tes-ml-action-btn" data-action="run-machine-learning" data-field="ml-action-btn" title="Run Machine Learning (Hotkey: M)">
                    <kbd class="tes-hotkey-hint">M</kbd>
                  </button>
                </article>

                <!-- E. Setup Optimization / Facility Optimization Card -->
                <article class="tes-fo-card" id="fo-card" style="display: none;">
                  <div class="tes-fo-header">
                    <div class="tes-fo-title-group">
                      <img src="${tesIconPath("facility-optimization")}" alt="" class="tes-fo-icon" aria-hidden="true" />
                      <div>
                        <span data-i18n-text class="eyebrow eyebrow--purple">FACILITY PRESTIGE</span>
                        <h4 data-i18n-text class="tes-fo-title" data-field="fo-title">Setup Optimization (Hard Reset)</h4>
                      </div>
                    </div>
                    <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="fo" aria-label="Setup Optimization info">
                      <img src="${tesIconPath("icon-info")}" alt="" />
                    </button>
                  </div>

                  <p class="tes-ml-desc" data-i18n="so.shortDesc">Resets Energy and devices for a permanent device multiplier.</p>

                  <div class="tes-rail-progress-section">
                    <div class="tes-rail-progress-label">
                      <span data-i18n-text>Facility Level</span>
                      <span data-i18n-text data-field="fo-progress-text">Level 1 / 6</span>
                    </div>
                    <div class="tes-rail-progress-bar">
                      <div class="tes-rail-progress-fill tes-rail-progress-fill--purple" data-field="fo-progress-bar" style="width: 0%;"></div>
                    </div>
                  </div>

                  <button data-i18n-title data-i18n-text class="btn-primary btn-primary--purple" data-action="open-modal" data-modal="fo-confirm" data-field="fo-action-btn" title="Perform Setup Optimization">
                    Perform Setup Optimization (Lv. 6)
                  </button>
                </article>
              </div>
            </section>

            <!-- TAB 2: DEVICES (Section 7) -->
            <section class="tes-devices-tab" id="tab-devices" style="display: none;">
              <!-- Particle Synthesizer Teaser (Revealed after reaching 100e9 J) -->
              <div class="tes-synth-teaser-card" id="synth-teaser-card" style="display: none;">
                <div class="tes-synth-teaser-left">
                  <img src="${tesIconPath("nav-particles")}" alt="" class="tes-device-icon" aria-hidden="true" />
                  <div class="tes-synth-teaser-info">
                    <div data-i18n-text class="tes-synth-teaser-title">PARTICLE SYNTHESIZER</div>
                    <div data-i18n-text class="tes-synth-teaser-desc">The heavy iron doors have unlocked. High-voltage chambers hum with unknown potential.</div>
                  </div>
                </div>
                <button data-i18n-text class="btn-primary tes-pulse-btn" data-action="activate-synth-teaser" id="btn-activate-synth">
                  Activate
                </button>
              </div>

              <!-- Device Presets (EC01) & Automatic Study Levels (EC06) -->
              <div id="device-presets-panel" class="ch-presets-panel" style="display: none;"></div>

              <!-- Filter Bar (Section 7.3) -->
              <div class="tes-filter-bar">
                <div class="tes-category-pills">
                  <button data-i18n-text class="tes-filter-pill tes-filter-pill--active" data-action="set-device-filter" data-filter="all" data-field="filter-all-btn">
                    All (10)
                  </button>
                  <button data-i18n-text class="tes-filter-pill" data-action="set-device-filter" data-filter="automation" data-field="filter-automation-btn">
                    Automation (3)
                  </button>
                  <button data-i18n-text class="tes-filter-pill" data-action="set-device-filter" data-filter="computation" data-field="filter-computation-btn">
                    Computation (4)
                  </button>
                  <button data-i18n-text class="tes-filter-pill" data-action="set-device-filter" data-filter="energy" data-field="filter-energy-btn">
                    Energy (2)
                  </button>
                  <button data-i18n-text class="tes-filter-pill" data-action="set-device-filter" data-filter="learning" data-field="filter-learning-btn">
                    Learning (1)
                  </button>
                </div>

                <div class="tes-filter-toggles">
                  <label class="tes-checkbox-label">
                    <input type="checkbox" data-action="toggle-filter-added" checked id="toggle-show-added" />
                    <span data-i18n-text>Show Added</span>
                  </label>
                  <label class="tes-checkbox-label">
                    <input type="checkbox" data-action="toggle-filter-unavailable" checked id="toggle-show-unavailable" />
                    <span data-i18n-text>Show Unavailable</span>
                  </label>
                </div>
              </div>

              <!-- Two Independent Columns (Section 7.1 & 7.2) -->
              <div class="tes-devices-two-column">
                <!-- COLUMN 1: Efficiency & Automation -->
                <div class="tes-device-column" id="col-efficiency">
                  <!-- Section 1: AUTOMATION -->
                  <div class="tes-device-group" id="group-automation">
                    <div class="tes-section-header">
                      <span data-i18n-text class="tes-section-title">AUTOMATION</span>
                      <div class="tes-section-line"></div>
                    </div>

                    <!-- AutoCalculator AImp -->
                    <article class="tes-device-row" data-device-id="autoCalculator_AImp">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("auto-calculator-imp")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">AutoCalculator — Improvements</span>
                            <span data-i18n-text class="badge-status badge-status--off" data-field="chip-aimp-badge">30.00 pJ</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Automatically performs studies of its assigned type.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="autoCalculator_AImp" data-field="chip-aimp-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-chip-aimp" aria-label="AutoCalculator AImp info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>

                    <!-- AutoCalculator AUpg -->
                    <article class="tes-device-row" data-device-id="autoCalculator_AUpg">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("auto-calculator-upg")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">AutoCalculator — Upgrades</span>
                            <span data-i18n-text class="badge-status badge-status--off" data-field="chip-aupg-badge">120.00 pJ</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Automatically performs studies of its assigned type.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="autoCalculator_AUpg" data-field="chip-aupg-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-chip-aupg" aria-label="AutoCalculator AUpg info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>

                    <!-- AutoCalculator ARec (Unlocked at ML2) -->
                    <article class="tes-device-row" data-device-id="autoCalculator_ARec" id="device-row-chip-arec" style="display: none;">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("auto-calculator-rec")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">AutoCalculator — Recalculations</span>
                            <span class="badge-status badge-status--off" data-field="chip-arec-badge">${formatEnergy(1.92e-9)}</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Automatically performs studies of its assigned type.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="autoCalculator_ARec" data-field="chip-arec-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-chip-arec" aria-label="AutoCalculator ARec info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>

                    <!-- AutoCalculator ARed (Revealed only if unlocks.ARed) -->
                    <article class="tes-device-row" data-device-id="autoCalculator_ARed" id="device-row-chip-ared" style="display: none;">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("auto-calculator-red")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">AutoCalculator — Redesigns</span>
                            <span class="badge-status badge-status--off" data-field="chip-ared-badge">${formatEnergy(1.92e-9)}</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Automatically performs studies of its assigned type.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="autoCalculator_ARed" data-field="chip-ared-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-chip-ared" aria-label="AutoCalculator ARed info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>
                  </div>

                  <!-- Section 2: COMPUTATION & EFFICIENCY -->
                  <div class="tes-device-group" id="group-computation">
                    <div class="tes-section-header">
                      <span data-i18n-text class="tes-section-title">COMPUTATION & EFFICIENCY</span>
                      <div class="tes-section-line"></div>
                    </div>

                    <!-- Transistor Board -->
                    <article class="tes-device-row" data-device-id="transistorBoard">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("transistor-board")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">Transistor Board</span>
                            <span class="badge-status badge-status--off" data-field="board-badge">${formatEnergy(2e-10)}</span>
                          </div>
                          <span class="tes-device-desc" data-i18n="device.board.desc">Distributes computational resources between studies. Includes 1 Transistor installed on AImp.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="transistorBoard" data-field="board-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-board" aria-label="Transistor Board info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>

                    <!-- Microprocessor -->
                    <article class="tes-device-row" data-device-id="microprocessor">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("microprocessor")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">Microprocessor</span>
                            <span data-i18n-text class="tes-device-data-pill" data-field="micro-data-pill">Target: AImp</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Strongly increases transistors effect on studies.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="microprocessor" data-count="1" data-field="micro-action-btn">
                          Add
                        </button>
                        <button data-i18n-title data-i18n-text class="btn-secondary" data-action="open-drawer" data-drawer="microprocessor" data-field="micro-configure-btn" style="display: none;" title="Analyze Transistor and Microprocessor bonuses">
                          Analysis
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-micro" aria-label="Microprocessor info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>

                    <!-- Processor (Revealed only if unlocks.processor) -->
                    <article class="tes-device-row" data-device-id="processor" id="device-row-processor" style="display: none;">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("processor")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">Processor</span>
                            <span data-i18n-text class="tes-device-data-pill" data-field="processor-data-pill">+5.0% Study Speed/ea</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Improves the effectiveness of connected devices.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="processor" data-count="1" data-field="processor-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-processor" aria-label="Processor info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>

                    <!-- Overclocker -->
                    <article class="tes-device-row" data-device-id="overclocker" id="device-row-overclocker">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("overclocker")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">Overclocker</span>
                            <span data-i18n-text class="badge-status badge-status--off" data-field="overclock-badge">Ready</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Temporarily accelerates the selected computation.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="overclocker" data-field="overclock-buy-btn">
                          Add
                        </button>
                        <button data-i18n-text class="btn-danger" data-action="open-modal" data-modal="overclock" data-field="overclock-activate-btn" style="display: none;">
                          Activate
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-overclocker" aria-label="Overclocker info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>
                  </div>
                </div>

                <!-- COLUMN 2: Resource Devices -->
                <div class="tes-device-column" id="col-resources">
                  <div class="tes-devices-production"><span data-i18n="devices.production">Energy production</span> <strong data-field="devices-production">0 J/s</strong></div>
                  <!-- Section 1: ENERGY DEVICES -->
                  <div class="tes-device-group" id="group-energy">
                    <div class="tes-section-header">
                      <span data-i18n-text class="tes-section-title">ENERGY DEVICES</span>
                      <div class="tes-section-line"></div>
                    </div>

                    <!-- CRC Gadget -->
                    <article class="tes-device-row" data-device-id="crcGadget">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("crc-gadget")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">CRC Gadget</span>
                            <span class="badge-status badge-status--off" data-field="crc-gadget-badge">${formatEnergy(1e-8)}</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Amplifies Cosmic Radiation Condenser energy output.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="crcGadget" data-field="crc-gadget-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-crc-gadget" aria-label="CRC Gadget info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>

                    <!-- Capacitor -->
                    <article class="tes-device-row" data-device-id="capacitor" id="device-row-capacitor">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("capacitor")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">Capacitor</span>
                            <span data-i18n-text class="tes-device-data-pill" data-field="capacitor-data-pill">+50%/ea (0 owned)</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Amplifies the energy contribution of the entire Algorithm Feature chain.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="capacitor" data-count="1" data-field="capacitor-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-capacitor" aria-label="Capacitor info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>
                  </div>

                  <!-- Section 2: LEARNING INFRASTRUCTURE -->
                  <div class="tes-device-group" id="group-learning">
                    <div class="tes-section-header">
                      <span data-i18n-text class="tes-section-title">LEARNING INFRASTRUCTURE</span>
                      <div class="tes-section-line"></div>
                    </div>

                    <!-- RAM (Replaces Hard Disk; revealed after SO1) -->
                    <article class="tes-device-row" data-device-id="ram" id="device-row-ram" style="display: none;">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("hard-disk")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span class="tes-device-name">RAM</span>
                            <span class="badge-status badge-status--off" data-field="ram-status-badge">0 / 0</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc" data-field="ram-desc">Passively boosts AImp Data (no energy drain).</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button data-i18n-text class="btn-primary" data-action="buy-element" data-element-id="ram" data-count="1" data-field="ram-action-btn">
                          Add
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-ram" aria-label="RAM info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>

                    <!-- Statistics Display -->
                    <article class="tes-device-row" data-device-id="statisticsDisplay" id="device-row-statistics-display">
                      <div class="tes-device-row-left">
                        <img src="${tesIconPath("icon-statistics")}" alt="" class="tes-device-icon" aria-hidden="true" />
                        <div class="tes-device-main-info">
                          <div class="tes-device-title-line">
                            <span data-i18n-text class="tes-device-name">Statistics Display</span>
                            <span class="badge-status badge-status--off" data-field="statistics-display-badge">${formatEnergy(1e-7)}</span>
                          </div>
                          <span data-i18n-text class="tes-device-desc">Unlocks advanced facility statistics and energy production records.</span>
                        </div>
                      </div>
                      <div class="tes-device-row-right">
                        <button class="btn-primary" data-action="buy-element" data-element-id="statisticsDisplay" data-field="statistics-display-action-btn">
                          Add (${formatEnergy(1e-7)})
                        </button>
                        <button data-i18n-aria-label class="btn-icon-only" data-action="show-info" data-topic="device-statistics-display" aria-label="Statistics Display info">
                          <img src="${tesIconPath("icon-info")}" alt="" />
                        </button>
                      </div>
                    </article>
                  </div>
                </div>
              </div>
            </section>

            <!-- TAB 3: SCIENCE -->
            <section class="tes-science-tab" id="tab-science" style="display: none;"></section>

            <!-- TAB 4: PARTICLES (End-of-Science-Era presentation boundary) -->
            <section class="tes-particles-tab" id="tab-particles" style="display: none;">
              <article class="sci-particles-boundary">
                <img src="${tesIconPath("nav-particles")}" alt="" class="sci-particles-icon" aria-hidden="true" />
                <p data-i18n-text class="eyebrow" style="color: var(--tes-cyan);">PARTICLE GENERATOR ONLINE</p>
                <h2 data-i18n-text>Particles Era Unlocked</h2>
                <p data-i18n-text class="muted">You have reached 100e60 J (1e62 J) and activated the Particle Generator. This is the current playable limit of the Science Era build.</p>
                <p data-i18n-text class="muted">Industrial Particle production, Matter, and Entropy systems are deferred to the next era update.</p>
                <div class="sci-particles-summary tabular" data-field="particles-era-summary"></div>
              </article>
            </section>
            <!-- TAB 5: CHALLENGES -->
            <section class="tes-challenges-tab" id="tab-challenges" style="display: none;"></section>
          </div>
        </main>

        <!-- MOBILE HOTKEYS BAR (anchored bottom, horizontally scrollable) -->
        <!-- Mobile contextual ML availability indicator (shown only when ML is ready & card is offscreen) -->
        <button type="button" class="tes-mobile-ml-ready" id="mobile-ml-ready-toast" data-action="scroll-to-ml" style="display: none;">
          <span class="tes-ml-ready-dot" aria-hidden="true"></span>
          <span data-i18n-text>Machine Learning available</span>
        </button>
        <div data-i18n-aria-label class="tes-mobile-hotkeys-bar" id="mobile-hotkeys-bar" role="region" aria-label="Mobile Hotkeys">
          <span data-i18n-text class="tes-mobile-hotkeys-title">Hotkeys</span>
          <div data-i18n-aria-label class="tes-mobile-hotkeys-row" role="group" aria-label="Quick hotkey controls">
            <button data-i18n-aria-label data-i18n-title type="button" class="tes-mobile-hotkey-btn" data-hotkey="A" aria-label="Hold A to study Algorithm Improvement" title="Study A.Imp (A)">
              <span class="tes-mobile-hotkey-key">A</span>
              <span data-i18n-text class="tes-mobile-hotkey-sub">Imp</span>
            </button>
            <button data-i18n-aria-label data-i18n-title type="button" class="tes-mobile-hotkey-btn" data-hotkey="U" aria-label="Hold U to study Algorithm Upgrade" title="Study A.Upg (U)">
              <span class="tes-mobile-hotkey-key">U</span>
              <span data-i18n-text class="tes-mobile-hotkey-sub">Upg</span>
            </button>
            <button data-i18n-aria-label data-i18n-title type="button" class="tes-mobile-hotkey-btn" data-hotkey="R" aria-label="Hold R to study Algorithm Recalculation" title="Study A.Rec (R)">
              <span class="tes-mobile-hotkey-key">R</span>
              <span data-i18n-text class="tes-mobile-hotkey-sub">Rec</span>
            </button>
            <button data-i18n-aria-label data-i18n-title type="button" class="tes-mobile-hotkey-btn" data-hotkey="G" aria-label="Hold G to study Algorithm Redesign" title="Study A.Red (G)">
              <span class="tes-mobile-hotkey-key">G</span>
              <span data-i18n-text class="tes-mobile-hotkey-sub">Red</span>
            </button>
            <button data-i18n-aria-label data-i18n-title type="button" class="tes-mobile-hotkey-btn" data-hotkey="T" aria-label="Press T to install Transistor into A.Imp" title="Install Transistor (T)">
              <span class="tes-mobile-hotkey-key">T</span>
              <span data-i18n-text class="tes-mobile-hotkey-sub">Trs</span>
            </button>
            <button data-i18n-aria-label data-i18n-title type="button" class="tes-mobile-hotkey-btn" data-hotkey="M" aria-label="Press M to run Machine Learning" title="Machine Learning (M)">
              <span class="tes-mobile-hotkey-key">M</span>
              <span class="tes-mobile-hotkey-sub">ML</span>
            </button>
          </div>
        </div>

        <!-- CONTEXTUAL HOTKEY HINT (non-blocking, auto-dismiss) -->
        <div class="tes-hotkey-hint-toast" id="tes-hotkey-hint" role="status" aria-live="polite" style="display: none;">
          <span class="tes-hotkey-hint-toast-text" data-field="hotkey-hint-text"></span>
          <button data-i18n-aria-label data-i18n-text type="button" class="tes-hotkey-hint-toast-close" data-action="dismiss-hotkey-hint" aria-label="Dismiss hint">&times;</button>
        </div>

        <!-- CHALLENGES MODALS HOST -->
        <div id="ch-modals-host"></div>

        <!-- DRAWERS & MODALS CONTAINER -->
        <div id="tes-drawers-container"></div>
        <div id="tes-popover-container"></div>
        <div class="tes-popover tes-first-study-level-tip" data-field="first-study-level-tip" role="status" hidden></div>

        <!-- NARRATIVE MILESTONE MODAL OVERLAY -->
        <div class="tes-narrative-overlay" id="narrative-overlay" aria-hidden="true" role="dialog" aria-modal="true">
          <div class="tes-narrative-modal" id="narrative-modal">
            <h3 class="tes-narrative-title" id="narrative-title"></h3>
            <div class="tes-narrative-body" id="narrative-body"></div>
            <div class="tes-narrative-actions" id="narrative-actions"></div>
          </div>
        </div>

        <div class="tes-narrative-overlay" id="story-overlay" aria-hidden="true" data-action="close-story">
          <div class="tes-narrative-modal tes-story-modal" role="dialog" aria-modal="true" aria-labelledby="story-title">
            <div class="tes-story-header">
              <h3 class="tes-narrative-title" id="story-title" data-i18n="nav.story">Story</h3>
              <button type="button" class="btn-icon-only" data-action="close-story" data-i18n-aria-label="common.close" aria-label="Close">&times;</button>
            </div>
            <div class="tes-story-layout">
              <nav class="tes-story-sidebar" id="story-entries" data-i18n-aria-label="story.entries" aria-label="Discovered stories"></nav>
              <div class="tes-story-reader" id="story-reader" tabindex="0">
                <h4 class="tes-narrative-title" id="story-entry-title" hidden></h4>
                <div class="tes-narrative-body" id="story-body"></div>
                <div class="tes-narrative-actions" id="story-pagination" hidden>
                  <button type="button" class="btn-secondary" data-action="story-previous" data-i18n="story.previous">Previous page</button>
                  <button type="button" class="btn-secondary" data-action="story-next" data-i18n="story.next">Next page</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- DEDICATED LIGHTWEIGHT TUTORIAL / INSTRUCTIONAL MODAL OVERLAY -->
        <div class="tes-tutorial-overlay" id="tutorial-modal-overlay" data-tut-action="backdrop" aria-hidden="true" role="dialog" aria-modal="true" aria-labelledby="tutorial-modal-title">
          <div class="tes-tutorial-modal" id="tutorial-modal">
            <div class="tes-tutorial-header">
              <div class="tes-tutorial-head-left">
                <div class="tes-tutorial-badge-row">
                  <svg class="tes-tutorial-bulb" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M9 18h6" />
                    <path d="M10 22h4" />
                    <path d="M12 2a7 7 0 0 0-4 12.74c.58.43 1 1.07 1 1.79V17h6v-.47c0-.72.42-1.36 1-1.79A7 7 0 0 0 12 2z" />
                  </svg>
                  <span data-i18n-text class="tes-tutorial-pill" id="tutorial-modal-pill">TUTORIAL</span>
                </div>
                <h3 class="tes-tutorial-title" id="tutorial-modal-title"></h3>
              </div>
              <button data-i18n-aria-label data-i18n-text type="button" class="tes-tutorial-close" data-tut-action="close" aria-label="Close tutorial">&times;</button>
            </div>
            <div class="tes-tutorial-body" id="tutorial-modal-body"></div>
            <div class="tes-tutorial-footer">
              <label class="tes-tutorial-checkbox">
                <input type="checkbox" id="tutorial-modal-checkbox" data-tut-action="toggle-auto-open-tutorials" />
                <span data-i18n-text id="tutorial-modal-checkbox-label">Don't automatically show new tutorials</span>
              </label>
              <button data-i18n-text type="button" class="btn-primary" id="tutorial-modal-got-it" data-tut-action="got-it">Got it</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Bind local listeners for News hover pause & continuous marquee chaining
    const newsBox = container.querySelector("#news-ticker");
    const newsContentEl = container.querySelector('[data-field="news-content"]');
    if (newsBox) {
      const setPaused = (paused) => {
        isNewsPaused = paused;
        newsBox.classList.toggle("tes-news-ticker--paused", paused);
      };
      newsBox.addEventListener("mouseenter", () => setPaused(true));
      newsBox.addEventListener("mouseleave", () => setPaused(false));
      newsBox.addEventListener("focusin", () => setPaused(true));
      newsBox.addEventListener("focusout", () => setPaused(false));
    }
    if (newsContentEl) {
      newsContentEl.addEventListener("animationend", () => {
        advanceWeightedNews();
      });
    }

    // Bind hover listeners for Energy Dynamics tooltip / popover
    const netItem = container.querySelector("#energy-net-item");
    const energyInfoBtn = container.querySelector(
      '[data-action="show-info"][data-topic="energy-summary"]',
    );
    let energyHoverTimer = null;

    const handleEnergyHoverEnter = (e) => {
      clearTimeout(energyHoverTimer);
      showInfoPopover("energy-summary", e.currentTarget, true);
    };

    const handleEnergyHoverLeave = () => {
      energyHoverTimer = setTimeout(() => {
        closeHoverPopover();
      }, 200);
    };

    if (netItem) {
      netItem.addEventListener("mouseenter", handleEnergyHoverEnter);
      netItem.addEventListener("mouseleave", handleEnergyHoverLeave);
    }
    if (energyInfoBtn) {
      energyInfoBtn.addEventListener("mouseenter", handleEnergyHoverEnter);
      energyInfoBtn.addEventListener("mouseleave", handleEnergyHoverLeave);
    }

    cacheDomElements();
    applyI18nAttributes(container);
    isMounted = true;
  }

  let dom = null;
  let lastActiveDrawer = null;
  let renderedLanguage = null;
  let lastRenderedState = null;
  const lastWrittenText = new WeakMap();
  const lastWrittenHtml = new WeakMap();
  const lastWrittenTitle = new WeakMap();

  function clearDomWriteCaches() {
    domCacheEpoch += 1;
  }

  let domCacheEpoch = 0;
  function setElText(el, val) {
    if (!el) return;
    const str = String(val);
    const prev = lastWrittenText.get(el);
    if (prev && prev.epoch === domCacheEpoch && prev.val === str) return;
    el.textContent = str;
    lastWrittenHtml.delete(el);
    lastWrittenText.set(el, { epoch: domCacheEpoch, val: str });
  }

  function setElHtml(el, html) {
    if (!el) return;
    const str = String(html);
    const prev = lastWrittenHtml.get(el);
    if (prev && prev.epoch === domCacheEpoch && prev.val === str) return;
    el.innerHTML = str;
    lastWrittenText.delete(el);
    lastWrittenHtml.set(el, { epoch: domCacheEpoch, val: str });
  }

  function setElTitle(el, title) {
    if (!el) return;
    const str = String(title ?? "");
    const prev = lastWrittenTitle.get(el);
    if (prev && prev.epoch === domCacheEpoch && prev.val === str) return;
    if (el.getAttribute?.("title") !== str) {
      el.title = str;
    }
    lastWrittenTitle.set(el, { epoch: domCacheEpoch, val: str });
  }

  function cacheDomElements() {
    dom = {
      navTabs: Array.from(container.querySelectorAll(".tes-nav-tab")),
      tabEnergy: container.querySelector("#tab-energy"),
      tabDevices: container.querySelector("#tab-devices"),
      tabScience: container.querySelector("#tab-science"),
      tabParticles: container.querySelector("#tab-particles"),
      tabChallenges: container.querySelector("#tab-challenges"),
      navTabScience: container.querySelector("#nav-tab-science"),
      navTabDevices: container.querySelector("#nav-tab-devices"),
      devicesNavIndicator: container.querySelector('[data-field="devices-nav-indicator"]'),
      navScienceLabel: container.querySelector('[data-field="nav-science-label"]'),
      navTabParticles: container.querySelector("#nav-tab-particles"),
      navParticlesLabel: container.querySelector('[data-field="nav-particles-label"]'),
      navTabChallenges: container.querySelector("#nav-tab-challenges"),
      navChallengesLabel: container.querySelector('[data-field="nav-challenges-label"]'),
      railRowSp: container.querySelector("#rail-row-sp"),
      railSp: container.querySelector('[data-field="rail-sp"]'),
      railRowQuarks: container.querySelector("#rail-row-quarks"),
      railQuarks: container.querySelector('[data-field="rail-quarks"]'),
      energySynthCta: container.querySelector("#energy-synth-cta"),
      energySynthPreview: container.querySelector('[data-field="energy-synth-preview"]'),
      energyEraLabel: container.querySelector(".tes-energy-era-label"),
      particlesSummary: container.querySelector('[data-field="particles-era-summary"]'),

      railFacilityLevel: container.querySelector(
        '[data-field="rail-facility-level"]',
      ),
      railDataFraction: container.querySelector(
        '[data-field="rail-data-fraction"]',
      ),
      railDataBar: container.querySelector('[data-field="rail-data-bar"]'),
      railEnergy: container.querySelector('[data-field="rail-energy"]'),
      railSpRow: container.querySelector("#rail-row-sp"),
      railSp: container.querySelector('[data-field="rail-sp"]'),

      devBtn: container.querySelector('[data-field="dev-mode-btn"]'),
      devBtnLabel: container.querySelector('[data-field="dev-btn-label"]'),
      newsTicker: container.querySelector("#news-ticker"),
      newsContent: container.querySelector('[data-field="news-content"]'),

      storedEnergyMain: container.querySelector(
        '[data-field="stored-energy-main"]',
      ),
      energyNetItem: container.querySelector("#energy-net-item"),
      energyNet: container.querySelector('[data-field="energy-net"]'),
      crcGrossLabel: container.querySelector('[data-field="crc-gross-label"]'),
      crcRate: container.querySelector('[data-field="crc-rate"]'),
      devicesProduction: container.querySelector('[data-field="devices-production"]'),
      crcGrowth: container.querySelector('[data-field="crc-growth"]'),
      crcLevelMult: container.querySelector('[data-field="crc-level-mult"]'),
      btnStats: container.querySelector("#btn-stats"),
      synthTeaserCard: container.querySelector("#synth-teaser-card"),
      narrativeOverlay: container.querySelector("#narrative-overlay"),
      narrativeModal: container.querySelector("#narrative-modal"),
      storyOverlay: container.querySelector("#story-overlay"),
      storyButton: container.querySelector("#btn-story"),
      storyEntries: container.querySelector("#story-entries"),
      storyReader: container.querySelector("#story-reader"),
      storyTitle: container.querySelector("#story-entry-title"),
      storyBody: container.querySelector("#story-body"),
      storyPagination: container.querySelector("#story-pagination"),
      tutorialOverlay: container.querySelector("#tutorial-modal-overlay"),
      tutorialPill: container.querySelector("#tutorial-modal-pill"),
      tutorialTitle: container.querySelector("#tutorial-modal-title"),
      tutorialBody: container.querySelector("#tutorial-modal-body"),
      tutorialCheckbox: container.querySelector("#tutorial-modal-checkbox"),
      tutorialCheckboxLabel: container.querySelector("#tutorial-modal-checkbox-label"),
      tutorialGotIt: container.querySelector("#tutorial-modal-got-it"),
      narrativeTitle: container.querySelector("#narrative-title"),
      narrativeBody: container.querySelector("#narrative-body"),
      narrativeActions: container.querySelector("#narrative-actions"),

      energyEraSection: container.querySelector('.tes-energy-era-section'),
      energyEraPercent: container.querySelector('[data-field="energy-era-percent"]'),
      energyEraFill: container.querySelector('[data-field="energy-era-fill"]'),
      energyEraTrack: container.querySelector('.tes-energy-era-track'),

      aimpTitle: container.querySelector('[data-field="aimp-title"]'),
      aimpStudyBtn: container.querySelector('[data-field="aimp-study-btn"]'),
      aimpDur: container.querySelector('[data-field="aimp-dur"]'),
      aimpRing: container.querySelector('[data-field="aimp-progress-ring"]'),
      aimpAutoBadge: container.querySelector('[data-field="aimp-auto-badge"]'),
      aimpImproveBtn: container.querySelector('[data-field="aimp-improve-btn"]'),
      aimpImproveBadge: container.querySelector('[data-field="aimp-improve-badge"]'),
      aimpImproveMilestone: container.querySelector('[data-field="aimp-improve-milestone"]'),
      aimpInstallTransistor: container.querySelector('[data-field="aimp-install-transistor"]'),
      aimpTransistorCost: container.querySelector('[data-field="aimp-transistor-cost"]'),

      aupgRow: container.querySelector("#study-row-aupg"),
      aupgUnit: container.querySelector("#study-unit-aupg"),
      guidanceCard: container.querySelector('[data-field="guidance-card"]'),
      guidanceToggle: container.querySelector('[data-field="guidance-toggle"]'),
      guidanceTitle: container.querySelector('[data-field="guidance-header-label"]'),
      voiceGuidance: container.querySelector('[data-field="voice-guidance"]'),
      milestonesCard: container.querySelector('[data-field="milestones-card"]'),
      milestonesToggle: container.querySelector('[data-field="milestones-toggle"]'),
      milestonesHeaderLabel: container.querySelector('[data-field="milestones-header-label"]'),
      nextMilestone: container.querySelector('[data-field="next-milestone"]'),
      nextMilestoneLabel: container.querySelector('[data-field="next-milestone-label"]'),
      nextMilestoneValue: container.querySelector('[data-field="next-milestone-value"]'),
      aupgTitle: container.querySelector('[data-field="aupg-title"]'),
      aupgDur: container.querySelector('[data-field="aupg-dur"]'),
      aupgCost: container.querySelector('[data-field="aupg-cost"]'),
      aupgLockedHint: container.querySelector('[data-field="aupg-locked-hint"]'),
      aupgRing: container.querySelector('[data-field="aupg-progress-ring"]'),
      aupgAutoBadge: container.querySelector('[data-field="aupg-auto-badge"]'),
      aupgBtn: container.querySelector('[data-field="aupg-study-btn"]'),
      aupgImproveBtn: container.querySelector('[data-field="aupg-improve-btn"]'),
      aupgImproveBadge: container.querySelector('[data-field="aupg-improve-badge"]'),
      aupgImproveMilestone: container.querySelector('[data-field="aupg-improve-milestone"]'),
      aupgInstallTransistor: container.querySelector('[data-field="aupg-install-transistor"]'),
      aupgTransistorCost: container.querySelector('[data-field="aupg-transistor-cost"]'),

      arecUnit: container.querySelector('#study-unit-arec'),
      arecRow: container.querySelector("#study-row-arec"),
      arecTitle: container.querySelector('[data-field="arec-title"]'),
      arecDur: container.querySelector('[data-field="arec-dur"]'),
      arecCost: container.querySelector('[data-field="arec-cost"]'),
      arecLockedHint: container.querySelector('[data-field="arec-locked-hint"]'),
      arecRing: container.querySelector('[data-field="arec-progress-ring"]'),
      arecAutoBadge: container.querySelector('[data-field="arec-auto-badge"]'),
      arecBtn: container.querySelector('[data-field="arec-study-btn"]'),
      arecImproveBtn: container.querySelector('[data-field="arec-improve-btn"]'),
      arecImproveBadge: container.querySelector('[data-field="arec-improve-badge"]'),
      arecImproveMilestone: container.querySelector('[data-field="arec-improve-milestone"]'),
      arecInstallTransistor: container.querySelector('[data-field="arec-install-transistor"]'),
      arecTransistorCost: container.querySelector('[data-field="arec-transistor-cost"]'),

      aredUnit: container.querySelector('#study-unit-ared'),
      aredRow: container.querySelector("#study-row-ared"),
      aredTitle: container.querySelector('[data-field="ared-title"]'),
      aredDur: container.querySelector('[data-field="ared-dur"]'),
      aredCost: container.querySelector('[data-field="ared-cost"]'),
      aredRing: container.querySelector('[data-field="ared-progress-ring"]'),
      aredAutoBadge: container.querySelector('[data-field="ared-auto-badge"]'),
      aredBtn: container.querySelector('[data-field="ared-study-btn"]'),
      aredImproveBtn: container.querySelector('[data-field="ared-improve-btn"]'),
      aredImproveBadge: container.querySelector('[data-field="ared-improve-badge"]'),
      aredImproveMilestone: container.querySelector('[data-field="ared-improve-milestone"]'),
      aredInstallTransistor: container.querySelector('[data-field="ared-install-transistor"]'),
      aredTransistorCost: container.querySelector('[data-field="ared-transistor-cost"]'),

      bpStudyUnit: container.querySelector("#study-unit-backpropagator"),
      bpStudyRow: container.querySelector("#study-row-backpropagator"),
      bpStudyTitle: container.querySelector('[data-field="bp-study-title"]'),
      bpStudyDesc: container.querySelector('[data-field="bp-study-desc"]'),
      bpStudyCostHint: container.querySelector('[data-field="bp-study-cost-hint"]'),
      bpStudyBtn: container.querySelector('[data-field="bp-study-btn"]'),

      mlCard: container.querySelector(".tes-ml-card"),
      mlLevelRange: container.querySelector('[data-field="ml-level-range"]'),
      firstStudyLevelTip: container.querySelector('[data-field="first-study-level-tip"]'),
      previousStudyDurations: {},
      mlProgressText: container.querySelector(
        '[data-field="ml-progress-text"]',
      ),
      mlDataCurrent: container.querySelector('[data-field="ml-data-current"]'),
      mlDataReq: container.querySelector('[data-field="ml-data-req"]'),
      mlProgressBar: container.querySelector('[data-field="ml-progress-bar"]'),
      mlBtn: container.querySelector('[data-field="ml-action-btn"]'),

      foCard: container.querySelector("#fo-card"),
      foTitle: container.querySelector('[data-field="fo-title"]'),
      foProgressText: container.querySelector('[data-field="fo-progress-text"]'),
      foProgressBar: container.querySelector('[data-field="fo-progress-bar"]'),
      foReqLevel: container.querySelector('[data-field="fo-req-level"]'),
      foCurBonus: container.querySelector('[data-field="fo-cur-bonus"]'),
      foNextBonus: container.querySelector('[data-field="fo-next-bonus"]'),
      foBtn: container.querySelector('[data-field="fo-action-btn"]'),

      filterPills: Array.from(container.querySelectorAll(".tes-filter-pill")),
      toggleShowAdded: container.querySelector("#toggle-show-added"),
      toggleShowUnavailable: container.querySelector(
        "#toggle-show-unavailable",
      ),
      filterCounts: {
        all: container.querySelector('[data-field="filter-all-btn"]'),
        automation: container.querySelector(
          '[data-field="filter-automation-btn"]',
        ),
        computation: container.querySelector(
          '[data-field="filter-computation-btn"]',
        ),
        energy: container.querySelector('[data-field="filter-energy-btn"]'),
        learning: container.querySelector('[data-field="filter-learning-btn"]'),
      },

      groups: {
        automation: container.querySelector("#group-automation"),
        computation: container.querySelector("#group-computation"),
        energy: container.querySelector("#group-energy"),
        learning: container.querySelector("#group-learning"),
      },

      deviceRows: {},
      deviceControls: {},

      drawersContainer: container.querySelector("#tes-drawers-container"),
      popoverContainer: container.querySelector("#tes-popover-container"),
      mobileHotkeysBar: container.querySelector("#mobile-hotkeys-bar"),
      railMlReadyBtn: container.querySelector("#rail-ml-ready-btn"),
      mobileMlReadyToast: container.querySelector("#mobile-ml-ready-toast"),
      shellEl: container.querySelector(".tes-shell"),
      mobileHotkeyBtns: Array.from(container.querySelectorAll(".tes-mobile-hotkey-btn")),
    };

    const deviceIds = [
      "autoCalculator_AImp",
      "autoCalculator_AUpg",
      "autoCalculator_ARec",
      "autoCalculator_ARed",
      "transistorBoard",
      "microprocessor",
      "processor",
      "overclocker",
      "crcGadget",
      "capacitor",
      "ram",
      "statisticsDisplay",
    ];

    deviceIds.forEach((id) => {
      const row = container.querySelector(`[data-device-id="${id}"]`);
      if (row) {
        dom.deviceRows[id] = row;
        switch (id) {
          case "autoCalculator_AImp":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="chip-aimp-badge"]'),
              actionBtn: row.querySelector(
                '[data-field="chip-aimp-action-btn"]',
              ),
            };
            break;
          case "autoCalculator_AUpg":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="chip-aupg-badge"]'),
              actionBtn: row.querySelector(
                '[data-field="chip-aupg-action-btn"]',
              ),
            };
            break;
          case "autoCalculator_ARec":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="chip-arec-badge"]'),
              actionBtn: row.querySelector(
                '[data-field="chip-arec-action-btn"]',
              ),
            };
            break;
          case "autoCalculator_ARed":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="chip-ared-badge"]'),
              actionBtn: row.querySelector(
                '[data-field="chip-ared-action-btn"]',
              ),
            };
            break;
          case "transistorBoard":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="board-badge"]'),
              actionBtn: row.querySelector('[data-field="board-action-btn"]'),
            };
            break;
          case "microprocessor":
            dom.deviceControls[id] = {
              pill: row.querySelector('[data-field="micro-data-pill"]'),
              actionBtn: row.querySelector('[data-field="micro-action-btn"]'),
            };
            break;
          case "processor":
            dom.deviceControls[id] = {
              pill: row.querySelector('[data-field="processor-data-pill"]'),
              actionBtn: row.querySelector(
                '[data-field="processor-action-btn"]',
              ),
            };
            break;
          case "overclocker":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="overclock-badge"]'),
              buyBtn: row.querySelector('[data-field="overclock-buy-btn"]'),
              actBtn: row.querySelector(
                '[data-field="overclock-activate-btn"]',
              ),
            };
            break;
          case "crcGadget":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="crc-gadget-badge"]'),
              actionBtn: row.querySelector(
                '[data-field="crc-gadget-action-btn"]',
              ),
            };
            break;
          case "capacitor":
            dom.deviceControls[id] = {
              pill: row.querySelector('[data-field="capacitor-data-pill"]'),
              actionBtn: row.querySelector(
                '[data-field="capacitor-action-btn"]',
              ),
            };
            break;
          case "ram":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="ram-status-badge"]'),
              desc: row.querySelector('[data-field="ram-desc"]'),
              actionBtn: row.querySelector('[data-field="ram-action-btn"]'),
            };
            break;
          case "statisticsDisplay":
            dom.deviceControls[id] = {
              badge: row.querySelector('[data-field="statistics-display-badge"]'),
              actionBtn: row.querySelector(
                '[data-field="statistics-display-action-btn"]',
              ),
            };
            break;
        }
      }
    });
  }

  function updateDynamicValues(state) {
    if (!dom) cacheDomElements();
    const config = engine.config;

    const mlRevealed = isMachineLearningRevealed(state) || Boolean(state.devMode);
    const dataCard = dom.railDataFraction.closest('[data-field="rail-data-card"]');
    dataCard.hidden = !mlRevealed;
    dom.mlCard.hidden = !mlRevealed;
    const panelStatus = dom.mlCard.querySelector('[data-field="ml-panel-status"]');
    if (panelStatus) {
      panelStatus.classList.remove("tes-ml-panel--powered");
      setElText(panelStatus, t("ml.eyebrow", null, "COMPUTER LEARNING"));
    }

    // 1. Facility Rail Values (Always visible on all screens)
    const compLevel = state.computerLevel ?? 1;
    setElText(dom.railFacilityLevel, t("rail.level", { level: compLevel }, `Level ${compLevel}`));
    setElText(dom.mlLevelRange, t("ml.levelRange", { current: compLevel, next: compLevel + 1 }, "Level {current} → {next}"));
    const currentData = calculateEffectiveAvailableData(state, config);
    const reqData = calculateRequiredDataForNextComputerLevel(
      compLevel,
      config,
      state,
    );
    setElText(
      dom.railDataFraction,
      `${formatInteger(currentData)} / ${formatInteger(reqData)}`,
    );
    const guidance = getOpeningGuidance(state, reqData, currentData);
    const guidanceExpanded = state.ui?.guidanceExpanded !== false;
    if (dom.guidanceCard) {
      dom.guidanceCard.classList.toggle("tes-milestones-card--collapsed", !guidanceExpanded);
      dom.guidanceToggle?.setAttribute("aria-expanded", String(guidanceExpanded));
      if (dom.voiceGuidance) dom.voiceGuidance.hidden = !guidanceExpanded;
      setElText(dom.guidanceTitle, t("voice.title", null, "Mysterious Guidance"));
      setElText(dom.voiceGuidance, guidance);
    }
    const milestoneInfo = getNextMilestoneInfo(state, config);
    if (dom.milestonesCard) {
      dom.milestonesCard.hidden = !milestoneInfo;
      if (milestoneInfo) {
        const expanded = state.ui?.milestonesExpanded !== false;
        if (dom.nextMilestone) dom.nextMilestone.hidden = !expanded;
        dom.milestonesCard.classList.toggle("tes-milestones-card--collapsed", !expanded);
        dom.milestonesToggle?.setAttribute("aria-expanded", String(expanded));
        setElText(dom.milestonesHeaderLabel, milestoneInfo.header);
        setElText(dom.nextMilestoneLabel, milestoneInfo.label);
        setElText(dom.nextMilestoneValue, milestoneInfo.value);
      }
    }
    const dataRatio = Math.min(100, Math.max(0, (currentData / reqData) * 100));
    if (dom.railDataBar) {
      const ratioStr = `${dataRatio.toFixed(1)}%`;
      if (dom.railDataBar.style.width !== ratioStr)
        dom.railDataBar.style.width = ratioStr;
    }
    ensureMlOffscreenListeners();
    updateMlOffscreenIndicators(state);
    setElText(dom.railEnergy, formatEnergy(state.energy));

    // Science Points rail row if unlocked
    if (dom.railSpRow) {
      if ((state.sciencePoints ?? 0) > 0 || state.unlocks?.science) {
        if (dom.railSpRow.style.display !== "flex")
          dom.railSpRow.style.display = "flex";
        setElText(dom.railSp, `${formatInteger(state.sciencePoints ?? 0)} SP`);
      } else if (dom.railSpRow.style.display !== "none") {
        dom.railSpRow.style.display = "none";
      }
    }

    // Dev Mode Button & Cheats Indicator
    if (dom.devBtn && dom.devBtnLabel) {
      const targetTxt = state.devMode ? "DEV: ON (FORCE)" : "DEV MODE";
      setElText(dom.devBtnLabel, targetTxt);
      dom.devBtn.classList.toggle(
        "btn-utility--active",
        Boolean(state.devMode),
      );
    }

    // Statistics Utility Button Availability (Part 3.1)
    if (dom.btnStats) {
      const isOwned = (((state.devices?.statisticsDisplay?.owned ?? state.devices?.statisticsDisplay) ?? 0) >= 1);
      const statsUnlocked = Boolean(isOwned || state.devMode);
      if (statsUnlocked) {
        dom.btnStats.disabled = false;
        setElTitle(dom.btnStats, isPtBr() ? "Estatísticas da Simulação" : "Simulation Statistics");
        dom.btnStats.classList.remove("btn-utility--disabled", "tes-nav-tab--disabled");
      } else {
        dom.btnStats.disabled = true;
        setElTitle(dom.btnStats, isPtBr() ? "Requer Painel de Estatísticas" : "Requires Statistics Display");
        dom.btnStats.classList.add("btn-utility--disabled", "tes-nav-tab--disabled");
      }
    }

    // Narrative Milestone Triggers Check (Part 2) & Progressive Tutorials
    checkNarrativeTriggers(state);
    checkTutorialTriggers(state);
    flushPendingHotkeyHint();
    const firstStudyButton = dom.aimpStudyBtn;
    if (firstStudyButton) {
      const firstStudyPending = state.narrative.introCompleted && !state.discovery.firstImprovementCompleted;
      const modalOpen = activeNarrativeMilestone || activeTutorialArticleId || activeDrawer || storySelection ||
        scienceController?.isPlanning() || challengesController?.hasOpenModal() ||
        globalThis.__TES_TELEMETRY__?.isModalOpen?.() || document.querySelector("dialog[open]");
      firstStudyButton.classList.toggle("tes-first-study-pulse", firstStudyPending);
      firstStudyButton.classList.toggle("tes-first-study-pulse--paused", Boolean(modalOpen || state.ui?.activeTab !== "energy"));
    }

    // Update Mobile Hotkeys bar visibility & live unlocked states (no DOM rebuild)
    if (dom.mobileHotkeysBar) {
      const showHotkeys = state.settings?.showMobileHotkeys !== false;
      dom.mobileHotkeysBar.classList.toggle("tes-mobile-hotkeys-bar--enabled", showHotkeys);
      if (dom.shellEl) dom.shellEl.classList.toggle("tes-shell--has-hotkeys", showHotkeys);
      if (showHotkeys && dom.mobileHotkeyBtns?.length) {
        const mlReady = mlRevealed && big(currentData ?? 0).gte(reqData);
        const boardOk = Boolean(state.devices?.transistorBoard?.owned);
        const unlockMap = {
          A: true,
          U: Boolean(state.unlocks?.AUpg),
          R: Boolean(state.unlocks?.ARec),
          G: Boolean(state.unlocks?.ARed),
          T: boardOk,
          M: mlReady,
        };
        dom.mobileHotkeyBtns.forEach((btn) => {
          const hk = (btn.dataset.hotkey || "").toUpperCase();
          const available = Boolean(unlockMap[hk]);
          const key = getHotkey(state, hk);
          const label = t(`hotkeys.action.${hk}`, null, HOTKEY_ACTIONS[hk]);
          setElText(btn.querySelector(".tes-mobile-hotkey-key"), key);
          setElTitle(btn, `${label} (${key})`);
          btn.setAttribute("aria-label", `${label} (${key})`);
          btn.hidden = hk === "M" ? !mlRevealed : hk !== "A" && !available;
          btn.disabled = !available;
          btn.classList.toggle("tes-mobile-hotkey-btn--locked", !available);
          btn.classList.toggle("tes-mobile-hotkey-btn--ready", hk === "M" && mlReady);
          btn.classList.toggle("tes-mobile-hotkey-btn--held", Boolean(engine.heldHotkeys?.has?.(hk)));
        });
      }
    }

    // Keep discovery encyclopedia list synced monotonically
    syncDiscoveredMechanics(state, config);

    // Tab Switching Display (enforce Devices unlock consistently)
    const devicesUnlocked = isDevicesUnlocked(state);
    const canVisitDevices = devicesUnlocked || Boolean(state.devMode);
    if (dom.navTabDevices) {
      dom.navTabDevices.disabled = !canVisitDevices;
      dom.navTabDevices.classList.toggle("tes-nav-tab--disabled", !canVisitDevices);
      setElTitle(
        dom.navTabDevices,
        canVisitDevices
          ? t("nav.devicesTitleUnlocked", null, "Devices & Hardware")
          : t("nav.devicesTitleLocked", null, "Unlocks after your first Machine Learning."),
      );
      dom.navTabDevices.setAttribute(
        "aria-label",
        canVisitDevices
          ? t("nav.devices", null, "Devices")
          : t("nav.devicesAriaLocked", null, "Devices locked. Unlocks after your first Machine Learning."),
      );
      // Persistent highlight on Devices once unlocked until the player clicks it for the first time
      // Defer while narrative modal (especially first-ML SYSTEM UPDATE) is pending/open so the player sees it
      const deferDevicesHighlight = Boolean(activeNarrativeMilestone || isPendingFirstMlNarrative(state));
      const needsFirstDevicesVisit = devicesUnlocked && !state.discovery?.devicesVisited && !deferDevicesHighlight;
      dom.navTabDevices.classList.toggle("tes-nav-tab--first-unlock", needsFirstDevicesVisit);
      let newBadge = dom.navTabDevices.querySelector(".tes-discovery-badge--devices");
      if (needsFirstDevicesVisit) {
        if (!newBadge && typeof document !== "undefined") {
          newBadge = document.createElement("span");
          newBadge.className = "tes-discovery-badge tes-discovery-badge--devices";
          dom.navTabDevices.appendChild(newBadge);
        }
        if (newBadge) setElText(newBadge, t("nav.new", null, "NEW"));
      } else if (newBadge) {
        newBadge.remove();
      }
    }
    if (dom.devicesNavIndicator) {
      if (!devicesUnlocked) {
        dom.devicesNavIndicator.style.display = "none";
        dom.devicesNavIndicator.className = "tes-nav-indicator";
      } else {
        const indicatorIds = [
          "autoCalculator_AImp",
          "autoCalculator_AUpg",
          "autoCalculator_ARec",
          "autoCalculator_ARed",
          "transistorBoard",
          "transistor",
          "microprocessor",
          "overclocker",
          "crcGadget",
          "capacitor",
          "processor",
          "ram",
          "statisticsDisplay",
        ];
        let hasUnownedAffordable = false;
        let hasRepeatableAffordable = false;
        for (const id of indicatorIds) {
          const el = getElement(id);
          if (!el) continue;
          const ev = evaluateElement(el, state, config, 1);
          if (!ev || !ev.isRevealed || !ev.strictUnlocked || ev.challengeBlocked || !ev.canAfford) continue;
          if (!ev.naturallyEligible) continue;
          if (ev.owned === 0) {
            hasUnownedAffordable = true;
            break;
          }
          if (!ev.unique) {
            hasRepeatableAffordable = true;
          }
        }
        if (hasUnownedAffordable) {
          dom.devicesNavIndicator.style.display = "inline-block";
          const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
          dom.devicesNavIndicator.className = reduced
            ? "tes-nav-indicator tes-nav-indicator--static"
            : "tes-nav-indicator tes-nav-indicator--pulse";
          setElTitle(dom.devicesNavIndicator, translateCopy("New affordable device available"));
        } else if (hasRepeatableAffordable) {
          dom.devicesNavIndicator.style.display = "inline-block";
          dom.devicesNavIndicator.className = "tes-nav-indicator tes-nav-indicator--static";
          setElTitle(dom.devicesNavIndicator, translateCopy("Upgrade affordable"));
        } else {
          dom.devicesNavIndicator.style.display = "none";
          dom.devicesNavIndicator.className = "tes-nav-indicator";
        }
      }
    }

    if ((state.ui?.activeTab || "energy") === "devices" && !canVisitDevices) {
      state.ui.activeTab = "energy";
    }
    const activeTab = state.ui?.activeTab || "energy";
    if (dom.tabEnergy) {
      const showEnergy = activeTab === "energy";
      const curDisplay = dom.tabEnergy.style.display;
      if (showEnergy && curDisplay !== "flex")
        dom.tabEnergy.style.display = "flex";
      else if (!showEnergy && curDisplay !== "none")
        dom.tabEnergy.style.display = "none";
    }
    if (dom.tabDevices) {
      const showDevices = activeTab === "devices";
      const curDisplay = dom.tabDevices.style.display;
      if (showDevices && curDisplay !== "flex")
        dom.tabDevices.style.display = "flex";
      else if (!showDevices && curDisplay !== "none")
        dom.tabDevices.style.display = "none";
    }
    dom.navTabs.forEach((tabBtn) => {
      tabBtn.classList.toggle(
        "tes-nav-tab--active",
        tabBtn.dataset.tab === activeTab,
      );
    });

    // 2. Tab-Conditional Execution: Only update active tab to prevent lag!
    // Update Science / Particles nav tabs & rail currencies
    const sciUnlocked = Boolean(state.science?.unlocked || scienceController?.isPlanning?.());
    if (dom.navTabScience) {
      dom.navTabScience.disabled = !sciUnlocked;
      dom.navTabScience.classList.toggle("tes-nav-tab--disabled", !sciUnlocked);
      if (dom.navScienceLabel) setElText(dom.navScienceLabel, sciUnlocked ? translateCopy("Science") : "???");
      setElTitle(dom.navTabScience, sciUnlocked ? translateCopy("Science Tree & Automation") : (isPtBr() ? "Alcance 100% de energia armazenada" : "Reach 100% Stored Energy"));
    }
    const partUnlocked = Boolean(state.science?.particlesUnlocked);
    if (dom.navTabParticles) {
      dom.navTabParticles.disabled = !partUnlocked;
      dom.navTabParticles.classList.toggle("tes-nav-tab--disabled", !partUnlocked);
      if (dom.navParticlesLabel) setElText(dom.navParticlesLabel, partUnlocked ? translateCopy("Particles") : "???");
      setElTitle(dom.navTabParticles, partUnlocked ? translateCopy("Particles Era") : translateCopy("Locked"));
    }
    if (dom.railRowSp) {
      dom.railRowSp.style.display = state.science?.unlocked ? "flex" : "none";
      if (state.science?.unlocked && dom.railSp) {
        const usedSp = computeBuildCost(state.science?.activePerks ?? []);
        const freeSp = Math.max(0, (state.science?.totalSp ?? 0) - usedSp);
        setElText(dom.railSp, `${freeSp} SP`);
      }
    }
    if (dom.railRowQuarks) {
      dom.railRowQuarks.style.display = state.science?.unlocked ? "flex" : "none";
      if (state.science?.unlocked && dom.railQuarks) {
        setElText(dom.railQuarks, formatNumber(state.science?.quarks ?? 0, 2));
      }
    }
    if (dom.tabScience) {
      const showSci = activeTab === "science";
      dom.tabScience.style.display = showSci ? "flex" : "none";
    }
    if (dom.tabParticles) {
      const showPart = activeTab === "particles";
      dom.tabParticles.style.display = showPart ? "flex" : "none";
      if (showPart && dom.particlesSummary) {
        setElText(
          dom.particlesSummary,
          translateCopy`Syntheses: ${state.science?.synthesisCount ?? 0} · Total SP: ${state.science?.totalSp ?? 0} · Quarks: ${formatNumber(state.science?.quarks ?? 0, 2)}`
        );
      }
    }

    const chUnlocked = Boolean(state.science?.unlocked || state.challenges?.discovered);
    if (dom.navTabChallenges) {
      dom.navTabChallenges.disabled = !chUnlocked;
      dom.navTabChallenges.classList.toggle("tes-nav-tab--disabled", !chUnlocked);
      if (dom.navChallengesLabel) setElText(dom.navChallengesLabel, chUnlocked ? translateCopy("Challenges") : "???");
      setElTitle(dom.navTabChallenges, chUnlocked ? translateCopy("Energy Challenges") : translateCopy("Unlock via Particle Synthesis"));
    }
    if (!challengesController) challengesController = createChallengesController(engine, container);
    challengesController.bindEvents();
    const chSig = `${state.challenges?.active?.id ?? ""}:${state.challenges?.active?.transistorsPurchasedTotal ?? 0}:${state.challenges?.active?.aRecProducedSinceSo1 ?? 0}:${state.challenges?.active?.studyLevelPurchasesTotal ?? 0}:${state.computerLevel ?? 1}:${state.facilityOptimizations ?? 0}:${Object.keys(state.challenges?.completed ?? {}).length}:${state.challenges?.pendingModals?.length ?? 0}:${state.science?.totalSp ?? 0}`;
    if (dom._lastChSig !== chSig) {
      dom._lastChSig = chSig;
      challengesController.renderActiveBanner();
      challengesController.renderModals();
      if (activeTab === "challenges") challengesController.renderTab();
      if (activeTab === "devices") challengesController.renderDevicePresetsSection();
    } else {
      challengesController.updateBannerClockOnly();
    }
    if (dom.tabChallenges) {
      const showCh = activeTab === "challenges";
      dom.tabChallenges.style.display = showCh ? "flex" : "none";
      if (showCh && dom._lastChTab !== "challenges") {
        challengesController.renderTab();
      }
      dom._lastChTab = activeTab;
    }

    // One-time save migration notice (works across ALL tabs so Dismiss always removes it immediately)
    let migBanner = container.querySelector("#tes-migration-banner");
    const mig = state.migrationNotice;
    if (mig && !mig.dismissed) {
      if (!migBanner) {
        const viewport = container.querySelector(".tes-tab-viewport");
        if (viewport) {
          migBanner = document.createElement("div");
          migBanner.id = "tes-migration-banner";
          migBanner.className = "tes-migration-banner";
          viewport.prepend(migBanner);
        }
      }
      if (migBanner && dom.migrationBannerLanguage !== renderedLanguage) {
        dom.migrationBannerLanguage = renderedLanguage;
        const bodyMsg = mig.message
          ? translateMessage(mig.message)
          : mig.hardDisksFound > 0
            ? translateCopy`Converted ${mig.hardDisksFound} Hard Disk(s) → ${mig.ramGranted} RAM (cap ${mig.maxUsefulAtSo}). Obsolete buffer (${formatInteger(mig.bufferDiscarded ?? 0)}) &amp; drain removed.`
            : translateCopy`Hard Disk system replaced by passive RAM. Obsolete energy-paid Power Cells are not converted to Quark-paid Cells.`;
        migBanner.innerHTML = `
          <div>
            <strong>${translateCopy`Save migrated (v${mig.fromVersion} → v${mig.toVersion}):`}</strong>
            ${bodyMsg}
          </div>
          <div style="display:flex; gap:8px; flex-shrink:0;">
            ${engine.getPreMigrationBackupRaw?.() ? `<button type="button" class="btn-secondary sci-btn-xs" data-action="export-pre-migration-save">${translateCopy("Export Old Save")}</button>` : ""}
            <button type="button" class="btn-primary sci-btn-xs" data-action="dismiss-migration-notice">${translateCopy("Dismiss")}</button>
          </div>
        `;
      }
    } else if (migBanner) {
      migBanner.remove();
      dom.migrationBannerLanguage = null;
    }

    const appShellEl = container.querySelector(".app-shell") || container;
    if (appShellEl?.classList) {
      appShellEl.classList.toggle("tes-science-expanded", activeTab === "science");
    }

    const prodRate = calculateEnergyProduction(state, config, engine.statResolver);
    updateProductionFeedback(state, prodRate);
    const studyDurations = updateStudySpeedFeedback(state, config);

    if (studyInfoTopics.has(activePopover?.topic)) {
      const { body } = getTooltipContent(activePopover.topic, { state, config, engine });
      if (body !== activePopover.body) {
        setElHtml(dom.popoverContainer.querySelector(".tes-popover-body"), body);
        activePopover.body = body;
      }
    }

    if (activeTab === "energy") {
      updateEnergyTab(state, config, compLevel, currentData, reqData, dataRatio, prodRate, studyDurations);
    } else if (activeTab === "devices") {
      updateDevicesFilterAndRows(state, config);
      challengesController.renderDevicePresetsSection();
    } else if (activeTab === "science") {
      if (!scienceController) scienceController = createScienceController(engine, container);
      scienceController.updateCycleBarOnly();
      scienceController.updateLiveSummary?.();
      if (!scienceController.isPlanning()) {
        // Avoid re-rendering the entire SVG graph every 50 ms frame
        const sig = `${state.science?.totalSp ?? 0}:${(state.science?.activePerks ?? []).join(",")}:${state.science?.milestone1e62Reached ? 1 : 0}:${state.science?.powerCells ?? 0}:${Object.keys(state.challenges?.completed ?? {}).join(",")}`;
        if (dom._lastSciSig !== sig) {
          dom._lastSciSig = sig;
          scienceController.render(true);
        }
      }
    }

    const unlockedAchievements = ACHIEVEMENTS.filter((item) => state.achievements?.[item.id]).length;
    if (achievementCount !== unlockedAchievements) {
      achievementCount = unlockedAchievements;
      setElText(container.querySelector('[data-field="achievements-count"]'), `${unlockedAchievements}/${ACHIEVEMENTS.length + 12}`);
      if (activeDrawer === "achievements") lastActiveDrawer = null;
    }
    if (!achievementToastActive && engine.achievementNotifications?.length) {
      const id = engine.achievementNotifications.shift();
      const item = ACHIEVEMENTS.find((achievement) => achievement.id === id);
      if (item) {
        achievementToastActive = true;
        globalThis.__TES_TELEMETRY__?.track?.("milestone", { milestone: "achievement_unlock", achievement_id: id });
        const toast = document.createElement("button");
        toast.type = "button";
        toast.className = "tes-achievement-toast";
        toast.dataset.achievementId = item.id;
        const icon = document.createElement("span");
        icon.className = "tes-achievement-toast-icon";
        icon.textContent = item.icon;
        const details = document.createElement("span");
        details.className = "tes-achievement-toast-details";
        toast.append(icon, details);
        updateAchievementToastCopy(toast);
        document.body.appendChild(toast);
        triggerDiscoveryHighlight(container.querySelector(".tes-achievements-button"), "");
        const timeout = setTimeout(() => { toast.remove(); achievementToastActive = false; }, 7000);
        toast.addEventListener("click", () => {
          clearTimeout(timeout);
          toast.remove();
          achievementToastActive = false;
          render.openDrawer("achievements");
          globalThis.__TES_TELEMETRY__?.track?.("drawer_open", { drawer: "achievements" });
        }, { once: true });
      }
    }

    // First-Discovery Highlights (one at a time, persisted across saves & resets)
    checkDiscoveryHighlights(state, config);

    // 3. Render Active Drawers / Modals (only if open or closed)
    renderDrawersAndModals(state, config);
  }

  function updateAchievementToastCopy(toast) {
    const item = ACHIEVEMENTS.find((achievement) => achievement.id === toast.dataset.achievementId);
    const details = toast.querySelector(".tes-achievement-toast-details");
    if (!item || !details) return;
    const [name, requirement, flavor] = isPtBr() ? item.pt : [item.name, item.requirement, item.flavor];
    const lines = [
      ["label", isPtBr() ? "Conquista desbloqueada" : "Achievement unlocked"],
      ["name", name],
      ["requirement", requirement],
      ["flavor", flavor],
    ].filter(([, text]) => text).map(([part, text]) => {
      const line = document.createElement("span");
      line.className = `tes-achievement-toast-${part}`;
      line.textContent = text;
      return line;
    });
    details.replaceChildren(...lines);
  }

  function restartProductionPop(target, intensity) {
    if (!target) return;
    clearTimeout(productionPopTimers.get(target));
    target.classList.remove("tes-crc-production--pop");
    target.style.setProperty("--production-pop-scale", String(1.26 + intensity * 1.24));
    void target.offsetWidth;
    target.classList.add("tes-crc-production--pop");
    productionPopTimers.set(target, setTimeout(() => {
      target.classList.remove("tes-crc-production--pop");
      productionPopTimers.delete(target);
    }, 820));
  }

  function updateProductionFeedback(state, prodRate) {
    setElText(dom.crcRate, formatRate(prodRate));
    setElText(dom.devicesProduction, formatRate(prodRate));
    let triggeredNewStudyPop = false;
    if (state.discovery) {
      if (!state.discovery.firstStudiesPurchased || typeof state.discovery.firstStudiesPurchased !== "object") {
        state.discovery.firstStudiesPurchased = { AImp: false, AUpg: false, ARec: false, ARed: false };
      }
      const fsp = state.discovery.firstStudiesPurchased;
      for (const tier of ["AImp", "AUpg", "ARec", "ARed"]) {
        const hasAny = Boolean(
          (state.algorithms?.[tier]?.produced ?? 0) > 0 ||
          (state.algorithms?.[tier]?.owned ?? 0) > 0 ||
          (state.stats?.studiesCompleted?.[tier] ?? 0) > 0
        );
        if (hasAny && !fsp[tier]) {
          fsp[tier] = true;
          triggeredNewStudyPop = true;
        }
      }
    }
    const previous = dom._previousProduction;
    dom._previousProduction = prodRate;
    const increase = previous && previous.gt(0) ? prodRate.div(previous).sub(1).toNumber() : 0;
    const significant = increase >= 0.33;
    if ((!significant && !triggeredNewStudyPop) ||
        (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)) return;
    const intensity = significant ? Math.min(1, Math.max(0, (increase - 0.33) / 9.67)) : 0;
    const targets = [dom.crcRate, dom.devicesProduction];
    for (const target of targets) restartProductionPop(target, intensity);
  }

  function updateStudySpeedFeedback(state, config) {
    const previousDurations = dom.previousStudyDurations;
    const durations = {};
    const minGain = 0.15;
    const maxGain = 1;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    for (const tier of Object.keys(STUDY_HINT_META)) {
      const duration = calculateEffectiveStudyDuration(tier, state, config, engine.statResolver);
      durations[tier] = duration;
      const previous = previousDurations[tier];
      if (reduced || !(previous > 0) || !(duration > 0)) continue;
      const speedGain = previous / duration - 1;
      if (!(speedGain >= minGain - Number.EPSILON)) continue;
      const intensity = Math.min(1, Math.max(0, (speedGain - minGain) / (maxGain - minGain)));
      restartProductionPop(dom[`${tier.toLowerCase()}Dur`], intensity);
    }
    dom.previousStudyDurations = durations;
    return durations;
  }

  function closeFirstStudyLevelTip() {
    clearTimeout(firstStudyLevelTipTimer);
    firstStudyLevelTipTimer = null;
    firstStudyLevelTip = null;
    dom.firstStudyLevelTip.hidden = true;
  }

  function updateFirstStudyLevelTip(state) {
    if (engine.firstStudyLevelClaim) {
      const claim = engine.firstStudyLevelClaim;
      engine.firstStudyLevelClaim = null;
      if (claim.state === state) {
        if (firstStudyLevelTip) closeFirstStudyLevelTip();
        firstStudyLevelTip = claim;
        firstStudyLevelTipTimer = setTimeout(closeFirstStudyLevelTip, 7000);
      }
    }
    if (!firstStudyLevelTip) return;
    if (firstStudyLevelTip.state !== state) {
      closeFirstStudyLevelTip();
      return;
    }
    const anchor = dom[`${firstStudyLevelTip.target.toLowerCase()}ImproveBtn`];
    const tip = dom.firstStudyLevelTip;
    const rect = anchor?.getBoundingClientRect();
    tip.hidden = !rect?.width || rect.bottom <= 0 || rect.top >= window.innerHeight;
    if (tip.hidden) return;
    setElText(tip, t("study.firstLevelTip", null, "When you accumulate enough of a Study, you can level it up to make it faster!"));
    positionStudyPopover(tip, rect);
  }

  function positionStudyPopover(popover, rect, { scrollX = 0, scrollY = 0 } = {}) {
    const gap = 8;
    const width = popover.offsetWidth;
    const height = popover.offsetHeight;
    const left = Math.max(gap, Math.min(rect.left, window.innerWidth - width - gap));
    const top = rect.bottom + height + 2 * gap <= window.innerHeight
      ? rect.bottom + gap
      : Math.max(gap, rect.top - height - gap);
    popover.style.left = `${left + scrollX}px`;
    popover.style.top = `${top + scrollY}px`;
  }

  function updateEnergyTab(
    state,
    config,
    compLevel,
    currentData,
    reqData,
    dataRatio,
    prodRate,
    studyDurations,
  ) {
    // Central Energy Summary Card
    setElText(dom.storedEnergyMain, formatEnergy(state.energy));
    setElText(dom.crcRate, formatRate(prodRate));
    setElText(dom.crcLevelMult, t("rail.level", { level: compLevel }, `Level ${compLevel}`));

    // CRC Growth Indicator (Part 4)
    if (dom.crcGrowth) {
      const growth = crcGrowthTracker.update(
        prodRate,
        performance.now(),
        state.stats?.totalMachineLearnings ?? 0,
        state.facilityOptimizations ?? 0,
      );
      if (dom.crcGrowth.textContent !== growth.text) {
        dom.crcGrowth.textContent = growth.text;
      }
      if (growth.isNegative) {
        dom.crcGrowth.classList.add("tes-crc-growth--negative");
      } else {
        dom.crcGrowth.classList.remove("tes-crc-growth--negative");
      }
    }

    // Consolidated CRC Production: Gross, Net (only when different from Gross), Growth %, and Decay/Cap
    const decayActive = Boolean(state.science?.decayActive);
    const cellCap = calculatePowerCellCapacity(state.science?.powerCells ?? 0, config);
    const decayRate = decayActive ? calculateOverflowDecayRate(state.energy, cellCap, config) : big(0);
    const netRate = prodRate.sub(decayRate);
    const ratesDiffer = !netRate.eq(prodRate);

    if (dom.crcGrossLabel) {
      const wantGrossLabel = ratesDiffer ? "inline" : "none";
      if (dom.crcGrossLabel.style.display !== wantGrossLabel) dom.crcGrossLabel.style.display = wantGrossLabel;
    }
    if (dom.energyNetItem) {
      const wantNetDisp = ratesDiffer ? "flex" : "none";
      if (dom.energyNetItem.style.display !== wantNetDisp) dom.energyNetItem.style.display = wantNetDisp;
    }
    setElText(dom.energyNet, formatRate(netRate));

    const decayItem = container.querySelector("#energy-decay-item");
    if (decayItem) {
      decayItem.style.display = decayActive ? "flex" : "none";
      if (decayActive) {
        setElText(decayItem.querySelector('[data-field="energy-cap"]'), formatEnergy(cellCap));
        setElText(decayItem.querySelector('[data-field="energy-decay"]'), decayRate.gt(0) ? formatRate(decayRate.neg()) : "0 J/s");
      }
    }

    // EC06 Reward: Automatic Study Levels toggle (lives in Studies, never rebuilds DOM -> zero flicker)
    const autoLvStrip = container.querySelector("#auto-study-levels-strip");
    if (autoLvStrip) {
      const hasEC06 = Boolean(state.challenges?.completed?.ec06);
      const wantDisplay = hasEC06 ? "block" : "none";
      if (autoLvStrip.style.display !== wantDisplay) autoLvStrip.style.display = wantDisplay;
      if (hasEC06) {
        const cb = autoLvStrip.querySelector('[data-field="auto-study-levels-checkbox"]');
        const wantChecked = Boolean(state.challenges?.autoStudyLevelsEnabled);
        if (cb && cb.checked !== wantChecked) cb.checked = wantChecked;
      }
    }

    if (dom.energyNet) {
      if (netRate.lt(0)) {
        dom.energyNet.style.color = "var(--tes-danger)";
      } else if (netRate.eq(0)) {
        dom.energyNet.style.color = "var(--tes-text-tertiary)";
      } else {
        dom.energyNet.style.color = "var(--tes-teal)";
      }
    }

    // Energy Era Progression Bar (Progressive disclosure: hidden until first Machine Learning)
    const energyBarRevealed = isEnergyObjectiveRevealed(state);
    if (energyBarRevealed && state.discovery && !state.discovery.energyBarRevealed) {
      state.discovery.energyBarRevealed = true;
    }
    if (dom.energyEraSection) {
      const wasHidden = dom.energyEraSection.classList.contains("tes-energy-era-section--hidden");
      dom.energyEraSection.classList.toggle("tes-energy-era-section--hidden", !energyBarRevealed);
      if (energyBarRevealed && lastEnergyBarRevealed === false && wasHidden) {
        const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        if (!reduced) {
          dom.energyEraSection.classList.remove("tes-energy-era-section--fade-in");
          if (dom.energyEraSection.offsetWidth !== undefined) void dom.energyEraSection.offsetWidth;
          dom.energyEraSection.classList.add("tes-energy-era-section--fade-in");
        }
      }
    }
    // Wait for the first-ML dialog (and any other blocking modal) to close and the bar to enter the viewport.
    if (energyBarRevealed && state.discovery?.energyPulsePending && state.ui?.activeTab === "energy" &&
        !activeNarrativeMilestone && !activeTutorialArticleId && !activeDrawer && !storySelection &&
        !scienceController?.isPlanning?.() && !challengesController?.hasOpenModal?.() &&
        !globalThis.__TES_TELEMETRY__?.isModalOpen?.() && !document.hidden) {
      const bar = dom.energyEraSection;
      const rect = bar?.getBoundingClientRect?.();
      if (rect?.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight) {
        state.discovery.energyPulsePending = false;
        bar.classList.remove("tes-energy-era-section--fade-in");
        bar.classList.add("tes-energy-reveal-pulse");
        if (energyPulseTimer) clearTimeout(energyPulseTimer);
        energyPulseTimer = setTimeout(() => {
          bar.classList.remove("tes-energy-reveal-pulse");
          energyPulseTimer = null;
        }, 4200);
        engine.save?.();
      }
    }
    lastEnergyBarRevealed = energyBarRevealed;

    if (dom.energyEraPercent && energyBarRevealed) {
      const preview = calculateSynthesisPreview(state, config);
      let eraProgress;
      let eraPercent;
      let nextReq = null;

      if (state.science?.unlocked && !state.science?.milestone1e62Reached) {
        // Always advance Next SP to the threshold AFTER any currently-earned SP gain
        nextReq = preview.nextAfterGainReq;
        const curE = big(state.energy ?? 0);
        const eLog = curE.gt(1) ? curE.log10().toNumber() : 0;
        const nextLog = nextReq.gt(1) ? nextReq.log10().toNumber() : 1;
        const prevReq = preview.spGain > 0
          ? calculateNextSpRequirement(preview.projectedTotalSp - 1, config)
          : big(0);
        const prevLog = preview.spGain > 0 && prevReq.gt(1) ? prevReq.log10().toNumber() : 0;
        eraProgress = nextLog > prevLog ? Math.max(0, Math.min(1, (eLog - prevLog) / (nextLog - prevLog))) : 1;
        eraPercent = eraProgress * 100;
      } else {
        eraProgress = calculateEnergyEraProgress(state.energy, config);
        eraPercent = calculateEnergyEraPercent(state.energy, config);
      }

      setElText(dom.energyEraPercent, `${eraPercent.toFixed(1)}%`);
      if (dom.energyEraFill) {
        const fillWidth = `${(eraProgress * 100).toFixed(1)}%`;
        if (dom.energyEraFill.style.width !== fillWidth) {
          dom.energyEraFill.style.width = fillWidth;
        }
      }
      if (dom.energyEraTrack) {
        dom.energyEraTrack.setAttribute("aria-valuenow", eraPercent.toFixed(1));
      }
      if (dom.energyEraLabel) {
        if (state.science?.unlocked && !state.science?.milestone1e62Reached && nextReq) {
          setElText(dom.energyEraLabel, translateCopy`Next SP: ${formatEnergy(nextReq)}`);
        } else if (state.science?.milestone1e62Reached) {
          setElText(dom.energyEraLabel, translateCopy("100e60 J Milestone Reached"));
        } else {
          setElText(dom.energyEraLabel, t("energy.requiredLabel", null, "Total Stored Energy Required"));
        }
      }
      if (dom.energySynthCta) {
        dom.energySynthCta.style.display = preview.canSynthesize ? "flex" : "none";
        if (preview.canSynthesize && dom.energySynthPreview) {
          setElText(
            dom.energySynthPreview,
            translateCopy`Synthesis ready: +${preview.spGain} SP · +${formatNumber(preview.quarksGain, 2)} Q`,
          );
        }
      }
    }

    const updateStudyExtraControls = (target, btnImprove, badgeImprove, milestoneImprove, cardInstall, costInstall) => {
      // 1. Study Improve (Section 1)
      const curImprove = state.studyImproves?.[target] ?? { completions: 0, claimed: 0 };
      const nextMilestone = calculateStudyImproveMilestone(curImprove.claimed, config);
      const currentStudies = curImprove.completions;
      const canImprove = currentStudies >= nextMilestone;
      if (btnImprove) {
        const wasAvailable = btnImprove.classList.contains("btn-study-improve--available");
        btnImprove.disabled = !canImprove;
        btnImprove.setAttribute("aria-disabled", String(!canImprove));
        btnImprove.classList.toggle("btn-study-improve--available", canImprove);
        btnImprove.classList.toggle("btn-study-improve--disabled", !canImprove);
        const pulseKey = `${target}:${curImprove.claimed}`;
        // Reset pulsed keys when claimed count goes back to 0 on prestige resets
        if (curImprove.claimed === 0) {
          for (const k of Array.from(studyImprovePulsedKeys)) {
            if (k.startsWith(`${target}:`) && k !== pulseKey) studyImprovePulsedKeys.delete(k);
          }
        }
        if (canImprove && !wasAvailable && !studyImprovePulsedKeys.has(pulseKey)) {
          studyImprovePulsedKeys.add(pulseKey);
          const isFirstEverStudyLevel = !state.discovery?.firstStudyLevelAvailable;
          if (isFirstEverStudyLevel) {
            if (!state.discovery) state.discovery = createInitialDiscoveryState();
            state.discovery.firstStudyLevelAvailable = true;
          }
          const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
          if (!reduced) {
            const prevTimer = studyImprovePulseTimers.get(btnImprove);
            if (prevTimer) clearTimeout(prevTimer);
            btnImprove.classList.remove("btn-study-improve--just-available", "btn-study-improve--first-discovery");
            if (btnImprove.offsetWidth !== undefined) void btnImprove.offsetWidth;
            btnImprove.classList.add(isFirstEverStudyLevel ? "btn-study-improve--first-discovery" : "btn-study-improve--just-available");
            const t = setTimeout(() => {
              btnImprove.classList.remove("btn-study-improve--just-available", "btn-study-improve--first-discovery");
              studyImprovePulseTimers.delete(btnImprove);
            }, isFirstEverStudyLevel ? 3200 : 2200);
            studyImprovePulseTimers.set(btnImprove, t);
          }
        } else if (!canImprove && (btnImprove.classList.contains("btn-study-improve--just-available") || btnImprove.classList.contains("btn-study-improve--first-discovery"))) {
          btnImprove.classList.remove("btn-study-improve--just-available", "btn-study-improve--first-discovery");
        }
        setElTitle(
          btnImprove,
          canImprove
            ? translateCopy`Click to claim Level ${curImprove.claimed + 1} Improve (${calculateStudyImproveMultiplier(curImprove.claimed + 1, config).toFixed(3)}x study speed)`
            : t("study.improveProgress", { current: formatInteger(currentStudies), next: formatInteger(nextMilestone) }, "{current} / {next} completions since the last Machine Learning"),
        );
      }
      if (milestoneImprove) {
        setElText(milestoneImprove, `${formatInteger(currentStudies)}/${formatInteger(nextMilestone)}`);
      }
      if (badgeImprove) {
        if (curImprove.claimed > 0) {
          if (badgeImprove.style.display !== "inline") badgeImprove.style.display = "inline";
          setElText(badgeImprove, `L${curImprove.claimed}`);
        } else if (badgeImprove.style.display !== "none") {
          badgeImprove.style.display = "none";
        }
      }

      // 2. Install Transistor (Section 3)
      const totalT = state.devices?.transistorsPurchased ?? 0;
      const tCost = calculateBulkDeviceCost("transistor", totalT, 1, config, state);
      const boardOwned = Boolean(state.devices?.transistorBoard?.owned || state.devMode);
      const studyUnlocked = target === "AImp" || Boolean(state.unlocks?.[target]);
      const canAfford = big(state.energy).gte(tCost);
      const isEligible = studyUnlocked && boardOwned && canAfford;

      if (costInstall) {
        setElText(costInstall, formatEnergy(tCost));
      }
      if (cardInstall) {
        // Install transistor card must NOT be visible until Transistor Board is owned
        const shouldShow = boardOwned && studyUnlocked;
        const desiredDisplay = shouldShow ? "flex" : "none";
        if (cardInstall.style.display !== desiredDisplay) {
          cardInstall.style.display = desiredDisplay;
        }

        cardInstall.disabled = !isEligible;
        cardInstall.classList.toggle("tes-install-transistor-card--available", isEligible);
        cardInstall.classList.toggle("tes-install-transistor-card--disabled", !isEligible);
        if (!boardOwned) {
          setElTitle(cardInstall, translateCopy("Requires Transistor Board"));
        } else if (!studyUnlocked) {
          setElTitle(cardInstall, translateCopy("Study locked"));
        } else if (!canAfford) {
          setElTitle(cardInstall, translateCopy`Insufficient Energy (${formatEnergy(tCost)} required)`);
        } else {
          const alloc = state.devices?.transistorAllocations?.[target] ?? 0;
          setElTitle(cardInstall, translateCopy`Install 1 Transistor into ${target} (currently ${alloc} installed)`);
        }
      }
    };

    for (const [action, target] of Object.entries({ A: "aimp", U: "aupg", R: "arec", G: "ared" })) {
      const button = container.querySelector(`[data-field="${target}-study-btn"]`);
      const key = getHotkey(state, action);
      setElText(button?.querySelector("kbd"), key);
      if (button) setElTitle(button, `${t(`hotkeys.action.${action}`, null, HOTKEY_ACTIONS[action])} (${key})`);
    }
    setElText(dom.aimpInstallTransistor?.querySelector("kbd"), getHotkey(state, "T"));

    updateStudyExtraControls("AImp", dom.aimpImproveBtn, dom.aimpImproveBadge, dom.aimpImproveMilestone, dom.aimpInstallTransistor, dom.aimpTransistorCost);
    updateStudyExtraControls("AUpg", dom.aupgImproveBtn, dom.aupgImproveBadge, dom.aupgImproveMilestone, dom.aupgInstallTransistor, dom.aupgTransistorCost);
    updateStudyExtraControls("ARec", dom.arecImproveBtn, dom.arecImproveBadge, dom.arecImproveMilestone, dom.arecInstallTransistor, dom.arecTransistorCost);
    updateStudyExtraControls("ARed", dom.aredImproveBtn, dom.aredImproveBadge, dom.aredImproveMilestone, dom.aredInstallTransistor, dom.aredTransistorCost);

    // Algorithm Improvement
    const aImpOwned = state.algorithms?.AImp?.owned ?? 0;
    setElText(
      dom.aimpTitle,
      translateCopy`Algorithm Improvement (${formatInteger(aImpOwned)})`,
    );
    const aImpDur = studyDurations.AImp;
    setElText(dom.aimpDur, formatStudyDuration(aImpDur));
    if (dom.aimpRing) {
      const aImpStudy = state.manualStudies?.AImp ?? (state.manualStudy?.target === "AImp" ? state.manualStudy : null);
      const isAImpActive = Boolean(aImpStudy?.active);
      if (isAImpActive && aImpDur > 0) {
        if (aImpDur < 0.05) {
          // At sub-0.05s continuous rate, illuminate ring completely
          dom.aimpRing.setAttribute("stroke-dashoffset", "0");
        } else {
          const progress = Math.min(
            1,
            (aImpStudy?.elapsed ?? 0) / aImpDur,
          );
          const offset = (56.5 * (1 - progress)).toFixed(1);
          if (dom.aimpRing.getAttribute("stroke-dashoffset") !== offset) {
            dom.aimpRing.setAttribute("stroke-dashoffset", offset);
          }
        }
      } else if (dom.aimpRing.getAttribute("stroke-dashoffset") !== "56.5") {
        dom.aimpRing.setAttribute("stroke-dashoffset", "56.5");
      }
    }
    if (dom.aimpAutoBadge) {
      const hasChip = (state.devices?.chips?.allocations?.AImp ?? 0) > 0;
      if (!hasChip) {
        if (dom.aimpAutoBadge.className !== "badge-auto badge-auto--locked") {
          dom.aimpAutoBadge.className = "badge-auto badge-auto--locked";
        }
        setElText(dom.aimpAutoBadge, t("study.autoLocked", null, "Auto: Locked"));
        setElTitle(dom.aimpAutoBadge, translateCopy("Requires AutoCalculator — Improvements"));
      } else {
        const isEnabled = state.devices?.chips?.enabled?.AImp !== false;
        const targetText = isEnabled ? t("study.autoOn", null, "Auto: ON") : t("study.autoOff", null, "Auto: OFF");
        if (!dom.aimpAutoBadge.classList.contains(isEnabled ? "badge-auto--on" : "badge-auto--off")) {
          dom.aimpAutoBadge.classList.remove("badge-auto--locked", "badge-auto--on", "badge-auto--off");
          dom.aimpAutoBadge.classList.add(isEnabled ? "badge-auto--on" : "badge-auto--off");
        }
        setElText(dom.aimpAutoBadge, targetText);
        setElTitle(dom.aimpAutoBadge, t("study.autoToggleTitle", null, "Click to toggle automated studying"));
      }
    }

    // Algorithm Upgrade (always visible from start; locked until ML2, gray until first affordable this SO)
    if (!state.studyAffordedThisSo || typeof state.studyAffordedThisSo !== "object") {
      state.studyAffordedThisSo = { AUpg: false, ARec: false, ARed: false };
    }
    const convCost = calculateEffectiveConversionFactor(state, config);
    const cost = `<span class="tes-conv-num">${formatInteger(convCost)}</span>`;
    setElHtml(dom.aupgCost, t("study.cost.aupg", { cost }, "Cost: {cost} A.Improvements"));
    setElHtml(dom.arecCost, t("study.cost.arec", { cost }, "Cost: {cost} A.Upgrades"));
    setElHtml(dom.aredCost, t("study.cost.ared", { cost }, "Cost: {cost} A.Recalculations"));
    const isAupgUnlocked = Boolean(
      state.unlocks?.AUpg ||
      (state.computerLevel ?? 1) >= 2 ||
      (state.facilityOptimizations ?? 0) >= 1
    );
    const showAupgStudyBtn = isAupgUnlocked || Boolean(state.devMode);
    dom.aupgUnit.style.display = showAupgStudyBtn ? "flex" : "none";
    const aUpgCanAfford = (state.algorithms?.AImp?.owned ?? 0) >= convCost;
    if (isAupgUnlocked && aUpgCanAfford && !state.studyAffordedThisSo.AUpg) {
      state.studyAffordedThisSo.AUpg = true;
    }
    if (dom.aupgRow) {
      dom.aupgRow.classList.toggle("tes-study-row--locked", !isAupgUnlocked);
      dom.aupgRow.classList.toggle("tes-study-row--unreached", isAupgUnlocked && !state.studyAffordedThisSo.AUpg && !state.devMode);
    }
    if (dom.aupgLockedHint) {
      const wantDisp = showAupgStudyBtn ? "none" : "inline-flex";
      if (dom.aupgLockedHint.style.display !== wantDisp) dom.aupgLockedHint.style.display = wantDisp;
    }
    if (dom.aupgBtn) {
      const wantBtnDisp = showAupgStudyBtn ? "" : "none";
      if (dom.aupgBtn.style.display !== wantBtnDisp) dom.aupgBtn.style.display = wantBtnDisp;
    }
    if (dom.aupgRing) {
      const centerEl = dom.aupgRing.closest?.(".tes-study-center");
      if (centerEl) {
        const wantCenterDisp = showAupgStudyBtn ? "" : "none";
        if (centerEl.style.display !== wantCenterDisp) centerEl.style.display = wantCenterDisp;
      }
    }
    if (dom.aupgAutoBadge) {
      const wantAutoDisp = showAupgStudyBtn ? "" : "none";
      if (dom.aupgAutoBadge.style.display !== wantAutoDisp) dom.aupgAutoBadge.style.display = wantAutoDisp;
    }
    if (dom.aupgImproveBtn) {
      const wantImpDisp = isAupgUnlocked ? "" : "none";
      if (dom.aupgImproveBtn.style.display !== wantImpDisp) dom.aupgImproveBtn.style.display = wantImpDisp;
    }
    if (isAupgUnlocked) {
      const aUpgOwned = state.algorithms?.AUpg?.owned ?? 0;
      setElText(dom.aupgTitle, translateCopy`Algorithm Upgrade (${formatInteger(aUpgOwned)})`);
      const aUpgDur = studyDurations.AUpg;
      setElText(dom.aupgDur, formatStudyDuration(aUpgDur));
      if (dom.aupgBtn) {
        const disabled = !aUpgCanAfford && !state.devMode;
        if (dom.aupgBtn.disabled !== disabled) dom.aupgBtn.disabled = disabled;

      }
      if (dom.aupgRing) {
        const aUpgStudy = state.manualStudies?.AUpg ?? (state.manualStudy?.target === "AUpg" ? state.manualStudy : null);
        const isAUpgActive = Boolean(aUpgStudy?.active);
        if (isAUpgActive && aUpgDur > 0) {
          if (aUpgDur < 0.05) {
            dom.aupgRing.setAttribute("stroke-dashoffset", "0");
          } else {
            const progress = Math.min(1, (aUpgStudy?.elapsed ?? 0) / aUpgDur);
            const offset = (56.5 * (1 - progress)).toFixed(1);
            if (dom.aupgRing.getAttribute("stroke-dashoffset") !== offset) {
              dom.aupgRing.setAttribute("stroke-dashoffset", offset);
            }
          }
        } else if (dom.aupgRing.getAttribute("stroke-dashoffset") !== "56.5") {
          dom.aupgRing.setAttribute("stroke-dashoffset", "56.5");
        }
      }
      if (dom.aupgAutoBadge) {
        const hasChip = (state.devices?.chips?.allocations?.AUpg ?? 0) > 0;
        if (!hasChip) {
          if (dom.aupgAutoBadge.className !== "badge-auto badge-auto--locked") {
            dom.aupgAutoBadge.className = "badge-auto badge-auto--locked";
          }
          setElText(dom.aupgAutoBadge, t("study.autoLocked", null, "Auto: Locked"));
        } else {
          const isEnabled = state.devices?.chips?.enabled?.AUpg !== false;
          const targetText = isEnabled ? t("study.autoOn", null, "Auto: ON") : t("study.autoOff", null, "Auto: OFF");
          if (!dom.aupgAutoBadge.classList.contains(isEnabled ? "badge-auto--on" : "badge-auto--off")) {
            dom.aupgAutoBadge.classList.remove("badge-auto--locked", "badge-auto--on", "badge-auto--off");
            dom.aupgAutoBadge.classList.add(isEnabled ? "badge-auto--on" : "badge-auto--off");
          }
          setElText(dom.aupgAutoBadge, targetText);
        }
      }
    } else {
      setElText(dom.aupgTitle, translateCopy("Algorithm Upgrade"));
      setElText(dom.aupgDur, "");
      if (dom.aupgBtn) {
        dom.aupgBtn.disabled = !state.devMode;
        setElTitle(dom.aupgBtn, t("tip.aupg.locked", { count: OPENING_STUDY_UNLOCK_COUNT }, "Unlocks the first time you hold {count} Algorithm Improvements."));
      }
      if (dom.aupgAutoBadge) {
        dom.aupgAutoBadge.className = "badge-auto badge-auto--locked";
        setElText(dom.aupgAutoBadge, t("study.autoLocked", null, "Auto: Locked"));
      }
    }

    // Algorithm Recalculation
    if (dom.arecRow) {
      const isArecUnlocked = Boolean(
        state.unlocks?.ARec ||
        (state.computerLevel ?? 1) >= 2 ||
        (state.facilityOptimizations ?? 0) >= 1
      );
      const showArecStudyBtn = isArecUnlocked || Boolean(state.devMode);
      if (dom.arecUnit) {
        const wantUnitDisp = showArecStudyBtn ? "flex" : "none";
        if (dom.arecUnit.style.display !== wantUnitDisp) dom.arecUnit.style.display = wantUnitDisp;
      }
      const wantRowDisp = showArecStudyBtn ? "flex" : "none";
      if (dom.arecRow.style.display !== wantRowDisp) dom.arecRow.style.display = wantRowDisp;
      const aRecCanAffordNow = (state.algorithms?.AUpg?.owned ?? 0) >= convCost;
      if (isArecUnlocked && aRecCanAffordNow && !state.studyAffordedThisSo.ARec) {
        state.studyAffordedThisSo.ARec = true;
      }
      dom.arecRow.classList.toggle("tes-study-row--locked", !isArecUnlocked);
      dom.arecRow.classList.toggle("tes-study-row--unreached", isArecUnlocked && !state.studyAffordedThisSo.ARec && !state.devMode);
      if (dom.arecLockedHint) {
        const wantDisp = showArecStudyBtn ? "none" : "inline-flex";
        if (dom.arecLockedHint.style.display !== wantDisp) {
          dom.arecLockedHint.style.display = wantDisp;
        }
      }
      if (dom.arecBtn) {
        const wantBtnDisp = showArecStudyBtn ? "" : "none";
        if (dom.arecBtn.style.display !== wantBtnDisp) {
          dom.arecBtn.style.display = wantBtnDisp;
        }
      }
      if (dom.arecRing) {
        const centerEl = dom.arecRing.closest?.(".tes-study-center");
        if (centerEl) {
          const wantCenterDisp = showArecStudyBtn ? "" : "none";
          if (centerEl.style.display !== wantCenterDisp) centerEl.style.display = wantCenterDisp;
        }
      }
      if (dom.arecAutoBadge) {
        const wantAutoDisp = showArecStudyBtn ? "" : "none";
        if (dom.arecAutoBadge.style.display !== wantAutoDisp) {
          dom.arecAutoBadge.style.display = wantAutoDisp;
        }
      }
      if (dom.arecImproveBtn) {
        const wantImpDisp = isArecUnlocked ? "" : "none";
        if (dom.arecImproveBtn.style.display !== wantImpDisp) {
          dom.arecImproveBtn.style.display = wantImpDisp;
        }
      }

      if (isArecUnlocked) {
        const aRecOwned = state.algorithms?.ARec?.owned ?? 0;
        setElText(
          dom.arecTitle,
          translateCopy`Algorithm Recalculation (${formatInteger(aRecOwned)})`,
        );
        const aRecDur = studyDurations.ARec;
        setElText(dom.arecDur, formatStudyDuration(aRecDur));
        const aRecCanAfford = (state.algorithms?.AUpg?.owned ?? 0) >= convCost;
        if (dom.arecBtn) {
          const disabled = !aRecCanAfford && !state.devMode;
          if (dom.arecBtn.disabled !== disabled)
            dom.arecBtn.disabled = disabled;

        }
        if (dom.arecRing) {
          const aRecStudy = state.manualStudies?.ARec ?? (state.manualStudy?.target === "ARec" ? state.manualStudy : null);
          const isARecActive = Boolean(aRecStudy?.active);
          if (isARecActive && aRecDur > 0) {
            if (aRecDur < 0.05) {
              dom.arecRing.setAttribute("stroke-dashoffset", "0");
            } else {
              const progress = Math.min(
                1,
                (aRecStudy?.elapsed ?? 0) / aRecDur,
              );
              const offset = (56.5 * (1 - progress)).toFixed(1);
              if (dom.arecRing.getAttribute("stroke-dashoffset") !== offset) {
                dom.arecRing.setAttribute("stroke-dashoffset", offset);
              }
            }
          } else if (dom.arecRing.getAttribute("stroke-dashoffset") !== "56.5") {
            dom.arecRing.setAttribute("stroke-dashoffset", "56.5");
          }
        }
        if (dom.arecAutoBadge) {
          const hasChip = (state.devices?.chips?.allocations?.ARec ?? 0) > 0;
          if (!hasChip) {
            if (
              dom.arecAutoBadge.className !== "badge-auto badge-auto--locked"
            ) {
              dom.arecAutoBadge.className = "badge-auto badge-auto--locked";
            }
            setElText(dom.arecAutoBadge, t("study.autoLocked", null, "Auto: Locked"));
          } else {
            const isEnabled = state.devices?.chips?.enabled?.ARec !== false;
            const targetText = isEnabled ? t("study.autoOn", null, "Auto: ON") : t("study.autoOff", null, "Auto: OFF");
            if (!dom.arecAutoBadge.classList.contains(isEnabled ? "badge-auto--on" : "badge-auto--off")) {
              dom.arecAutoBadge.classList.remove("badge-auto--locked", "badge-auto--on", "badge-auto--off");
              dom.arecAutoBadge.classList.add(isEnabled ? "badge-auto--on" : "badge-auto--off");
            }
            setElText(dom.arecAutoBadge, targetText);
          }
        }
      } else {
        setElText(dom.arecTitle, translateCopy("Algorithm Recalculation"));
        setElText(dom.arecDur, "");
        if (dom.arecBtn) {
          dom.arecBtn.disabled = !state.devMode;
          setElTitle(dom.arecBtn, t("tip.arec.locked", { count: OPENING_STUDY_UNLOCK_COUNT }, "Unlocks the first time you hold {count} Algorithm Upgrades."));
        }
        if (dom.arecAutoBadge) {
          dom.arecAutoBadge.className = "badge-auto badge-auto--locked";
          setElText(dom.arecAutoBadge, translateCopy("Auto: Locked"));
        }
      }
    }

    // Algorithm Redesign
    if (dom.aredRow) {
      if (state.unlocks?.ARed) {
        if (dom.aredUnit && dom.aredUnit.style.display !== "flex")
          dom.aredUnit.style.display = "flex";
        if (dom.aredRow.style.display !== "flex")
          dom.aredRow.style.display = "flex";
        const aRedOwned = state.algorithms?.ARed?.owned ?? 0;
        setElText(
          dom.aredTitle,
          translateCopy`Algorithm Redesign (${formatInteger(aRedOwned)})`,
        );
        const aRedDur = studyDurations.ARed;
        setElText(dom.aredDur, formatStudyDuration(aRedDur));
        const aRedCanAfford = (state.algorithms?.ARec?.owned ?? 0) >= convCost;
        if ((aRedCanAfford || aRedOwned > 0 || (state.algorithms?.ARed?.produced ?? 0) > 0) && !state.studyAffordedThisSo.ARed) {
          state.studyAffordedThisSo.ARed = true;
        }
        dom.aredRow.classList.toggle("tes-study-row--unreached", !state.studyAffordedThisSo.ARed && !state.devMode);
        if (dom.aredBtn) {
          const disabled = !aRedCanAfford && !state.devMode;
          if (dom.aredBtn.disabled !== disabled)
            dom.aredBtn.disabled = disabled;
        }
        if (dom.aredRing) {
          const aRedStudy = state.manualStudies?.ARed ?? (state.manualStudy?.target === "ARed" ? state.manualStudy : null);
          const isARedActive = Boolean(aRedStudy?.active);
          if (isARedActive && aRedDur > 0) {
            if (aRedDur < 0.05) {
              dom.aredRing.setAttribute("stroke-dashoffset", "0");
            } else {
              const progress = Math.min(
                1,
                (aRedStudy?.elapsed ?? 0) / aRedDur,
              );
              const offset = (56.5 * (1 - progress)).toFixed(1);
              if (dom.aredRing.getAttribute("stroke-dashoffset") !== offset) {
                dom.aredRing.setAttribute("stroke-dashoffset", offset);
              }
            }
          } else if (dom.aredRing.getAttribute("stroke-dashoffset") !== "56.5") {
            dom.aredRing.setAttribute("stroke-dashoffset", "56.5");
          }
        }
        if (dom.aredAutoBadge) {
          const hasChip = (state.devices?.chips?.allocations?.ARed ?? 0) > 0;
          if (!hasChip) {
            if (
              dom.aredAutoBadge.className !== "badge-auto badge-auto--locked"
            ) {
              dom.aredAutoBadge.className = "badge-auto badge-auto--locked";
            }
              setElText(dom.aredAutoBadge, t("study.autoLocked", null, "Auto: Locked"));
          } else {
            const isEnabled = state.devices?.chips?.enabled?.ARed !== false;
            const targetText = isEnabled ? t("study.autoOn", null, "Auto: ON") : t("study.autoOff", null, "Auto: OFF");
            if (!dom.aredAutoBadge.classList.contains(isEnabled ? "badge-auto--on" : "badge-auto--off")) {
              dom.aredAutoBadge.classList.remove("badge-auto--locked", "badge-auto--on", "badge-auto--off");
            dom.aredAutoBadge.classList.add(isEnabled ? "badge-auto--on" : "badge-auto--off");
            }
              setElText(dom.aredAutoBadge, targetText);
          }
        }
      } else {
        if (dom.aredUnit && dom.aredUnit.style.display !== "none") {
          dom.aredUnit.style.display = "none";
        }
        if (dom.aredRow.style.display !== "none") {
          dom.aredRow.style.display = "none";
        }
      }
    }

    // Backpropagator (Study below A.Red, revealed at 3,000 A.Red, paid in A.Red)
    if (dom.bpStudyUnit) {
      const bpEl = getElement("backpropagator");
      const bpEval = bpEl ? evaluateElement(bpEl, state, config, 1) : null;
      const bpVisible = Boolean(bpEval?.isRevealed || state.devMode);
      if (bpVisible) {
        if (dom.bpStudyUnit.style.display !== "flex") dom.bpStudyUnit.style.display = "flex";
        const bp = calculateBackpropagatorDetails(state, config, engine.statResolver);
        const maxLevel = Math.max(0, Math.floor(Number(config.devices?.backpropagator?.maxLevel ?? 0) || 0));
        const isMaxed = maxLevel > 0 && bp.level >= maxLevel;
        const nextCostARed = calculateBackpropagatorARedCost(bp.level, config);

        setElText(dom.bpStudyTitle, translateCopy`Backpropagation (Lv. ${bp.level})`);
        if (dom.bpStudyDesc) {
          setElText(dom.bpStudyDesc, translateCopy("Boosts ARed-based energy production. Each level raises the cap."));
        }
        setElText(
          dom.bpStudyCostHint,
          isMaxed ? translateCopy("MAX level reached") : translateCopy`Req ${formatInteger(nextCostARed)} A.Red`,
        );
        if (dom.bpStudyBtn) {
          const txt = isMaxed
            ? translateCopy("MAX")
            : bp.level > 0
              ? translateCopy`Upgrade (${formatInteger(nextCostARed)} A.Red)`
              : translateCopy`Build (${formatInteger(nextCostARed)} A.Red)`;
          setElText(dom.bpStudyBtn, txt);
          const disabled = isMaxed || !bpEval?.canClick;
          if (dom.bpStudyBtn.disabled !== disabled) dom.bpStudyBtn.disabled = disabled;
          const btnCls = !disabled ? "btn-primary" : "btn-secondary";
          if (dom.bpStudyBtn.className !== btnCls) dom.bpStudyBtn.className = btnCls;
        }
      } else {
        if (dom.bpStudyUnit.style.display !== "none") dom.bpStudyUnit.style.display = "none";
      }
    }

    // Machine Learning Card
    if (dom.mlDataCurrent && dom.mlDataReq) {
      setElText(dom.mlDataCurrent, formatInteger(currentData));
      setElText(dom.mlDataReq, formatInteger(reqData));
    } else {
      setElText(
        dom.mlProgressText,
        translateCopy`${formatInteger(currentData)} / ${formatInteger(reqData)} Data`,
      );
    }
    if (dom.mlProgressBar) {
      const ratioStr = `${dataRatio.toFixed(1)}%`;
      if (dom.mlProgressBar.style.width !== ratioStr)
        dom.mlProgressBar.style.width = ratioStr;
    }
    const canML = isMachineLearningRevealed(state) && currentData >= reqData;
    // Clear pulsed levels when starting back at Level 1 (SO / Synthesis / Challenge reset)
    if (compLevel === 1 && mlEligibilityPulsedLevels.size > 1) {
      mlEligibilityPulsedLevels.clear();
    }
    if (dom.mlCard) {
      dom.mlCard.classList.toggle("tes-ml-card--eligible", canML);
      const justReached = canML && lastMlEligibleLevel !== compLevel && !mlEligibilityPulsedLevels.has(compLevel);
      if (justReached) {
        mlEligibilityPulsedLevels.add(compLevel);
        const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        if (!reduced) {
          if (mlPulseTimer) clearTimeout(mlPulseTimer);
          dom.mlCard.classList.remove("tes-ml-card--just-eligible");
          if (dom.mlCard.offsetWidth !== undefined) void dom.mlCard.offsetWidth;
          dom.mlCard.classList.add("tes-ml-card--just-eligible");
          mlPulseTimer = setTimeout(() => {
            dom.mlCard?.classList.remove("tes-ml-card--just-eligible");
            mlPulseTimer = null;
          }, 2200);
        }
      } else if (!canML) {
        dom.mlCard.classList.remove("tes-ml-card--just-eligible");
      }
    }
    lastMlEligibleLevel = canML ? compLevel : null;
    if (dom.mlBtn) {
      setElTitle(dom.mlBtn, `${t("hotkeys.action.M", null, HOTKEY_ACTIONS.M)} (${getHotkey(state, "M")})`);
      if (canML) {
        if (dom.mlBtn.disabled) dom.mlBtn.disabled = false;
        if (dom.mlBtn.className !== "btn-primary tes-ml-action-btn tes-ml-action-btn--eligible")
          dom.mlBtn.className = "btn-primary tes-ml-action-btn tes-ml-action-btn--eligible";
        setElHtml(dom.mlBtn, `${t("ml.btnRun", { level: compLevel + 1 }, `Run Machine Learning (Adv to Level ${compLevel + 1})`)} <kbd class="tes-hotkey-hint">${getHotkey(state, "M")}</kbd>`);
      } else if (state.devMode) {
        if (dom.mlBtn.disabled) dom.mlBtn.disabled = false;
        if (dom.mlBtn.className !== "btn-primary tes-ml-action-btn btn-utility--active")
          dom.mlBtn.className = "btn-primary tes-ml-action-btn btn-utility--active";
        setElHtml(dom.mlBtn, `${t("ml.btnDev", { level: compLevel + 1 }, `[DEV BYPASS] Advance to Level ${compLevel + 1}`)} <kbd class="tes-hotkey-hint">${getHotkey(state, "M")}</kbd>`);
      } else {
        if (!dom.mlBtn.disabled) dom.mlBtn.disabled = true;
        if (dom.mlBtn.className !== "btn-primary tes-ml-action-btn")
          dom.mlBtn.className = "btn-primary tes-ml-action-btn";
        setElHtml(dom.mlBtn, `${t("ml.btnNeed", { req: formatInteger(reqData) }, `Need ${formatInteger(reqData)} Data`)} <kbd class="tes-hotkey-hint">${getHotkey(state, "M")}</kbd>`);
      }
    }

    // Facility Optimization / Setup Optimization Prestige Card
    if (dom.foCard) {
      const foCount = state.facilityOptimizations ?? 0;
      const reqFoLevel = calculateFacilityOptimizationRequirement(foCount, config);
      const curLevel = state.computerLevel ?? 1;
      const curBonus = calculateFacilityDeviceMultiplier(foCount, config);
      const nextBonus = calculateFacilityDeviceMultiplier(foCount + 1, config);

      // Reveal card starting at ML3 (no requirement or progression change)
      const isFoVisible = curLevel >= 3 || curLevel >= reqFoLevel - 1 || foCount > 0 || Boolean(state.devMode);
      const foDisplay = isFoVisible ? "flex" : "none";
      if (dom.foCard && dom.foCard.style.display !== foDisplay) {
        dom.foCard.style.display = foDisplay;
      }

      if (isFoVisible && dom.foCard) {
        const isEligible = curLevel >= reqFoLevel || Boolean(state.devMode);
        dom.foCard.classList.toggle("tes-fo-card--eligible", isEligible);

        const levelPct = Math.min(100, Math.max(0, (curLevel / reqFoLevel) * 100));
        setElText(dom.foProgressText, t("so.levelProgress", { cur: curLevel, req: reqFoLevel }, `Level ${curLevel} / ${reqFoLevel}`));
        if (dom.foProgressBar) {
          dom.foProgressBar.style.width = `${levelPct.toFixed(1)}%`;
        }

        if (dom.foReqLevel) setElText(dom.foReqLevel, t("rail.level", { level: reqFoLevel }, `Level ${reqFoLevel}`));
        if (dom.foCurBonus) setElText(dom.foCurBonus, `${curBonus.toFixed(2)}×`);
        if (dom.foNextBonus) setElText(dom.foNextBonus, `${nextBonus.toFixed(2)}×`);

        if (dom.foBtn) {
          if (isEligible) {
            if (dom.foBtn.disabled) dom.foBtn.disabled = false;
            setElText(dom.foBtn, t("so.btnRun", { level: curLevel }, `Perform Setup Optimization (Lv. ${curLevel})`));
          } else {
            if (!dom.foBtn.disabled) dom.foBtn.disabled = true;
            setElText(dom.foBtn, t("so.btnNeed", { req: reqFoLevel, cur: curLevel }, `Requires Computer Level ${reqFoLevel} (Current: Lv. ${curLevel})`));
          }
        }
      }

    }
  }

  function updateDevicesFilterAndRows(state, config) {
    const filter = state.ui?.deviceCategoryFilter || "all";
    const showAdded = state.ui?.showAdded !== false;
    const showUnavailable = state.ui?.showUnavailable !== false;

    // Particle Synthesizer Teaser Visibility (Part 2.5)
    if (dom.synthTeaserCard) {
      const preview = calculateSynthesisPreview(state, config);
      const showTeaser = Boolean(preview.canSynthesize || state.narrative?.synthTeaserUnlocked || state.science?.unlocked);
      dom.synthTeaserCard.style.display = showTeaser ? "flex" : "none";
      const synthBtn = dom.synthTeaserCard.querySelector("#btn-activate-synth");
      if (synthBtn) {
        synthBtn.disabled = !preview.canSynthesize;
        synthBtn.textContent = preview.canSynthesize
          ? translateCopy`Activate (+${preview.spGain} SP)`
          : translateCopy`Needs ${formatEnergy(preview.threshold)}`;
      }
      const descEl = dom.synthTeaserCard.querySelector(".tes-synth-teaser-desc");
      if (descEl) {
        descEl.textContent = preview.canSynthesize
          ? translateCopy`Ready to synthesize: +${preview.spGain} SP and +${formatNumber(preview.quarksGain, 2)} Quarks. Opens Science planning.`
          : translateCopy`Reach ${formatEnergy(preview.threshold)} Stored Energy to initiate Particle Synthesis.`;
      }
    }

    // Checkbox synchronization
    if (dom.toggleShowAdded && dom.toggleShowAdded.checked !== showAdded) {
      dom.toggleShowAdded.checked = showAdded;
    }
    if (
      dom.toggleShowUnavailable &&
      dom.toggleShowUnavailable.checked !== showUnavailable
    ) {
      dom.toggleShowUnavailable.checked = showUnavailable;
    }

    // Category button active states
    dom.filterPills.forEach((pill) => {
      pill.classList.toggle(
        "tes-filter-pill--active",
        pill.dataset.filter === filter,
      );
    });

    const devicesList = [
      "autoCalculator_AImp",
      "autoCalculator_AUpg",
      "autoCalculator_ARec",
      "autoCalculator_ARed",
      "transistorBoard",
      "microprocessor",
      "processor",
      "overclocker",
      "crcGadget",
      "capacitor",
      "ram",
      "statisticsDisplay",
    ];

    let counts = {
      all: 0,
      automation: 0,
      computation: 0,
      energy: 0,
      learning: 0,
    };
    let visibleInGroup = {
      automation: 0,
      computation: 0,
      energy: 0,
      learning: 0,
    };

    devicesList.forEach((id) => {
      const element = getElement(id);
      if (!element) return;
      const row = dom.deviceRows[id];
      if (!row) return;

      const evalResult = evaluateElement(element, state, config, 1);
      const isRevealed = evalResult.isRevealed;
      const isOwned = evalResult.owned > 0;
      const isUnlocked = evalResult.strictUnlocked;

      // Count only revealed devices
      if (isRevealed) {
        counts.all++;
        if (counts[element.category] !== undefined) counts[element.category]++;
      }

      // Check visibility rules
      let visible = isRevealed;
      if (filter !== "all" && element.category !== filter) visible = false;
      if (!showAdded && evalResult.unique && isOwned) visible = false;
      if (!showUnavailable && !isUnlocked) visible = false;

      const displayVal = visible ? "flex" : "none";
      if (row.style.display !== displayVal) {
        row.style.display = displayVal;
      }

      if (visible) {
        if (visibleInGroup[element.category] !== undefined)
          visibleInGroup[element.category]++;
        updateDeviceRowUI(
          id,
          evalResult,
          state,
          config,
          row,
          dom.deviceControls[id],
        );
      }
    });

    // Update filter pill counts
    setElText(dom.filterCounts.all, translateCopy`All (${counts.all})`);
    setElText(dom.filterCounts.automation, translateCopy`Automation (${counts.automation})`);
    setElText(
      dom.filterCounts.computation,
      translateCopy`Computation (${counts.computation})`,
    );
    setElText(dom.filterCounts.energy, translateCopy`Energy (${counts.energy})`);
    setElText(dom.filterCounts.learning, translateCopy`Learning (${counts.learning})`);

    // Hide section headers if all rows in that group are hidden
    for (const cat of ["automation", "computation", "energy", "learning"]) {
      const group = dom.groups[cat];
      if (group) {
        const showGrp = (visibleInGroup[cat] ?? 0) > 0;
        const grpVal = showGrp ? "flex" : "none";
        if (group.style.display !== grpVal) {
          group.style.display = grpVal;
        }
      }

    }
  }

  function updateDeviceRowUI(
    id,
    evalResult,
    state,
    config,
    row,
    controls = {},
  ) {
    const { owned, cost, unique, strictUnlocked, visualStatus, canClick } =
      evalResult;

    switch (id) {
      case "autoCalculator_AImp": {
        const badge =
          controls?.badge ||
          row.querySelector('[data-field="chip-aimp-badge"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="chip-aimp-action-btn"]');
        const hasAImp = (state.devices?.chips?.allocations?.AImp ?? 0) > 0;
        if (hasAImp) {
          const isEnabled = state.devices?.chips?.enabled?.AImp !== false;
          if (badge) {
            const cls = `badge-status ${isEnabled ? "badge-status--active" : "badge-status--off"}`;
            const txt = isEnabled ? translateCopy("Active") : translateCopy("Paused");
            if (badge.className !== cls) badge.className = cls;
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-secondary")
              btn.className = "btn-secondary";
            const txt = isEnabled ? translateCopy("Pause") : translateCopy("Resume");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.dataset.action !== "toggle-auto-study")
              btn.dataset.action = "toggle-auto-study";
            if (btn.dataset.target !== "AImp") btn.dataset.target = "AImp";
            if (btn.dataset.elementId) delete btn.dataset.elementId;
            if (btn.disabled) btn.disabled = false;
          }
        } else {
          if (badge) {
            if (badge.className !== "badge-status badge-status--off")
              badge.className = "badge-status badge-status--off";
            const txt = cost ? formatEnergy(cost) : translateCopy("Locked");
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-primary") btn.className = "btn-primary";
            if (btn.textContent !== translateCopy("Add")) btn.textContent = translateCopy("Add");
            if (btn.dataset.action !== "buy-element")
              btn.dataset.action = "buy-element";
            if (btn.dataset.elementId !== "autoCalculator_AImp")
              btn.dataset.elementId = "autoCalculator_AImp";
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
          }
        }
        break;
      }

      case "autoCalculator_AUpg": {
        const badge =
          controls?.badge ||
          row.querySelector('[data-field="chip-aupg-badge"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="chip-aupg-action-btn"]');
        const hasAUpg = (state.devices?.chips?.allocations?.AUpg ?? 0) > 0;
        if (hasAUpg) {
          const isEnabled = state.devices?.chips?.enabled?.AUpg !== false;
          if (badge) {
            const cls = `badge-status ${isEnabled ? "badge-status--active" : "badge-status--off"}`;
            const txt = isEnabled ? translateCopy("Active") : translateCopy("Paused");
            if (badge.className !== cls) badge.className = cls;
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-secondary")
              btn.className = "btn-secondary";
            const txt = isEnabled ? translateCopy("Pause") : translateCopy("Resume");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.dataset.action !== "toggle-auto-study")
              btn.dataset.action = "toggle-auto-study";
            if (btn.dataset.target !== "AUpg") btn.dataset.target = "AUpg";
            if (btn.dataset.elementId) delete btn.dataset.elementId;
            if (btn.disabled) btn.disabled = false;
          }
        } else {
          if (badge) {
            if (badge.className !== "badge-status badge-status--off")
              badge.className = "badge-status badge-status--off";
            const txt = cost ? formatEnergy(cost) : translateCopy("Locked");
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-primary") btn.className = "btn-primary";
            if (btn.textContent !== translateCopy("Add")) btn.textContent = translateCopy("Add");
            if (btn.dataset.action !== "buy-element")
              btn.dataset.action = "buy-element";
            if (btn.dataset.elementId !== "autoCalculator_AUpg")
              btn.dataset.elementId = "autoCalculator_AUpg";
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
          }
        }
        break;
      }

      case "autoCalculator_ARec": {
        const badge =
          controls?.badge ||
          row.querySelector('[data-field="chip-arec-badge"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="chip-arec-action-btn"]');
        const hasARec = (state.devices?.chips?.allocations?.ARec ?? 0) > 0;
        if (hasARec) {
          const isEnabled = state.devices?.chips?.enabled?.ARec !== false;
          if (badge) {
            const cls = `badge-status ${isEnabled ? "badge-status--active" : "badge-status--off"}`;
            const txt = isEnabled ? translateCopy("Active") : translateCopy("Paused");
            if (badge.className !== cls) badge.className = cls;
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-secondary")
              btn.className = "btn-secondary";
            const txt = isEnabled ? translateCopy("Pause") : translateCopy("Resume");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.dataset.action !== "toggle-auto-study")
              btn.dataset.action = "toggle-auto-study";
            if (btn.dataset.target !== "ARec") btn.dataset.target = "ARec";
            if (btn.dataset.elementId) delete btn.dataset.elementId;
            if (btn.disabled) btn.disabled = false;
          }
        } else {
          if (badge) {
            if (badge.className !== "badge-status badge-status--off")
              badge.className = "badge-status badge-status--off";
            const txt = cost ? formatEnergy(cost) : translateCopy("Locked");
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-primary") btn.className = "btn-primary";
            if (btn.textContent !== translateCopy("Add")) btn.textContent = translateCopy("Add");
            if (btn.dataset.action !== "buy-element")
              btn.dataset.action = "buy-element";
            if (btn.dataset.elementId !== "autoCalculator_ARec")
              btn.dataset.elementId = "autoCalculator_ARec";
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
          }
        }
        break;
      }

      case "autoCalculator_ARed": {
        const badge =
          controls?.badge ||
          row.querySelector('[data-field="chip-ared-badge"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="chip-ared-action-btn"]');
        const hasARed = (state.devices?.chips?.allocations?.ARed ?? 0) > 0;
        if (hasARed) {
          const isEnabled = state.devices?.chips?.enabled?.ARed !== false;
          if (badge) {
            const cls = `badge-status ${isEnabled ? "badge-status--active" : "badge-status--off"}`;
            const txt = isEnabled ? translateCopy("Active") : translateCopy("Paused");
            if (badge.className !== cls) badge.className = cls;
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-secondary")
              btn.className = "btn-secondary";
            const txt = isEnabled ? translateCopy("Pause") : translateCopy("Resume");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.dataset.action !== "toggle-auto-study")
              btn.dataset.action = "toggle-auto-study";
            if (btn.dataset.target !== "ARed") btn.dataset.target = "ARed";
            if (btn.dataset.elementId) delete btn.dataset.elementId;
            if (btn.disabled) btn.disabled = false;
          }
        } else {
          if (badge) {
            if (badge.className !== "badge-status badge-status--off")
              badge.className = "badge-status badge-status--off";
            const txt = cost ? formatEnergy(cost) : translateCopy("Locked");
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-primary") btn.className = "btn-primary";
            if (btn.textContent !== translateCopy("Add")) btn.textContent = translateCopy("Add");
            if (btn.dataset.action !== "buy-element")
              btn.dataset.action = "buy-element";
            if (btn.dataset.elementId !== "autoCalculator_ARed")
              btn.dataset.elementId = "autoCalculator_ARed";
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
          }
        }
        break;
      }

      case "transistorBoard": {
        const badge =
          controls?.badge || row.querySelector('[data-field="board-badge"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="board-action-btn"]');
        const hasBoard = Boolean(state.devices?.transistorBoard?.owned);
        if (hasBoard) {
          if (badge) {
            if (badge.className !== "badge-status badge-status--active")
              badge.className = "badge-status badge-status--active";
            const totalT = state.devices?.transistorsPurchased ?? 0;
            const studySpeedMult = engine?.statResolver
              ? engine.statResolver.resolve("devices.studySpeedMultiplier", { state, config })
              : calculateStudySpeedDeviceMultiplier(state, config);
            const effBonus = (config.devices?.transistor?.speedBonusPerUnit ?? 0.05) * 100 * studySpeedMult;
            const txt = studySpeedMult > 1.0001
              ? translateCopy`${formatInteger(totalT)} Transistors (+${effBonus.toFixed(1)}%/ea)`
              : translateCopy`${formatInteger(totalT)} Transistors`;
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-secondary")
              btn.className = "btn-secondary";
            if (btn.textContent !== translateCopy("Allocate")) btn.textContent = translateCopy("Allocate");
            if (btn.dataset.action !== "open-drawer")
              btn.dataset.action = "open-drawer";
            if (btn.dataset.drawer !== "transistor")
              btn.dataset.drawer = "transistor";
            if (btn.dataset.elementId) delete btn.dataset.elementId;
            if (btn.disabled) btn.disabled = false;
          }
        } else {
          if (badge) {
            if (badge.className !== "badge-status badge-status--off")
              badge.className = "badge-status badge-status--off";
            const txt = cost ? formatEnergy(cost) : formatEnergy(config.devices?.transistorBoard?.initialCost ?? 2e-10);
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            if (btn.className !== "btn-primary") btn.className = "btn-primary";
            if (btn.textContent !== translateCopy("Add")) btn.textContent = translateCopy("Add");
            if (btn.dataset.action !== "buy-element")
              btn.dataset.action = "buy-element";
            if (btn.dataset.elementId !== "transistorBoard")
              btn.dataset.elementId = "transistorBoard";
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
          }
        }
        break;
      }

      case "microprocessor": {
        const pill =
          controls?.pill || row.querySelector('[data-field="micro-data-pill"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="micro-action-btn"]');
        const analysisBtn = row.querySelector('[data-field="micro-configure-btn"]');
        const mOwned = state.devices?.microprocessor?.owned ?? 0;
        if (pill) setElText(pill, t("micro.all", null, "All Studies with Transistors"));
        if (analysisBtn) {
          const wantDisplay = mOwned >= 1 ? "" : "none";
          if (analysisBtn.style.display !== wantDisplay) {
            analysisBtn.style.display = wantDisplay;
          }
        }
        if (btn) {
          if (mOwned >= 1) {
            const txt = translateCopy("Installed");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.disabled !== true) btn.disabled = true;
            btn.removeAttribute("title");
          } else if (evalResult.challengeBlocked) {
            const txt = translateCopy("Disabled");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.disabled !== true) btn.disabled = true;
            btn.title = translateMessage(evalResult.challengeReason) || translateCopy("Disabled by active challenge");
          } else if (!strictUnlocked) {
            const txt = translateCopy("Locked");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.disabled !== true) btn.disabled = true;
            btn.title = evalResult.reasons.map(translateMessage).join(". ");
          } else {
            const txt = cost ? translateCopy`Install (${formatEnergy(cost)})` : translateCopy("Install");
            if (btn.textContent !== txt) btn.textContent = txt;
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
            if (disabled && evalResult.reasons.length > 0) {
              btn.title = evalResult.reasons.map(translateMessage).join(". ");
            } else {
              btn.title = translateCopy`Install Microprocessor for ${formatEnergy(cost)}`;
            }
          }
        }
        break;
      }

      case "processor": {
        const pill =
          controls?.pill ||
          row.querySelector('[data-field="processor-data-pill"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="processor-action-btn"]');
        const pOwned = state.devices?.processors ?? 0;
        const pBonusUnit = (config.devices?.processor?.bonusPerUnit ?? 0.05) * 100;
        if (pill) {
          const txt = pOwned > 0
            ? translateCopy`+${(pOwned * pBonusUnit).toFixed(1)}% Study Speed (${formatInteger(pOwned)} owned)`
            : translateCopy`+${pBonusUnit.toFixed(1)}% Study Speed/ea (0 owned)`;
          if (pill.textContent !== txt) pill.textContent = txt;
        }
        if (btn) {
          if (evalResult.challengeBlocked) {
            const txt = translateCopy("Disabled");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.disabled !== true) btn.disabled = true;
            btn.title = translateMessage(evalResult.challengeReason) || translateCopy("Disabled by active challenge");
          } else {
            const txt = cost ? translateCopy`Add (${formatEnergy(cost)})` : translateCopy("Add");
            if (btn.textContent !== txt) btn.textContent = txt;
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
            if (btn.hasAttribute("title")) btn.removeAttribute("title");
          }
        }
        break;
      }

      case "overclocker": {
        const badge =
          controls?.badge ||
          row.querySelector('[data-field="overclock-badge"]');
        const buyBtn =
          controls?.buyBtn ||
          row.querySelector('[data-field="overclock-buy-btn"]');
        const actBtn =
          controls?.actBtn ||
          row.querySelector('[data-field="overclock-activate-btn"]');
        const oc = state.devices?.overclocker;
        const ocOwned = (oc?.owned ?? 0) > 0;
        const mTarget = state.devices?.microprocessor?.target ?? "AImp";
        const tOnTarget = state.devices?.transistorAllocations?.[mTarget] ?? 0;
        const min = config.devices?.overclocker?.minTransistors ?? 2;
        const canChoose = Object.values(state.devices?.transistorAllocations ?? {}).some((count) => count >= min);

        if (!ocOwned) {
          if (badge) {
            if (badge.className !== "badge-status badge-status--off")
              badge.className = "badge-status badge-status--off";
            const ocCost = cost ? formatEnergy(cost) : formatEnergy(config.devices?.overclocker?.initialCost ?? 9e-8);
            if (badge.textContent !== ocCost)
              badge.textContent = ocCost;
          }
          if (buyBtn) {
            if (buyBtn.style.display !== "inline-flex")
              buyBtn.style.display = "inline-flex";
            const disabled = !canClick;
            if (buyBtn.disabled !== disabled) buyBtn.disabled = disabled;
          }
          if (actBtn && actBtn.style.display !== "none")
            actBtn.style.display = "none";
        } else {
          if (buyBtn && buyBtn.style.display !== "none")
            buyBtn.style.display = "none";
          if (actBtn && actBtn.style.display !== "inline-flex")
            actBtn.style.display = "inline-flex";

          if (oc?.active) {
            if (badge) {
              if (badge.className !== "badge-status badge-status--standby")
                badge.className = "badge-status badge-status--standby";
              const txt = translateCopy`Active (${Math.max(0, oc.remainingDuration).toFixed(1)}s)`;
              if (badge.textContent !== txt) badge.textContent = txt;
            }
            if (actBtn) {
              if (!actBtn.disabled) actBtn.disabled = true;
              if (actBtn.textContent !== translateCopy("Active"))
                actBtn.textContent = translateCopy("Active");
            }
          } else if (canChoose) {
            if (badge) {
              if (badge.className !== "badge-status badge-status--active")
                badge.className = "badge-status badge-status--active";
              if (badge.textContent !== translateCopy("Ready")) badge.textContent = translateCopy("Ready");
            }
            if (actBtn) {
              if (actBtn.disabled) actBtn.disabled = false;
              const txt = tOnTarget >= min ? translateCopy`Activate (${formatInteger(tOnTarget)} T)` : translateCopy("Activate");
              if (actBtn.textContent !== txt) actBtn.textContent = txt;
            }
          } else {
            if (badge) {
              if (badge.className !== "badge-status badge-status--off")
                badge.className = "badge-status badge-status--off";
              const txt = translateCopy("Needs 2+ T");
              if (badge.textContent !== txt) badge.textContent = txt;
            }
            if (actBtn) {
              const disabled = !state.devMode;
              if (actBtn.disabled !== disabled) actBtn.disabled = disabled;
              const txt = state.devMode ? "[Bypass] Activate" : translateCopy("Needs 2+ T");
              if (actBtn.textContent !== txt) actBtn.textContent = txt;
            }
          }
        }
        break;
      }

      case "crcGadget": {
        const badge =
          controls?.badge ||
          row.querySelector('[data-field="crc-gadget-badge"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="crc-gadget-action-btn"]');
        const hasGadget = (state.devices?.crcGadget?.owned ?? 0) > 0;
        const deviceMultiplier = engine?.statResolver
          ? engine.statResolver.resolve("devices.globalMultiplier", { state, config })
          : calculateTotalDeviceMultiplier(state, config);
        const crcMult = calculateCrcMultiplier(state, config, deviceMultiplier);
        if (hasGadget) {
          if (badge) {
            if (badge.className !== "badge-status badge-status--active")
              badge.className = "badge-status badge-status--active";
            const txt = translateCopy`Active (${crcMult.toFixed(2)}x)`;
            if (badge.textContent !== txt)
              badge.textContent = txt;
          }
          if (btn) {
            if (!btn.disabled) btn.disabled = true;
            if (btn.className !== "btn-secondary")
              btn.className = "btn-secondary";
            if (btn.textContent !== translateCopy("Owned")) btn.textContent = translateCopy("Owned");
          }
        } else {
          if (badge) {
            if (badge.className !== "badge-status badge-status--off")
              badge.className = "badge-status badge-status--off";
            const txt = cost ? formatEnergy(cost) : formatEnergy(config.devices?.crcGadget?.initialCost ?? 1e-8);
            if (badge.textContent !== txt) badge.textContent = txt;
          }
          if (btn) {
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
            if (btn.className !== "btn-primary") btn.className = "btn-primary";
            if (btn.textContent !== translateCopy("Add")) btn.textContent = translateCopy("Add");
          }
        }
        break;
      }

      case "capacitor": {
        const pill =
          controls?.pill ||
          row.querySelector('[data-field="capacitor-data-pill"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="capacitor-action-btn"]');
        const cOwned = state.devices?.capacitors ?? 0;
        const baseBonusPerUnit = (config.devices?.capacitor?.bonusPerUnit ?? 0.5) * 100;
        const deviceMultiplier = engine?.statResolver
          ? engine.statResolver.resolve("devices.globalMultiplier", { state, config })
          : calculateTotalDeviceMultiplier(state, config);
        const capMult = calculateCapacitorMultiplier(cOwned, config, deviceMultiplier, state);
        const hasFlyback = hasSciencePerk(state, "e2");
        const hasSupercaps = hasSciencePerk(state, "e8");
        const fbBase = hasSupercaps
          ? Number(config.science?.perks?.e8FlybackBase ?? 1.32)
          : Number(config.science?.perks?.e2FlybackBase ?? 1.25);
        const hasPrestigeBonus = deviceMultiplier > 1.0001;
        const effBonusPerUnit = baseBonusPerUnit * deviceMultiplier;
        if (pill) {
          let txt = "";
          if (hasFlyback) {
            if (cOwned > 0) {
              txt = translateCopy`Flyback ${formatNumber(capMult, 2)}x (${formatInteger(cOwned)} owned)`;
            } else {
              txt = translateCopy`Flyback ×${fbBase.toFixed(2)}^n (0 owned)`;
            }
          } else if (cOwned > 0) {
            txt = translateCopy`+${formatNumber(big(capMult).sub(1).mul(100), hasPrestigeBonus ? 1 : 0)}% Cascade (${formatInteger(cOwned)} owned)`;
          } else {
            txt = translateCopy`+${(hasPrestigeBonus ? effBonusPerUnit : baseBonusPerUnit).toFixed(hasPrestigeBonus ? 1 : 0)}%/ea (0 owned)`;
          }
          if (pill.textContent !== txt) pill.textContent = txt;
        }
        if (btn) {
          if (evalResult.challengeBlocked) {
            const txt = translateCopy("Disabled");
            if (btn.textContent !== txt) btn.textContent = txt;
            if (btn.disabled !== true) btn.disabled = true;
            btn.title = translateMessage(evalResult.challengeReason) || translateCopy("Disabled by active challenge");
          } else {
            const txt = cost ? translateCopy`Add (${formatEnergy(cost)})` : translateCopy("Add");
            if (btn.textContent !== txt) btn.textContent = txt;
            const disabled = !canClick;
            if (btn.disabled !== disabled) btn.disabled = disabled;
            if (btn.hasAttribute("title")) btn.removeAttribute("title");
          }
        }
        break;
      }


      case "ram": {
        const badge = controls?.badge || row.querySelector('[data-field="ram-status-badge"]');
        const desc = controls?.desc || row.querySelector('[data-field="ram-desc"]');
        const btn = controls?.actionBtn || row.querySelector('[data-field="ram-action-btn"]');
        const ramOwned = Math.max(0, Math.floor(state.devices?.ram?.owned ?? 0));
        const maxUseful = calculateRamMaxUsefulUnits(state, config);
        const isMaxed = maxUseful > 0 && ramOwned >= maxUseful;
        const bonus = calculateRamAImpBonus(state, config);
        const cap = calculateRamBonusCap(state, config);
        const extraData = calculateRamExtraData(state, config);
        if (badge) {
          const cls = `badge-status badge-status--${isMaxed ? "active" : ramOwned > 0 ? "standby" : "off"}`;
          if (badge.className !== cls) badge.className = cls;
          const txt = isMaxed
            ? translateCopy`MAX (${ramOwned}/${maxUseful})`
            : `${ramOwned} / ${maxUseful} (+${(bonus * 100).toFixed(0)}%)`;
          if (badge.textContent !== txt) badge.textContent = txt;
        }
        if (desc) {
          const txt = translateCopy`AImp Data: +${(bonus * 100).toFixed(1)}% / +${Math.round(cap * 100)}% (+${formatNumber(extraData, 1)} Data)`;
          if (desc.textContent !== txt) desc.textContent = txt;
        }
        if (btn) {
          const txt = isMaxed ? translateCopy("MAX") : (cost ? translateCopy`Add (${formatEnergy(cost)})` : translateCopy("Add"));
          if (btn.textContent !== txt) btn.textContent = txt;
          const disabled = isMaxed || !canClick;
          if (btn.disabled !== disabled) btn.disabled = disabled;
        }
        break;
      }

      case "statisticsDisplay": {
        const badge =
          controls?.badge ||
          row.querySelector('[data-field="statistics-display-badge"]');
        const btn =
          controls?.actionBtn ||
          row.querySelector('[data-field="statistics-display-action-btn"]');
        const isOwned =
          (owned ?? 0) >= 1 ||
          (((state.devices?.statisticsDisplay?.owned ?? state.devices?.statisticsDisplay) ?? 0) >= 1);

        if (isOwned) {
          if (badge) {
            const cls = "badge-status badge-status--active";
            if (badge.className !== cls) badge.className = cls;
            setElText(badge, translateCopy("Installed"));
          }
          if (btn) {
            setElText(btn, translateCopy("View Stats"));
            btn.disabled = false;
            btn.dataset.action = "open-drawer";
            btn.dataset.drawer = "stats";
            if (btn.dataset.elementId) delete btn.dataset.elementId;
            if (btn.className !== "btn-secondary") btn.className = "btn-secondary";
          }
        } else {
          if (badge) {
            const cls = "badge-status badge-status--off";
            if (badge.className !== cls) badge.className = cls;
            setElText(badge, cost ? formatEnergy(cost) : formatEnergy(1e-7));
          }
          if (btn) {
            setElText(btn, cost ? translateCopy`Add (${formatEnergy(cost)})` : translateCopy`Add (${formatEnergy(1e-7)})`);
            btn.disabled = !canClick;
            btn.dataset.action = "buy-element";
            btn.dataset.elementId = "statisticsDisplay";
            if (btn.dataset.drawer) delete btn.dataset.drawer;
            const btnCls = canClick ? "btn-primary" : "btn-secondary";
            if (btn.className !== btnCls) btn.className = btnCls;
          }
        }
        break;
      }

    }
  }

  function updateActiveDrawerValues(drawerId, state, config, containerEl) {
    switch (drawerId) {
      case "transistor": {
        const hasARecInDom = Boolean(
          containerEl.querySelector('[data-field="drawer-t-arec"]'),
        );
        const isARecUnlocked = Boolean(state.unlocks?.ARec);
        const hasARedInDom = Boolean(
          containerEl.querySelector('[data-field="drawer-t-ared"]'),
        );
        const isARedUnlocked = Boolean(state.unlocks?.ARed);
        if (hasARecInDom !== isARecUnlocked || hasARedInDom !== isARedUnlocked) {
          lastActiveDrawer = null;
          renderDrawersAndModals(state, config);
          return;
        }

        const tTotal = state.devices?.transistorsPurchased ?? 0;
        const nextCost = calculateBulkDeviceCost(
          "transistor",
          tTotal,
          1,
          config,
          state,
        );
        const tAImp = state.devices?.transistorAllocations?.AImp ?? 0;
        const tAUpg = state.devices?.transistorAllocations?.AUpg ?? 0;
        const tARec = state.devices?.transistorAllocations?.ARec ?? 0;
        const tARed = state.devices?.transistorAllocations?.ARed ?? 0;
        const speedAImp = calculateEffectiveStudySpeed(
          "AImp",
          state,
          config,
          engine.statResolver,
        );
        const speedAUpg = calculateEffectiveStudySpeed(
          "AUpg",
          state,
          config,
          engine.statResolver,
        );
        const speedARec = calculateEffectiveStudySpeed(
          "ARec",
          state,
          config,
          engine.statResolver,
        );
        const speedARed = calculateEffectiveStudySpeed(
          "ARed",
          state,
          config,
          engine.statResolver,
        );
        const durAImp = calculateEffectiveStudyDuration(
          "AImp",
          state,
          config,
          engine.statResolver,
        );
        const durAUpg = calculateEffectiveStudyDuration(
          "AUpg",
          state,
          config,
          engine.statResolver,
        );
        const durARec = calculateEffectiveStudyDuration(
          "ARec",
          state,
          config,
          engine.statResolver,
        );
        const durARed = calculateEffectiveStudyDuration(
          "ARed",
          state,
          config,
          engine.statResolver,
        );

        setElText(
          containerEl.querySelector('[data-field="drawer-t-total"]'),
          translateCopy`${formatInteger(tTotal)} Transistors`,
        );
        setElText(
          containerEl.querySelector('[data-field="drawer-t-cost"]'),
          formatEnergy(nextCost),
        );
        setElText(
          containerEl.querySelector('[data-field="drawer-t-aimp"]'),
          formatInteger(tAImp),
        );
        setElText(
          containerEl.querySelector('[data-field="drawer-dur-aimp"]'),
          formatStudyDuration(durAImp),
        );
        setElText(
          containerEl.querySelector('[data-field="drawer-speed-aimp"]'),
          `${speedAImp.toFixed(2)}x`,
        );

        const cost1 = calculateBulkDeviceCost("transistor", tTotal, 1, config, state);
        const cost10 = calculateBulkDeviceCost(
          "transistor",
          tTotal,
          10,
          config,
          state,
        );
        const cost100 = calculateBulkDeviceCost(
          "transistor",
          tTotal,
          100,
          config,
          state,
        );
        const cost1000 = calculateBulkDeviceCost(
          "transistor",
          tTotal,
          1000,
          config,
          state,
        );

        const btnBuy1 = containerEl.querySelector(
          '[data-field="drawer-buy-t-1"]',
        );
        const btnBuy10 = containerEl.querySelector(
          '[data-field="drawer-buy-t-10"]',
        );
        const btnBuy100 = containerEl.querySelector(
          '[data-field="drawer-buy-t-100"]',
        );
        const btnBuy1000 = containerEl.querySelector(
          '[data-field="drawer-buy-t-1000"]',
        );
        if (btnBuy1)
          btnBuy1.disabled = !state.energy.gte(cost1) && !state.devMode;
        if (btnBuy10)
          btnBuy10.disabled = !state.energy.gte(cost10) && !state.devMode;
        if (btnBuy100)
          btnBuy100.disabled = !state.energy.gte(cost100) && !state.devMode;
        if (btnBuy1000)
          btnBuy1000.disabled = !state.energy.gte(cost1000) && !state.devMode;

        const btnRebalance = containerEl.querySelector(
          '[data-field="drawer-rebalance-btn"]',
        );
        if (btnRebalance) btnRebalance.disabled = tTotal <= 0;

        const moveMode = state.ui?.transistorMoveMode === "max" ? "max" : Number(state.ui?.transistorMoveMode) === 10 ? 10 : 1;
        const moveLabel = moveMode === "max" ? translateCopy("Max") : `+${moveMode}`;
        const oc = state.devices?.overclocker;
        const getAvail = (tKey) => {
          const alloc = state.devices?.transistorAllocations?.[tKey] ?? 0;
          const res = oc?.active && oc.target === tKey ? Math.max(0, Math.floor(oc.reservedTransistors ?? 0)) : 0;
          return Math.max(0, alloc - res);
        };
        const syncMoveBtn = (selector, fromKey) => {
          const b = containerEl.querySelector(selector);
          if (!b) return;
          const avail = getAvail(fromKey);
          b.disabled = avail <= 0;
          b.dataset.count = String(moveMode);
          const wantTxt = `${moveLabel} from ${fromKey}`;
          if (b.textContent !== wantTxt) b.textContent = wantTxt;
        };

        const deviceMultT = engine.statResolver.resolve("devices.studySpeedMultiplier", { state, config });
        const fmtMeta = (targetKey, durVal) => {
          const isOc = Boolean(oc?.active && oc.target === targetKey);
          const effT = isOc
            ? Math.max(2, Math.floor(oc.initialTransistors || oc.consumedTransistors || 2))
            : (state.devices?.transistorAllocations?.[targetKey] ?? 0);
          const tM = calculateTransistorStudySpeedMultiplier(effT, config, deviceMultT, state);
          const dM = getDirectMicroMultiplierForTarget(targetKey, state, config, deviceMultT).mult;
          const totalM = tM * dM;
          const rate = durVal > 0 ? (1 / durVal) : 0;
          const rateStr = rate >= 100 ? `${formatNumber(rate, 0)}/s` : `${rate.toFixed(1)}/s`;
          return `${formatNumber(totalM, 2)}× · ${rateStr}`;
        };
        const viewMicroBtn = containerEl.querySelector('[data-field="drawer-view-micro-btn"]');
        if (viewMicroBtn) {
          const showMicro = (state.devices?.microprocessor?.owned ?? 0) >= 1;
          viewMicroBtn.style.display = showMicro ? "" : "none";
        }
        setElText(containerEl.querySelector('[data-field="drawer-meta-aimp"]'), fmtMeta("AImp", durAImp));
        syncMoveBtn('[data-field="drawer-reassign-aupg-aimp"]', "AUpg");
        syncMoveBtn('[data-field="drawer-reassign-arec-aimp"]', "ARec");
        syncMoveBtn('[data-field="drawer-reassign-ared-aimp"]', "ARed");

        setElText(
          containerEl.querySelector('[data-field="drawer-t-aupg"]'),
          formatInteger(tAUpg),
        );
        setElText(
          containerEl.querySelector('[data-field="drawer-dur-aupg"]'),
          formatStudyDuration(durAUpg),
        );
        setElText(
          containerEl.querySelector('[data-field="drawer-speed-aupg"]'),
          `${speedAUpg.toFixed(2)}x`,
        );
        setElText(containerEl.querySelector('[data-field="drawer-meta-aupg"]'), fmtMeta("AUpg", durAUpg));
        syncMoveBtn('[data-field="drawer-reassign-aimp-aupg"]', "AImp");
        syncMoveBtn('[data-field="drawer-reassign-arec-aupg"]', "ARec");
        syncMoveBtn('[data-field="drawer-reassign-ared-aupg"]', "ARed");

        const rowARec = containerEl.querySelector(
          '[data-field="drawer-row-arec"]',
        );
        if (rowARec) {
          setElText(
            containerEl.querySelector('[data-field="drawer-t-arec"]'),
            formatInteger(tARec),
          );
          setElText(
            containerEl.querySelector('[data-field="drawer-dur-arec"]'),
            formatStudyDuration(durARec),
          );
          setElText(
            containerEl.querySelector('[data-field="drawer-speed-arec"]'),
            `${speedARec.toFixed(2)}x`,
          );
          setElText(containerEl.querySelector('[data-field="drawer-meta-arec"]'), fmtMeta("ARec", durARec));
          syncMoveBtn('[data-field="drawer-reassign-aimp-arec"]', "AImp");
          syncMoveBtn('[data-field="drawer-reassign-aupg-arec"]', "AUpg");
          syncMoveBtn('[data-field="drawer-reassign-ared-arec"]', "ARed");
        }

        const rowARed = containerEl.querySelector(
          '[data-field="drawer-row-ared"]',
        );
        if (rowARed) {
          setElText(
            containerEl.querySelector('[data-field="drawer-t-ared"]'),
            formatInteger(tARed),
          );
          setElText(
            containerEl.querySelector('[data-field="drawer-dur-ared"]'),
            formatStudyDuration(durARed),
          );
          setElText(
            containerEl.querySelector('[data-field="drawer-speed-ared"]'),
            `${speedARed.toFixed(2)}x`,
          );
          setElText(containerEl.querySelector('[data-field="drawer-meta-ared"]'), fmtMeta("ARed", durARed));
          syncMoveBtn('[data-field="drawer-reassign-aimp-ared"]', "AImp");
          syncMoveBtn('[data-field="drawer-reassign-aupg-ared"]', "AUpg");
          syncMoveBtn('[data-field="drawer-reassign-arec-ared"]', "ARec");
        }
        break;
      }

      case "microprocessor": {
        const mOwned = state.devices?.microprocessor?.owned ?? 0;
        const nextCost = calculateBulkDeviceCost(
          "microprocessor",
          mOwned,
          1,
          config,
          state,
        );
        const evalResult = engine.evaluateElement("microprocessor", 1);
        setElText(
          containerEl.querySelector('[data-field="drawer-micro-owned"]'),
          mOwned >= 1 ? translateCopy("1 (Installed)") : translateCopy("Not Installed"),
        );
        setElText(
          containerEl.querySelector('[data-field="drawer-micro-cost"]'),
          formatEnergy(nextCost),
        );
        const values = containerEl.querySelector('[data-field="drawer-micro-bonuses"]');
        setElHtml(values, renderMicroprocessorBonuses(state, config));

        const installBtn = containerEl.querySelector(
          '[data-field="drawer-micro-install-btn"]',
        );
        const reasonsEl = containerEl.querySelector(
          '[data-field="drawer-micro-reasons"]',
        );
        const installContainer = containerEl.querySelector(
          '[data-field="drawer-micro-install-container"]',
        );

        if (mOwned >= 1) {
          if (installContainer && !installContainer.querySelector('[data-field="drawer-micro-manage-transistors"]')) {
            installContainer.innerHTML = `<button type="button" class="btn-secondary" data-action="open-drawer" data-drawer="transistor" data-field="drawer-micro-manage-transistors">${translateCopy("Manage Transistors")}</button>`;
          }
        } else {
          if (installBtn) {
            installBtn.disabled = !evalResult.canClick;
          }
          if (reasonsEl) {
            if (!evalResult.canClick && evalResult.reasons.length > 0) {
              reasonsEl.style.display = "flex";
              reasonsEl.innerHTML = `<span aria-hidden="true">⚠️</span><span>${evalResult.reasons.map(translateMessage).join(". ")}</span>`;
            } else {
              reasonsEl.style.display = "none";
            }
          }
        }
        break;
      }

      case "overclock": {
        const oc = state.devices?.overclocker;
        const mTarget = oc?.active && oc?.target ? oc.target : (state.devices?.microprocessor?.target ?? "AImp");
        const prev = calculateOverclockPreview(mTarget, state, config);
        const dur = oc?.active ? (oc.duration ?? 0) : prev.duration;
        const bonus = oc?.active ? (oc.frozenOverclockBonus ?? 1) : prev.bonusMult;
        const rem = oc?.active ? Math.max(0, oc.remainingDuration ?? 0) : dur;
        const cons = oc?.active ? (oc.consumedTransistors ?? 0) : 0;
        const resv = oc?.active ? (oc.reservedTransistors ?? 0) : 0;
        const initT = oc?.active ? (oc.initialTransistors ?? 0) : prev.T0;

        setElText(containerEl.querySelector('[data-field="modal-overclock-target"]'), mTarget);
        setElText(containerEl.querySelector('[data-field="modal-overclock-burn"]'), `${formatInteger(initT)} T`);
        setElText(containerEl.querySelector('[data-field="modal-overclock-dur"]'), `${rem.toFixed(2)}s / ${dur.toFixed(2)}s`);
        setElText(containerEl.querySelector('[data-field="modal-overclock-bonus"]'), `${bonus.toFixed(2)}x`);
        setElText(containerEl.querySelector('[data-field="modal-overclock-consumed"]'), translateCopy`${formatInteger(cons)} / ${formatInteger(initT)} (${formatInteger(resv)} reserved)`);
        const fill = containerEl.querySelector('[data-field="modal-overclock-progress"]');
        if (fill) {
          const pct = dur > 0 && oc?.active ? Math.min(100, ((oc.activeSeconds ?? 0) / dur) * 100) : 0;
          fill.style.width = `${pct.toFixed(1)}%`;
        }
        break;
      }

      case "dev": {
        if (!engine.devUnlocked) break;
        const btnDev = containerEl.querySelector(
          '[data-action="toggle-dev-mode"]',
        );
        if (btnDev) {
          const cls = `btn-secondary ${state.devMode ? "btn-utility--active" : ""}`;
          if (btnDev.className !== cls) btnDev.className = cls;
          setElText(btnDev, state.devMode ? "DEV MODE: ON" : "DEV MODE: OFF");
        }
        const btnRestore = containerEl.querySelector(
          '[data-action="restore-quicksave"]',
        );
        if (btnRestore) {
          btnRestore.disabled = engine.hasQuicksave && !engine.hasQuicksave();
        }
        setElText(
          containerEl.querySelector('[data-field="dev-audit-count"]'),
          `AUDIT LOG (${state.auditLogs?.length ?? 0})`,
        );
        const tbody = containerEl.querySelector(
          '[data-field="dev-audit-tbody"]',
        );
        if (tbody) {
          const curLen = parseInt(tbody.dataset.logCount || "0", 10);
          const newLen = state.auditLogs?.length ?? 0;
          if (curLen !== newLen) {
            tbody.dataset.logCount = String(newLen);
            tbody.innerHTML =
              (state.auditLogs ?? [])
                .slice(-10)
                .reverse()
                .map(
                  (l) => `
              <tr>
                <td>${l.timestamp?.split("T")[1]?.split(".")[0] ?? ""}</td>
                <td><strong>${l.itemName}</strong></td>
                <td>${l.purchasedQuantity}</td>
                <td>${l.nominalCostFormatted}</td>
                <td><span class="badge-status ${l.ruleStatus === "RULE_ELIGIBLE" ? "badge-status--active" : "badge-status--standby"}">${l.ruleStatus}</span></td>
              </tr>
            `,
                )
                .join("") ||
              '<tr><td colspan="5" style="text-align:center;">No logs recorded</td></tr>';
          }
        }
        break;
      }

      case "stats": {
        const totalEnergyProducedEra = state.stats?.totalEnergyProducedEra ?? state.stats?.totalEnergyProduced ?? 0;
        setElText(
          containerEl.querySelector('[data-field="stat-era-energy"]'),
          formatEnergy(totalEnergyProducedEra),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-equivalence"]'),
          getEnergyEquivalenceText(totalEnergyProducedEra),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-total-playtime"]'),
          formatDuration(state.stats?.gameTime ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-era-time"]'),
          formatDuration(state.stats?.timeInCurrentEra ?? state.stats?.gameTime ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-so-time"]'),
          formatDuration(state.stats?.timeSinceLastSO ?? state.stats?.gameTime ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-comp-level"]'),
          state.stats?.highestComputerLevel ?? state.computerLevel ?? 1,
        );
        setElText(
          containerEl.querySelector('[data-field="stat-mls"]'),
          formatInteger(state.stats?.totalMachineLearnings ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-fos"]'),
          formatInteger(state.facilityOptimizations ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-purchases"]'),
          formatInteger(state.stats?.totalPurchases ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-energy"]'),
          formatEnergy(state.stats?.highestStoredEnergy ?? state.energy ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-studies-aimp"]'),
          formatInteger(state.stats?.studiesCompleted?.AImp ?? state.algorithms?.AImp?.produced ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-studies-aupg"]'),
          formatInteger(state.stats?.studiesCompleted?.AUpg ?? state.algorithms?.AUpg?.produced ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-studies-arec"]'),
          formatInteger(state.stats?.studiesCompleted?.ARec ?? state.algorithms?.ARec?.produced ?? 0),
        );
        setElText(
          containerEl.querySelector('[data-field="stat-studies-ared"]'),
          formatInteger(state.stats?.studiesCompleted?.ARed ?? state.algorithms?.ARed?.produced ?? 0),
        );
        break;
      }

      case "settings": {
        const lastSavedEl = containerEl.querySelector('[data-field="settings-last-saved"]');
        if (lastSavedEl) {
          const ts = Number(state.lastSavedAt ?? 0);
          const txt = ts > 0 ? translateCopy`Last saved at: ${new Date(ts).toLocaleTimeString()}` : translateCopy("Last saved at: Never");
          if (lastSavedEl.textContent !== txt) lastSavedEl.textContent = txt;
        }
        break;
      }

      case "measure": {
        const bodyEl = containerEl.querySelector('[data-field="measure-dynamic-body"]');
        if (bodyEl) {
          const nextHtml = buildMeasureBodyHtml(state, config, engine);
          if (bodyEl._lastMeasureHtml !== nextHtml) {
            bodyEl._lastMeasureHtml = nextHtml;
            bodyEl.innerHTML = nextHtml;
          }
        }
        break;
      }

    }
  }

  function getMicroAnalysisRows(state, config) {
    const deviceMult = engine.statResolver.resolve("devices.studySpeedMultiplier", { state, config });
    const oc = state.devices?.overclocker;
    const targets = ["AImp", "AUpg", "ARec", "ARed"].filter((target) => target === "AImp" || state.unlocks?.[target]);
    const rows = targets.map((target) => {
      const isOverclocked = Boolean(oc?.active && oc.target === target);
      const transistors = isOverclocked
        ? Math.max(2, Math.floor(oc.initialTransistors || oc.consumedTransistors || 2))
        : (state.devices?.transistorAllocations?.[target] ?? 0);
      const tMult = calculateTransistorStudySpeedMultiplier(transistors, config, deviceMult, state);
      const direct = getDirectMicroMultiplierForTarget(target, state, config, deviceMult);
      const microMult = direct.mult;
      const totalMult = tMult * microMult;
      return { target, transistors, tMult, microMult, totalMult, isOverclocked };
    });
    return { rows };
  }

  function formatStudyMetaForTransistorDrawer(targetKey, durVal, state, config) {
    const deviceMult = engine.statResolver.resolve("devices.studySpeedMultiplier", { state, config });
    const oc = state.devices?.overclocker;
    const isOc = Boolean(oc?.active && oc.target === targetKey);
    const effT = isOc
      ? Math.max(2, Math.floor(oc.initialTransistors || oc.consumedTransistors || 2))
      : (state.devices?.transistorAllocations?.[targetKey] ?? 0);
    const tM = calculateTransistorStudySpeedMultiplier(effT, config, deviceMult, state);
    const dM = getDirectMicroMultiplierForTarget(targetKey, state, config, deviceMult).mult;
    const totalM = tM * dM;
    const rate = durVal > 0 ? (1 / durVal) : 0;
    const rateStr = rate >= 100 ? `${formatNumber(rate, 0)}/s` : `${rate.toFixed(1)}/s`;
    return `${formatNumber(totalM, 2)}× · ${rateStr}`;
  }

  function renderMicroprocessorBonuses(state, config) {
    const pt = isPtBr();
    const { rows } = getMicroAnalysisRows(state, config);
    const header = `
      <div class="tes-micro-table-head">
        <span>${pt ? "Estudo" : "Study"}</span>
        <span>${pt ? "Transistores" : "Transistors"}</span>
        <span>${pt ? "Boost Micro" : "Micro Boost"}</span>
        <span>${pt ? "Total" : "Total"}</span>
      </div>
    `;
    const body = rows.map((r) => `
      <div class="tes-micro-table-row${r.transistors > 0 ? " tes-micro-table-row--active" : ""}">
        <span class="tes-micro-study-cell">${r.target}${r.isOverclocked ? ` <span class="tes-micro-oc-tag">OC</span>` : ""}</span>
        <span class="tabular">${formatInteger(r.transistors)} T <span class="tes-micro-sub-mult">(${formatNumber(r.tMult, 2)}×)</span></span>
        <span class="tabular${r.microMult > 1 ? " tes-micro-boost-val" : ""}">${formatNumber(r.microMult, 2)}×</span>
        <strong class="tabular${r.totalMult > 1 ? " tes-micro-total-val" : ""}">${formatNumber(r.totalMult, 2)}×</strong>
      </div>
    `).join("");
    return `<div class="tes-micro-table">${header}${body}</div>`;
  }

  function renderDrawersAndModals(state, config) {
    const containerEl =
      dom?.drawersContainer ||
      container.querySelector("#tes-drawers-container");
    if (!containerEl) return;

    if (!activeDrawer) {
      if (lastActiveDrawer !== null) {
        containerEl.innerHTML = "";
        lastActiveDrawer = null;
      }
      return;
    }

    if (activeDrawer === lastActiveDrawer) {
      updateActiveDrawerValues(activeDrawer, state, config, containerEl);
      return;
    }
    lastActiveDrawer = activeDrawer;

    switch (activeDrawer) {
      case "achievements": {
        const items = ACHIEVEMENTS.map((item) => {
          const unlocked = Boolean(state.achievements?.[item.id]);
          const hidden = !unlocked && (
            (["laziness", "silicon_valley"].includes(item.id) && !isDevicesUnlocked(state)) ||
            (item.id === "unlimited_power" && !state.unlocks?.capacitor) ||
            (item.id === "reset_mechanics" && (state.computerLevel ?? 1) < 3)
          );
          const [name, requirement, flavor] = isPtBr() ? item.pt : [item.name, item.requirement, item.flavor];
          return `<div class="tes-achievement ${unlocked ? "is-unlocked" : "is-locked"}"><span class="tes-achievement-icon">${hidden ? "?" : item.icon}</span><div><strong>${hidden ? "???" : name}</strong><p>${hidden ? "???" : requirement}</p>${!hidden && flavor ? `<em>${flavor}</em>` : ""}</div><span class="tes-achievement-state">${unlocked ? (isPtBr() ? "Desbloqueada" : "Unlocked") : (isPtBr() ? "Bloqueada" : "Locked")}</span></div>`;
        }).join("") + Array.from({ length: 12 }, () => `<div class="tes-achievement is-locked" aria-label="${isPtBr() ? "Conquista bloqueada" : "Locked achievement"}"><span class="tes-achievement-icon" aria-hidden="true">?</span><div><strong>???</strong><p>???</p></div><span class="tes-achievement-state">${isPtBr() ? "Bloqueada" : "Locked"}</span></div>`).join("");
        containerEl.innerHTML = `<div class="tes-modal-overlay" data-action="close-drawer"><div class="tes-modal tes-achievements-panel"><div class="tes-modal-header"><h3 class="tes-modal-title">${isPtBr() ? "Conquistas" : "Achievements"}</h3><button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close")}">${translateCopy("&times;")}</button></div><div class="tes-achievements-list">${items}</div></div></div>`;
        break;
      }
      // 1. Transistor Allocation Drawer (Section 7.6)
      case "transistor": {
        const tTotal = state.devices?.transistorsPurchased ?? 0;
        const nextCost = calculateBulkDeviceCost(
          "transistor",
          tTotal,
          1,
          config,
          state,
        );
        const tAImp = state.devices?.transistorAllocations?.AImp ?? 0;
        const tAUpg = state.devices?.transistorAllocations?.AUpg ?? 0;
        const tARec = state.devices?.transistorAllocations?.ARec ?? 0;
        const tARed = state.devices?.transistorAllocations?.ARed ?? 0;
        const speedAImp = calculateEffectiveStudySpeed(
          "AImp",
          state,
          config,
          engine.statResolver,
        );
        const speedAUpg = calculateEffectiveStudySpeed(
          "AUpg",
          state,
          config,
          engine.statResolver,
        );
        const speedARec = calculateEffectiveStudySpeed(
          "ARec",
          state,
          config,
          engine.statResolver,
        );
        const speedARed = calculateEffectiveStudySpeed(
          "ARed",
          state,
          config,
          engine.statResolver,
        );
        const durAImp = calculateEffectiveStudyDuration(
          "AImp",
          state,
          config,
          engine.statResolver,
        );
        const durAUpg = calculateEffectiveStudyDuration(
          "AUpg",
          state,
          config,
          engine.statResolver,
        );
        const durARec = calculateEffectiveStudyDuration(
          "ARec",
          state,
          config,
          engine.statResolver,
        );
        const durARed = calculateEffectiveStudyDuration(
          "ARed",
          state,
          config,
          engine.statResolver,
        );

        const tMoveMode = state.ui?.transistorMoveMode === "max" ? "max" : Number(state.ui?.transistorMoveMode) === 10 ? 10 : 1;
        const tMoveLabel = tMoveMode === "max" ? translateCopy("Max") : `+${tMoveMode}`;
        const tBonusPct = ((config.devices?.transistor?.speedBonusPerUnit ?? 0.069) * 100).toFixed(1);

        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <aside class="tes-drawer">
              <div class="tes-modal-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <img src="${tesIconPath("transistor-board")}" alt="" style="width: 24px; height: 24px;" />
                  <h3 class="tes-modal-title">${translateCopy("Transistor Fleet Management")}</h3>
                </div>
                <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close drawer")}">${translateCopy("&times;")}</button>
              </div>

              <div>
                <p class="muted" style="margin-bottom: 12px;">
                  ${translateCopy("Each allocated Transistor provides")} <strong>${translateCopy`+${tBonusPct}% Study Speed`}</strong> ${translateCopy("to its target algorithm.\n                  Purchasing increments a shared global geometric price.")}
                </p>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
                  <div>
                    <span class="eyebrow">${translateCopy("TOTAL PURCHASED")}</span>
                    <div data-field="drawer-t-total" style="font-size: 18px; font-weight: 700; color: var(--tes-cyan);">${translateCopy`${formatInteger(tTotal)} Transistors`}</div>
                  </div>
                  <div>
                    <span class="eyebrow">${translateCopy("NEXT COST")}</span>
                    <div data-field="drawer-t-cost" style="font-size: 15px; font-weight: 700; color: var(--tes-text);">${formatEnergy(nextCost)}</div>
                  </div>
                </div>

                <!-- Purchase Buttons -->
                <div style="display: flex; gap: 6px; margin-bottom: 18px;">
                  <button class="btn-primary" data-field="drawer-buy-t-1" data-action="buy-element" data-element-id="transistor" data-count="1">${translateCopy("+1 Transistor")}</button>
                  <button class="btn-secondary" data-field="drawer-buy-t-10" data-action="buy-element" data-element-id="transistor" data-count="10">+10</button>
                  <button class="btn-secondary" data-field="drawer-buy-t-100" data-action="buy-element" data-element-id="transistor" data-count="100">+100</button>
                  <button class="btn-secondary" data-field="drawer-buy-t-1000" data-action="buy-element" data-element-id="transistor" data-count="1000">+1000</button>
                </div>

                <div class="tes-section-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                  <span class="tes-section-title">${translateCopy("ALLOCATION DISTRIBUTION")}</span>
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <div class="tes-move-mode-toggle" role="group" aria-label="${translateCopy("Bulk move amount")}">
                      <span class="muted" style="font-size: 11px;">${translateCopy("Move:")}</span>
                      <button type="button" class="${tMoveMode === 1 ? "btn-primary" : "btn-secondary"} sci-btn-xs" data-action="set-transistor-move-mode" data-mode="1">1</button>
                      <button type="button" class="${tMoveMode === 10 ? "btn-primary" : "btn-secondary"} sci-btn-xs" data-action="set-transistor-move-mode" data-mode="10">10</button>
                      <button type="button" class="${tMoveMode === "max" ? "btn-primary" : "btn-secondary"} sci-btn-xs" data-action="set-transistor-move-mode" data-mode="max">${translateCopy("Max")}</button>
                    </div>
                    <button class="btn-secondary" style="font-size: 11px; padding: 4px 10px;" data-action="rebalance-transistors" data-field="drawer-rebalance-btn">${translateCopy("Distribute Evenly")}</button>
                  </div>
                </div>

                <table class="tes-table">
                  <thead>
                    <tr>
                      <th>${translateCopy("Algorithm")}</th>
                      <th>${translateCopy("Allocated")}</th>
                      <th>${translateCopy("Duration")}</th>
                      <th>${translateCopy("Speed")}</th>
                      <th>${translateCopy("Reassign")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <strong>${translateCopy("A.Improvement")}</strong>
                        <span class="tes-transistor-study-meta tabular" data-field="drawer-meta-aimp">${formatStudyMetaForTransistorDrawer("AImp", durAImp, state, config)}</span>
                      </td>
                      <td data-field="drawer-t-aimp" style="color: var(--tes-cyan); font-weight: 600;">${formatInteger(tAImp)}</td>
                      <td data-field="drawer-dur-aimp">${formatStudyDuration(durAImp)}</td>
                      <td data-field="drawer-speed-aimp">${speedAImp.toFixed(2)}x</td>
                      <td>
                        <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                          <button data-field="drawer-reassign-aupg-aimp" class="btn-secondary" data-action="reassign-transistor" data-from="AUpg" data-to="AImp" data-count="${tMoveMode}" ${tAUpg <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from AUpg`}</button>
                          ${state.unlocks?.ARec ? `<button data-field="drawer-reassign-arec-aimp" class="btn-secondary" data-action="reassign-transistor" data-from="ARec" data-to="AImp" data-count="${tMoveMode}" ${tARec <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from ARec`}</button>` : ""}
                          ${state.unlocks?.ARed ? `<button data-field="drawer-reassign-ared-aimp" class="btn-secondary" data-action="reassign-transistor" data-from="ARed" data-to="AImp" data-count="${tMoveMode}" ${tARed <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from ARed`}</button>` : ""}
                        </div>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <strong>${translateCopy("A.Upgrade")}</strong>
                        <span class="tes-transistor-study-meta tabular" data-field="drawer-meta-aupg">${formatStudyMetaForTransistorDrawer("AUpg", durAUpg, state, config)}</span>
                      </td>
                      <td data-field="drawer-t-aupg" style="color: var(--tes-cyan); font-weight: 600;">${formatInteger(tAUpg)}</td>
                      <td data-field="drawer-dur-aupg">${formatStudyDuration(durAUpg)}</td>
                      <td data-field="drawer-speed-aupg">${speedAUpg.toFixed(2)}x</td>
                      <td>
                        <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                          <button data-field="drawer-reassign-aimp-aupg" class="btn-secondary" data-action="reassign-transistor" data-from="AImp" data-to="AUpg" data-count="${tMoveMode}" ${tAImp <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from AImp`}</button>
                          ${state.unlocks?.ARec ? `<button data-field="drawer-reassign-arec-aupg" class="btn-secondary" data-action="reassign-transistor" data-from="ARec" data-to="AUpg" data-count="${tMoveMode}" ${tARec <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from ARec`}</button>` : ""}
                          ${state.unlocks?.ARed ? `<button data-field="drawer-reassign-ared-aupg" class="btn-secondary" data-action="reassign-transistor" data-from="ARed" data-to="AUpg" data-count="${tMoveMode}" ${tARed <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from ARed`}</button>` : ""}
                        </div>
                      </td>
                    </tr>
                    ${
                      state.unlocks?.ARec
                        ? `
                    <tr data-field="drawer-row-arec">
                      <td>
                        <strong>${translateCopy("A.Recalculation")}</strong>
                        <span class="tes-transistor-study-meta tabular" data-field="drawer-meta-arec">${formatStudyMetaForTransistorDrawer("ARec", durARec, state, config)}</span>
                      </td>
                      <td data-field="drawer-t-arec" style="color: var(--tes-cyan); font-weight: 600;">${formatInteger(tARec)}</td>
                      <td data-field="drawer-dur-arec">${formatStudyDuration(durARec)}</td>
                      <td data-field="drawer-speed-arec">${speedARec.toFixed(2)}x</td>
                      <td>
                        <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                          <button data-field="drawer-reassign-aimp-arec" class="btn-secondary" data-action="reassign-transistor" data-from="AImp" data-to="ARec" data-count="${tMoveMode}" ${tAImp <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from AImp`}</button>
                          <button data-field="drawer-reassign-aupg-arec" class="btn-secondary" data-action="reassign-transistor" data-from="AUpg" data-to="ARec" data-count="${tMoveMode}" ${tAUpg <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from AUpg`}</button>
                          ${state.unlocks?.ARed ? `<button data-field="drawer-reassign-ared-arec" class="btn-secondary" data-action="reassign-transistor" data-from="ARed" data-to="ARec" data-count="${tMoveMode}" ${tARed <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from ARed`}</button>` : ""}
                        </div>
                      </td>
                    </tr>
                    `
                        : ""
                    }
                    ${
                      state.unlocks?.ARed
                        ? `
                    <tr data-field="drawer-row-ared">
                      <td>
                        <strong>${translateCopy("A.Redesign")}</strong>
                        <span class="tes-transistor-study-meta tabular" data-field="drawer-meta-ared">${formatStudyMetaForTransistorDrawer("ARed", durARed, state, config)}</span>
                      </td>
                      <td data-field="drawer-t-ared" style="color: var(--tes-cyan); font-weight: 600;">${formatInteger(tARed)}</td>
                      <td data-field="drawer-dur-ared">${formatStudyDuration(durARed)}</td>
                      <td data-field="drawer-speed-ared">${speedARed.toFixed(2)}x</td>
                      <td>
                        <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                          <button data-field="drawer-reassign-aimp-ared" class="btn-secondary" data-action="reassign-transistor" data-from="AImp" data-to="ARed" data-count="${tMoveMode}" ${tAImp <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from AImp`}</button>
                          <button data-field="drawer-reassign-aupg-ared" class="btn-secondary" data-action="reassign-transistor" data-from="AUpg" data-to="ARed" data-count="${tMoveMode}" ${tAUpg <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from AUpg`}</button>
                          <button data-field="drawer-reassign-arec-ared" class="btn-secondary" data-action="reassign-transistor" data-from="ARec" data-to="ARed" data-count="${tMoveMode}" ${tARec <= 0 ? "disabled" : ""}>${translateCopy`${tMoveLabel} from ARec`}</button>
                        </div>
                      </td>
                    </tr>
                    `
                        : ""
                    }
                  </tbody>
                </table>
                <div style="margin-top: 14px;">
                  <button type="button" class="btn-secondary" data-action="open-drawer" data-drawer="microprocessor" data-field="drawer-view-micro-btn" style="${(state.devices?.microprocessor?.owned ?? 0) >= 1 ? "" : "display: none;"}">${translateCopy("View Microprocessor")}</button>
                </div>
              </div>
            </aside>
          </div>
        `;
        break;
      }

      // 2. Microprocessor Analysis Drawer
      case "microprocessor": {
        const mOwned = state.devices?.microprocessor?.owned ?? 0;
        const evalResult = engine.evaluateElement("microprocessor", 1);
        const nextCost = evalResult.cost ?? calculateBulkDeviceCost(
          "microprocessor",
          mOwned,
          1,
          config,
          state,
        );
        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <aside class="tes-drawer">
              <div class="tes-modal-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <img src="${tesIconPath("microprocessor")}" alt="" style="width: 24px; height: 24px;" />
                  <h3 class="tes-modal-title">${translateCopy("Microprocessor Analysis")}</h3>
                </div>
                <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close drawer")}">${translateCopy("&times;")}</button>
              </div>

              <div>
                <p class="muted" style="margin-bottom: 14px;">
                  ${t("micro.description", null, "Each Study receives a speed boost based on its own allocated Transistors.")}
                </p>

                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                  <div>
                    <span class="eyebrow">${translateCopy("INSTALLATION")}</span>
                    <div data-field="drawer-micro-owned" style="font-size: 16px; font-weight: 700; color: var(--tes-cyan);">${mOwned >= 1 ? translateCopy("1 (Installed)") : translateCopy("Not Installed")}</div>
                  </div>
                  <div>
                    <span class="eyebrow">${translateCopy("UNIT COST")}</span>
                    <div data-field="drawer-micro-cost" style="font-size: 15px; font-weight: 700; color: var(--tes-text);">${formatEnergy(nextCost)}</div>
                  </div>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("EFFECT BY STUDY")}</span>
                  <div class="tes-section-line"></div>
                </div>

                <div class="tes-stored-energy-card" style="max-width: 100%; padding: 12px 14px; margin-bottom: 16px;">
                  <div data-field="drawer-micro-bonuses">${renderMicroprocessorBonuses(state, config)}</div>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("INSTALLATION STATUS")}</span>
                  <div class="tes-section-line"></div>
                </div>

                <div data-field="drawer-micro-install-container">
                  ${mOwned >= 1
                    ? `<button type="button" class="btn-secondary" data-action="open-drawer" data-drawer="transistor" data-field="drawer-micro-manage-transistors">${translateCopy("Manage Transistors")}</button>`
                    : `
                      <button class="btn-primary" data-field="drawer-micro-install-btn" data-action="buy-element" data-element-id="microprocessor" data-count="1" ${!evalResult.canClick ? "disabled" : ""}>
                        ${translateCopy`Install Microprocessor (${formatEnergy(nextCost)})`}
                      </button>
                      ${!evalResult.canClick && evalResult.reasons.length > 0 ? `
                        <div data-field="drawer-micro-reasons" class="tes-warning-banner" style="margin-top: 8px; font-size: 13px; color: var(--tes-amber); display: flex; align-items: center; gap: 6px;">
                          <span aria-hidden="true">⚠️</span>
                          <span>${evalResult.reasons.map(translateMessage).join(". ")}</span>
                        </div>
                      ` : `<div data-field="drawer-micro-reasons" style="display:none;"></div>`}
                    `
                  }
                </div>
              </div>
            </aside>
          </div>
        `;
        break;
      }

      // 3. Overclock Modal (Gradual Reservation & Consumption)
      case "overclock": {
        const oc = state.devices?.overclocker;
        const mTarget = oc?.active && oc?.target ? oc.target : (state.devices?.microprocessor?.target ?? "AImp");
        const prev = calculateOverclockPreview(mTarget, state, config);
        const dur = oc?.active ? (oc.duration ?? 0) : prev.duration;
        const bonus = oc?.active ? (oc.frozenOverclockBonus ?? 1) : prev.bonusMult;
        const pct = dur > 0 && oc?.active ? Math.min(100, ((oc.activeSeconds ?? 0) / dur) * 100) : 0;

        const secondary = hasSciencePerk(state, "s12") && !oc?.active ? state.devices.microprocessor.secondaryTarget : null;
        const secondaryPreview = secondary && secondary !== mTarget ? calculateOverclockPreview(secondary, state, config) : null;
        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <div class="tes-modal">
              <div class="tes-modal-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <img src="${tesIconPath("overclocker")}" alt="" style="width: 24px; height: 24px;" />
                  <h3 class="tes-modal-title" style="color: var(--tes-danger);">${oc?.active ? translateCopy("Overclocker Active") : translateCopy("Activate Overclocker")}</h3>
                </div>
                <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close modal")}">${translateCopy("&times;")}</button>
              </div>
              <div>
                ${oc?.active ? "" : `<label>${t("micro.overclockTarget", null, "Preferred Overclock Study")}
                  <select class="sci-input" data-action="set-overclock-target">
                    ${["AImp", "AUpg", "ARec", "ARed"].filter((target) => target === "AImp" || state.unlocks[target]).map((target) =>
                      `<option value="${target}"${mTarget === target ? " selected" : ""}>${target}</option>`
                    ).join("")}
                  </select>
                </label>`}
                <p style="margin-bottom: 14px;">
                  ${oc?.active
                    ? `${translateCopy("Target")} <strong>${mTarget}</strong> ${translateCopy("is locked while reserved Transistors are gradually consumed over the boost duration.")}`
                    : `${translateCopy("Reserves all")} <strong>${translateCopy`${formatInteger(prev.T0)} Transistors`}</strong> on <strong>${mTarget}</strong> ${translateCopy("and gradually consumes them as the boost progresses. Cannot be canceled.")}`}
                </p>
                <div style="background: rgba(255,105,139,0.1); border: 1px solid rgba(255,105,139,0.3); border-radius: 8px; padding: 12px; margin-bottom: 16px;">
                  <div>${translateCopy("Target Algorithm:")} <strong data-field="modal-overclock-target">${mTarget}</strong></div>
                  <div>${translateCopy("Initial Reserved (T0):")} <strong data-field="modal-overclock-burn" style="color: var(--tes-danger);">${formatInteger(oc?.active ? oc.initialTransistors : prev.T0)} T</strong></div>
                  <div>${translateCopy("Consumed / Reserved:")} <strong data-field="modal-overclock-consumed" class="tabular">${oc?.active ? translateCopy`${oc.consumedTransistors} / ${oc.initialTransistors} (${oc.reservedTransistors} reserved)` : `0 / ${prev.T0}`}</strong></div>
                  <div>${translateCopy("Duration:")} <strong data-field="modal-overclock-dur" class="tabular">${(oc?.active ? oc.remainingDuration : dur).toFixed(2)}s / ${dur.toFixed(2)}s</strong></div>
                  <div>${translateCopy("Overclock Bonus:")} <strong data-field="modal-overclock-bonus" style="color: var(--tes-teal);">${bonus.toFixed(2)}x</strong>${prev.hasOverdrive ? " (Overdrive)" : ""}</div>
                  <div class="sci-cycle-bar" style="margin-top:8px;"><div class="sci-cycle-bar-fill" data-field="modal-overclock-progress" style="width:${pct.toFixed(1)}%; background: var(--tes-danger);"></div></div>
                </div>
                <div style="display: flex; justify-content: flex-end; gap: 8px;">
                  <button class="btn-secondary" data-action="close-drawer">${translateCopy("Close")}</button>
                  ${secondaryPreview?.eligible ? `<button class="btn-secondary" data-action="activate-overclock" data-target="${secondary}">${translateCopy("Activate Overclocker")} · ${secondary}</button>` : ""}
                  ${oc?.active ? "" : `<button class="btn-danger" data-action="activate-overclock" data-target="${mTarget}" ${prev.eligible ? "" : "disabled"}>${translateCopy("Reserve & Overclock")}</button>`}
                </div>
              </div>
            </div>
          </div>
        `;
        break;
      }

      // 5. Developer Tools Drawer (Password-Gated + Live Device Config Editor)
      case "dev": {
        if (!engine.devUnlocked) {
          containerEl.innerHTML = `
            <div class="tes-modal-overlay" data-action="close-drawer">
              <aside class="tes-drawer" style="width: min(460px, 95vw);">
                <div class="tes-modal-header">
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <img src="${tesIconPath("icon-settings")}" alt="" style="width: 24px; height: 24px;" />
                    <h3 class="tes-modal-title">Developer Mode Locked</h3>
                  </div>
                  <button class="btn-icon-only" data-action="close-drawer" aria-label="Close drawer">&times;</button>
                </div>
                <div style="display: flex; flex-direction: column; gap: 12px;">
                  <p class="muted" style="margin: 0; font-size: 13px;">Enter the developer password to unlock Dev Mode controls and the live device config editor.</p>
                  <input id="dev-password-input" type="password" placeholder="Enter password" autocomplete="off" style="padding: 10px 12px; border-radius: 6px; border: 1px solid var(--tes-border); background: var(--tes-bg-deep); color: var(--tes-text); font-size: 14px;" />
                  <div id="dev-password-error" style="display: none; color: var(--tes-danger); font-size: 12px;"></div>
                  <div style="display: flex; gap: 8px; justify-content: flex-end;">
                    <button class="btn-secondary" data-action="close-drawer">Cancel</button>
                    <button class="btn-primary" data-action="unlock-dev-mode">Unlock</button>
                  </div>
                </div>
              </aside>
            </div>
          `;
          setTimeout(() => containerEl.querySelector("#dev-password-input")?.focus?.(), 20);
          break;
        }

        const devCfgGroups = [
          {
            title: "Backpropagator",
            open: true,
            fields: [
              ["devices.backpropagator.revealARedThreshold", "Reveal A.Red"],
              ["devices.backpropagator.initialARedCost", "Initial Cost (A.Red)"],
              ["devices.backpropagator.aRedCostMultiplier", "A.Red Cost Mult"],
              ["devices.backpropagator.capBase", "Cap Base (cap^N)"],
              ["devices.backpropagator.redesignOffset", "ARed Offset"],
              ["devices.backpropagator.resonanceBase", "Resonance Base (q)"],
              ["devices.backpropagator.softcapStart", "Softcap Start"],
              ["devices.backpropagator.softcapScale", "Softcap Scale"],
              ["devices.backpropagator.hardcapStart", "Hardcap Start"],
              ["devices.backpropagator.maxLevel", "Max Level (0=inf)"],
            ],
          },
          {
            title: "RAM & Learning",
            fields: [
              ["devices.ram.initialCost", "RAM Init Cost"],
              ["devices.ram.costMultiplier", "RAM Cost Mult"],
              ["devices.ram.bonusPerUnit", "RAM Bonus/Unit"],
              ["devices.ram.defaultBonusCap", "RAM Default Cap"],
              ["devices.ram.s7BonusCap", "RAM s7 Cap"],
              ["dataXP.machineLearning.latePressureFactor", "ML Late Factor"],
            ],
          },
          {
            title: "Transistor & Microprocessor",
            fields: [
              ["devices.transistor.initialCost", "T Init Cost"],
              ["devices.transistor.costMultiplier", "T Cost Mult"],
              ["devices.transistor.speedBonusPerUnit", "T Speed/Unit"],
              ["devices.transistor.latePressureStart", "T Late Start"],
              ["devices.transistor.latePressureKappa", "T Late Kappa"],
              ["devices.microprocessor.initialCost", "Micro Init Cost"],
              ["devices.microprocessor.multiplierBase", "Micro Base"],
              ["devices.overclocker.initialCost", "OC Init Cost"],
              ["devices.overclocker.durationBase", "OC Duration Base"],
              ["devices.overclocker.bonusDivisor", "OC Bonus Divisor"],
            ],
          },
          {
            title: "CRC, Capacitor, Processor & Chips",
            fields: [
              ["devices.chip.initialCost", "Chip Init Cost"],
              ["devices.chip.costMultiplier", "Chip Cost Mult"],
              ["devices.crcGadget.initialCost", "CRC Gadget Cost"],
              ["devices.crcGadget.productionMultiplier", "CRC Gadget Mult"],
              ["devices.capacitor.initialCost", "Cap Init Cost"],
              ["devices.capacitor.costMultiplier", "Cap Cost Mult"],
              ["devices.capacitor.bonusPerUnit", "Cap Bonus/Unit"],
              ["devices.processor.initialCost", "Proc Init Cost"],
              ["devices.processor.costMultiplier", "Proc Cost Mult"],
              ["devices.processor.bonusPerUnit", "Proc Bonus/Unit"],
              ["devices.statisticsDisplay.initialCost", "Stats Disp Cost"],
            ],
          },
          {
            title: "Science Playtest Knobs",
            fields: [
              ["science.perks.s8NeuralBasePer10Transistors", "s8 Coeff / 10 T"],
              ["science.powerCells.decayRate", "Decay Rate (λ)"],
              ["science.powerCells.maxCells", "Max Power Cells"],
            ],
          },
        ];

        const cfgGroupsHtml = devCfgGroups.map((g) => `
          <details class="tes-dev-cfg-group" ${g.open ? "open" : ""}>
            <summary>${g.title}</summary>
            <div class="tes-dev-cfg-fields">
              ${g.fields.map(([p, label]) => {
                const val = engine.getDevConfigValue ? engine.getDevConfigValue(p, "") : "";
                return `
                  <label class="tes-dev-cfg-field">
                    <span>${label}</span>
                    <input type="number" step="any" data-dev-cfg-path="${p}" value="${val}" />
                  </label>
                `;
              }).join("")}
            </div>
          </details>
        `).join("");

        const overrideCount = Object.keys(engine.devConfigOverrides ?? {}).length;

        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <aside class="tes-drawer" style="width: min(620px, 95vw);">
              <div class="tes-modal-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <img src="${tesIconPath("icon-settings")}" alt="" style="width: 24px; height: 24px;" />
                  <h3 class="tes-modal-title">Developer Mode & Cheats</h3>
                </div>
                <div style="display: flex; gap: 6px; align-items: center;">
                  <button class="btn-secondary sci-btn-xs" data-action="lock-dev-mode">Lock</button>
                  <button class="btn-icon-only" data-action="close-drawer" aria-label="Close drawer">&times;</button>
                </div>
              </div>

              <div>
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
                  <span>Dev Mode (Force Active):</span>
                  <button class="btn-secondary ${state.devMode ? "btn-utility--active" : ""}" data-action="toggle-dev-mode">
                    ${state.devMode ? "DEV MODE: ON" : "DEV MODE: OFF"}
                  </button>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">DEVICE & BALANCE CONFIG (LIVE)</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-dev-cfg-grid" style="margin-bottom: 8px;">
                  ${cfgGroupsHtml}
                </div>
                <div style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 14px;">
                  <button class="btn-primary sci-btn-xs" data-action="apply-dev-config">Apply Config</button>
                  <button class="btn-secondary sci-btn-xs" data-action="reset-dev-config">Reset Defaults</button>
                  <button class="btn-secondary sci-btn-xs" data-action="copy-dev-config-json">Copy JSON</button>
                  <span id="dev-cfg-status" style="font-size: 11px; color: var(--tes-text-secondary);">${overrideCount > 0 ? `${overrideCount} override(s) active` : "Using default config"}</span>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">ENERGY INJECTION</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-cheats-grid" style="margin-bottom: 14px;">
                  <button class="btn-secondary" data-action="add-energy" data-amount="1e-9">+1 nJ</button>
                  <button class="btn-secondary" data-action="add-energy" data-amount="1e-6">+1 µJ</button>
                  <button class="btn-secondary" data-action="add-energy" data-amount="1e-3">+1 mJ</button>
                  <button class="btn-secondary" data-action="add-energy" data-amount="1">+1 J</button>
                  <button class="btn-danger" data-action="zero-energy">Zero J</button>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">ALGORITHMS & LEVEL</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-cheats-grid" style="margin-bottom: 14px;">
                  <button class="btn-secondary" data-action="add-afeature" data-target="AImp" data-count="12">+12 AImp</button>
                  <button class="btn-secondary" data-action="add-afeature" data-target="AUpg" data-count="12">+12 AUpg</button>
                  <button class="btn-secondary" data-action="add-afeature" data-target="ARec" data-count="12">+12 ARec</button>
                  <button class="btn-secondary" data-action="add-afeature" data-target="ARed" data-count="1000">+1000 ARed</button>
                  <button class="btn-secondary" data-action="add-comp-level">+1 Level</button>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">SIMULATION SPEED</span>
                  <div class="tes-section-line"></div>
                </div>
                <div style="display: flex; gap: 8px; margin-bottom: 14px;">
                  <button class="btn-secondary" data-action="set-speed" data-speed="1">1x</button>
                  <button class="btn-secondary" data-action="set-speed" data-speed="5">5x</button>
                  <button class="btn-secondary" data-action="set-speed" data-speed="20">20x</button>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">STATE MILESTONES</span>
                  <div class="tes-section-line"></div>
                </div>
                <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px;">
                  <button class="btn-primary" data-action="move-to-synthesis">Move to Synthesis</button>
                  <button class="btn-primary" data-action="quicksave">Quicksave</button>
                  <button class="btn-secondary" data-action="restore-quicksave" ${engine.hasQuicksave && !engine.hasQuicksave() ? "disabled" : ""}>Restore Quicksave</button>
                  <button class="btn-danger" data-action="reset-all">Reset All</button>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">NARRATIVE MILESTONE PREVIEWS</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-cheats-grid" style="margin-bottom: 18px;">
                  <button class="btn-secondary" data-action="preview-narrative" data-milestone="intro">Preview Intro</button>
                  <button class="btn-secondary" data-action="preview-narrative" data-milestone="ml2-automation">Preview ML2 Trans</button>
                  <button class="btn-secondary" data-action="preview-narrative" data-milestone="so1">Preview SO1</button>
                  <button class="btn-secondary" data-action="preview-narrative" data-milestone="so2">Preview SO2</button>
                  <button class="btn-secondary" data-action="preview-narrative" data-milestone="energy100e9">Preview 100e9 J</button>
                  <button class="btn-secondary" data-action="preview-narrative" data-milestone="first-synthesis">Preview 1st Synth</button>
                  <button class="btn-secondary" data-action="preview-narrative" data-milestone="quantum-reveal">Preview Quantum</button>
                  <button class="btn-secondary" data-action="preview-telemetry-modal">Preview Telemetry</button>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title" data-field="dev-audit-count">AUDIT LOG (${state.auditLogs?.length ?? 0})</span>
                  <div class="tes-section-line"></div>
                </div>
                <div style="display: flex; gap: 8px; margin-bottom: 10px;">
                  <button class="btn-secondary" data-action="export-csv">Export CSV</button>
                  <button class="btn-secondary" data-action="export-json">Export JSON</button>
                  <button class="btn-secondary" data-action="clear-audit">Clear</button>
                </div>

                <div style="max-height: 180px; overflow-y: auto; border: 1px solid var(--tes-border); border-radius: 6px;">
                  <table class="tes-table" style="font-size: 11px;">
                    <thead>
                      <tr><th>Time</th><th>Item</th><th>Qty</th><th>Cost</th><th>Status</th></tr>
                    </thead>
                    <tbody data-field="dev-audit-tbody" data-log-count="${state.auditLogs?.length ?? 0}">
                      ${
                        (state.auditLogs ?? [])
                          .slice(-10)
                          .reverse()
                          .map(
                            (l) => `
                        <tr>
                          <td>${l.timestamp?.split("T")[1]?.split(".")[0] ?? ""}</td>
                          <td><strong>${l.itemName}</strong></td>
                          <td>${l.purchasedQuantity}</td>
                          <td>${l.nominalCostFormatted}</td>
                          <td><span class="badge-status ${l.ruleStatus === "RULE_ELIGIBLE" ? "badge-status--active" : "badge-status--standby"}">${l.ruleStatus}</span></td>
                        </tr>
                      `,
                          )
                          .join("") ||
                        '<tr><td colspan="5" style="text-align:center;">No logs recorded</td></tr>'
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            </aside>
          </div>
        `;
        break;
      }

      // 6. Settings Modal
      case "settings": {
        const curNotation = state.settings?.notation || "engineering_num";
        const curLang = state.settings?.language || getLanguage() || "en";
        const curAutoTut = state.settings?.autoOpenTutorials !== false;
        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <div class="tes-modal" style="max-width: 520px; width: 100%;">
              <div class="tes-modal-header">
                <h3 class="tes-modal-title">${isPtBr() ? "Configurações do Sistema" : "System Settings"}</h3>
                <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close modal")}">${translateCopy("&times;")}</button>
              </div>
              <div style="display: flex; flex-direction: column; gap: 16px;">
                <p class="muted" style="margin: 0; font-size: 13px;">${isPtBr() ? "Configure idioma, aparência, notação numérica e armazenamento de dados." : "Configure simulation language, visual formatting, notation, and data storage."}</p>

                <!-- Language Setting -->
                <div style="display: flex; flex-direction: column; gap: 6px;">
                  <label for="setting-language" style="font-size: 13px; font-weight: 600; color: var(--tes-text); text-transform: uppercase; letter-spacing: 0.5px;">${t("settings.language", null, "Language")}</label>
                  <select id="setting-language" data-action="set-language" class="tes-input" style="padding: 8px 10px; border-radius: 6px; border: 1px solid var(--tes-border); background: rgba(255,255,255,0.04); color: var(--tes-text); font-size: 13.5px; cursor: pointer;">
                    ${SUPPORTED_LANGUAGES.map((l) => `<option value="${l.code}"${curLang === l.code ? " selected" : ""} style="background: #0b1220; color: #e2e8f0;">${l.label}</option>`).join("")}
                  </select>
                  <span style="font-size: 11.5px; color: var(--tes-text-dim);">${t("settings.languageDesc", null, "Choose your display language. Applied immediately.")}</span>
                  <label class="tes-mech-tutorial-checkbox" style="margin-top: 4px;">
                    <input type="checkbox" id="setting-auto-open-tutorials" data-action="toggle-auto-open-tutorials"${curAutoTut ? " checked" : ""} />
                    <span>${t("settings.autoOpenTutorials", null, "Automatically open new tutorials")}</span>
                  </label>
                </div>

                <div class="tes-rail-divider"></div>

                <!-- Visual Theme Setting -->
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <span style="font-size: 13px; font-weight: 600; color: var(--tes-text); text-transform: uppercase; letter-spacing: 0.5px;">${t("settings.theme", null, "Theme")}</span>
                  <div class="tes-theme-grid" role="radiogroup" aria-label="${translateCopy("Visual Theme")}">
                    ${[
                      { id: "default", name: translateCopy("Cosmic Blue"), desc: translateCopy("Default deep space palette"), swatches: ["#050b15", "#8764ff", "#36d5fa"] },
                      { id: "obsidian", name: translateCopy("Obsidian Purple"), desc: translateCopy("Pure black & violet glow"), swatches: ["#050308", "#9333ea", "#e879f9"] },
                      { id: "matrix", name: "Matrix", desc: translateCopy("Phosphor green terminal"), swatches: ["#020502", "#00c853", "#00ff41"] },
                    ].map((t) => {
                      const curTheme = state.settings?.theme || "default";
                      const active = curTheme === t.id;
                      return `
                        <label class="tes-theme-option${active ? " tes-theme-option--active" : ""}">
                          <input type="radio" name="tes-theme" value="${t.id}" data-action="set-theme" data-theme="${t.id}" ${active ? "checked" : ""} />
                          <div class="tes-theme-option-body">
                            <div class="tes-theme-option-top">
                              <span class="tes-theme-name">${t.name}</span>
                              <span class="tes-theme-swatches" aria-hidden="true">${t.swatches.map((c) => `<span class="tes-theme-swatch" style="background:${c};"></span>`).join("")}</span>
                            </div>
                            <span class="tes-theme-desc">${t.desc}</span>
                          </div>
                        </label>
                      `;
                    }).join("")}
                  </div>
                </div>

                <div class="tes-rail-divider"></div>

                <!-- Number Notation Setting -->
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <span style="font-size: 13px; font-weight: 600; color: var(--tes-text); text-transform: uppercase; letter-spacing: 0.5px;">${t("settings.notation", null, "Engineering Notation")}</span>
                  <div style="display: flex; flex-direction: column; gap: 8px;" role="radiogroup" aria-label="${translateCopy("Engineering Notation")}">
                    
                    <label class="tes-setting-option${curNotation === 'engineering' ? ' tes-setting-option--active' : ''}" style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 6px; cursor: pointer; transition: all 0.15s ease;">
                      <div style="display: flex; align-items: center; gap: 10px;">
                        <input type="radio" name="tes-notation" value="engineering" data-action="set-notation" ${curNotation === 'engineering' ? 'checked' : ''} style="cursor: pointer; accent-color: var(--tes-cyan);" />
                        <span style="font-size: 14px; font-weight: 600; color: ${curNotation === 'engineering' ? 'var(--tes-cyan)' : 'var(--tes-text)'};">${translateCopy("Engineering (m, u, n, p, K, M, G, T)")}</span>
                      </div>
                      <div style="font-size: 11px; color: var(--tes-text-dim); padding-left: 24px;">${translateCopy("Example: 30.00 pJ · 4.00 nJ · 1.50 J · 2.50 KJ · 10.00 MJ")}</div>
                    </label>

                    <label class="tes-setting-option${curNotation === 'engineering_num' ? ' tes-setting-option--active' : ''}" style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 6px; cursor: pointer; transition: all 0.15s ease;">
                      <div style="display: flex; align-items: center; gap: 10px;">
                        <input type="radio" name="tes-notation" value="engineering_num" data-action="set-notation" ${curNotation === 'engineering_num' ? 'checked' : ''} style="cursor: pointer; accent-color: var(--tes-cyan);" />
                        <span style="font-size: 14px; font-weight: 600; color: ${curNotation === 'engineering_num' ? 'var(--tes-cyan)' : 'var(--tes-text)'};">${translateCopy("Engineering Numeric (-3, -6, -9, ...)")}</span>
                      </div>
                      <div style="font-size: 11px; color: var(--tes-text-dim); padding-left: 24px;">${translateCopy("Example: 30.00e-12 J · 4.00e-9 J · 1.50 J · 2.50e3 J · 10.00e6 J")}</div>
                    </label>

                    <label class="tes-setting-option${curNotation === 'alpha' ? ' tes-setting-option--active' : ''}" style="display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 6px; cursor: pointer; transition: all 0.15s ease;">
                      <div style="display: flex; align-items: center; gap: 10px;">
                        <input type="radio" name="tes-notation" value="alpha" data-action="set-notation" ${curNotation === 'alpha' ? 'checked' : ''} style="cursor: pointer; accent-color: var(--tes-cyan);" />
                        <span style="font-size: 14px; font-weight: 600; color: ${curNotation === 'alpha' ? 'var(--tes-cyan)' : 'var(--tes-text)'};">${translateCopy("Alpha (c, b, a, A, B, C)")}</span>
                      </div>
                      <div style="font-size: 11px; color: var(--tes-text-dim); padding-left: 24px;">${translateCopy("Example: 30.00 dJ · 4.00 cJ · 1.50 J · 2.50 AJ · 10.00 BJ")}</div>
                    </label>

                  </div>
                </div>

                <div class="tes-rail-divider"></div>

                <div class="tes-hotkey-settings">
                  <label for="settings-hotkey-layout">${t("hotkeys.layout", null, "Keyboard layout")}</label>
                  <select id="settings-hotkey-layout" class="sci-input" data-action="set-hotkey-layout">
                    ${Object.entries({ classic: "Classic", sequential: "Sequential (QWERASDF)", custom: "Custom" }).map(([id, label]) =>
                      `<option value="${id}"${state.settings.hotkeys.layout === id ? " selected" : ""}>${t(`hotkeys.layout.${id}`, null, label)}</option>`
                    ).join("")}
                  </select>
                  ${state.settings.hotkeys.layout === "custom" ? `
                    <div class="tes-hotkey-remaps">
                      ${Object.entries(HOTKEY_ACTIONS).map(([action, label]) => `
                        <label>${t(`hotkeys.action.${action}`, null, label)}
                          <input class="sci-input" type="text" maxlength="1" data-action="remap-hotkey" data-hotkey-action="${action}" value="${getHotkey(state, action)}" autocomplete="off" spellcheck="false">
                        </label>
                      `).join("")}
                    </div>
                    <div id="hotkey-settings-status" class="muted" role="status"></div>
                  ` : ""}
                </div>
                <div class="tes-rail-divider"></div>

                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <label for="offline-accuracy" style="font-size: 13px; font-weight: 600;">${t("settings.offlineAccuracy", null, "Offline Simulation Accuracy")}</label>
                  <select id="offline-accuracy" class="sci-input" data-action="set-offline-accuracy" aria-describedby="offline-accuracy-description">
                    ${Object.entries(OFFLINE_ACCURACIES).map(([id, profile]) =>
                      `<option value="${id}"${normalizeOfflineAccuracy(state.settings.offlineAccuracy) === id ? " selected" : ""}>${t(`settings.offlineAccuracy.${id}`, null, profile.label)}</option>`
                    ).join("")}
                  </select>
                  <p id="offline-accuracy-description" class="muted" style="margin: 0; font-size: 11.5px;">
                    ${t("settings.offlineAccuracyDescription", null, "Higher accuracy simulates offline progression in smaller time intervals, which may increase loading time. Maximum offline progression is 7 days.")}
                  </p>
                </div>

                <div class="tes-rail-divider"></div>

                <div style="display: flex; flex-direction: column; gap: 6px;">
                  <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px;">
                    <span class="muted">${translateCopy("Autosave Rate:")}</span>
                    <div style="display: flex; gap: 4px; flex-wrap: wrap;">
                      ${[0, 5, 10, 30, 60, 120].map((sec) => {
                        const curAuto = Number(state.settings?.autosaveIntervalSeconds ?? 5);
                        const active = curAuto === sec;
                        const label = sec === 0 ? translateCopy("Off") : `${sec}s`;
                        return `<button type="button" class="${active ? "btn-primary" : "btn-secondary"} sci-btn-xs" data-action="set-autosave-interval" data-seconds="${sec}">${label}</button>`;
                      }).join("")}
                    </div>
                  </div>
                  <div class="muted tabular" data-field="settings-last-saved" style="font-size: 11px; text-align: right; opacity: 0.78;">
                    ${Number(state.lastSavedAt ?? 0) > 0 ? translateCopy`Last saved at: ${new Date(Number(state.lastSavedAt)).toLocaleTimeString()}` : translateCopy("Last saved at: Never")}
                  </div>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; font-size: 13px;">
                  <span class="muted">${translateCopy("Theme:")}</span>
                  <span style="font-weight: 600; color: var(--tes-purple-light);">${state.settings?.theme === "matrix" ? translateCopy("Matrix") : state.settings?.theme === "obsidian" ? translateCopy("Obsidian Purple") : translateCopy("Cosmic Blue")}</span>
                </div>

                <!-- Mobile-only Hotkeys Bar Toggle -->
                <div class="tes-mobile-only-setting">
                  <div class="tes-rail-divider" style="margin-bottom: 12px;"></div>
                  <label class="tes-setting-option" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 6px; cursor: pointer;">
                    <div style="display: flex; flex-direction: column; gap: 2px;">
                      <span style="font-size: 13.5px; font-weight: 600; color: var(--tes-text);">${translateCopy("Show Hotkeys Bar (Mobile)")}</span>
                      <span style="font-size: 11px; color: var(--tes-text-tertiary);">${translateCopy("Keep circular touch hotkey buttons anchored at the bottom.")}</span>
                    </div>
                    <input type="checkbox" data-action="toggle-mobile-hotkeys" ${state.settings?.showMobileHotkeys !== false ? "checked" : ""} style="width: 18px; height: 18px; cursor: pointer; accent-color: var(--tes-cyan); flex-shrink: 0;" />
                  </label>
                </div>

                <div class="tes-rail-divider"></div>

                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 13px; font-weight: 600; color: var(--tes-text); text-transform: uppercase; letter-spacing: 0.5px;">${translateCopy("Privacy &amp; Playtest Logs")}</span>
                    <span class="badge-status ${window.__TES_TELEMETRY__?.isEnabled?.() ? "badge-status--active" : "badge-status--off"}">
                      ${window.__TES_TELEMETRY__?.isEnabled?.() ? translateCopy("ENABLED") : translateCopy("DISABLED")}
                    </span>
                  </div>
                  <p class="muted" style="margin: 0; font-size: 11.5px;">${translateCopy("Optional anonymous gameplay logs (no personal data). Confirmed logs are cleared from your browser immediately after upload.")}</p>
                  <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <button class="btn-secondary" data-action="review-telemetry-details" style="font-size: 12px; padding: 6px 12px;">${translateCopy("Review Details")}</button>
                    <button class="${window.__TES_TELEMETRY__?.isEnabled?.() ? "btn-secondary" : "btn-primary"}" data-action="toggle-telemetry" style="font-size: 12px; padding: 6px 12px;">
                      ${window.__TES_TELEMETRY__?.isEnabled?.() ? translateCopy("Disable &amp; Clear ID") : translateCopy("Enable Anonymous Logs")}
                    </button>
                  </div>
                </div>

                <div class="tes-rail-divider"></div>

                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <span style="font-size: 13px; font-weight: 600; color: var(--tes-text); text-transform: uppercase; letter-spacing: 0.5px;">${translateCopy("Save Management")}</span>
                  <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    <button class="btn-secondary" data-action="export-current-save" style="font-size: 12px; padding: 6px 12px;">${translateCopy("Export Save (.json)")}</button>
                    <button class="btn-primary" data-action="trigger-import-save" style="font-size: 12px; padding: 6px 12px;">${translateCopy("Import Save (.json)")}</button>
                    <button class="btn-secondary" data-action="copy-save-code" style="font-size: 12px; padding: 6px 12px;">${translateCopy("Copy Save Code")}</button>
                    <input type="file" id="tes-import-save-input" accept=".json,application/json" style="display: none;" />
                  </div>
                  <div style="display: flex; gap: 6px; align-items: stretch;">
                    <textarea id="tes-save-code-input" rows="2" placeholder="${translateCopy("Paste TES1:... save code here to transfer across devices")}" style="flex: 1; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--tes-border); background: rgba(7, 13, 24, 0.8); color: var(--tes-text);"></textarea>
                    <button class="btn-primary" data-action="import-save-code" style="font-size: 12px; padding: 6px 12px; white-space: nowrap;">${translateCopy("Import Code")}</button>
                  </div>
                  <div id="tes-import-save-status" style="display: none; font-size: 12px;"></div>
                </div>

                <div class="tes-rail-divider"></div>

                <div style="display: flex; justify-content: space-between; align-items: center;">
                  <button class="btn-danger" data-action="reset-all" style="font-size: 12px; padding: 6px 12px;">${translateCopy("Wipe Simulation Progress")}</button>
                  <button class="btn-primary" data-action="close-drawer">${translateCopy("Done")}</button>
                </div>
              </div>
            </div>
          </div>
        `;
        break;
      }

      // 7. Statistics Modal (Revamped Instrumentation)
      case "stats": {
        const totalEnergyProducedEra = state.stats?.totalEnergyProducedEra ?? state.stats?.totalEnergyProduced ?? 0;
        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <div class="tes-modal tes-modal--wide" style="max-height: 90vh; overflow-y: auto; padding: 22px 26px;">
              <div class="tes-modal-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <img src="${tesIconPath("icon-statistics")}" alt="" style="width: 22px; height: 22px;" />
                  <h3 class="tes-modal-title">${translateCopy("Facility Instrumentation & Records")}</h3>
                </div>
                <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close modal")}">${translateCopy("&times;")}</button>
              </div>

              <!-- SECTION: CORE STATISTICS -->
              <div class="tes-stats-section" style="margin-bottom: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("CORE ENERGY ERA METRICS")}</span>
                  <div class="tes-section-line"></div>
                </div>

                <div class="tes-stat-hero">
                  <span class="eyebrow" style="color: var(--tes-cyan);">${translateCopy("TOTAL ENERGY PRODUCED — CURRENT ENERGY ERA")}</span>
                  <div style="font-size: 20px; font-weight: 700; color: #fff; margin: 4px 0 8px 0;" data-field="stat-era-energy">
                    ${formatEnergy(totalEnergyProducedEra)}
                  </div>
                  <div style="font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--tes-text-tertiary); margin-bottom: 4px;">${translateCopy("Energy in perspective")}</div>
                  <div style="font-size: 13px; font-style: italic; color: #94a3b8; line-height: 1.45;" data-field="stat-equivalence">
                    ${getEnergyEquivalenceText(totalEnergyProducedEra)}
                  </div>
                </div>

                <div class="tes-stats-grid">
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Total Playtime:")}</span>
                    <strong data-field="stat-total-playtime">${formatDuration(state.stats?.gameTime ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Time in Current Era:")}</span>
                    <strong data-field="stat-era-time">${formatDuration(state.stats?.timeInCurrentEra ?? state.stats?.gameTime ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Time Since Last Setup Optimization:")}</span>
                    <strong data-field="stat-so-time">${formatDuration(state.stats?.timeSinceLastSO ?? state.stats?.gameTime ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${state.science?.unlocked ? translateCopy("Fastest 100e9 J Run:") : (isPtBr() ? "Menor tempo até 100%" : "Fastest run to 100%")}</span>
                    <strong data-field="stat-fastest-100e9">${state.stats?.fastest100e9Time != null ? formatDuration(state.stats.fastest100e9Time) : translateCopy("Not recorded")}</strong>
                  </div>
                </div>
              </div>

              <!-- SECTION: PROGRESSION RECORDS -->
              <div class="tes-stats-section" style="margin-bottom: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("PROGRESSION RECORDS")}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-stats-grid">
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Highest Computer Level:")}</span>
                    <strong data-field="stat-comp-level" style="color: var(--tes-cyan);">${state.stats?.highestComputerLevel ?? state.computerLevel ?? 1}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Highest Stored Energy:")}</span>
                    <strong data-field="stat-energy" style="color: var(--tes-blue);">${formatEnergy(state.stats?.highestStoredEnergy ?? state.energy ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Peak Gross Production Rate:")}</span>
                    <strong style="color: var(--tes-teal);">${formatRate(state.stats?.highestGrossEnergyRate ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Total Hardware Purchases:")}</span>
                    <strong data-field="stat-purchases">${formatInteger(state.stats?.totalPurchases ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Total Machine Learnings:")}</span>
                    <strong data-field="stat-mls">${formatInteger(state.stats?.totalMachineLearnings ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Total Setup Optimizations:")}</span>
                    <strong data-field="stat-fos">${formatInteger(state.facilityOptimizations ?? 0)}</strong>
                  </div>
                </div>
              </div>

              <!-- SECTION: DATA & RAM / DECAY / TIMING TELEMETRY -->
              <div class="tes-stats-section" style="margin-bottom: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("DATA, RAM &amp; ENERGY STABILITY")}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-stats-grid">
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Base Data (no RAM):")}</span><strong class="tabular">${formatNumber(calculateDataFromAlgorithms(state, config, { includeRam: false }), 1)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("RAM Extra Data:")}</span><strong class="tabular" style="color: var(--tes-teal);">+${formatNumber(calculateRamExtraData(state, config), 1)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("RAM Units (Bonus):")}</span><strong class="tabular">${state.devices?.ram?.owned ?? 0} / ${calculateRamMaxUsefulUnits(state, config)} (+${(calculateRamAImpBonus(state, config) * 100).toFixed(1)}%)</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Last ML / Last SO Time:")}</span><strong class="tabular">${state.stats?.lastMlDuration != null ? formatDuration(state.stats.lastMlDuration) : "—"} / ${state.stats?.lastSoDuration != null ? formatDuration(state.stats.lastSoDuration) : "—"}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Decay Loss (Era):")}</span><strong class="tabular" style="color: var(--tes-danger);">${formatEnergy(state.stats?.decayLossEra ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Decay Loss (Lifetime):")}</span><strong class="tabular" style="color: var(--tes-danger);">${formatEnergy(state.stats?.totalDecayLoss ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Power Cells (Cap):")}</span><strong class="tabular">${state.science?.powerCells ?? 0} / ${config.science?.powerCells?.maxCells ?? 48} (${formatEnergy(calculatePowerCellCapacity(state.science?.powerCells ?? 0, config))})</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Q Spent on Cells:")}</span><strong class="tabular">${formatNumber(state.science?.totalQuarksSpentOnCells ?? 0, 2)} Q</strong></div>
                </div>
              </div>

              <!-- SECTION: COMPLETED ALGORITHM STUDIES -->
              <div class="tes-stats-section">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("COMPLETED ALGORITHM STUDIES")}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-stats-grid">
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Improvements (AImp):")}</span>
                    <strong data-field="stat-studies-aimp">${formatInteger(state.stats?.studiesCompleted?.AImp ?? state.algorithms?.AImp?.produced ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Upgrades (AUpg):")}</span>
                    <strong data-field="stat-studies-aupg">${formatInteger(state.stats?.studiesCompleted?.AUpg ?? state.algorithms?.AUpg?.produced ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Recalculations (ARec):")}</span>
                    <strong data-field="stat-studies-arec">${formatInteger(state.stats?.studiesCompleted?.ARec ?? state.algorithms?.ARec?.produced ?? 0)}</strong>
                  </div>
                  <div class="tes-stat-box">
                    <span class="muted">${translateCopy("Redesigns (ARed):")}</span>
                    <strong data-field="stat-studies-ared">${formatInteger(state.stats?.studiesCompleted?.ARed ?? state.algorithms?.ARed?.produced ?? 0)}</strong>
                  </div>
                </div>
              </div>

              <div class="tes-stats-section" style="margin-top: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("OVERCLOCKER")}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-stats-grid">
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Activations:")}</span><strong class="tabular">${formatInteger(state.stats?.overclocker?.totalActivations ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Active Time:")}</span><strong class="tabular">${formatDuration(state.stats?.overclocker?.totalActiveSeconds ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Transistors Burned:")}</span><strong class="tabular">${formatInteger(state.stats?.overclocker?.totalTransistorsConsumed ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Current Reserved:")}</span><strong class="tabular">${state.devices?.overclocker?.active ? `${state.devices.overclocker.reservedTransistors} / ${state.devices.overclocker.initialTransistors}` : "0"}</strong></div>
                </div>
              </div>

              ${state.science?.unlocked ? `
              <div class="tes-stats-section" style="margin-top: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("SCIENCE & QUARKS")}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-stats-grid">
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Syntheses:")}</span><strong class="tabular">${formatInteger(state.science.synthesisCount ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("SP (Free / Total):")}</span><strong class="tabular">${Math.max(0, (state.science.totalSp ?? 0) - computeBuildCost(state.science.activePerks ?? []))} / ${state.science.totalSp ?? 0}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Next SP Req:")}</span><strong class="tabular">${formatEnergy(calculateNextSpRequirement(state.science.totalSp ?? 0, config))}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("SP If Now:")}</span><strong class="tabular">+${calculateSynthesisPreview(state, config).spGain} SP</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Current Quarks:")}</span><strong class="tabular">${formatNumber(state.science.quarks ?? 0, 2)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Lifetime Quarks:")}</span><strong class="tabular">${formatNumber(state.science.lifetimeQuarks ?? 0, 2)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Best SP / Synthesis:")}</span><strong class="tabular">${state.science.records?.highestSpSingleSynthesis ?? 0} SP</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Fastest Synthesis:")}</span><strong class="tabular">${state.science.records?.fastestSynthesisTime != null ? formatDuration(state.science.records.fastestSynthesisTime) : "—"}</strong></div>
                </div>
              </div>

              <div class="tes-stats-section" style="margin-top: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("RECORDS & ACHIEVEMENTS")}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-stats-grid">
                  <div class="tes-stat-box"><span class="muted">${translateCopy("100e60 J Reached:")}</span><strong>${state.science.milestone1e62Reached ? formatDuration(state.science.milestone1e62Time ?? 0) : "—"}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Particle Generator:")}</span><strong>${state.science.particlesUnlocked ? translateCopy("Unlocked ✓") : "—"}</strong></div>
                  <div class="tes-stat-box" style="grid-column: 1 / -1;">
                    <span class="muted">${translateCopy("I Am Speed (&lt; 1s to 100e9 J):")}</span>
                    <strong style="color: ${state.science.records?.iAmSpeedUnlocked ? "var(--tes-teal)" : "var(--tes-text-tertiary)"};">${state.science.records?.iAmSpeedUnlocked ? translateCopy`Unlocked (${(state.science.records.iAmSpeedTime ?? 0).toFixed(3)}s)` : translateCopy("Locked")}</strong>
                  </div>
                </div>
              </div>
              ` : ""}

              ${hasSciencePerk(state, "a1") ? `
              <div class="tes-stats-section" style="margin-top: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("AUTOMATION")}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="tes-stats-grid">
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Interval:")}</span><strong class="tabular">${getAutomationIntervalSources(state, config).intervalMs} ms</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Cycles Executed:")}</span><strong class="tabular">${formatInteger(state.stats?.automation?.cyclesExecuted ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Auto-Buy Actions / Units:")}</span><strong class="tabular">${formatInteger(state.stats?.automation?.autoBuyActions ?? 0)} / ${formatInteger(state.stats?.automation?.autoBuyUnits ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Auto ML / SO:")}</span><strong class="tabular">${formatInteger(state.stats?.automation?.autoMlCount ?? 0)} / ${formatInteger(state.stats?.automation?.autoSoCount ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Preset Switches / Auto BP:")}</span><strong class="tabular">${formatInteger(state.stats?.automation?.autoPresetChanges ?? 0)} / ${formatInteger(state.stats?.automation?.autoBackpropBuys ?? 0)}</strong></div>
                  <div class="tes-stat-box"><span class="muted">${translateCopy("Peak E Since Synthesis:")}</span><strong class="tabular">${formatEnergy(state.science?.peakEnergySinceSynthesis ?? 0)}</strong></div>
                </div>
              </div>
              ` : ""}

              ${state.challenges?.discovered ? `
              <div class="tes-stats-section" style="margin-top: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("ENERGY CHALLENGES")}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div style="display: grid; grid-template-columns: 1fr; gap: 6px; font-size: 12px;">
                  ${ENERGY_CHALLENGES.map((ch) => {
                    const st = state.challenges?.stats?.[ch.id];
                    const done = Boolean(state.challenges?.completed?.[ch.id]);
                    if (!st && !done) return "";
                    const att = st?.attempts ?? 0;
                    const wins = st?.wins ?? 0;
                    const fails = st?.fails ?? 0;
                    const ab = st?.abandons ?? 0;
                    const best = st?.bestTime != null ? formatChallengeClock(st.bestTime) : "—";
                    const last = st?.lastResult ? `${translateCopy(st.lastResult)}${st.lastCause ? ` (${translateMessage(st.lastCause)})` : ""}` : "—";
                    return `<div class="tes-stat-box tes-stat-box--wrap" style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;"><span><strong>${ch.code}</strong> ${translateCopy(ch.name)}</span><span class="muted">${translateCopy`A:${att} W:${wins} F:${fails} Ab:${ab} · Best: ${best} · Last: ${last}`}</span></div>`;
                  }).join("")}
                </div>
              </div>
              ` : ""}

              ${(state.science?.history?.length ?? 0) > 0 ? `
              <div class="tes-stats-section" style="margin-top: 16px;">
                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy`SYNTHESIS HISTORY (LAST ${state.science.history.length})`}</span>
                  <div class="tes-section-line"></div>
                </div>
                <div class="sci-history-list">
                  ${state.science.history.map((h, i) => `
                    <details class="sci-history-item">
                      <summary class="tabular">#${state.science.synthesisCount - i} · +${h.spGained} SP · +${formatNumber(h.quarksGained, 2)} Q · ${formatDuration(h.duration)}</summary>
                      <div class="sci-history-detail tabular">
                        <div>${translateCopy`Final E: ${formatEnergy(h.finalEnergy)} · Peak: ${formatEnergy(h.peakEnergy)} · 100e9 J: ${h.timeTo100e9 != null ? formatDuration(h.timeTo100e9) : "—"}`}</div>
                        <div>${translateCopy`ML: ${h.mlCount} · SO: ${h.soCount} · Cells: ${h.cellsOwned ?? 0} (spent ${formatNumber(h.quarksSpentOnCells ?? 0, 2)} Q) · Ruleset: ${h.rulesetVersion}`}</div>
                        <div>${translateCopy`Old Build: ${h.previousBuild.length > 0 ? h.previousBuild.join(", ") : translateCopy("None")}`}</div>
                        <div>${translateCopy`New Build: ${h.newBuild.join(", ")}`}</div>
                      </div>
                    </details>
                  `).join("")}
                </div>
              </div>
              ` : ""}

              <div class="tes-rail-divider" style="margin: 16px 0;"></div>
              <div style="display: flex; justify-content: flex-end;">
                <button class="btn-primary" data-action="close-drawer">${translateCopy("Close")}</button>
              </div>
            </div>
          </div>
        `;
        break;
      }

      // 8. Measurement / Telemetry Modal
      case "measure": {
        const initialBody = buildMeasureBodyHtml(state, config, engine);
        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <div class="tes-modal tes-modal--measure" style="max-height: 88vh; overflow-y: auto; padding: 20px 24px;">
              <div class="tes-modal-header">
                <h3 class="tes-modal-title">${translateCopy("Energy Telemetry &amp; Study Speed Breakdown")}</h3>
                <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close modal")}">${translateCopy("&times;")}</button>
              </div>
              <div data-field="measure-dynamic-body" style="display: flex; flex-direction: column; gap: 16px; font-size: 13px;">
                ${initialBody}
              </div>
              <div class="tes-rail-divider" style="margin-top: 14px;"></div>
              <div style="display: flex; justify-content: flex-end; margin-top: 10px;">
                <button class="btn-primary" data-action="close-drawer">${translateCopy("Close")}</button>
              </div>
            </div>
          </div>
        `;
        break;
      }

      // 9. Offline Recovery Modal
      case "offline": {
        const summary = state.lastOfflineSummary ?? {
          offlineSeconds: 0,
          simulatedSeconds: 0,
          capped: false,
          netEnergy: big(0),
          totalEnergyProduced: big(0),
          studiesCompleted: { AImp: 0, AUpg: 0, ARec: 0 },
        };
        const awayStr = formatDuration(summary.offlineSeconds ?? 0);
        const simStr = formatDuration(summary.simulatedSeconds ?? 0);
        const netEn = big(summary.netEnergy ?? 0);
        const netEnStr = formatEnergy(netEn);
        const isNetPositive = netEn.gte(0);
        const aImpDiff = summary.studiesCompleted?.AImp ?? summary.algorithmImprovementsCompleted ?? 0;
        const aUpgDiff = summary.studiesCompleted?.AUpg ?? summary.algorithmUpgradesCompleted ?? 0;
        const aRecDiff = summary.studiesCompleted?.ARec ?? summary.algorithmRefactoringsCompleted ?? 0;

        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <div class="tes-modal" style="max-width: 520px; width: 100%;">
              <div class="tes-modal-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <img src="${tesIconPath("auto-calculator")}" alt="" style="width: 24px; height: 24px;" />
                  <h3 class="tes-modal-title">${translateCopy("Facility Offline Recovery")}</h3>
                </div>
                <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close modal")}">${translateCopy("&times;")}</button>
              </div>
              <div style="display: flex; flex-direction: column; gap: 16px;">
                <p class="muted" style="margin: 0; font-size: 13px;">
                  ${translateCopy("Autonomous facility systems simulated operations across your absence.")}
                </p>

                <div class="tes-stored-energy-card" style="max-width: 100%; padding: 14px 18px;">
                  <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                    <span class="muted">${translateCopy("Time Away:")}</span>
                    <strong style="color: var(--tes-text);">${awayStr}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                    <span class="muted">${translateCopy("Simulated Duration:")}</span>
                    <strong style="color: var(--tes-cyan);">${simStr}${summary.capped ? ` (${t("offline.capped", null, "Capped")})` : ""}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between;">
                    <span class="muted">${translateCopy("Net Energy Stored:")}</span>
                    <strong style="color: ${isNetPositive ? "var(--tes-green)" : "var(--tes-danger)"}; font-size: 15px;">${isNetPositive ? "+" : ""}${netEnStr}</strong>
                  </div>
                </div>

                <div class="tes-section-header">
                  <span class="tes-section-title">${translateCopy("AUTONOMOUS COMPUTATION")}</span>
                  <div class="tes-section-line"></div>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; font-size: 13px;">
                  <div style="display: flex; justify-content: space-between; padding: 6px 10px; background: rgba(255, 255, 255, 0.02); border-radius: 4px; border: 1px solid var(--tes-border);">
                    <span style="color: var(--tes-text);">${translateCopy("Algorithm Improvements (A.Imp):")}</span>
                    <strong style="color: var(--tes-cyan);">+${formatInteger(aImpDiff)}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; padding: 6px 10px; background: rgba(255, 255, 255, 0.02); border-radius: 4px; border: 1px solid var(--tes-border);">
                    <span style="color: var(--tes-text);">${translateCopy("Algorithm Upgrades (A.Upg):")}</span>
                    <strong style="color: var(--tes-purple-light);">+${formatInteger(aUpgDiff)}</strong>
                  </div>
                  <div style="display: flex; justify-content: space-between; padding: 6px 10px; background: rgba(255, 255, 255, 0.02); border-radius: 4px; border: 1px solid var(--tes-border);">
                    <span style="color: var(--tes-text);">${translateCopy("Algorithm Recalculations (A.Rec):")}</span>
                    <strong style="color: var(--tes-yellow);">+${formatInteger(aRecDiff)}</strong>
                  </div>
                </div>

                <div class="tes-rail-divider"></div>

                <div style="display: flex; justify-content: flex-end;">
                  <button class="btn-primary" data-action="close-drawer" style="padding: 8px 24px;">${translateCopy("Resume Simulation")}</button>
                </div>
              </div>
            </div>
          </div>
        `;
        break;
      }

      // 10. Setup Optimization / Facility Restructure Disclaimer Modal
      case "fo-confirm": {
        const foCount = state.facilityOptimizations ?? 0;
        const curLevel = state.computerLevel ?? 1;
        const curBonus = calculateFacilityDeviceMultiplier(foCount, config);
        const nextBonus = calculateFacilityDeviceMultiplier(foCount + 1, config);
        const isFirstTime = foCount === 0;
        const isSecondTime = foCount === 1;
        const isThirdTime = foCount === 2;

        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <div class="tes-modal" style="max-width: 540px; width: 100%;">
              <div class="tes-modal-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <img src="${tesIconPath("facility-optimization")}" alt="" style="width: 24px; height: 24px;" />
                  <h3 class="tes-modal-title" style="color: #c084fc;">${translateCopy("Setup Optimization Disclaimer")}</h3>
                </div>
                <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close modal")}">${translateCopy("&times;")}</button>
              </div>

              <div style="display: flex; flex-direction: column; gap: 14px;">
                ${
                  isFirstTime
                    ? `
                  <div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: rgba(168, 85, 247, 0.12); border: 1px solid rgba(168, 85, 247, 0.4); border-radius: 8px;">
                    <img src="${tesIconPath("hard-disk")}" alt="" style="width: 28px; height: 28px;" />
                    <div style="font-size: 13px; line-height: 1.4;">
                      <strong style="color: #e9d5ff; display: block; margin-bottom: 2px;">${translateCopy("New Infrastructure Unlocked (SO1)!")}</strong>
                      <span style="color: #f3e8ff;">${translateCopy("Unlocks")} <strong>RAM</strong> ${translateCopy("(passive A.Imp Data multiplier) and permanently boosts your device effectiveness multiplier!")}</span>
                    </div>
                  </div>
                `
                    : isSecondTime
                    ? `
                  <div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.4); border-radius: 8px;">
                    <img src="${tesIconPath("algorithm-redesign")}" alt="" style="width: 28px; height: 28px;" />
                    <div style="font-size: 13px; line-height: 1.4;">
                      <strong style="color: #bae6fd; display: block; margin-bottom: 2px;">${translateCopy("New Scientific Discovery (SO2)!")}</strong>
                      <span style="color: #f0f9ff;">${translateCopy("The fourth computation tier will be unlocked:")} <strong>${translateCopy("Algorithm Redesign (ARed)")}</strong>!</span>
                    </div>
                  </div>
                `
                    : isThirdTime
                    ? `
                  <div style="display: flex; align-items: center; gap: 12px; padding: 12px 14px; background: rgba(234, 179, 8, 0.12); border: 1px solid rgba(234, 179, 8, 0.4); border-radius: 8px;">
                    <img src="${tesIconPath("backpropagator")}" alt="" style="width: 28px; height: 28px;" />
                    <div style="font-size: 13px; line-height: 1.4;">
                      <strong style="color: #fde047; display: block; margin-bottom: 2px;">${translateCopy("Major Computational Milestone (SO3)!")}</strong>
                      <span style="color: #fef08a;">${translateCopy("Reach 3,000 A.Red to unlock the")} <strong>${translateCopy("Backpropagator")}</strong> ${translateCopy("study!")}</span>
                    </div>
                  </div>
                `
                    : ""
                }

                <p style="margin: 0; font-size: 13px; line-height: 1.45; color: var(--tes-text-secondary);">
                  ${translateCopy("Performing")} <strong>${translateCopy("Setup Optimization")}</strong> ${translateCopy("executes a deep restructuring of the facility infrastructure (")}<strong>${translateCopy("HARD RESET of the Energy layer")}</strong>).
                </p>

                <div style="display: flex; flex-direction: column; gap: 8px; font-size: 12.5px;">
                  <div style="padding: 10px 12px; background: rgba(239, 68, 68, 0.08); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 6px;">
                    <strong style="color: #fca5a5; display: block; margin-bottom: 4px;">${translateCopy("⚠ What will be reset (HARD RESET):")}</strong>
                    <ul style="margin: 0; padding-left: 18px; color: var(--tes-text-secondary); line-height: 1.5;">
                      <li><strong>${translateCopy("Stored Energy:")}</strong> ${translateCopy("Reset completely to zero.")}</li>
                      <li><strong>${translateCopy("Study Improvements:")}</strong> ${translateCopy("All study improvements and milestones are reset.")}</li>
                      <li><strong>${translateCopy("Algorithms & Inventories:")}</strong> ${translateCopy("AImp, AUpg, ARec, and ARed reset to zero.")}</li>
                      <li><strong>${translateCopy("Conventional Hardware:")}</strong> ${translateCopy("Chips, Transistors, Microprocessor, Overclocker, Capacitors, Processors, RAM, and Backpropagator removed.")}</li>
                    </ul>
                  </div>

                  <div style="padding: 10px 12px; background: rgba(52, 211, 153, 0.08); border: 1px solid rgba(52, 211, 153, 0.25); border-radius: 6px;">
                    <strong style="color: #6ee7b7; display: block; margin-bottom: 4px;">${translateCopy("✓ What is PRESERVED:")}</strong>
                    <ul style="margin: 0; padding-left: 18px; color: var(--tes-text-secondary); line-height: 1.5;">
                      <li><strong>${translateCopy("Computer Level & MLs:")}</strong> <span style="color: #a7f3d0; font-weight: 600;">${translateCopy("Preserved")}</span> ${translateCopy("(not reset).")}</li>
                      <li><strong>${translateCopy("Permanent Multiplier:")}</strong> ${translateCopy`Logarithmic bonus (from ${(curBonus).toFixed(2)}× to`} <strong style="color: #c084fc;">${(nextBonus).toFixed(2)}×</strong>${translateCopy(") on operational hardware.")}</li>
                      <li><strong>${translateCopy("Science, Quarks & Statistics Display:")}</strong> <span style="color: #a7f3d0; font-weight: 600;">${translateCopy("Preserved")}</span>.</li>
                      <li><strong>${translateCopy("Algorithm Recalculation (ARec):")}</strong> ${translateCopy("Permanently unlocked.")}</li>
                      ${foCount >= 1 ? `<li><strong>${translateCopy("Algorithm Redesign (ARed):")}</strong> ${translateCopy("Permanently unlocked.")}</li>` : ""}
                      ${foCount >= 2 ? `<li><strong>${translateCopy("Backpropagator:")}</strong> ${translateCopy("Study revealed upon reaching 3,000 A.Red.")}</li>` : ""}
                    </ul>
                  </div>
                </div>

                <div class="tes-rail-divider"></div>

                <div style="display: flex; justify-content: flex-end; gap: 10px;">
                  <button class="btn-secondary" data-action="close-drawer">${translateCopy("Cancel")}</button>
                  <button class="btn-primary btn-primary--purple" data-action="perform-facility-optimization">
                    ${translateCopy`Confirm Restructuring (Lv. ${curLevel})`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        `;
        break;
      }
      // 11. Mechanics Guide Encyclopedia & Tutorials Modal
      case "mechanics": {
        syncDiscoveredMechanics(state, config);
        const discState = ensureTutorialMaps(state);
        const discovered = getDiscoveredMechanicsArticles(state, config);
        if (!discovered.some((a) => a.id === mechanicsArticleId)) {
          mechanicsArticleId = discovered[0]?.id || "energy";
        }
        const activeArtObj = discovered.find((a) => a.id === mechanicsArticleId);
        if (activeArtObj?.isTutorial && activeArtObj.tutorialKey) {
          discState.tutorialsViewed[activeArtObj.tutorialKey] = true;
        }
        const q = String(mechanicsSearchQuery || "").trim().toLowerCase();
        const filtered = q
          ? discovered.filter((a) => {
              const locTitle = getMechanicsArticleTitle(a).toLowerCase();
              return a.title.toLowerCase().includes(q) || locTitle.includes(q) || (a.keywords || "").toLowerCase().includes(q);
            })
          : discovered;

        const sidebarHtml = MECHANICS_CATEGORIES.map((cat) => {
          const items = filtered.filter((a) => a.category === cat.id);
          if (items.length === 0) return "";
          return `
            <details class="tes-mech-cat" open>
              <summary class="tes-mech-cat-title">${getMechanicsCategoryLabel(cat)} <span class="tes-mech-cat-count">${items.length}</span></summary>
              <div class="tes-mech-cat-items">
                ${items.map((item) => {
                  const isNewTut = Boolean(item.isTutorial && item.tutorialKey && !discState.tutorialsViewed[item.tutorialKey]);
                  const titleText = getMechanicsArticleTitle(item);
                  return `
                    <button type="button" class="tes-mech-nav-item${item.id === mechanicsArticleId ? " tes-mech-nav-item--active" : ""}" data-mech-action="select" data-article="${item.id}">
                      <span>${titleText}</span>
                      ${isNewTut ? `<span class="tes-mech-nav-new">${t("common.new", null, "NEW")}</span>` : ""}
                    </button>
                  `;
                }).join("")}
              </div>
            </details>
          `;
        }).join("") || `<div class="muted" style="font-size: 12px; padding: 8px;">${t("mech.noMatches", { q: q.replace(/[<>&"]/g, "") }, `No discovered mechanics match "${q.replace(/[<>&"]/g, "")}".`)}</div>`;

        containerEl.innerHTML = `
          <div class="tes-modal-overlay" data-action="close-drawer">
            <div class="tes-modal tes-modal--mechanics" role="dialog" aria-modal="true" aria-label="${t("mech.title", null, "Mechanics Guide")}">
              <div class="tes-modal-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <img src="${tesIconPath("icon-info")}" alt="" style="width: 22px; height: 22px;" />
                  <h3 class="tes-modal-title">${t("mech.title", null, "Mechanics Guide")}</h3>
                  <span class="tes-mech-disc-pill">${t("common.discovered", { count: discovered.length }, `${discovered.length} Discovered`)}</span>
                </div>
                <div style="display: flex; align-items: center; gap: 6px;">
                  <button type="button" class="btn-secondary tes-mech-mobile-toggle" data-mech-action="toggle-sidebar">${t("common.topics", null, "Topics")}</button>
                  <button class="btn-icon-only" data-action="close-drawer" aria-label="${translateCopy("Close Mechanics Guide")}">${translateCopy("&times;")}</button>
                </div>
              </div>
              <div class="tes-mech-layout${mechanicsSidebarOpenMobile ? " tes-mech-layout--sidebar-open" : ""}">
                <aside class="tes-mech-sidebar" aria-label="${translateCopy("Mechanics Navigation")}">
                  <input type="search" id="mech-search-input" class="tes-mech-search" placeholder="${t("mech.searchPlaceholder", null, "Search discovered mechanics...")}" value="${String(mechanicsSearchQuery || "").replace(/"/g, "&quot;")}" autocomplete="off" />
                  <nav class="tes-mech-nav-list">${sidebarHtml}</nav>
                </aside>
                <article class="tes-mech-content" id="tes-mech-article-content">
                  ${renderMechanicsArticleHtml(mechanicsArticleId, state, config, engine.statResolver)}
                </article>
              </div>
            </div>
          </div>
        `;
        break;
      }
    }
  }

  function closeHoverPopover() {
    const popoverContainer = container.querySelector("#tes-popover-container");
    if (popoverContainer && activePopover?.isHover) {
      activePopover = null;
      popoverContainer.innerHTML = "";

    }
  }

  function refreshInfoPopover() {
    const { title, body } = getTooltipContent(activePopover.topic, {
      state: engine.state,
      config: engine.config,
      engine,
    });
    setElText(dom.popoverContainer.querySelector(".tes-popover-title"), title);
    setElHtml(dom.popoverContainer.querySelector(".tes-popover-body"), body);
    Object.assign(activePopover, { title, body });
  }

  // Popover info handler
  function showInfoPopover(topic, triggerEl, isHover = false) {
    const popoverContainer = container.querySelector("#tes-popover-container");
    if (!popoverContainer) return;

    if (!isHover && activePopover?.topic === topic && !activePopover.isHover) {
      activePopover = null;
      popoverContainer.innerHTML = "";
      return;
    }

    if (isHover && activePopover && !activePopover.isHover) {
      // Don't override a locked popover opened by click
      return;
    }

    const config = engine?.config || globalThis.__TES_GAME_CONFIG__ || {};
    const rect = triggerEl ? triggerEl.getBoundingClientRect() : { top: 100, bottom: 100, left: 100 };
    const data = getTooltipContent(topic, {
      state: engine.state,
      config,
      engine,
      statResolver: engine.statResolver,
    });
    activePopover = { topic, isHover, ...data };

    const popoverWidth = 380;
    const top = Math.min(
      window.innerHeight - 280,
      Math.max(10, rect.bottom + 6),
    );
    const left = Math.min(
      Math.max(10, window.innerWidth - popoverWidth - 20),
      Math.max(10, rect.left - 100),
    );

    popoverContainer.innerHTML = `
      <div class="tes-popover" style="top: ${top}px; left: ${left}px;">
        <div class="tes-popover-title" style="font-weight: 700; color: var(--tes-text); margin-bottom: 4px;">${data.title}</div>
        <div class="tes-popover-body">${data.body}</div>
      </div>
    `;

    const popoverEl = popoverContainer.querySelector(".tes-popover");
    if (popoverEl && (studyInfoTopics.has(topic) || topic === "crc")) {
      positionStudyPopover(popoverEl, rect, { scrollX: window.scrollX, scrollY: window.scrollY });
    }
    if (popoverEl && isHover) {
      popoverEl.addEventListener("mouseleave", () => {
        closeHoverPopover();
      });
    }

    const closeHandler = (e) => {
      if (
        !e.target.closest(".tes-popover") &&
        !e.target.closest('[data-action="show-info"]') &&
        !e.target.closest("#energy-net-item")
      ) {
        activePopover = null;
        popoverContainer.innerHTML = "";
        window.removeEventListener("click", closeHandler);
      }
    };
    setTimeout(() => window.addEventListener("click", closeHandler), 10);
  }

  // Public methods on renderer
  render.render = render;
  render.resetStudySpeedFeedback = () => {
    if (!dom) return;
    dom.previousStudyDurations = {};
    for (const tier of Object.keys(STUDY_HINT_META)) {
      const target = dom[`${tier.toLowerCase()}Dur`];
      clearTimeout(productionPopTimers.get(target));
      productionPopTimers.delete(target);
      target?.classList.remove("tes-crc-production--pop");
    }
  };
  render.getActiveDrawer = () => activeDrawer;
  render.openSynthesisPlanning = () => {
    if (!scienceController) scienceController = createScienceController(engine, container);
    const res = scienceController.enterPlanningMode();
    if (res.ok) render();
    return res;
  };
  render.getChallengesController = () => challengesController;
  render.getScienceController = () => {
    if (!scienceController) scienceController = createScienceController(engine, container);
    return scienceController;
  };
  render.openDrawer = (drawerName) => {
    if (activeDrawer !== drawerName) {
      render.stopStudyPointerHolds?.();
      engine.clearAllHotkeys?.();
      activeDrawer = drawerName;
      lastActiveDrawer = null;
      render();

    }
  };
  render.closeDrawer = () => {
    if (activeDrawer !== null) {
      activeDrawer = null;
      render();

    }
  };
  render.refreshDrawer = () => {
    lastActiveDrawer = null;
    render();
  };
  render.showInfo = showInfoPopover;
  render.openMechanics = (articleId = null) => {
    syncDiscoveredMechanics(engine.state, engine.config);
    if (articleId) {
      mechanicsArticleId = articleId;
    } else if (!mechanicsArticleId) {
      mechanicsArticleId = "energy";
    }
    mechanicsSidebarOpenMobile = false;
    activeDrawer = "mechanics";
    lastActiveDrawer = null;
    if (!engine.state.discovery) engine.state.discovery = createInitialDiscoveryState();
    engine.state.discovery.mechanicsVisited = true;
    engine._emitMilestone?.("first_mechanics_visit", { article: mechanicsArticleId });
    // Close any open tooltip popover
    const pop = container.querySelector("#tes-popover-container");
    if (pop) {
      activePopover = null;
      pop.innerHTML = "";
    }
    render();
  };
  render.selectMechanicsArticle = (articleId) => {
    if (!articleId) return;
    mechanicsArticleId = articleId;
    const discState = ensureTutorialMaps(engine.state);
    const art = getDiscoveredMechanicsArticles(engine.state, engine.config).find((a) => a.id === articleId);
    if (art?.isTutorial && art.tutorialKey) {
      discState.tutorialsViewed[art.tutorialKey] = true;
    }
    mechanicsSidebarOpenMobile = false;
    lastActiveDrawer = null;
    render();
  };
  render.setLanguage = (lang) => {
    const safe = setLanguage(lang);
    if (!engine.state.settings) engine.state.settings = {};
    engine.state.settings.language = safe;
    engine.save?.();
    render();
    return safe;
  };
  render.setAutoOpenTutorials = (enabled) => {
    if (!engine.state.settings) engine.state.settings = {};
    engine.state.settings.autoOpenTutorials = Boolean(enabled);
    engine.save?.();
  };
  render.setMechanicsSearch = (query) => {
    mechanicsSearchQuery = String(query ?? "");
    const navList = container.querySelector(".tes-mech-nav-list");
    if (!navList) {
      lastActiveDrawer = null;
      render();
      return;
    }
    const discState = ensureTutorialMaps(engine.state);
    const discovered = getDiscoveredMechanicsArticles(engine.state, engine.config);
    const q = mechanicsSearchQuery.trim().toLowerCase();
    const filtered = q
      ? discovered.filter((a) => {
          const locTitle = getMechanicsArticleTitle(a).toLowerCase();
          return a.title.toLowerCase().includes(q) || locTitle.includes(q) || (a.keywords || "").toLowerCase().includes(q);
        })
      : discovered;
    navList.innerHTML = MECHANICS_CATEGORIES.map((cat) => {
      const items = filtered.filter((a) => a.category === cat.id);
      if (items.length === 0) return "";
      return `
        <details class="tes-mech-cat" open>
          <summary class="tes-mech-cat-title">${getMechanicsCategoryLabel(cat)} <span class="tes-mech-cat-count">${items.length}</span></summary>
          <div class="tes-mech-cat-items">
            ${items.map((item) => {
              const isNewTut = Boolean(item.isTutorial && item.tutorialKey && !discState.tutorialsViewed[item.tutorialKey]);
              const titleText = getMechanicsArticleTitle(item);
              return `
                <button type="button" class="tes-mech-nav-item${item.id === mechanicsArticleId ? " tes-mech-nav-item--active" : ""}" data-mech-action="select" data-article="${item.id}">
                  <span>${titleText}</span>
                  ${isNewTut ? `<span class="tes-mech-nav-new">${t("common.new", null, "NEW")}</span>` : ""}
                </button>
              `;
            }).join("")}
          </div>
        </details>
      `;
    }).join("") || `<div class="muted" style="font-size: 12px; padding: 8px;">${t("mech.noMatches", { q: q.replace(/[<>&"]/g, "") }, `No discovered mechanics match "${q.replace(/[<>&"]/g, "")}".`)}</div>`;
  };
  render.toggleMechanicsSidebar = () => {
    mechanicsSidebarOpenMobile = !mechanicsSidebarOpenMobile;
    const layout = container.querySelector(".tes-mech-layout");
    if (layout) layout.classList.toggle("tes-mech-layout--sidebar-open", mechanicsSidebarOpenMobile);
  };
  render.recordManualStudyClick = recordManualStudyClick;
  render.dismissHotkeyHint = dismissHotkeyHint;
  render.isNarrativeModalOpen = isNarrativeModalOpen;
  render.isTutorialModalOpen = isTutorialModalOpen;
  render.showTutorialModal = showTutorialModal;
  render.closeTutorialModal = closeTutorialModal;
  render.getNarrativeOpenedAt = () => narrativeOpenedAt;
  render.getActiveNarrativeMilestone = () => activeNarrativeMilestone;
  render.showNarrativeModal = showNarrativeModal;
  render.advanceNarrativePage = advanceNarrativePage;
  render.transitionNarrativeComingSoon = transitionNarrativeComingSoon;
  render.closeNarrativeModal = closeNarrativeModal;
  render.isStoryOpen = () => Boolean(storySelection);
  render.openStory = openStory;
  render.closeStory = closeStory;
  render.selectStory = selectStory;
  render.changeStoryPage = changeStoryPage;
  render.handleStoryKey = handleStoryKey;
  render.nextNews = () => {
    advanceWeightedNews();
    startNewsCarousel();
  };
  render.prevNews = () => {
    if (newsHistory.length > 0) {
      currentNewsItem = newsHistory.pop();
      updateNewsDisplay();
      startNewsCarousel();
    } else {
      advanceWeightedNews();
      startNewsCarousel();

    }
  };

  return render;
}
