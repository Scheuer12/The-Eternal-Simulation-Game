/**
 * state.js
 * GameState — Single Source of Truth (SSoT) for The Eternal Simulation.
 * Updated for playtest-ram-cells-quarks-v1 (SAVE_VERSION = 6):
 *  - Strictly single-depth quicksaveSnapshot serialization (prevents recursive blowup)
 *  - Hard Disk replaced by RAM (1:1 migration capped at max useful units, obsolete buffer dropped)
 *  - Quark-paid permanent Power Cells + Energy Overflow Decay (active only after first synthesis)
 *  - Quantum perk Q-minimum requirements & parameterized s8 Neural Processor
 *  - ML/SO timing & decay loss statistics
 */

import { big, BigNum } from "./numeric.js";
import { SCIENCE_NODE_MAP } from "./science-tree.js";
import { normalizeStoryHistory } from "./narratives.js";
import { normalizeHotkeys } from "./hotkeys.js";
import { DEFAULT_OFFLINE_ACCURACY, normalizeOfflineAccuracy } from "./offline-settings.js";
import {
  createDefaultScienceAutomation,
  normalizeScienceAutomation,
  createDefaultDevicePresets,
  normalizeDevicePresets,
} from "./automation-controller.js";
import {
  createInitialChallengesState,
  normalizeChallengesState,
} from "./challenges.js";

export const SAVE_VERSION = 7;

// Exact costs of the replaced v6 Automation branch (for transparent migration refund notice only; totalSp is never increased).
export const LEGACY_V6_AUTOMATION_COSTS = Object.freeze({
  a1: 1, a2: 1, a3: 1, a4: 2, a5: 1, a6: 1, a7: 2,
  a8: 2, a9: 2, a10: 1, a11: 2, a12: 2, a13: 3, a14: 4,
});

/**
 * Guarantees a snapshot JSON string NEVER embeds nested quicksaveSnapshot data.
 */
export function sanitizeQuicksaveSnapshot(rawSnap) {
  if (!rawSnap) return null;
  try {
    const obj = typeof rawSnap === "string" ? JSON.parse(rawSnap) : rawSnap;
    if (!obj || typeof obj !== "object") return null;
    const flat = { ...obj, quicksaveSnapshot: null };
    return JSON.stringify(flat, (_key, value) => {
      if (value instanceof BigNum) return value.toString();
      return value;
    });
  } catch {
    return null;
  }
}

/**
 * Serializes a single-depth snapshot of state (always excluding nested quicksaveSnapshot).
 */
export function serializeSnapshot(state) {
  if (!state || typeof state !== "object") return null;
  const flat = { ...state, quicksaveSnapshot: null };
  return serializeState(flat);
}

export function hasAnyOwnedDevice(state) {
  const d = state?.devices;
  if (!d) return false;
  if ((d.chips?.owned ?? 0) > 0) return true;
  const alloc = d.chips?.allocations;
  if (alloc && ((alloc.AImp ?? 0) > 0 || (alloc.AUpg ?? 0) > 0 || (alloc.ARec ?? 0) > 0 || (alloc.ARed ?? 0) > 0)) return true;
  const fp = d.chips?.freePersistent;
  if (fp && (fp.AImp || fp.AUpg || fp.ARec || fp.ARed)) return true;
  if (d.transistorBoard?.owned) return true;
  if ((d.transistorsPurchased ?? 0) > 0) return true;
  if ((d.microprocessor?.owned ?? 0) > 0) return true;
  if ((d.overclocker?.owned ?? 0) > 0) return true;
  if ((d.crcGadget?.owned ?? 0) > 0) return true;
  if ((d.capacitors ?? 0) > 0) return true;
  if ((d.processors ?? 0) > 0) return true;
  if ((d.ram?.owned ?? 0) > 0) return true;
  const bp = typeof d.backpropagator === "object" ? (d.backpropagator?.owned ?? 0) : (d.backpropagator ?? 0);
  if ((bp ?? 0) > 0) return true;
  const sd = typeof d.statisticsDisplay === "object" ? (d.statisticsDisplay?.owned ?? 0) : (d.statisticsDisplay ?? 0);
  if ((sd ?? 0) > 0) return true;
  return false;
}

export function isDevicesUnlocked(state) {
  if (!state) return false;
  if (state.unlocks?.devices) return true;
  if (state.unlocks?.chips) return true;
  if ((state.computerLevel ?? 1) >= 2) return true;
  if ((state.facilityOptimizations ?? 0) >= 1) return true;
  if (hasAnyOwnedDevice(state)) return true;
  return false;
}

export function isEnergyObjectiveRevealed(state) {
  if (!state) return false;
  return Boolean(
    state.discovery?.energyBarRevealed ||
    (state.computerLevel ?? 1) >= 2 ||
    (state.stats?.highestComputerLevel ?? 1) >= 2 ||
    (state.stats?.totalMachineLearnings ?? 0) >= 1 ||
    (state.facilityOptimizations ?? 0) >= 1 ||
    state.science?.unlocked ||
    (state.science?.synthesisCount ?? 0) >= 1
  );
}

export const OPENING_STUDY_UNLOCK_COUNT = 12;
export const OPENING_ML_ENERGY = 5e-12;

export function isMachineLearningRevealed(state) {
  return Boolean(state?.discovery?.machineLearningRevealed || state?.challenges?.active || isEnergyObjectiveRevealed(state));
}

export function syncOpeningDiscoveries(state, { inferPreviousProgress = false } = {}) {
  const { unlocks, discovery, algorithms, stats } = state;
  if ((algorithms.AImp.produced ?? 0) > 0 || algorithms.AImp.owned > 0 || stats.studiesCompleted?.AImp > 0) {
    discovery.firstImprovementCompleted = true;
  }
  if (!state.challenges?.active) {
    if (algorithms.AImp.owned >= OPENING_STUDY_UNLOCK_COUNT ||
        (inferPreviousProgress && (algorithms.AUpg.produced > 0 || discovery.firstStudiesPurchased.AUpg))) unlocks.AUpg = true;
    if (algorithms.AUpg.owned >= OPENING_STUDY_UNLOCK_COUNT ||
        (inferPreviousProgress && (algorithms.ARec.produced > 0 || discovery.firstStudiesPurchased.ARec))) unlocks.ARec = true;
  }
  if (isEnergyObjectiveRevealed(state) || (
    (algorithms.ARec.produced > 0 || algorithms.ARec.owned > 0 || stats.studiesCompleted?.ARec > 0) &&
    (big(state.energy).gte(OPENING_ML_ENERGY) || big(stats.highestStoredEnergy).gte(OPENING_ML_ENERGY))
  )) discovery.machineLearningRevealed = true;
}

export function createInitialDiscoveryState() {
  return {
    firstImprovementCompleted: false,
    machineLearningRevealed: false,
    aUpgUnlocked: false,
    aUpgAfforded: false,
    aRecUnlocked: false,
    aRecAfforded: false,
    aRedUnlocked: false,
    aRedAfforded: false,
    devicesUnlocked: false,
    arecAutoPurchased: false,
    soVisible: false,
    backpropUnlocked: false,
    energyBarRevealed: false,
    energyPulsePending: false,
    firstStudyLevelAvailable: false,
    firstTransistorBoardGranted: false,
    autoCalculatorHighlights: { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 },
    manualStudyClicks: 0,
    holdToStudyUsed: false,
    hotkeyHintShown: false,
    mechanicsVisited: false,
    devicesVisited: false,
    tutorialsUnlocked: {
      beyondMl: false,
      gettingStarted: false,
      energyOrData: false,
      infrastructure: false,
      transistors: false,
    },
    tutorialsViewed: {
      beyondMl: false,
      gettingStarted: false,
      energyOrData: false,
      infrastructure: false,
      transistors: false,
    },
    tutorialsAutoOpened: {
      beyondMl: false,
      gettingStarted: false,
      energyOrData: false,
      infrastructure: false,
      transistors: false,
    },
    firstStudiesPurchased: {
      AImp: false,
      AUpg: false,
      ARec: false,
      ARed: false,
    },
  };
}

export function createInitialScienceState(config = {}) {
  return {
    unlocked: false,          // True once first synthesis preview confirmed (tab remains accessible even at 0 free SP)
    decayActive: false,       // False during entire 1st Energy Era; True after first confirmed synthesis
    totalSp: 0,               // Historical SP earned (includes invested)
    activePerks: [],          // Array of unique perk IDs
    synthesisCount: 0,        // Confirmed syntheses
    quarks: big(0),           // Current spendable Quarks balance Q
    lifetimeQuarks: big(0),   // Historical Quarks total (telemetry ONLY)
    powerCells: 0,            // Permanent Quark-paid Power Cells in Science Era
    totalQuarksSpentOnCells: big(0), // Telemetry: total Q spent on Power Cells
    peakEnergySinceSynthesis: big(0), // Max Stored Energy since last Synthesis or Challenge start (never reset by SO!)
    milestone1e62Reached: false,
    milestone1e62Time: null,
    particlesUnlocked: false,
    generatorUnlockedAt: null,
    singleClickAllocate: false,
    resetSpOnNextSynthesis: false,
    automationV7Migrated: true,
    history: [],              // Last 20 synthesis snapshots (descending)
    records: {
      fastestSynthesisTime: null,
      highestSpSingleSynthesis: 0,
      highestQuarksPerMin: big(0),
      highestSpPerMin: 0,
      iAmSpeedUnlocked: false,
      iAmSpeedTime: null,
      iAmSpeedUnlockedAt: null,
      iAmSpeedDisqualified: false,
      devTaintedRun: false,
    },
    rulesetVersion: config.science?.rulesetVersion ?? "playtest-ram-cells-quarks-v1",
  };
}

export function createInitialState(config = {}) {
  return {
    saveVersion: SAVE_VERSION,
    achievements: {},

    // Core Currencies
    energy: big(config.economy?.initialEnergy ?? 0),
    peakEnergy: big(config.economy?.initialEnergy ?? 0),

    // Progression & Prestiges
    computerLevel: config.economy?.initialComputerLevel ?? 1,
    facilityOptimizations: 0,

    // Four Algorithm Features (AImp, AUpg, ARec, ARed)
    algorithms: {
      AImp: { owned: 0, produced: 0 },
      AUpg: { owned: 0, produced: 0 },
      ARec: { owned: 0, produced: 0 },
      ARed: { owned: 0, produced: 0 },
    },

    // Study Execution State
    manualStudy: {
      target: null,
      elapsed: 0,
      active: false,
    },
    manualStudies: {
      AImp: { active: false, elapsed: 0 },
      AUpg: { active: false, elapsed: 0 },
      ARec: { active: false, elapsed: 0 },
      ARed: { active: false, elapsed: 0 },
    },
    studyQueues: {
      AImp: 0,
      AUpg: 0,
      ARec: 0,
      ARed: 0,
    },
    reservedInputs: {
      AImp: 0,
      AUpg: 0,
      ARec: 0,
    },

    // Study Improve milestones
    studyImproves: {
      AImp: { completions: 0, claimed: 0 },
      AUpg: { completions: 0, claimed: 0 },
      ARec: { completions: 0, claimed: 0 },
      ARed: { completions: 0, claimed: 0 },
    },

    // Devices & Infrastructure
    devices: {
      chips: {
        owned: 0,
        allocations: { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 },
        enabled: { AImp: true, AUpg: true, ARec: true, ARed: true },
        timers: { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 },
      },
      transistorBoard: { owned: false },
      transistorsPurchased: 0,
      transistorAllocations: { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 },
      microprocessor: {
        owned: 0,
        target: "AImp",
        secondaryTarget: null, // Used by Artificial Intelligence (s12)
      },
      overclocker: {
        owned: 0,
        active: false,
        target: null,
        initialTransistors: 0,    // T0 frozen at activation
        reservedTransistors: 0,   // Subset of transistorAllocations[target] and transistorsPurchased
        consumedTransistors: 0,   // K consumed so far
        duration: 0,              // D frozen at activation
        activeSeconds: 0,         // t elapsed in current activation
        remainingDuration: 0,     // max(0, D - t)
        frozenMicroBase: 1.12,    // Microprocessor base frozen at activation (includes root + s8)
        frozenOverdrive: false,   // Overdrive (s6) state frozen at activation
        frozenOverclockBonus: 1,  // 1 + (T0 / div) * (s6 ? 1.5 : 1)
        legacyPreDebited: false,  // Migration guard for pre-v5 active saves
      },
      crcGadget: { owned: 0 },
      capacitors: 0,
      processors: 0,
      ram: {
        owned: 0,
      },
      backpropagator: { owned: 0 },
      statisticsDisplay: { owned: 0 },
    },

    // Technological Unlock Milestones
    unlocks: {
      AImp: true,
      AUpg: false,
      ARec: false,
      ARed: false,
      devices: false,
      chips: false,
      transistorBoard: false,
      microprocessor: false,
      overclocker: false,
      crcGadget: true,
      capacitor: false,
      processor: false,
      backpropagator: false,
      ram: false,
      statisticsDisplay: true,
    },

    // Persistent First-Discovery & Onboarding Flags
    discovery: createInitialDiscoveryState(),

    // Per-SO affordability tracking (cards stay subdued until first affordable each SO)
    studyAffordedThisSo: { AUpg: false, ARec: false, ARed: false },

    // Persisted Mechanics Info Encyclopedia Discovery IDs (independent of current ownership)
    mechanicsDiscovered: [],

    // One-time telemetry milestone dedup map
    telemetryMilestones: {},

    // Science Era state (persistent across Energy Era resets)
    science: createInitialScienceState(config),

    // Science Automation & Presets (persistent across Energy Era resets)
    scienceAutomation: createDefaultScienceAutomation(config),

    // 5 Device Presets (EC01 reward — persistent across resets)
    devicePresets: createDefaultDevicePresets(config),

    // Energy Challenges (EC01–EC09 — persistent across resets)
    challenges: createInitialChallengesState(),

    // Narrative Milestone Progression
    narrative: {
      storyHistory: [],
      backpropagationPending: false,
      backpropagationHighlightPending: false,
      introCompleted: false,
      firstAImpCompleted: false,
      firstAImpRate: null,
      aUpgDiscoveryCompleted: false,
      aRecDiscoveryCompleted: false,
      aRecVariant: null,
      mlOnlineCompleted: false,
      firstMlCompleted: false,
      firstDevicesCompleted: false,
      firstTransistorBoardCompleted: false,
      ml2AutomationCompleted: false,
      ml3NarrativeCompleted: false,
      so1Completed: false,
      so2Completed: false,
      energy100e9Completed: false,
      synthTeaserUnlocked: false,
      firstSynthesisCompleted: false,
      quantumRevealCompleted: false,
      particleGeneratorCompleted: false,
      iAmSpeedNotified: false,
    },

    // Statistics
    stats: {
      gameTime: 0,
      totalEnergyProduced: big(0),
      totalEnergyProducedEra: big(0),
      totalDecayLoss: big(0),
      decayLossEra: big(0),
      timeInCurrentEra: 0,
      timeSinceLastSO: 0,
      timeSinceLastML: 0,
      lastMlDuration: null,
      lastSoDuration: null,
      mlTimesHistory: [],
      soTimesHistory: [],
      highestComputerLevel: 1,
      highestStoredEnergy: big(0),
      highestGrossEnergyRate: big(0),
      totalPurchases: 0,
      totalMachineLearnings: 0,
      totalMachineLearningsEra: 0,
      totalFacilityOptimizations: 0,
      studiesCompleted: { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 },
      fastest100e9Time: null,
      run100e9Time: null,
      overclocker: {
        totalActivations: 0,
        totalActiveSeconds: 0,
        totalTransistorsConsumed: 0,
      },
      automation: {
        cyclesExecuted: 0,
        autoBuyActions: 0,
        autoBuyUnits: 0,
        autoMlCount: 0,
        autoSoCount: 0,
        autoReallocations: 0,
        autoPresetChanges: 0,
        autoBackpropBuys: 0,
      },
    },

    // Timestamp & Persistence
    lastSavedAt: Date.now(),
    log: [],
    lastOfflineSummary: null,
    migrationNotice: null,

    // UI View State
    ui: {
      activeTab: "energy",
      scienceSubtab: "perks",
      transistorBoardExpanded: true,
      transistorMoveMode: 1, // 1 | 10 | 'max'
      guidanceExpanded: true,
      milestonesExpanded: true,
      narrativeDismissed: false,
      bulkMode: 1,
    },

    // User & Simulation Settings
    settings: {
      notation: "engineering_num", // 'engineering' | 'engineering_num' | 'alpha'
      theme: "default", // 'default' | 'obsidian' | 'matrix'
      autosaveIntervalSeconds: 5, // 0 = Off, else seconds (5..120)
      offlineAccuracy: DEFAULT_OFFLINE_ACCURACY,
      hotkeys: normalizeHotkeys(),
      showMobileHotkeys: true,
      autoOpenTutorials: true,
      language: "en", // 'en' | 'pt-BR'
    },

    // Developer Sandbox
    devMode: false,
    gameSpeed: 1.0,
    auditLogs: [],
    quicksaveSnapshot: null,
  };
}

function normalizeScienceState(raw = {}, config = {}) {
  const base = createInitialScienceState(config);
  if (!raw || typeof raw !== "object") return base;

  const rawPerks = Array.isArray(raw.activePerks)
    ? raw.activePerks
    : raw.activePerks && typeof raw.activePerks === "object"
      ? Object.keys(raw.activePerks).filter((k) => raw.activePerks[k])
      : [];
  const activePerks = Array.from(new Set(rawPerks.filter((id) => SCIENCE_NODE_MAP.has(id))));
  const synthesisCount = Math.max(0, Math.floor(Number(raw.synthesisCount ?? 0) || 0));
  const unlocked = Boolean(raw.unlocked || activePerks.length > 0 || synthesisCount > 0);
  // Decay activates strictly after first confirmed synthesis (compatible migration for saves already in Science)
  const decayActive = raw.decayActive !== undefined
    ? Boolean(raw.decayActive)
    : Boolean(synthesisCount > 0 || unlocked);
  const maxCells = Math.max(0, Math.floor(Number(config.science?.powerCells?.maxCells ?? 48) || 48));

  const historyLimit = config.science?.historyLimit ?? 20;
  const history = Array.isArray(raw.history)
    ? raw.history.slice(0, historyLimit).map((h) => ({
        id: h.id ?? String(Date.now()),
        atGameTime: Number(h.atGameTime ?? 0),
        duration: Number(h.duration ?? 0),
        timeTo100e9: h.timeTo100e9 != null ? Number(h.timeTo100e9) : null,
        finalEnergy: big(h.finalEnergy ?? 0).toString(),
        peakEnergy: big(h.peakEnergy ?? 0).toString(),
        mlCount: Number(h.mlCount ?? 0),
        soCount: Number(h.soCount ?? 0),
        spGained: Number(h.spGained ?? 0),
        quarksGained: big(h.quarksGained ?? 0).toString(),
        cellsOwned: Math.max(0, Math.floor(Number(h.cellsOwned ?? 0) || 0)),
        quarksSpentOnCells: big(h.quarksSpentOnCells ?? 0).toString(),
        previousBuild: Array.isArray(h.previousBuild) ? h.previousBuild : [],
        newBuild: Array.isArray(h.newBuild) ? h.newBuild : [],
        rulesetVersion: String(h.rulesetVersion ?? base.rulesetVersion),
      }))
    : [];

  return {
    unlocked,
    decayActive,
    totalSp: Math.max(0, Math.floor(Number(raw.totalSp ?? 0) || 0)),
    activePerks,
    synthesisCount,
    quarks: big(raw.quarks ?? 0),
    lifetimeQuarks: big(raw.lifetimeQuarks ?? raw.quarks ?? 0),
    powerCells: Math.min(maxCells, Math.max(0, Math.floor(Number(raw.powerCells ?? 0) || 0))),
    totalQuarksSpentOnCells: big(raw.totalQuarksSpentOnCells ?? 0),
    peakEnergySinceSynthesis: big(raw.peakEnergySinceSynthesis ?? 0),
    milestone1e62Reached: Boolean(raw.milestone1e62Reached),
    milestone1e62Time: raw.milestone1e62Time != null ? Number(raw.milestone1e62Time) : null,
    particlesUnlocked: Boolean(raw.particlesUnlocked),
    generatorUnlockedAt: raw.generatorUnlockedAt != null ? Number(raw.generatorUnlockedAt) : null,
    singleClickAllocate: Boolean(raw.singleClickAllocate),
    resetSpOnNextSynthesis: Boolean(raw.resetSpOnNextSynthesis),
    automationV7Migrated: Boolean(raw.automationV7Migrated),
    history,
    records: {
      fastestSynthesisTime: raw.records?.fastestSynthesisTime != null ? Number(raw.records.fastestSynthesisTime) : null,
      highestSpSingleSynthesis: Math.max(0, Math.floor(Number(raw.records?.highestSpSingleSynthesis ?? 0) || 0)),
      highestQuarksPerMin: big(raw.records?.highestQuarksPerMin ?? 0),
      highestSpPerMin: Math.max(0, Number(raw.records?.highestSpPerMin ?? 0) || 0),
      iAmSpeedUnlocked: Boolean(raw.records?.iAmSpeedUnlocked),
      iAmSpeedTime: raw.records?.iAmSpeedTime != null ? Number(raw.records.iAmSpeedTime) : null,
      iAmSpeedUnlockedAt: raw.records?.iAmSpeedUnlockedAt != null ? Number(raw.records.iAmSpeedUnlockedAt) : null,
      iAmSpeedDisqualified: Boolean(raw.records?.iAmSpeedDisqualified),
      devTaintedRun: Boolean(raw.records?.devTaintedRun),
    },
    rulesetVersion: String(raw.rulesetVersion ?? base.rulesetVersion),
  };
}

function computeRamMaxUsefulUnitsForMigration(soCount, hasS7, config) {
  const S = Math.max(0, Math.floor(Number(soCount) || 0));
  const fo = config.facilityOptimization || config.setupOptimization || {};
  const alpha = fo.deviceEffectCoefficient ?? 1.35;
  const mode = fo.curveMode ?? "logarithmic";
  const D = mode === "exponential"
    ? (fo.deviceMultiplierBase ?? 1.09) ** S
    : 1 + alpha * Math.log1p(S);
  const ramCfg = config.devices?.ram ?? {};
  const bonusPerUnit = ramCfg.bonusPerUnit ?? 0.09;
  const cap = hasS7
    ? (config.science?.perks?.s7RamBonusCap ?? ramCfg.s7BonusCap ?? 5.0)
    : (ramCfg.defaultBonusCap ?? 3.0);
  const perUnit = bonusPerUnit * D;
  if (perUnit <= 0) return 0;
  return Math.ceil(cap / perUnit - 1e-12);
}

function normalizeStudyImproves(raw) {
  const oldBalances = { AImp: raw.improvements, AUpg: raw.upgrades };
  return Object.fromEntries(["AImp", "AUpg", "ARec", "ARed"].map((tier) => {
    const recorded = raw.studyImproves?.[tier];
    const algorithm = raw.algorithms?.[tier];
    const produced = algorithm?.produced ?? (recorded?.completions == null ? algorithm?.owned ?? oldBalances[tier] : 0);
    return [tier, {
      completions: Math.max(0, Number(recorded?.completions) || 0, Number(produced) || 0),
      claimed: Math.max(0, Number(recorded?.claimed) || 0),
    }];
  }));
}

export function normalizeState(raw = {}, config = {}, { isLegacyMigration = false, fallbackLanguage = "en" } = {}) {
  const initial = createInitialState(config);
  initial.settings.language = fallbackLanguage === "pt-BR" ? "pt-BR" : "en";
  if (!raw || typeof raw !== "object") return initial;

  // Migrate Overclocker state safely (detect pre-v5 saves where transistors were burned upfront)
  const rawOc = raw.devices?.overclocker ?? {};
  const ocActive = Boolean(rawOc.active);
  const hasNewOcFields = rawOc.initialTransistors !== undefined;
  const legacyPreDebited = ocActive && !hasNewOcFields && Number(rawOc.consumedTransistors ?? 0) > 0;
  const initialT = hasNewOcFields
    ? Math.max(0, Math.floor(Number(rawOc.initialTransistors) || 0))
    : Math.max(0, Math.floor(Number(rawOc.consumedTransistors) || 0));
  const consumedT = Math.min(initialT, Math.max(0, Math.floor(Number(rawOc.consumedTransistors) || 0)));
  const remainingDur = Math.max(0, Number(rawOc.remainingDuration ?? 0));
  const activeSec = Math.max(0, Number(rawOc.activeSeconds ?? 0));
  const ocDuration = hasNewOcFields
    ? Math.max(0, Number(rawOc.duration ?? (activeSec + remainingDur)))
    : Math.max(0, activeSec + remainingDur);
  const reservedT = legacyPreDebited
    ? 0
    : hasNewOcFields
      ? Math.max(0, Math.min(initialT - consumedT, Math.floor(Number(rawOc.reservedTransistors ?? (initialT - consumedT)) || 0)))
      : 0;
  const bonusDiv = config.devices?.overclocker?.bonusDivisor ?? 3;
  const frozenOverclockBonus = rawOc.frozenOverclockBonus !== undefined
    ? Number(rawOc.frozenOverclockBonus)
    : initialT > 0 ? 1 + initialT / bonusDiv : 1;

  // Explicitly drop obsolete energy-paid Power Cells / Power Modules fields (never convert to Quark-paid Cells!)
  const rawUnlocks = { ...(raw.unlocks ?? {}) };
  const hadLegacyHardDiskUnlock = Boolean(rawUnlocks.hardDisk);
  delete rawUnlocks.powerCell;
  delete rawUnlocks.powerModules;
  delete rawUnlocks.hardDisk;

  const science = normalizeScienceState(raw.science, config);
  const energyBig = big(raw.energy ?? initial.energy);
  const peakBig = big(raw.peakEnergy ?? initial.peakEnergy);
  const highestStoredBig = big(raw.stats?.highestStoredEnergy ?? energyBig);
  const genThresh = big(config.science?.generatorEnergyThreshold ?? 1e62);
  if (!science.milestone1e62Reached && (energyBig.gte(genThresh) || peakBig.gte(genThresh) || highestStoredBig.gte(genThresh))) {
    science.milestone1e62Reached = true;
    science.milestone1e62Time = Number(raw.stats?.gameTime ?? 0);
  }

  // Migrate Hard Disk -> RAM (1:1 capped at max useful units; buffer & drain discarded explicitly)
  const soCount = Math.max(0, Number(raw.facilityOptimizations ?? initial.facilityOptimizations));
  const hasS7 = science.activePerks.includes("s7");
  const rawHd = raw.devices?.hardDisks;
  const hasLegacyHd = Boolean(rawHd && typeof rawHd === "object" && raw.devices?.ram === undefined);
  let ramOwned = Math.max(0, Math.floor(Number(raw.devices?.ram?.owned ?? 0) || 0));
  let migrationNotice = raw.migrationNotice ?? null;

  if (hasLegacyHd) {
    const oldOwned = Math.max(0, Math.floor(Number(rawHd.owned ?? 0) || 0));
    const oldBuffer = Math.max(0, Number(rawHd.buffer ?? 0) || 0);
    const maxUseful = computeRamMaxUsefulUnitsForMigration(soCount, hasS7, config);
    ramOwned = Math.min(oldOwned, maxUseful);
    if (isLegacyMigration || oldOwned > 0 || oldBuffer > 0 || Number(raw.saveVersion ?? 0) < SAVE_VERSION) {
      migrationNotice = {
        fromVersion: Number(raw.saveVersion ?? 0),
        toVersion: SAVE_VERSION,
        hardDisksFound: oldOwned,
        ramGranted: ramOwned,
        maxUsefulAtSo: maxUseful,
        bufferDiscarded: oldBuffer,
        at: Date.now(),
        dismissed: false,
      };
    }
  } else if (isLegacyMigration && Number(raw.saveVersion ?? 0) < SAVE_VERSION && !migrationNotice) {
    migrationNotice = {
      fromVersion: Number(raw.saveVersion ?? 0),
      toVersion: SAVE_VERSION,
      hardDisksFound: 0,
      ramGranted: ramOwned,
      maxUsefulAtSo: computeRamMaxUsefulUnitsForMigration(soCount, hasS7, config),
      bufferDiscarded: 0,
      at: Date.now(),
      dismissed: false,
    };
  }

  // Always preserve peakEnergySinceSynthesis >= peakEnergy/energy when migrating from older saves
  const energyBigNow = big(raw.energy ?? initial.energy);
  const peakBigNow = big(raw.peakEnergy ?? initial.peakEnergy);
  if (big(science.peakEnergySinceSynthesis ?? 0).lt(peakBigNow)) {
    science.peakEnergySinceSynthesis = peakBigNow;
  }
  if (big(science.peakEnergySinceSynthesis ?? 0).lt(energyBigNow)) {
    science.peakEnergySinceSynthesis = energyBigNow;
  }

  // Idempotent v6 -> v7 Automation branch migration:
  // Remove legacy a1..a14 allocations and return their exact old SP cost to free SP (NEVER increasing totalSp or double-refunding).
  const rawSaveVer = Number(raw.saveVersion ?? 0);
  let refundedAutomationSp = 0;
  let removedAutomationPerks = [];
  if (rawSaveVer < 7 && !science.automationV7Migrated) {
    const kept = [];
    for (const id of science.activePerks) {
      if (Object.prototype.hasOwnProperty.call(LEGACY_V6_AUTOMATION_COSTS, id)) {
        refundedAutomationSp += LEGACY_V6_AUTOMATION_COSTS[id];
        removedAutomationPerks.push(id);
      } else {
        kept.push(id);
      }
    }
    science.activePerks = kept;
    science.automationV7Migrated = true;
    if (removedAutomationPerks.length > 0 && !migrationNotice) {
      migrationNotice = {
        fromVersion: rawSaveVer,
        toVersion: SAVE_VERSION,
        hardDisksFound: 0,
        ramGranted: ramOwned,
        maxUsefulAtSo: computeRamMaxUsefulUnitsForMigration(soCount, hasS7, config),
        bufferDiscarded: 0,
        refundedAutomationSp,
        removedAutomationPerks,
        message: `The Automation branch was redesigned. ${removedAutomationPerks.length} legacy Automation perk(s) were removed and ${refundedAutomationSp} SP returned to your free SP balance for redistribution.`,
        at: Date.now(),
        dismissed: false,
      };
    } else if (removedAutomationPerks.length > 0 && migrationNotice) {
      migrationNotice.refundedAutomationSp = refundedAutomationSp;
      migrationNotice.removedAutomationPerks = removedAutomationPerks;
    }
  } else {
    science.automationV7Migrated = true;
  }

  // Convert legacy 3 presets into Device Preset slots 1-3 if devicePresets not present yet
  let rawDevicePresets = raw.devicePresets;
  if (!Array.isArray(rawDevicePresets) && Array.isArray(raw.scienceAutomation?.presets)) {
    const defaults = createDefaultDevicePresets(config);
    rawDevicePresets = defaults.map((def, i) => {
      const legacy = raw.scienceAutomation.presets[i];
      if (!legacy) return def;
      return {
        ...def,
        name: legacy.name || def.name,
        weights: legacy.weights || def.weights,
      };
    });
  }

  // Always flatten quicksaveSnapshot to single depth so nested bloat can never persist
  const cleanSnapshot = sanitizeQuicksaveSnapshot(raw.quicksaveSnapshot);

  // Remap legacy automation entries hardDisk -> ram
  const rawAuto = raw.scienceAutomation;
  const remappedAuto = rawAuto && typeof rawAuto === "object"
    ? {
        ...rawAuto,
        buyOrder: Array.isArray(rawAuto.buyOrder)
          ? rawAuto.buyOrder.map((id) => (id === "hardDisk" ? "ram" : id))
          : undefined,
        buyEnabled: rawAuto.buyEnabled && typeof rawAuto.buyEnabled === "object"
          ? {
              ...rawAuto.buyEnabled,
              ...(rawAuto.buyEnabled.hardDisk !== undefined && rawAuto.buyEnabled.ram === undefined
                ? { ram: rawAuto.buyEnabled.hardDisk }
                : {}),
            }
          : undefined,
        buyLimits: rawAuto.buyLimits && typeof rawAuto.buyLimits === "object"
          ? {
              ...rawAuto.buyLimits,
              ...(rawAuto.buyLimits.hardDisk !== undefined && rawAuto.buyLimits.ram === undefined
                ? { ram: rawAuto.buyLimits.hardDisk }
                : {}),
            }
          : undefined,
        energyReserveDeviceId:
          rawAuto.energyReserveDeviceId === "hardDisk" ? "ram" : rawAuto.energyReserveDeviceId,
      }
    : rawAuto;

  const state = {
    ...initial,
    saveVersion: SAVE_VERSION,
    achievements: raw.achievements && typeof raw.achievements === "object" && !Array.isArray(raw.achievements) ? { ...raw.achievements } : {},
    energy: energyBig,
    peakEnergy: peakBig,
    computerLevel: Math.max(1, Number(raw.computerLevel ?? initial.computerLevel)),
    facilityOptimizations: soCount,

    algorithms: {
      AImp: {
        owned: Math.max(0, Number(raw.algorithms?.AImp?.owned ?? raw.improvements ?? 0)),
        produced: Math.max(0, Number(raw.algorithms?.AImp?.produced ?? 0)),
      },
      AUpg: {
        owned: Math.max(0, Number(raw.algorithms?.AUpg?.owned ?? raw.upgrades ?? 0)),
        produced: Math.max(0, Number(raw.algorithms?.AUpg?.produced ?? 0)),
      },
      ARec: {
        owned: Math.max(0, Number(raw.algorithms?.ARec?.owned ?? 0)),
        produced: Math.max(0, Number(raw.algorithms?.ARec?.produced ?? 0)),
      },
      ARed: {
        owned: Math.max(0, Number(raw.algorithms?.ARed?.owned ?? 0)),
        produced: Math.max(0, Number(raw.algorithms?.ARed?.produced ?? 0)),
      },
    },

    manualStudy: {
      target: raw.manualStudy?.target ?? null,
      elapsed: Number(raw.manualStudy?.elapsed ?? 0),
      active: Boolean(raw.manualStudy?.active),
    },
    manualStudies: {
      AImp: {
        active: Boolean(raw.manualStudies?.AImp?.active ?? (raw.manualStudy?.target === "AImp" && raw.manualStudy?.active)),
        elapsed: Number(raw.manualStudies?.AImp?.elapsed ?? (raw.manualStudy?.target === "AImp" ? raw.manualStudy?.elapsed : 0)),
      },
      AUpg: {
        active: Boolean(raw.manualStudies?.AUpg?.active ?? (raw.manualStudy?.target === "AUpg" && raw.manualStudy?.active)),
        elapsed: Number(raw.manualStudies?.AUpg?.elapsed ?? (raw.manualStudy?.target === "AUpg" ? raw.manualStudy?.elapsed : 0)),
      },
      ARec: {
        active: Boolean(raw.manualStudies?.ARec?.active ?? (raw.manualStudy?.target === "ARec" && raw.manualStudy?.active)),
        elapsed: Number(raw.manualStudies?.ARec?.elapsed ?? (raw.manualStudy?.target === "ARec" ? raw.manualStudy?.elapsed : 0)),
      },
      ARed: {
        active: Boolean(raw.manualStudies?.ARed?.active ?? (raw.manualStudy?.target === "ARed" && raw.manualStudy?.active)),
        elapsed: Number(raw.manualStudies?.ARed?.elapsed ?? (raw.manualStudy?.target === "ARed" ? raw.manualStudy?.elapsed : 0)),
      },
    },
    studyQueues: {
      AImp: Math.max(0, Number(raw.studyQueues?.AImp ?? 0)),
      AUpg: Math.max(0, Number(raw.studyQueues?.AUpg ?? 0)),
      ARec: Math.max(0, Number(raw.studyQueues?.ARec ?? 0)),
      ARed: Math.max(0, Number(raw.studyQueues?.ARed ?? 0)),
    },
    reservedInputs: {
      AImp: Math.max(0, Number(raw.reservedInputs?.AImp ?? 0)),
      AUpg: Math.max(0, Number(raw.reservedInputs?.AUpg ?? 0)),
      ARec: Math.max(0, Number(raw.reservedInputs?.ARec ?? 0)),
    },

    studyImproves: normalizeStudyImproves(raw),

    devices: {
      chips: {
        owned: Math.max(0, Number(raw.devices?.chips?.owned ?? raw.devices?.autoCalculators ?? 0)),
        allocations: {
          AImp: Math.max(0, Number(raw.devices?.chips?.allocations?.AImp ?? raw.devices?.autoCalculators ?? 0)),
          AUpg: Math.max(0, Number(raw.devices?.chips?.allocations?.AUpg ?? 0)),
          ARec: Math.max(0, Number(raw.devices?.chips?.allocations?.ARec ?? 0)),
          ARed: Math.max(0, Number(raw.devices?.chips?.allocations?.ARed ?? 0)),
        },
        enabled: {
          AImp: raw.devices?.chips?.enabled?.AImp !== false,
          AUpg: raw.devices?.chips?.enabled?.AUpg !== false,
          ARec: raw.devices?.chips?.enabled?.ARec !== false,
          ARed: raw.devices?.chips?.enabled?.ARed !== false,
        },
        timers: {
          AImp: Math.max(0, Number(raw.devices?.chips?.timers?.AImp ?? 0)),
          AUpg: Math.max(0, Number(raw.devices?.chips?.timers?.AUpg ?? 0)),
          ARec: Math.max(0, Number(raw.devices?.chips?.timers?.ARec ?? 0)),
          ARed: Math.max(0, Number(raw.devices?.chips?.timers?.ARed ?? 0)),
        },
      },
      transistorBoard: {
        owned: Boolean(raw.devices?.transistorBoard?.owned),
      },
      transistorsPurchased: Math.max(0, Number(raw.devices?.transistorsPurchased ?? 0)),
      transistorAllocations: {
        AImp: Math.max(0, Number(raw.devices?.transistorAllocations?.AImp ?? 0)),
        AUpg: Math.max(0, Number(raw.devices?.transistorAllocations?.AUpg ?? 0)),
        ARec: Math.max(0, Number(raw.devices?.transistorAllocations?.ARec ?? 0)),
        ARed: Math.max(0, Number(raw.devices?.transistorAllocations?.ARed ?? 0)),
      },
      microprocessor: {
        owned: Math.min(1, Math.max(0, Number(raw.devices?.microprocessor?.owned ?? 0))),
        target: raw.devices?.microprocessor?.target ?? "AImp",
        secondaryTarget: raw.devices?.microprocessor?.secondaryTarget ?? null,
      },
      overclocker: {
        owned: Math.max(0, Number(rawOc.owned ?? 0)),
        active: ocActive && remainingDur > 0,
        target: ocActive && remainingDur > 0 ? (rawOc.target ?? null) : null,
        initialTransistors: ocActive ? initialT : 0,
        reservedTransistors: ocActive && remainingDur > 0 ? reservedT : 0,
        consumedTransistors: ocActive ? consumedT : 0,
        duration: ocActive ? ocDuration : 0,
        activeSeconds: ocActive ? activeSec : 0,
        remainingDuration: ocActive ? remainingDur : 0,
        frozenMicroBase: Number(rawOc.frozenMicroBase ?? (config.devices?.microprocessor?.multiplierBase ?? 1.12)),
        frozenOverdrive: Boolean(rawOc.frozenOverdrive),
        frozenOverclockBonus,
        legacyPreDebited: ocActive && remainingDur > 0 ? legacyPreDebited : false,
      },
      crcGadget: {
        owned: Math.max(0, Number(raw.devices?.crcGadget?.owned ?? 0)),
      },
      capacitors: Math.max(0, Number(raw.devices?.capacitors ?? 0)),
      processors: Math.max(0, Number(raw.devices?.processors ?? 0)),
      ram: {
        owned: ramOwned,
      },
      backpropagator: {
        owned: Math.max(0, Number(raw.devices?.backpropagator?.owned ?? raw.devices?.backpropagator ?? 0)),
      },
      statisticsDisplay: {
        owned: Math.max(
          0,
          Number(
            raw.devices?.statisticsDisplay?.owned ??
              (typeof raw.devices?.statisticsDisplay === "number"
                ? raw.devices.statisticsDisplay
                : raw.devices?.statisticsDisplay === true
                  ? 1
                  : 0)
          )
        ),
      },
    },

    unlocks: (() => {
      const compLvl = Math.max(1, Number(raw.computerLevel ?? initial.computerLevel));
      const hadExistingHardware = Boolean(
        (raw.devices?.chips?.owned ?? raw.devices?.autoCalculators ?? 0) > 0 ||
        (raw.devices?.chips?.allocations?.AImp ?? 0) > 0 ||
        (raw.devices?.chips?.allocations?.AUpg ?? 0) > 0 ||
        (raw.devices?.chips?.allocations?.ARec ?? 0) > 0 ||
        (raw.devices?.chips?.allocations?.ARed ?? 0) > 0 ||
        raw.devices?.chips?.freePersistent?.AImp ||
        raw.devices?.chips?.freePersistent?.AUpg ||
        raw.devices?.chips?.freePersistent?.ARec ||
        raw.devices?.chips?.freePersistent?.ARed ||
        raw.devices?.transistorBoard?.owned ||
        (raw.devices?.transistorsPurchased ?? 0) > 0 ||
        (raw.devices?.microprocessor?.owned ?? 0) > 0 ||
        (raw.devices?.overclocker?.owned ?? 0) > 0 ||
        (raw.devices?.crcGadget?.owned ?? 0) > 0 ||
        (raw.devices?.capacitors ?? 0) > 0 ||
        (raw.devices?.processors ?? 0) > 0 ||
        ramOwned > 0 ||
        (raw.devices?.backpropagator?.owned ?? raw.devices?.backpropagator ?? 0) > 0 ||
        (raw.devices?.statisticsDisplay?.owned ?? (raw.devices?.statisticsDisplay === true ? 1 : 0)) > 0
      );
      const aUpgUnlocked = Boolean(
        rawUnlocks.AUpg ||
        compLvl >= 2 ||
        soCount >= 1 ||
        (raw.algorithms?.AUpg?.produced ?? 0) > 0 ||
        (raw.algorithms?.AUpg?.owned ?? 0) > 0 ||
        (raw.devices?.chips?.allocations?.AUpg ?? 0) > 0
      );
      const aRecUnlocked = Boolean(
        rawUnlocks.ARec ||
        compLvl >= 2 ||
        soCount >= 1 ||
        (raw.algorithms?.ARec?.produced ?? 0) > 0 ||
        (raw.algorithms?.ARec?.owned ?? 0) > 0 ||
        (raw.devices?.chips?.allocations?.ARec ?? 0) > 0
      );
      const devicesUnlocked = Boolean(
        rawUnlocks.devices ||
        rawUnlocks.chips ||
        compLvl >= 2 ||
        soCount >= 1 ||
        hadExistingHardware
      );
      return {
        ...initial.unlocks,
        ...rawUnlocks,
        AUpg: aUpgUnlocked,
        ARec: aRecUnlocked,
        devices: devicesUnlocked,
        chips: Boolean(rawUnlocks.chips || devicesUnlocked),
        ram: Boolean(rawUnlocks.ram || hadLegacyHardDiskUnlock || soCount >= 1 || ramOwned > 0),
        ARed: Boolean(rawUnlocks.ARed || soCount >= 2),
        backpropagator: Boolean(rawUnlocks.backpropagator || (raw.devices?.backpropagator?.owned > 0) || (raw.devices?.backpropagator > 0)),
        statisticsDisplay: Boolean(rawUnlocks.statisticsDisplay !== false),
      };
    })(),

    studyAffordedThisSo: (() => {
      const rawMap = raw.studyAffordedThisSo;
      if (rawMap && typeof rawMap === "object") {
        return {
          AUpg: Boolean(rawMap.AUpg),
          ARec: Boolean(rawMap.ARec),
          ARed: Boolean(rawMap.ARed || (raw.algorithms?.ARed?.owned ?? 0) > 0 || (raw.algorithms?.ARed?.produced ?? 0) > 0),
        };
      }
      return {
        AUpg: Boolean((raw.algorithms?.AUpg?.owned ?? 0) > 0 || (raw.algorithms?.AUpg?.produced ?? 0) > 0 || (Math.max(1, Number(raw.computerLevel ?? initial.computerLevel)) >= 2 && (raw.algorithms?.AImp?.owned ?? 0) >= 12)),
        ARec: Boolean((raw.algorithms?.ARec?.owned ?? 0) > 0 || (raw.algorithms?.ARec?.produced ?? 0) > 0 || (raw.algorithms?.AUpg?.owned ?? 0) >= 12),
        ARed: Boolean((raw.algorithms?.ARed?.owned ?? 0) > 0 || (raw.algorithms?.ARed?.produced ?? 0) > 0 || (raw.algorithms?.ARec?.owned ?? 0) >= 12),
      };
    })(),

    discovery: (() => {
      const compLvl = Math.max(1, Number(raw.computerLevel ?? initial.computerLevel));
      const highestLvl = Math.max(compLvl, Number(raw.stats?.highestComputerLevel ?? 1));
      const rawDisc = raw.discovery && typeof raw.discovery === "object" ? raw.discovery : null;
      const hadExistingHardware = Boolean(
        (raw.devices?.chips?.owned ?? raw.devices?.autoCalculators ?? 0) > 0 ||
        raw.devices?.transistorBoard?.owned ||
        (raw.devices?.crcGadget?.owned ?? 0) > 0 ||
        (raw.devices?.capacitors ?? 0) > 0 ||
        ramOwned > 0 ||
        (raw.devices?.statisticsDisplay?.owned ?? 0) > 0
      );
      const isReturning = Boolean(
        compLvl >= 2 ||
        highestLvl >= 2 ||
        soCount >= 1 ||
        science.unlocked ||
        science.synthesisCount > 0 ||
        hadExistingHardware ||
        (raw.stats?.totalPurchases ?? 0) > 0 ||
        (raw.stats?.gameTime ?? 0) > 60
      );
      const hadARec = Boolean(
        rawUnlocks.ARec ||
        compLvl >= 2 ||
        highestLvl >= 2 ||
        soCount >= 1 ||
        (raw.algorithms?.ARec?.produced ?? 0) > 0 ||
        (raw.algorithms?.ARec?.owned ?? 0) > 0
      );
      const hadARed = Boolean(
        rawUnlocks.ARed ||
        soCount >= 2 ||
        (raw.algorithms?.ARed?.produced ?? 0) > 0 ||
        (raw.algorithms?.ARed?.owned ?? 0) > 0
      );
      const hadDevices = Boolean(rawUnlocks.devices || rawUnlocks.chips || compLvl >= 2 || highestLvl >= 2 || soCount >= 1 || hadExistingHardware);
      const hadEnergyBar = Boolean(
        compLvl >= 2 ||
        highestLvl >= 2 ||
        (raw.stats?.totalMachineLearnings ?? 0) >= 1 ||
        soCount >= 1 ||
        science.unlocked ||
        science.synthesisCount > 0 ||
        hadExistingHardware ||
        (raw.stats?.totalPurchases ?? 0) > 0
      );
      const hadIntroDone = Boolean(raw.narrative?.introCompleted || isReturning);
      const hadFirstMlDone = Boolean(hadEnergyBar);
      const hadDevicesSeen = Boolean(hadDevices && ((raw.stats?.totalPurchases ?? 0) > 0 || hadExistingHardware));
      const hadBoardOwned = Boolean(
        raw.devices?.transistorBoard?.owned ||
        (raw.devices?.transistorsPurchased ?? 0) > 0 ||
        (raw.devices?.microprocessor?.owned ?? 0) > 0 ||
        soCount >= 1 ||
        science.unlocked ||
        science.synthesisCount > 0
      );
      const normTutMap = (src, fallback = {}) => ({
        beyondMl: Boolean(src?.beyondMl ?? (compLvl >= 3 || highestLvl >= 3 || soCount > 0)),
        gettingStarted: Boolean(src?.gettingStarted ?? fallback.gettingStarted),
        energyOrData: Boolean(src?.energyOrData ?? fallback.energyOrData),
        infrastructure: Boolean(src?.infrastructure ?? fallback.infrastructure),
        transistors: Boolean(src?.transistors ?? fallback.transistors),
      });
      const normFirstStudyMap = (src) => {
        const had = (tier) => Boolean(
          (raw.algorithms?.[tier]?.produced ?? 0) > 0 ||
          (raw.algorithms?.[tier]?.owned ?? 0) > 0 ||
          (raw.stats?.studiesCompleted?.[tier] ?? 0) > 0
        );
        return {
          AImp: Boolean(src?.AImp || had("AImp")),
          AUpg: Boolean(src?.AUpg || had("AUpg")),
          ARec: Boolean(src?.ARec || had("ARec")),
          ARed: Boolean(src?.ARed || had("ARed")),
        };
      };
      if (rawDisc) {
        return {
          ...createInitialDiscoveryState(),
          firstImprovementCompleted: Boolean(rawDisc.firstImprovementCompleted || rawDisc.firstStudiesPurchased?.AImp),
          machineLearningRevealed: Boolean(rawDisc.machineLearningRevealed || hadEnergyBar),
          aUpgUnlocked: Boolean(rawDisc.aUpgUnlocked || (rawDisc.aUpgUnlocked === undefined && (rawUnlocks.AUpg || hadARec))),
          aUpgAfforded: Boolean(rawDisc.aUpgAfforded),
          aRecUnlocked: Boolean(rawDisc.aRecUnlocked),
          aRecAfforded: Boolean(rawDisc.aRecAfforded),
          aRedUnlocked: Boolean(rawDisc.aRedUnlocked),
          aRedAfforded: Boolean(rawDisc.aRedAfforded),
          devicesUnlocked: Boolean(rawDisc.devicesUnlocked),
          arecAutoPurchased: Boolean(rawDisc.arecAutoPurchased ?? ((raw.devices?.chips?.allocations?.ARec ?? 0) >= 1 && !raw.devices?.chips?.freePersistent?.ARec)),
          soVisible: Boolean(rawDisc.soVisible),
          backpropUnlocked: Boolean(rawDisc.backpropUnlocked),
          energyPulsePending: Boolean(rawDisc.energyPulsePending),
          energyBarRevealed: Boolean(rawDisc.energyBarRevealed || hadEnergyBar),
          firstStudyLevelAvailable: Boolean(rawDisc.firstStudyLevelAvailable),
          firstTransistorBoardGranted: Boolean(rawDisc.firstTransistorBoardGranted || hadBoardOwned),
          autoCalculatorHighlights: Object.fromEntries(["AImp", "AUpg", "ARec", "ARed"].map((tier) => [tier, Number(rawDisc.autoCalculatorHighlights?.[tier] ?? ((raw.devices?.chips?.allocations?.[tier] ?? 0) > 0 ? 2 : 0))])),
          manualStudyClicks: Math.max(0, Math.floor(Number(rawDisc.manualStudyClicks ?? 0) || 0)),
          holdToStudyUsed: Boolean(rawDisc.holdToStudyUsed),
          hotkeyHintShown: Boolean(rawDisc.hotkeyHintShown),
          mechanicsVisited: Boolean(rawDisc.mechanicsVisited),
          devicesVisited: Boolean(rawDisc.devicesVisited),
          tutorialsUnlocked: normTutMap(rawDisc.tutorialsUnlocked, {
            gettingStarted: hadIntroDone,
            energyOrData: hadFirstMlDone,
            infrastructure: hadDevicesSeen,
            transistors: hadBoardOwned,
          }),
          tutorialsViewed: normTutMap(rawDisc.tutorialsViewed, {
            gettingStarted: hadIntroDone,
            energyOrData: hadFirstMlDone,
            infrastructure: hadDevicesSeen,
            transistors: hadBoardOwned,
          }),
          tutorialsAutoOpened: normTutMap(rawDisc.tutorialsAutoOpened, {
            gettingStarted: hadIntroDone,
            energyOrData: hadFirstMlDone,
            infrastructure: hadDevicesSeen,
            transistors: hadBoardOwned,
          }),
          firstStudiesPurchased: normFirstStudyMap(rawDisc.firstStudiesPurchased),
        };
      }
      return {
        firstImprovementCompleted: isReturning,
        machineLearningRevealed: hadEnergyBar,
        aUpgUnlocked: Boolean(rawUnlocks.AUpg || hadARec),
        aUpgAfforded: Boolean(isReturning || (raw.algorithms?.AImp?.owned ?? 0) >= 12 || (raw.algorithms?.AUpg?.produced ?? 0) > 0 || (raw.algorithms?.AUpg?.owned ?? 0) > 0),
        aRecUnlocked: hadARec,
        aRecAfforded: Boolean(hadARec && ((raw.algorithms?.AUpg?.owned ?? 0) >= 12 || (raw.algorithms?.ARec?.produced ?? 0) > 0 || (raw.algorithms?.ARec?.owned ?? 0) > 0)),
        aRedUnlocked: hadARed,
        aRedAfforded: Boolean(hadARed && ((raw.algorithms?.ARec?.owned ?? 0) >= 12 || (raw.algorithms?.ARed?.produced ?? 0) > 0 || (raw.algorithms?.ARed?.owned ?? 0) > 0)),
        devicesUnlocked: hadDevices,
        arecAutoPurchased: Boolean((raw.devices?.chips?.allocations?.ARec ?? 0) >= 1 && !raw.devices?.chips?.freePersistent?.ARec),
        soVisible: Boolean(compLvl >= 3 || highestLvl >= 3 || soCount >= 1),
        backpropUnlocked: Boolean(rawUnlocks.backpropagator || (raw.devices?.backpropagator?.owned ?? raw.devices?.backpropagator ?? 0) > 0),
        energyBarRevealed: hadEnergyBar,
        firstStudyLevelAvailable: Boolean(isReturning || (raw.studyImproves?.AImp?.claimed ?? 0) > 0),
        firstTransistorBoardGranted: hadBoardOwned,
        autoCalculatorHighlights: Object.fromEntries(["AImp", "AUpg", "ARec", "ARed"].map((tier) => [tier, (raw.devices?.chips?.allocations?.[tier] ?? 0) > 0 ? 2 : 0])),
        manualStudyClicks: 0,
        holdToStudyUsed: isReturning,
        hotkeyHintShown: isReturning,
        mechanicsVisited: false,
        devicesVisited: hadDevicesSeen,
        tutorialsUnlocked: {
          beyondMl: compLvl >= 3 || highestLvl >= 3 || soCount > 0,
          gettingStarted: hadIntroDone,
          energyOrData: hadFirstMlDone,
          infrastructure: hadDevicesSeen,
          transistors: hadBoardOwned,
        },
        tutorialsViewed: {
          beyondMl: compLvl >= 3 || highestLvl >= 3 || soCount > 0,
          gettingStarted: hadIntroDone,
          energyOrData: hadFirstMlDone,
          infrastructure: hadDevicesSeen,
          transistors: hadBoardOwned,
        },
        tutorialsAutoOpened: {
          beyondMl: compLvl >= 3 || highestLvl >= 3 || soCount > 0,
          gettingStarted: hadIntroDone,
          energyOrData: hadFirstMlDone,
          infrastructure: hadDevicesSeen,
          transistors: hadBoardOwned,
        },
        firstStudiesPurchased: normFirstStudyMap(null),
      };
    })(),

    mechanicsDiscovered: Array.isArray(raw.mechanicsDiscovered)
      ? Array.from(new Set(raw.mechanicsDiscovered.filter((id) => typeof id === "string" && id.length > 0 && id.length <= 64)))
      : [],

    telemetryMilestones: (() => {
      if (raw.telemetryMilestones && typeof raw.telemetryMilestones === "object" && !Array.isArray(raw.telemetryMilestones)) {
        const out = {};
        for (const [k, v] of Object.entries(raw.telemetryMilestones)) {
          if (k && k !== "__proto__" && k !== "constructor" && k !== "prototype" && v) {
            out[k] = true;
          }
        }
        return out;
      }
      // Conservative seed for existing saves so migrations never emit retroactive first_* events
      const out = {};
      const compLvl = Math.max(1, Number(raw.computerLevel ?? 1));
      const highestLvl = Math.max(compLvl, Number(raw.stats?.highestComputerLevel ?? 1));
      if ((raw.stats?.studiesCompleted?.AImp ?? raw.algorithms?.AImp?.produced ?? 0) > 0) {
        out.first_manual_study = true;
        out.first_aimp = true;
      }
      if (rawUnlocks.AUpg || (raw.stats?.studiesCompleted?.AUpg ?? raw.algorithms?.AUpg?.produced ?? 0) > 0 || (raw.algorithms?.AUpg?.owned ?? 0) > 0) {
        out.aupg_discovered = true;
      }
      if ((raw.stats?.studiesCompleted?.AUpg ?? raw.algorithms?.AUpg?.produced ?? 0) > 0 || (raw.algorithms?.AUpg?.owned ?? 0) > 0) out.first_aupg = true;
      if (rawUnlocks.ARec || (raw.stats?.studiesCompleted?.ARec ?? raw.algorithms?.ARec?.produced ?? 0) > 0 || (raw.algorithms?.ARec?.owned ?? 0) > 0) {
        out.arec_discovered = true;
      }
      if ((raw.studyImproves?.AImp?.claimed ?? 0) > 0 || (raw.studyImproves?.AUpg?.claimed ?? 0) > 0 || (raw.studyImproves?.ARec?.claimed ?? 0) > 0 || (raw.studyImproves?.ARed?.claimed ?? 0) > 0) out.first_study_level = true;
      if (compLvl >= 2 || highestLvl >= 2 || soCount >= 1) {
        out.ml_discovered = true;
        out.first_ml = true;
        out.devices_unlocked = true;
        out.ml2_reached = true;
      }
      if (compLvl >= 3 || highestLvl >= 3 || soCount >= 1) out.ml3_reached = true;
      if (compLvl >= 6 || highestLvl >= 6 || soCount >= 1) out.ml6_reached = true;
      if ((raw.devices?.chips?.owned ?? 0) > 0) out.first_autocalc_purchase = true;
      if ((raw.devices?.chips?.allocations?.ARec ?? 0) > 0) out.arec_autocalc_purchase = true;
      if ((raw.stats?.studiesCompleted?.ARec ?? raw.algorithms?.ARec?.produced ?? 0) > 0 || (raw.algorithms?.ARec?.owned ?? 0) > 0) out.first_arec_study = true;
      if (raw.devices?.transistorBoard?.owned) out.first_transistor_board = true;
      if ((raw.devices?.transistorsPurchased ?? 0) > 0) out.first_transistor = true;
      if (raw.narrative?.ml2AutomationCompleted || compLvl >= 3 || highestLvl >= 3 || soCount >= 1 || science.unlocked) out.ml2_narrative_shown = true;
      if ((raw.stats?.totalPurchases ?? 0) > 0) out.first_devices_visit = true;
      if (compLvl >= 2 || soCount >= 1 || science.unlocked || (raw.stats?.gameTime ?? 0) > 60) {
        out.first_continuous_study = true;
        out.hotkey_hint_shown = true;
      }
      return out;
    })(),

    science,
    scienceAutomation: normalizeScienceAutomation(remappedAuto, config),
    devicePresets: normalizeDevicePresets(rawDevicePresets, config),
    challenges: normalizeChallengesState(raw.challenges, science.unlocked),

    narrative: (() => {
      const compLvl = Math.max(1, Number(raw.computerLevel ?? 1));
      const highestLvl = Math.max(compLvl, Number(raw.stats?.highestComputerLevel ?? 1));
      const hadAnyMl = Boolean(
        compLvl >= 2 ||
        highestLvl >= 2 ||
        (raw.stats?.totalMachineLearnings ?? 0) >= 1 ||
        soCount >= 1 ||
        science.unlocked ||
        science.synthesisCount > 0
      );
      const hadAnyAImp = Boolean(
        raw.discovery?.firstImprovementCompleted ||
        (raw.algorithms?.AImp?.produced ?? 0) > 0 ||
        (raw.algorithms?.AImp?.owned ?? 0) > 0 ||
        (raw.stats?.studiesCompleted?.AImp ?? 0) > 0 ||
        hadAnyMl
      );
      const hadAnyAUpg = Boolean(
        rawUnlocks.AUpg ||
        raw.discovery?.aUpgUnlocked ||
        (raw.algorithms?.AUpg?.produced ?? 0) > 0 ||
        (raw.algorithms?.AUpg?.owned ?? 0) > 0 ||
        (raw.stats?.studiesCompleted?.AUpg ?? 0) > 0 ||
        hadAnyMl
      );
      const hadAnyARec = Boolean(
        rawUnlocks.ARec ||
        raw.discovery?.aRecUnlocked ||
        (raw.algorithms?.ARec?.produced ?? 0) > 0 ||
        (raw.algorithms?.ARec?.owned ?? 0) > 0 ||
        (raw.stats?.studiesCompleted?.ARec ?? 0) > 0 ||
        hadAnyMl
      );
      const hadAnyDevicesVisit = Boolean(
        raw.discovery?.devicesVisited ||
        (raw.stats?.totalPurchases ?? 0) > 0 ||
        (raw.devices?.chips?.owned ?? 0) > 0 ||
        (raw.devices?.crcGadget?.owned ?? 0) > 0 ||
        (raw.devices?.capacitors ?? 0) > 0 ||
        ramOwned > 0 ||
        soCount >= 1 ||
        science.unlocked
      );
      const hadAnyBoard = Boolean(
        raw.discovery?.firstTransistorBoardGranted ||
        raw.devices?.transistorBoard?.owned ||
        (raw.devices?.transistorsPurchased ?? 0) > 0 ||
        (raw.devices?.microprocessor?.owned ?? 0) > 0 ||
        soCount >= 1 ||
        science.unlocked
      );
      const hadMl2Auto = Boolean(
        compLvl >= 3 ||
        highestLvl >= 3 ||
        (raw.devices?.chips?.allocations?.ARec ?? 0) >= 1 ||
        soCount >= 1 ||
        science.unlocked ||
        science.synthesisCount > 0
      );
      return {
        ml3NarrativeCompleted: Boolean(raw.narrative?.ml3NarrativeCompleted ?? (compLvl >= 3 || highestLvl >= 3 || soCount > 0)),
        introCompleted: raw.narrative?.introCompleted !== undefined
          ? Boolean(raw.narrative.introCompleted)
          : (Number(raw.stats?.gameTime ?? 0) > 0 || energyBig.gt(0) || compLvl > 1),
        firstAImpCompleted: raw.narrative?.firstAImpCompleted !== undefined
          ? Boolean(raw.narrative.firstAImpCompleted)
          : hadAnyAImp,
        firstAImpRate: raw.narrative?.firstAImpRate != null ? Number(raw.narrative.firstAImpRate) : null,
        aUpgDiscoveryCompleted: raw.narrative?.aUpgDiscoveryCompleted !== undefined
          ? Boolean(raw.narrative.aUpgDiscoveryCompleted)
          : hadAnyAUpg,
        aRecDiscoveryCompleted: raw.narrative?.aRecDiscoveryCompleted !== undefined
          ? Boolean(raw.narrative.aRecDiscoveryCompleted)
          : hadAnyARec,
        aRecVariant: raw.narrative?.aRecVariant === "energy-already-reached"
          ? "energy-already-reached"
          : raw.narrative?.aRecVariant === "default"
            ? "default"
            : null,
        mlOnlineCompleted: raw.narrative?.mlOnlineCompleted !== undefined
          ? Boolean(raw.narrative.mlOnlineCompleted)
          : hadAnyMl,
        firstMlCompleted: raw.narrative?.firstMlCompleted !== undefined
          ? Boolean(raw.narrative.firstMlCompleted)
          : hadAnyMl,
        firstDevicesCompleted: raw.narrative?.firstDevicesCompleted !== undefined
          ? Boolean(raw.narrative.firstDevicesCompleted)
          : hadAnyDevicesVisit,
        firstTransistorBoardCompleted: raw.narrative?.firstTransistorBoardCompleted !== undefined
          ? Boolean(raw.narrative.firstTransistorBoardCompleted)
          : hadAnyBoard,
        ml2AutomationCompleted: raw.narrative?.ml2AutomationCompleted !== undefined
          ? Boolean(raw.narrative.ml2AutomationCompleted)
          : hadMl2Auto,
        so1Completed: raw.narrative?.so1Completed !== undefined
          ? Boolean(raw.narrative.so1Completed)
          : (soCount >= 1),
        so2Completed: raw.narrative?.so2Completed !== undefined
          ? Boolean(raw.narrative.so2Completed)
          : (soCount >= 2),
        energy100e9Completed: raw.narrative?.energy100e9Completed !== undefined
          ? Boolean(raw.narrative.energy100e9Completed)
          : (energyBig.gte(100e9) || highestStoredBig.gte(100e9)),
        synthTeaserUnlocked: raw.narrative?.synthTeaserUnlocked !== undefined
          ? Boolean(raw.narrative.synthTeaserUnlocked)
          : (energyBig.gte(100e9) || highestStoredBig.gte(100e9)),
        firstSynthesisCompleted: raw.narrative?.firstSynthesisCompleted !== undefined
          ? Boolean(raw.narrative.firstSynthesisCompleted)
          : Boolean(science.synthesisCount > 0),
        quantumRevealCompleted: raw.narrative?.quantumRevealCompleted !== undefined
          ? Boolean(raw.narrative.quantumRevealCompleted)
          : Boolean((science.totalSp ?? 0) >= (config.science?.quantumRevealSp ?? 5)),
        particleGeneratorCompleted: Boolean(raw.narrative?.particleGeneratorCompleted || science.particlesUnlocked),
        iAmSpeedNotified: Boolean(raw.narrative?.iAmSpeedNotified || science.records?.iAmSpeedUnlocked),
      };
    })(),

    stats: {
      gameTime: Number(raw.stats?.gameTime ?? 0),
      totalEnergyProduced: big(raw.stats?.totalEnergyProduced ?? 0),
      totalEnergyProducedEra: big(raw.stats?.totalEnergyProducedEra ?? raw.stats?.totalEnergyProduced ?? 0),
      totalDecayLoss: big(raw.stats?.totalDecayLoss ?? 0),
      decayLossEra: big(raw.stats?.decayLossEra ?? 0),
      timeInCurrentEra: Number(raw.stats?.timeInCurrentEra ?? raw.stats?.gameTime ?? 0),
      timeSinceLastSO: Number(raw.stats?.timeSinceLastSO ?? raw.stats?.gameTime ?? 0),
      timeSinceLastML: Number(raw.stats?.timeSinceLastML ?? 0),
      lastMlDuration: raw.stats?.lastMlDuration != null ? Number(raw.stats.lastMlDuration) : null,
      lastSoDuration: raw.stats?.lastSoDuration != null ? Number(raw.stats.lastSoDuration) : null,
      mlTimesHistory: Array.isArray(raw.stats?.mlTimesHistory) ? raw.stats.mlTimesHistory.slice(0, 20) : [],
      soTimesHistory: Array.isArray(raw.stats?.soTimesHistory) ? raw.stats.soTimesHistory.slice(0, 20) : [],
      highestComputerLevel: Math.max(1, Number(raw.stats?.highestComputerLevel ?? raw.computerLevel ?? 1)),
      highestStoredEnergy: highestStoredBig,
      highestGrossEnergyRate: big(raw.stats?.highestGrossEnergyRate ?? 0),
      totalPurchases: Number(raw.stats?.totalPurchases ?? 0),
      totalMachineLearnings: Number(raw.stats?.totalMachineLearnings ?? 0),
      totalMachineLearningsEra: Number(raw.stats?.totalMachineLearningsEra ?? raw.stats?.totalMachineLearnings ?? 0),
      totalFacilityOptimizations: Number(raw.stats?.totalFacilityOptimizations ?? soCount),
      studiesCompleted: {
        AImp: Math.max(0, Number(raw.stats?.studiesCompleted?.AImp ?? raw.algorithms?.AImp?.produced ?? 0)),
        AUpg: Math.max(0, Number(raw.stats?.studiesCompleted?.AUpg ?? raw.algorithms?.AUpg?.produced ?? 0)),
        ARec: Math.max(0, Number(raw.stats?.studiesCompleted?.ARec ?? raw.algorithms?.ARec?.produced ?? 0)),
        ARed: Math.max(0, Number(raw.stats?.studiesCompleted?.ARed ?? raw.algorithms?.ARed?.produced ?? 0)),
      },
      fastest100e9Time: raw.stats?.fastest100e9Time != null ? Number(raw.stats.fastest100e9Time) : null,
      run100e9Time: raw.stats?.run100e9Time != null ? Number(raw.stats.run100e9Time) : null,
      overclocker: {
        totalActivations: Math.max(0, Math.floor(Number(raw.stats?.overclocker?.totalActivations ?? 0) || 0)),
        totalActiveSeconds: Math.max(0, Number(raw.stats?.overclocker?.totalActiveSeconds ?? 0) || 0),
        totalTransistorsConsumed: Math.max(0, Math.floor(Number(raw.stats?.overclocker?.totalTransistorsConsumed ?? 0) || 0)),
      },
      automation: {
        cyclesExecuted: Math.max(0, Math.floor(Number(raw.stats?.automation?.cyclesExecuted ?? 0) || 0)),
        autoBuyActions: Math.max(0, Math.floor(Number(raw.stats?.automation?.autoBuyActions ?? 0) || 0)),
        autoBuyUnits: Math.max(0, Math.floor(Number(raw.stats?.automation?.autoBuyUnits ?? 0) || 0)),
        autoMlCount: Math.max(0, Math.floor(Number(raw.stats?.automation?.autoMlCount ?? 0) || 0)),
        autoSoCount: Math.max(0, Math.floor(Number(raw.stats?.automation?.autoSoCount ?? 0) || 0)),
        autoReallocations: Math.max(0, Math.floor(Number(raw.stats?.automation?.autoReallocations ?? 0) || 0)),
        autoPresetChanges: Math.max(0, Math.floor(Number(raw.stats?.automation?.autoPresetChanges ?? 0) || 0)),
        autoBackpropBuys: Math.max(0, Math.floor(Number(raw.stats?.automation?.autoBackpropBuys ?? 0) || 0)),
      },
    },

    ui: {
      ...initial.ui,
      ...(raw.ui ?? {}),
      guidanceExpanded: raw.ui?.guidanceExpanded !== false,
      milestonesExpanded: raw.ui?.milestonesExpanded !== false,
    },

    settings: {
      notation: ["engineering", "engineering_num", "alpha"].includes(raw.settings?.notation)
        ? raw.settings.notation
        : ["engineering", "engineering_num", "alpha"].includes(raw.ui?.notation)
          ? raw.ui.notation
          : "engineering_num",
      theme: ["default", "obsidian", "matrix"].includes(raw.settings?.theme)
        ? raw.settings.theme
        : "default",
      autosaveIntervalSeconds: (() => {
        const v = Number(raw.settings?.autosaveIntervalSeconds);
        if (!Number.isFinite(v)) return 5;
        if (v <= 0) return 0;
        return Math.min(300, Math.max(1, Math.floor(v)));
      })(),
      offlineAccuracy: normalizeOfflineAccuracy(raw.settings?.offlineAccuracy),
      hotkeys: normalizeHotkeys(raw.settings?.hotkeys),
      showMobileHotkeys: raw.settings?.showMobileHotkeys !== undefined
        ? Boolean(raw.settings.showMobileHotkeys)
        : true,
      autoOpenTutorials: raw.settings?.autoOpenTutorials !== undefined
        ? Boolean(raw.settings.autoOpenTutorials)
        : true,
      language: ["en", "pt-BR"].includes(raw.settings?.language)
        ? raw.settings.language
        : initial.settings.language,
    },

    devMode: raw.devMode !== undefined ? Boolean(raw.devMode) : false,
    gameSpeed: Number(raw.gameSpeed ?? 1.0),
    auditLogs: Array.isArray(raw.auditLogs) ? raw.auditLogs.slice(-50) : [],
    quicksaveSnapshot: cleanSnapshot,
    lastSavedAt: Number.isFinite(Number(raw.lastSavedAt)) ? Number(raw.lastSavedAt) : Date.now(),
    log: Array.isArray(raw.log) ? raw.log : [],
    lastOfflineSummary: raw.lastOfflineSummary ?? null,
    migrationNotice,
  };

  syncOpeningDiscoveries(state, { inferPreviousProgress: raw.discovery?.machineLearningRevealed === undefined });
  state.narrative.storyHistory = normalizeStoryHistory(raw, state, config);
  const discoveredBackpropagation = state.narrative.storyHistory.includes("backpropagation");
  state.narrative.backpropagationPending = discoveredBackpropagation && raw.narrative?.backpropagationPending === true;
  state.narrative.backpropagationHighlightPending = discoveredBackpropagation &&
    !state.narrative.backpropagationPending && raw.narrative?.backpropagationHighlightPending === true;
  return state;
}

export function deserializeState(raw, config) {
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  return normalizeState(raw, config);
}

export function serializeState(state) {
  return JSON.stringify(state, (key, value) => {
    if (key === "quicksaveSnapshot") {
      return sanitizeQuicksaveSnapshot(value);
    }
    if (value instanceof BigNum) {
      return value.toString();
    }
    return value;
  });
}
