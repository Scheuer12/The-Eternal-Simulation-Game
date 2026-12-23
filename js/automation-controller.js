/**
 * automation-controller.js
 * Deterministic cycle-based Science Automation (new a1..a14), 5 Device Presets (EC01),
 * 5 Automation Profiles (a11), Rule Engine (a6/a9), and Safe Backpropagator (a8).
 * Never runs setInterval per perk; driven strictly by simulation clock inside GameEngine.
 */

import { big } from "./numeric.js";
import { hasSciencePerk } from "./science-tree.js";
import { getElement, evaluateElement } from "./component-registry.js";
import {
  calculateRamMaxUsefulUnits,
  calculateBackpropagatorDetails,
  calculateBackpropagatorARedCost,
} from "./formulas.js";
import { checkChallengeActionAllowed } from "./challenges.js";

// Excludes Transistors, Backpropagator, Power Cells, and resets (a1 spec)
export const AUTOMATION_DEVICE_ORDER = Object.freeze([
  "crcGadget",
  "autoCalculator_AImp",
  "autoCalculator_AUpg",
  "autoCalculator_ARec",
  "autoCalculator_ARed",
  "transistorBoard",
  "microprocessor",
  "overclocker",
  "capacitor",
  "processor",
  "ram",
  "statisticsDisplay",
]);

export const STUDY_TIE_BREAK = Object.freeze(["AImp", "AUpg", "ARec", "ARed"]);

export const RULE_TRIGGER_TYPES = Object.freeze([
  { id: "timeSinceMl", label: "Time since ML (s)" },
  { id: "timeSinceSo", label: "Time since SO (s)" },
  { id: "timeSinceSynth", label: "Time since Synthesis (s)" },
  { id: "storedEnergy", label: "Stored Energy (J)" },
  { id: "grossEnergyEra", label: "Gross Energy since Synthesis (J)" },
  { id: "studyBalance", label: "Selected Study balance" },
  { id: "studyLevel", label: "Selected Study Level" },
  { id: "computerLevel", label: "Machine Learning (ML)" },
  { id: "soStage", label: "Setup Optimization (SO)" },
]);

export const RULE_SCOPES = Object.freeze([
  { id: "ml", label: "Once per ML" },
  { id: "so", label: "Once per SO" },
  { id: "synthesis", label: "Once per Synthesis" },
]);

export const DEFAULT_DEVICE_PRESETS = Object.freeze([
  { name: "Push Energy", weights: { AImp: 70, AUpg: 20, ARec: 8, ARed: 2 }, microTarget: "AImp", secondaryTarget: null },
  { name: "Balanced", weights: { AImp: 40, AUpg: 30, ARec: 20, ARed: 10 }, microTarget: "AImp", secondaryTarget: null },
  { name: "Equal Split", weights: { AImp: 25, AUpg: 25, ARec: 25, ARed: 25 }, microTarget: "AImp", secondaryTarget: null },
  { name: "Deep Push", weights: { AImp: 10, AUpg: 20, ARec: 30, ARed: 40 }, microTarget: "ARed", secondaryTarget: null },
  { name: "Custom Slot 5", weights: { AImp: 25, AUpg: 25, ARec: 25, ARed: 25 }, microTarget: "AImp", secondaryTarget: null },
]);

export function createDefaultDevicePresets(config = {}) {
  const fromCfg = config.science?.automation?.defaultPresets;
  const slots = [];
  for (let i = 0; i < 5; i += 1) {
    const src = (Array.isArray(fromCfg) && fromCfg[i]) ? fromCfg[i] : DEFAULT_DEVICE_PRESETS[i];
    slots.push({
      name: src?.name || `Preset ${i + 1}`,
      weights: normalizeWeightsTo100(src?.weights ?? { AImp: 25, AUpg: 25, ARec: 25, ARed: 25 }),
      microTarget: STUDY_TIE_BREAK.includes(src?.microTarget) ? src.microTarget : "AImp",
      secondaryTarget: STUDY_TIE_BREAK.includes(src?.secondaryTarget) && src.secondaryTarget !== src.microTarget
        ? src.secondaryTarget
        : null,
    });
  }
  return slots;
}

export function normalizeWeightsTo100(rawWeights = {}) {
  const w = {
    AImp: Math.max(0, Math.floor(Number(rawWeights?.AImp ?? 0) || 0)),
    AUpg: Math.max(0, Math.floor(Number(rawWeights?.AUpg ?? 0) || 0)),
    ARec: Math.max(0, Math.floor(Number(rawWeights?.ARec ?? 0) || 0)),
    ARed: Math.max(0, Math.floor(Number(rawWeights?.ARed ?? 0) || 0)),
  };
  const sum = w.AImp + w.AUpg + w.ARec + w.ARed;
  if (sum === 100) return w;
  if (sum <= 0) return { AImp: 25, AUpg: 25, ARec: 25, ARed: 25 };
  const exact = STUDY_TIE_BREAK.map((t, idx) => {
    const val = (100 * w[t]) / sum;
    return { t, floor: Math.floor(val), frac: val - Math.floor(val), idx };
  });
  let assigned = exact.reduce((s, e) => s + e.floor, 0);
  exact.sort((a, b) => (Math.abs(b.frac - a.frac) > 1e-12 ? b.frac - a.frac : a.idx - b.idx));
  const out = {};
  for (const e of exact) out[e.t] = e.floor;
  for (let i = 0; assigned < 100; i += 1) {
    out[exact[i % exact.length].t] += 1;
    assigned += 1;
  }
  return out;
}

export function normalizeDevicePresets(raw = null, config = {}) {
  const base = createDefaultDevicePresets(config);
  if (!Array.isArray(raw)) return base;
  return base.map((def, i) => {
    const src = raw[i];
    if (!src || typeof src !== "object") return def;
    const microTarget = STUDY_TIE_BREAK.includes(src.microTarget) ? src.microTarget : def.microTarget;
    const secondaryTarget = STUDY_TIE_BREAK.includes(src.secondaryTarget) && src.secondaryTarget !== microTarget
      ? src.secondaryTarget
      : null;
    return {
      name: typeof src.name === "string" && src.name.trim() ? src.name.trim().slice(0, 32) : def.name,
      weights: normalizeWeightsTo100(src.weights ?? def.weights),
      microTarget,
      secondaryTarget,
    };
  });
}

export function createDefaultAutomationProfileSnapshot(name = "Profile 1") {
  const buyLimits = {};
  const buyModes = {};
  const buyEnabled = {};
  const deviceConditions = {};
  for (const id of AUTOMATION_DEVICE_ORDER) {
    buyLimits[id] = null;
    buyModes[id] = "unit";
    buyEnabled[id] = true;
    deviceConditions[id] = { startTrigger: null, startValue: null, stopTrigger: null, stopValue: null };
  }
  return {
    name,
    buyOrder: [...AUTOMATION_DEVICE_ORDER],
    buyEnabled,
    buyLimits,
    buyModes,
    deviceConditions,
    energyReserveEnabled: false,
    energyReserveDeviceId: null,
    activePresetIndex: 0,
    transistorBuyEnabled: false,
    transistorAllocEnabled: false,
    transistorBuyMode: "unit",
    transistorCap: null,
    transistorSingleTarget: "AImp",
    backpropEnabled: false,
    backpropMode: "safe", // 'safe' | 'immediate' | 'reserved'
    backpropCap: 12,
    backpropReserveARed: 1500,
    autoMlEnabled: false,
    autoMlMaxBySo: { "0": 6, "1": 9, "2": 12, "3": 15 },
    autoMlMinInterval: 0,
    autoSoEnabled: false,
    autoSoMax: 3,
    autoSoMinMl: 6,
    autoSoMinInterval: 0,
    autoSoStopEnergy: null,
    cycleOverrideMs: null,
    rules: [],
  };
}

export function createDefaultScienceAutomation(config = {}) {
  const baseProfile = createDefaultAutomationProfileSnapshot("Profile 1");
  const profiles = [];
  for (let i = 0; i < 5; i += 1) {
    profiles.push(createDefaultAutomationProfileSnapshot(`Profile ${i + 1}`));
  }
  const autoCfg = config.science?.automation ?? {};
  const legacyPresets = (autoCfg.defaultPresets ?? DEFAULT_DEVICE_PRESETS.slice(0, 3)).map((p, idx) => ({
    name: p.name || `Preset ${idx + 1}`,
    weights: {
      AImp: Math.max(0, Math.floor(p.weights?.AImp ?? 25)),
      AUpg: Math.max(0, Math.floor(p.weights?.AUpg ?? 25)),
      ARec: Math.max(0, Math.floor(p.weights?.ARec ?? 25)),
      ARed: Math.max(0, Math.floor(p.weights?.ARed ?? 25)),
    },
  }));

  return {
    masterEnabled: false,
    cycleAccumulator: 0,
    cycleOverrideMs: null, // Optional slower cycle override (never faster than global!)
    autoBuyerEnabled: false,
    buyMode: "unit", // legacy fallback
    buyOrder: baseProfile.buyOrder,
    buyEnabled: baseProfile.buyEnabled,
    buyLimits: baseProfile.buyLimits,
    buyModes: baseProfile.buyModes,
    deviceConditions: baseProfile.deviceConditions,
    energyReserveEnabled: false,
    energyReserveDeviceId: null,
    // Legacy presets kept synced for backward compat
    presets: legacyPresets,
    activePresetIndex: 0,
    // a3: Transistor buy & alloc split
    autoAllocationEnabled: false,
    transistorBuyEnabled: false,
    transistorAllocEnabled: false,
    transistorBuyMode: "unit",
    transistorCap: null,
    transistorSingleTarget: "AImp",
    // a6 / a9: Rules & scope-once execution tracking
    rulesEnabled: false,
    rules: [],
    firedRuleKeys: {}, // { [ruleId]: "ml:5" | "so:2" | "syn:3" }
    // a8: Auto Backpropagation
    backpropEnabled: false,
    backpropMode: "safe", // 'safe' | 'immediate' | 'reserved'
    backpropCap: 12,
    backpropReserveARed: 1500,
    // a11: 5 full Automation Profiles
    profiles,
    activeProfileIndex: 0,
    // a12: Auto ML
    autoMlEnabled: false,
    targetMlLevel: 6,
    autoMlMaxBySo: { "0": 6, "1": 9, "2": 12, "3": 15 },
    autoMlMinInterval: 0,
    // a13: Auto SO
    autoSoEnabled: false,
    targetSoLevel: 3,
    autoSoMax: 3,
    autoSoMinMl: 6,
    autoSoMinInterval: 0,
    autoSoStopEnergy: null,
    // Legacy routing fields kept inert
    autoRoutingEnabled: false,
    routingRules: {},
    lastRoutedSo: null,
    lastResults: {
      buyer: "Idle",
      allocation: "Idle",
      rules: "Idle",
      backprop: "Idle",
      ml: "Idle",
      so: "Idle",
      routing: "Idle",
    },
    ruleWaitReasons: {},
  };
}

function normalizeRule(r, idx) {
  if (!r || typeof r !== "object") return null;
  const action = ["switchPreset", "switchMicroTarget", "switchSecondaryTarget"].includes(r.action)
    ? r.action
    : "switchPreset";
  const trigger = RULE_TRIGGER_TYPES.some((t) => t.id === r.trigger) ? r.trigger : "soStage";
  const op = [">=", "<=", ">", "<", "=="].includes(r.op) ? r.op : ">=";
  const scope = ["ml", "so", "synthesis"].includes(r.scope) ? r.scope : "so";
  return {
    id: typeof r.id === "string" && r.id ? r.id : `rule-${idx + 1}`,
    enabled: r.enabled !== false,
    action,
    targetValue: r.targetValue ?? (action === "switchPreset" ? 0 : "AImp"),
    trigger,
    studyTarget: STUDY_TIE_BREAK.includes(r.studyTarget) ? r.studyTarget : "AImp",
    op,
    value: Number.isFinite(Number(r.value)) ? Number(r.value) : 0,
    scope,
  };
}

export function normalizeScienceAutomation(raw = null, config = {}) {
  const base = createDefaultScienceAutomation(config);
  if (!raw || typeof raw !== "object") return base;

  const buyOrder = Array.isArray(raw.buyOrder)
    ? [
        ...raw.buyOrder.filter((id) => AUTOMATION_DEVICE_ORDER.includes(id)),
        ...AUTOMATION_DEVICE_ORDER.filter((id) => !raw.buyOrder.includes(id)),
      ]
    : base.buyOrder;

  const buyEnabled = { ...base.buyEnabled };
  const buyLimits = { ...base.buyLimits };
  const buyModes = { ...base.buyModes };
  const deviceConditions = { ...base.deviceConditions };
  for (const id of AUTOMATION_DEVICE_ORDER) {
    if (raw.buyEnabled?.[id] !== undefined) buyEnabled[id] = Boolean(raw.buyEnabled[id]);
    const lim = raw.buyLimits?.[id];
    buyLimits[id] = lim === null || lim === undefined || lim === "" ? null : Math.max(0, Math.floor(Number(lim) || 0));
    if (["unit", "bulk10", "max"].includes(raw.buyModes?.[id])) {
      buyModes[id] = raw.buyModes[id];
    } else if (["unit", "bulk10", "max"].includes(raw.buyMode)) {
      buyModes[id] = raw.buyMode;
    }
    const dc = raw.deviceConditions?.[id];
    if (dc && typeof dc === "object") {
      deviceConditions[id] = {
        startTrigger: RULE_TRIGGER_TYPES.some((t) => t.id === dc.startTrigger) ? dc.startTrigger : null,
        startValue: dc.startValue !== null && dc.startValue !== undefined && dc.startValue !== "" ? Number(dc.startValue) : null,
        stopTrigger: RULE_TRIGGER_TYPES.some((t) => t.id === dc.stopTrigger) ? dc.stopTrigger : null,
        stopValue: dc.stopValue !== null && dc.stopValue !== undefined && dc.stopValue !== "" ? Number(dc.stopValue) : null,
      };
    }
  }

  const rules = Array.isArray(raw.rules)
    ? raw.rules.map(normalizeRule).filter(Boolean).slice(0, 40)
    : [];

  const profiles = base.profiles.map((def, i) => {
    const p = raw.profiles?.[i];
    if (!p || typeof p !== "object") return def;
    return {
      ...def,
      ...p,
      name: typeof p.name === "string" && p.name.trim() ? p.name.trim().slice(0, 32) : def.name,
      rules: Array.isArray(p.rules) ? p.rules.map(normalizeRule).filter(Boolean).slice(0, 40) : def.rules,
    };
  });

  const presets = [];
  for (let i = 0; i < 3; i += 1) {
    const src = raw.presets?.[i] ?? base.presets[i];
    presets.push({
      name: typeof src?.name === "string" && src.name.trim() ? src.name.trim().slice(0, 32) : base.presets[i].name,
      weights: {
        AImp: Math.max(0, Math.floor(Number(src?.weights?.AImp ?? base.presets[i].weights.AImp) || 0)),
        AUpg: Math.max(0, Math.floor(Number(src?.weights?.AUpg ?? base.presets[i].weights.AUpg) || 0)),
        ARec: Math.max(0, Math.floor(Number(src?.weights?.ARec ?? base.presets[i].weights.ARec) || 0)),
        ARed: Math.max(0, Math.floor(Number(src?.weights?.ARed ?? base.presets[i].weights.ARed) || 0)),
      },
    });
  }

  const rawMaxBySo = raw.autoMlMaxBySo && typeof raw.autoMlMaxBySo === "object" ? raw.autoMlMaxBySo : {};
  const autoMlMaxBySo = {
    "0": Math.max(1, Math.floor(Number(rawMaxBySo["0"] ?? raw.targetMlLevel ?? 6) || 6)),
    "1": Math.max(1, Math.floor(Number(rawMaxBySo["1"] ?? 9) || 9)),
    "2": Math.max(1, Math.floor(Number(rawMaxBySo["2"] ?? 12) || 12)),
    "3": Math.max(1, Math.floor(Number(rawMaxBySo["3"] ?? 15) || 15)),
  };

  return {
    masterEnabled: Boolean(raw.masterEnabled),
    cycleAccumulator: Math.max(0, Number(raw.cycleAccumulator) || 0),
    cycleOverrideMs: raw.cycleOverrideMs != null && Number(raw.cycleOverrideMs) > 0 ? Math.floor(Number(raw.cycleOverrideMs)) : null,
    autoBuyerEnabled: Boolean(raw.autoBuyerEnabled),
    buyMode: ["unit", "bulk10", "max"].includes(raw.buyMode) ? raw.buyMode : "unit",
    buyOrder,
    buyEnabled,
    buyLimits,
    buyModes,
    deviceConditions,
    energyReserveEnabled: Boolean(raw.energyReserveEnabled),
    energyReserveDeviceId: AUTOMATION_DEVICE_ORDER.includes(raw.energyReserveDeviceId)
      ? raw.energyReserveDeviceId
      : null,
    presets,
    activePresetIndex: Math.min(4, Math.max(0, Math.floor(Number(raw.activePresetIndex) || 0))),
    autoAllocationEnabled: Boolean(raw.autoAllocationEnabled),
    transistorBuyEnabled: Boolean(raw.transistorBuyEnabled),
    transistorAllocEnabled: Boolean(raw.transistorAllocEnabled ?? raw.autoAllocationEnabled),
    transistorBuyMode: ["unit", "bulk10", "max"].includes(raw.transistorBuyMode) ? raw.transistorBuyMode : "unit",
    transistorCap: raw.transistorCap === null || raw.transistorCap === undefined || raw.transistorCap === ""
      ? null
      : Math.max(0, Math.floor(Number(raw.transistorCap) || 0)),
    transistorSingleTarget: STUDY_TIE_BREAK.includes(raw.transistorSingleTarget) ? raw.transistorSingleTarget : "AImp",
    rulesEnabled: Boolean(raw.rulesEnabled),
    rules,
    firedRuleKeys: raw.firedRuleKeys && typeof raw.firedRuleKeys === "object" ? { ...raw.firedRuleKeys } : {},
    backpropEnabled: Boolean(raw.backpropEnabled),
    backpropMode: ["safe", "immediate", "reserved"].includes(raw.backpropMode) ? raw.backpropMode : "safe",
    backpropCap: Math.min(12, Math.max(0, Math.floor(Number(raw.backpropCap ?? 12) || 12))),
    backpropReserveARed: Math.max(0, Math.floor(Number(raw.backpropReserveARed ?? 1500) || 0)),
    profiles,
    activeProfileIndex: Math.min(4, Math.max(0, Math.floor(Number(raw.activeProfileIndex) || 0))),
    autoMlEnabled: Boolean(raw.autoMlEnabled),
    targetMlLevel: Math.max(1, Math.floor(Number(raw.targetMlLevel ?? 6) || 6)),
    autoMlMaxBySo,
    autoMlMinInterval: Math.max(0, Number(raw.autoMlMinInterval ?? 0) || 0),
    autoSoEnabled: Boolean(raw.autoSoEnabled),
    targetSoLevel: Math.max(0, Math.floor(Number(raw.targetSoLevel ?? 3) || 0)),
    autoSoMax: Math.max(0, Math.floor(Number(raw.autoSoMax ?? raw.targetSoLevel ?? 3) || 0)),
    autoSoMinMl: Math.max(1, Math.floor(Number(raw.autoSoMinMl ?? 6) || 6)),
    autoSoMinInterval: Math.max(0, Number(raw.autoSoMinInterval ?? 0) || 0),
    autoSoStopEnergy: raw.autoSoStopEnergy != null && Number(raw.autoSoStopEnergy) > 0 ? Number(raw.autoSoStopEnergy) : null,
    autoRoutingEnabled: false,
    routingRules: {},
    lastRoutedSo: null,
    lastResults: {
      buyer: String(raw.lastResults?.buyer ?? "Idle"),
      allocation: String(raw.lastResults?.allocation ?? "Idle"),
      rules: String(raw.lastResults?.rules ?? "Idle"),
      backprop: String(raw.lastResults?.backprop ?? "Idle"),
      ml: String(raw.lastResults?.ml ?? "Idle"),
      so: String(raw.lastResults?.so ?? "Idle"),
      routing: String(raw.lastResults?.routing ?? "Idle"),
    },
    ruleWaitReasons: {},
  };
}

/**
 * Shared automation cycle interval (5 s -> 2 s -> 500 ms -> 100 ms -> 10 ms).
 * Allows optional slower preset/user override (NEVER faster than global).
 */
export function getAutomationIntervalSources(state = {}, config = {}) {
  const autoCfg = config.science?.automation ?? {};
  let globalMs = autoCfg.defaultIntervalMs ?? 5000;
  let source = "Base (5 s)";
  if (hasSciencePerk(state, "a14")) {
    globalMs = autoCfg.a14IntervalMs ?? 10;
    source = "Singularity (a14)";
  } else if (hasSciencePerk(state, "a10")) {
    globalMs = autoCfg.a10IntervalMs ?? 100;
    source = "Photonics (a10)";
  } else if (hasSciencePerk(state, "a7")) {
    globalMs = autoCfg.a7IntervalMs ?? 500;
    source = "Servo Motors (a7)";
  } else if (hasSciencePerk(state, "a4")) {
    globalMs = autoCfg.a4IntervalMs ?? 2000;
    source = "Clock Divider (a4)";
  }

  const overrideMs = Number(state?.scienceAutomation?.cycleOverrideMs ?? 0);
  const effectiveMs = overrideMs > globalMs ? overrideMs : globalMs;
  if (overrideMs > globalMs) {
    source = `${source} · Slow override (${(overrideMs / 1000).toFixed(overrideMs % 1000 === 0 ? 0 : 2)} s)`;
  }

  return {
    globalIntervalMs: globalMs,
    intervalMs: effectiveMs,
    intervalSeconds: effectiveMs / 1000,
    source,
  };
}

export function getAutomationIntervalSeconds(state = {}, config = {}) {
  return getAutomationIntervalSources(state, config).intervalSeconds;
}

export function isAnyAutomationPerkOwned(state = {}) {
  return hasSciencePerk(state, "a1");
}

/**
 * Largest-remainder preset allocation solver with tie-break AImp > AUpg > ARec > ARed.
 * Preserves Overclocker target & reserved Transistors. Renormalizes only among unlocked eligible targets.
 */
export function computePresetAllocation(presetWeights = {}, state = {}) {
  const totalPurchased = Math.max(0, Math.floor(state.devices?.transistorsPurchased ?? 0));
  const oc = state.devices?.overclocker;
  const lockedTarget = oc?.active && oc?.target ? oc.target : null;
  const reservedCount = lockedTarget
    ? Math.max(0, Math.min(totalPurchased, Math.floor(oc.reservedTransistors ?? 0)))
    : 0;
  const currentAlloc = state.devices?.transistorAllocations ?? { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };

  const lockedHeld = lockedTarget ? Math.max(reservedCount, Math.floor(currentAlloc[lockedTarget] ?? 0)) : 0;
  const distributable = Math.max(0, totalPurchased - lockedHeld);

  const eligible = STUDY_TIE_BREAK.filter((t) => {
    if (t === lockedTarget) return false;
    if (t === "AImp" || t === "AUpg") return Boolean(state.unlocks?.[t] ?? true);
    return Boolean(state.unlocks?.[t]);
  });

  const weights = eligible.map((t) => ({
    target: t,
    weight: Math.max(0, Math.floor(Number(presetWeights?.[t] ?? 0) || 0)),
    order: STUDY_TIE_BREAK.indexOf(t),
  }));
  const weightSum = weights.reduce((s, w) => s + w.weight, 0);

  const result = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
  if (lockedTarget) result[lockedTarget] = lockedHeld;

  if (eligible.length === 0 || weightSum <= 0) {
    return {
      ok: false,
      reason: weightSum <= 0 ? "No positive weight for unlocked non-locked Studies." : "No eligible Study targets.",
      allocations: { ...currentAlloc },
      preview: result,
      free: Math.max(0, distributable),
      reserved: reservedCount,
      lockedTarget,
      total: totalPurchased,
    };
  }

  let assigned = 0;
  const remainders = [];
  for (const w of weights) {
    const exact = (distributable * w.weight) / weightSum;
    const floorVal = Math.floor(exact);
    result[w.target] = floorVal;
    assigned += floorVal;
    remainders.push({
      target: w.target,
      frac: exact - floorVal,
      order: w.order,
    });
  }

  const leftover = distributable - assigned;
  remainders.sort((a, b) => {
    if (Math.abs(b.frac - a.frac) > 1e-12) return b.frac - a.frac;
    return a.order - b.order;
  });
  for (let i = 0; i < leftover; i += 1) {
    result[remainders[i % remainders.length].target] += 1;
  }

  return {
    ok: true,
    reason: "",
    allocations: result,
    preview: result,
    free: 0,
    reserved: reservedCount,
    lockedTarget,
    total: totalPurchased,
  };
}

/**
 * Pure Backpropagator Safe/Immediate/Reserved purchase evaluator (never mutates state!).
 * Used identically by automation a8 and UI preview.
 */
export function evaluateBackpropagatorAutoBuy(state = {}, config = {}, autoCfg = null) {
  const auto = autoCfg || state.scienceAutomation || {};
  const mode = auto.backpropMode || "safe";
  const bpCfg = config.devices?.backpropagator ?? {};
  const maxLevel = Math.max(0, Math.floor(Number(bpCfg.maxLevel ?? 12) || 12));
  const userCap = Math.min(maxLevel, Math.max(0, Math.floor(Number(auto.backpropCap ?? maxLevel))));
  const level = Math.max(0, Math.floor(Number(state.devices?.backpropagator?.owned ?? 0) || 0));
  const curARed = Math.max(0, Math.floor(Number(state.algorithms?.ARed?.owned ?? 0) || 0));
  const revealARed = Math.max(0, Math.floor(Number(bpCfg.revealARedThreshold ?? 3000) || 3000));
  const revealed = Boolean(state.unlocks?.backpropagator) || level > 0 || curARed >= revealARed;
  const cost = calculateBackpropagatorARedCost(level, config);
  const afterARed = curARed - cost;

  const beforeDetails = calculateBackpropagatorDetails(state, config);
  const simulatedState = {
    ...state,
    algorithms: {
      ...(state.algorithms ?? {}),
      ARed: { ...(state.algorithms?.ARed ?? {}), owned: Math.max(0, afterARed) },
    },
    devices: {
      ...(state.devices ?? {}),
      backpropagator: { owned: level + 1 },
    },
  };
  const afterDetails = calculateBackpropagatorDetails(simulatedState, config);
  const beforeMult = beforeDetails.activeMult;
  const afterMult = afterDetails.activeMult;
  const hasGainPotential = afterDetails.capMult.gt(beforeDetails.capMult) && beforeDetails.uncappedMult.gt(beforeDetails.capMult);
  const hasFuturePotential = afterDetails.capMult.gt(beforeDetails.capMult) && afterDetails.uncappedMult.gt(1);

  const preview = {
    level,
    nextLevel: level + 1,
    userCap,
    mode,
    cost,
    curARed,
    afterARed,
    beforeMult,
    afterMult,
    hasGainPotential,
    revealed,
    canBuy: false,
    reason: "",
  };

  if (!revealed) {
    preview.reason = `Requires ${revealARed} ARed to reveal.`;
    return preview;
  }
  if (level >= maxLevel) {
    preview.reason = `Max Backpropagator level (${maxLevel}) reached.`;
    return preview;
  }
  if (level >= userCap) {
    preview.reason = `Reached configured cap (Lv. ${userCap}).`;
    return preview;
  }
  if (curARed < cost) {
    preview.reason = `Needs ${cost} ARed (have ${curARed}).`;
    return preview;
  }

  if (mode === "immediate") {
    preview.canBuy = true;
    preview.reason = "Immediate mode ready.";
    return preview;
  }

  if (mode === "reserved") {
    const reserve = Math.max(0, Math.floor(Number(auto.backpropReserveARed ?? 1500) || 0));
    if (afterARed < reserve) {
      preview.reason = `Would leave ${afterARed} ARed (below ${reserve} reserve).`;
      return preview;
    }
    preview.canBuy = true;
    preview.reason = `Leaves ${afterARed} ARed (>= ${reserve} reserve).`;
    return preview;
  }

  // Safe mode (default):
  // Purchase ONLY if post-purchase multiplier >= current multiplier AND gain potential exists.
  if (afterMult.lt(beforeMult)) {
    preview.reason = `Safe mode blocked: spending ${cost} ARed would drop mult from ${beforeMult.toNumber().toFixed(2)}× to ${afterMult.toNumber().toFixed(2)}×.`;
    return preview;
  }
  if (!hasGainPotential && !hasFuturePotential) {
    preview.reason = "Safe mode waiting: no multiplier gain potential with current build.";
    return preview;
  }
  preview.canBuy = true;
  preview.reason = `Safe: ${beforeMult.toNumber().toFixed(2)}× → ${afterMult.toNumber().toFixed(2)}×.`;
  return preview;
}

function getBuyLimitForDevice(autoState, deviceId, state = null, config = null) {
  const el = getElement(deviceId);
  const userLimit = autoState.buyLimits?.[deviceId];
  if (el?.unique) {
    if (userLimit === 0) return 0;
    return 1;
  }
  const baseLimit = userLimit === null || userLimit === undefined ? Infinity : userLimit;
  if (deviceId === "ram" && state && config) {
    return Math.min(baseLimit, calculateRamMaxUsefulUnits(state, config));
  }
  return baseLimit;
}

function computeMaxAffordableCount(element, state, config, budgetEnergy, remainingCap) {
  if (!element || remainingCap <= 0) return 0;
  const budget = big(budgetEnergy);
  if (budget.lte(0)) return 0;

  if (element.unique) {
    const cost = element.getCost(state, config, 1);
    return budget.gte(cost) ? 1 : 0;
  }

  const c1 = element.getCost(state, config, 1);
  if (budget.lt(c1)) return 0;

  let low = 1;
  let high = 2;
  const cap = Math.min(remainingCap, 10000);
  while (high <= cap) {
    const costH = element.getCost(state, config, high);
    if (budget.gte(costH)) {
      low = high;
      high *= 2;
    } else {
      break;
    }
  }
  high = Math.min(high - 1, cap);
  if (high < low) high = low;

  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2);
    const costM = element.getCost(state, config, mid);
    if (budget.gte(costM)) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low;
}

function readTriggerValue(trigger, state, studyTarget = "AImp") {
  switch (trigger) {
    case "timeSinceMl": return Number(state.stats?.timeSinceLastML ?? 0);
    case "timeSinceSo": return Number(state.stats?.timeSinceLastSO ?? 0);
    case "timeSinceSynth": return Number(state.stats?.timeInCurrentEra ?? 0);
    case "storedEnergy": return big(state.energy ?? 0);
    case "grossEnergyEra": return big(state.stats?.totalEnergyProducedEra ?? 0);
    case "studyBalance": return Number(state.algorithms?.[studyTarget]?.owned ?? 0);
    case "studyLevel": return Number(state.studyImproves?.[studyTarget]?.claimed ?? 0);
    case "computerLevel": return Number(state.computerLevel ?? 1);
    case "soStage": return Number(state.facilityOptimizations ?? 0);
    default: return 0;
  }
}

export function evaluateRuleCondition(trigger, op, threshold, state, studyTarget = "AImp") {
  if (!trigger || threshold === null || threshold === undefined || Number.isNaN(Number(threshold))) {
    return true;
  }
  const cur = readTriggerValue(trigger, state, studyTarget);
  if (cur && typeof cur === "object" && typeof cur.cmp === "function") {
    const t = big(threshold);
    const c = cur.cmp(t);
    if (op === ">=") return c >= 0;
    if (op === "<=") return c <= 0;
    if (op === ">") return c > 0;
    if (op === "<") return c < 0;
    if (op === "==") return c === 0;
    return c >= 0;
  }
  const a = Number(cur);
  const b = Number(threshold);
  if (op === ">=") return a >= b;
  if (op === "<=") return a <= b;
  if (op === ">") return a > b;
  if (op === "<") return a < b;
  if (op === "==") return Math.abs(a - b) < 1e-9;
  return a >= b;
}

function getScopeToken(scope, state) {
  const syn = state.science?.synthesisCount ?? 0;
  const so = state.facilityOptimizations ?? 0;
  const ml = state.computerLevel ?? 1;
  if (scope === "synthesis") return `syn:${syn}`;
  if (scope === "so") return `syn:${syn}|so:${so}`;
  return `syn:${syn}|so:${so}|ml:${ml}`;
}

/**
 * Executes a single deterministic automation cycle.
 * Order:
 *  (1) SO before ML (max 1 reset/cycle) — re-evaluates state
 *  (2) Rules: Device Preset (a6) & Microprocessor Target (a9) — explicit a9 overrides preset target, max 1 switch/target/cycle, scope-once
 *  (3) Device Auto Buyer (a1, a2, a5) — 1 unit (or bulk/max with a2) per enabled type in priority order
 *  (4) Transistor Buy & Allocate (a3)
 *  (5) Auto Backpropagation (a8) — max 1 level/cycle
 * Halts immediately on terminal challenge transition!
 */
export function executeAutomationCycle(engine) {
  const state = engine.state;
  const config = engine.config;
  const auto = state.scienceAutomation;
  if (!auto || !auto.masterEnabled) return { executed: false };
  if (!isAnyAutomationPerkOwned(state)) return { executed: false };

  const statsAuto = state.stats?.automation ?? (state.stats.automation = {
    cyclesExecuted: 0,
    autoBuyActions: 0,
    autoBuyUnits: 0,
    autoMlCount: 0,
    autoSoCount: 0,
    autoReallocations: 0,
    autoPresetChanges: 0,
    autoBackpropBuys: 0,
  });

  statsAuto.cyclesExecuted = (statsAuto.cyclesExecuted ?? 0) + 1;

  // 1. Reset phase: SO before ML; max 1 reset per cycle
  let didReset = false;
  if (hasSciencePerk(state, "a13") && auto.autoSoEnabled) {
    const curSo = state.facilityOptimizations ?? 0;
    const maxSo = auto.autoSoMax ?? auto.targetSoLevel ?? 3;
    const minMl = auto.autoSoMinMl ?? 6;
    const minInt = Number(auto.autoSoMinInterval ?? 0);
    const sinceSo = Number(state.stats?.timeSinceLastSO ?? 0);
    const stopE = auto.autoSoStopEnergy;
    const belowStopE = !stopE || big(state.energy ?? 0).lt(stopE);
    if (curSo < maxSo && (state.computerLevel ?? 1) >= minMl && sinceSo >= minInt && belowStopE) {
      const soEval = engine.evaluateElement("facilityOptimization", 1);
      if (soEval?.strictUnlocked && soEval?.naturallyEligible) {
        const ok = engine.purchaseElement("facilityOptimization", 1, false, { automated: true, skipSave: true });
        if (ok) {
          didReset = true;
          statsAuto.autoSoCount = (statsAuto.autoSoCount ?? 0) + 1;
          auto.lastResults.so = `SO ${state.facilityOptimizations}`;
          if (state.challenges?.active?.terminalHandled) return { executed: true, didReset: true, terminal: true };
        }
      }
    }
  }

  if (!didReset && hasSciencePerk(state, "a12") && auto.autoMlEnabled) {
    const curSo = state.facilityOptimizations ?? 0;
    const maxMlForSo = Number(auto.autoMlMaxBySo?.[String(curSo)] ?? auto.autoMlMaxBySo?.["3"] ?? auto.targetMlLevel ?? 6);
    const curMl = state.computerLevel ?? 1;
    const minInt = Number(auto.autoMlMinInterval ?? 0);
    const sinceMl = Number(state.stats?.timeSinceLastML ?? 0);
    if (curMl < maxMlForSo && sinceMl >= minInt) {
      const mlEval = engine.evaluateElement("machineLearning", 1);
      if (mlEval?.strictUnlocked && mlEval?.naturallyEligible) {
        const ok = engine.purchaseElement("machineLearning", 1, false, { automated: true, skipSave: true });
        if (ok) {
          didReset = true;
          statsAuto.autoMlCount = (statsAuto.autoMlCount ?? 0) + 1;
          auto.lastResults.ml = `Level ${state.computerLevel}`;
          if (state.challenges?.active?.terminalHandled) return { executed: true, didReset: true, terminal: true };
        }
      }
    }
  }

  // 2. Rules engine: a6 (Device Preset switch) & a9 (Microprocessor target switch)
  const waitReasons = {};
  const canA6 = hasSciencePerk(state, "a6") && Boolean(state.challenges?.completed?.ec01);
  const canA9 = hasSciencePerk(state, "a9");
  let switchedPreset = false;
  let switchedPrimary = false;
  let switchedSecondary = false;
  let explicitPrimaryTarget = null;

  if ((canA6 || canA9) && auto.rulesEnabled && Array.isArray(auto.rules)) {
    if (!auto.firedRuleKeys) auto.firedRuleKeys = {};
    for (const rule of auto.rules) {
      if (!rule || !rule.enabled) continue;
      if (rule.action === "switchPreset" && !canA6) {
        waitReasons[rule.id] = "Requires a6 & EC01";
        continue;
      }
      if ((rule.action === "switchMicroTarget" || rule.action === "switchSecondaryTarget") && !canA9) {
        waitReasons[rule.id] = "Requires a9";
        continue;
      }
      const token = getScopeToken(rule.scope, state);
      if (auto.firedRuleKeys[rule.id] === token) {
        waitReasons[rule.id] = `Already fired (${rule.scope})`;
        continue;
      }
      if (!evaluateRuleCondition(rule.trigger, rule.op, rule.value, state, rule.studyTarget)) {
        waitReasons[rule.id] = `Waiting for ${rule.trigger} ${rule.op} ${rule.value}`;
        continue;
      }

      if (rule.action === "switchPreset") {
        if (switchedPreset) {
          waitReasons[rule.id] = "Another preset rule fired this cycle";
          continue;
        }
        const idx = Math.min(4, Math.max(0, Math.floor(Number(rule.targetValue) || 0)));
        const chAllow = checkChallengeActionAllowed(state, "applyPreset", {}, config);
        if (!chAllow.allowed) {
          waitReasons[rule.id] = chAllow.reason;
          continue;
        }
        auto.activePresetIndex = idx;
        auto.firedRuleKeys[rule.id] = token;
        switchedPreset = true;
        statsAuto.autoPresetChanges = (statsAuto.autoPresetChanges ?? 0) + 1;
        auto.lastResults.rules = `Preset ${idx + 1}`;
        waitReasons[rule.id] = `Fired (${rule.scope})`;
      } else if (rule.action === "switchMicroTarget") {
        if (switchedPrimary) {
          waitReasons[rule.id] = "Another target rule fired this cycle";
          continue;
        }
        const target = String(rule.targetValue);
        const unlocked = target === "AImp" || target === "AUpg" || Boolean(state.unlocks?.[target]);
        if (!unlocked) {
          waitReasons[rule.id] = `${target} not unlocked yet`;
          continue;
        }
        if ((state.devices?.microprocessor?.owned ?? 0) <= 0 || state.devices?.overclocker?.active) {
          waitReasons[rule.id] = state.devices?.overclocker?.active ? "Overclocker active" : "Microprocessor not owned";
          continue;
        }
        engine.setMicroprocessorTarget(target, { skipNotify: true });
        explicitPrimaryTarget = target;
        auto.firedRuleKeys[rule.id] = token;
        switchedPrimary = true;
        auto.lastResults.rules = `Target → ${target}`;
        waitReasons[rule.id] = `Fired (${rule.scope})`;
      } else if (rule.action === "switchSecondaryTarget") {
        if (!hasSciencePerk(state, "s12")) {
          waitReasons[rule.id] = "Requires Artificial Intelligence (s12)";
          continue;
        }
        if (switchedSecondary) {
          waitReasons[rule.id] = "Another secondary rule fired this cycle";
          continue;
        }
        const target = String(rule.targetValue);
        const unlocked = target === "AImp" || target === "AUpg" || Boolean(state.unlocks?.[target]);
        if (!unlocked || target === state.devices?.microprocessor?.target) {
          waitReasons[rule.id] = !unlocked ? `${target} not unlocked` : "Matches primary target";
          continue;
        }
        engine.setMicroprocessorSecondaryTarget(target, { skipNotify: true });
        auto.firedRuleKeys[rule.id] = token;
        switchedSecondary = true;
        auto.lastResults.rules = `2nd Target → ${target}`;
        waitReasons[rule.id] = `Fired (${rule.scope})`;
      }
    }
  }
  auto.ruleWaitReasons = waitReasons;

  // 3. Device Auto Buyer (a1, a2, a5) — 1 purchase per enabled type in priority order
  let purchasedAny = false;
  if (hasSciencePerk(state, "a1") && auto.autoBuyerEnabled) {
    const canBulk = hasSciencePerk(state, "a2");
    const canSmart = hasSciencePerk(state, "a5");
    const canReserve = canSmart && auto.energyReserveEnabled && auto.energyReserveDeviceId;

    let reserveCost = big(0);
    let reserveDevice = null;
    if (canReserve) {
      const rEl = getElement(auto.energyReserveDeviceId);
      if (rEl && auto.buyEnabled[rEl.id] !== false) {
        const chCheck = checkChallengeActionAllowed(state, "buyDevice", { elementId: rEl.id }, config);
        const rOwned = rEl.getOwned(state);
        const rLimit = getBuyLimitForDevice(auto, rEl.id, state, config);
        const rEval = evaluateElement(rEl, state, config, 1);
        if (chCheck.allowed && rOwned < rLimit && rEval.strictUnlocked && (!rEl.unique || rOwned === 0)) {
          reserveCost = big(rEval.cost ?? 0);
          reserveDevice = rEl.id;
        }
      }
    }

    const actionsSummary = [];
    for (const deviceId of auto.buyOrder) {
      if (auto.buyEnabled[deviceId] === false) continue;

      const el = getElement(deviceId);
      if (!el || el.currency === "ARed" || deviceId === "transistor" || deviceId === "backpropagator") continue;

      const chCheck = checkChallengeActionAllowed(state, "buyDevice", { elementId: deviceId }, config);
      if (!chCheck.allowed) continue;

      // Smart procurement start/stop conditions (a5)
      if (canSmart) {
        const cond = auto.deviceConditions?.[deviceId];
        if (cond?.startTrigger && !evaluateRuleCondition(cond.startTrigger, ">=", cond.startValue, state)) {
          continue;
        }
        if (cond?.stopTrigger && evaluateRuleCondition(cond.stopTrigger, ">=", cond.stopValue, state)) {
          continue;
        }
      }

      const owned = el.getOwned(state);
      const limit = getBuyLimitForDevice(auto, deviceId, state, config);
      if (owned >= limit) continue;

      const eval1 = evaluateElement(el, state, config, 1);
      if (!eval1.strictUnlocked) continue;
      if (el.unique && owned > 0) continue;

      const isReserveTarget = reserveDevice === deviceId;
      const spendable = isReserveTarget
        ? big(state.energy)
        : big(state.energy).sub(reserveCost);
      if (spendable.lt(eval1.cost ?? 0)) continue;

      const remainingCap = Math.max(0, limit - owned);
      const mode = canBulk ? (auto.buyModes?.[deviceId] ?? auto.buyMode ?? "unit") : "unit";
      let desiredQty = 1;
      if (mode === "bulk10") {
        desiredQty = Math.min(config.science?.automation?.bulkOrderLimit ?? 10, remainingCap);
        desiredQty = Math.min(desiredQty, computeMaxAffordableCount(el, state, config, spendable, desiredQty));
      } else if (mode === "max") {
        desiredQty = computeMaxAffordableCount(el, state, config, spendable, remainingCap);
      }

      if (desiredQty <= 0) continue;
      const ok = engine.purchaseElement(deviceId, desiredQty, false, { automated: true, skipSave: true });
      if (ok) {
        purchasedAny = true;
        statsAuto.autoBuyActions = (statsAuto.autoBuyActions ?? 0) + 1;
        statsAuto.autoBuyUnits = (statsAuto.autoBuyUnits ?? 0) + desiredQty;
        actionsSummary.push(`${desiredQty}× ${el.name}`);
      }
    }
    auto.lastResults.buyer = actionsSummary.length > 0 ? actionsSummary.join(", ") : "Waiting";
  }

  // 4. Transistor Buy & Allocation (a3, EC01 optional)
  if (hasSciencePerk(state, "a3")) {
    const hasPresets = Boolean(state.challenges?.completed?.ec01);
    const canBulk = hasSciencePerk(state, "a2");

    // 4a. Buy Transistors separately if enabled
    if (auto.transistorBuyEnabled && state.devices?.transistorBoard?.owned) {
      const owned = state.devices.transistorsPurchased ?? 0;
      const cap = auto.transistorCap === null ? Infinity : auto.transistorCap;
      let rem = Math.max(0, cap - owned);

      const chBuy = checkChallengeActionAllowed(state, "buyTransistor", { target: auto.transistorSingleTarget }, config);
      if (chBuy.allowed && rem > 0) {
        rem = Math.min(rem, chBuy.maxAllowed);
        const tEl = getElement("transistor");
        const mode = canBulk ? (auto.transistorBuyMode || "unit") : "unit";
        let qty = 1;
        if (mode === "bulk10") qty = Math.min(10, rem, computeMaxAffordableCount(tEl, state, config, state.energy, rem));
        else if (mode === "max") qty = computeMaxAffordableCount(tEl, state, config, state.energy, rem);
        else qty = computeMaxAffordableCount(tEl, state, config, state.energy, 1);

        if (qty > 0) {
          // Pick target: single Study before EC01, or highest-weight eligible from active preset
          let buyTarget = auto.transistorSingleTarget || "AImp";
          if (hasPresets) {
            const preset = state.devicePresets?.[auto.activePresetIndex];
            if (preset?.weights) {
              const sorted = [...STUDY_TIE_BREAK]
                .filter((t) => (t === "AImp" || t === "AUpg" || state.unlocks?.[t]))
                .filter((t) => checkChallengeActionAllowed(state, "buyTransistor", { target: t }, config).allowed)
                .sort((a, b) => (preset.weights[b] ?? 0) - (preset.weights[a] ?? 0));
              if (sorted.length > 0) buyTarget = sorted[0];
            }
          }
          if (checkChallengeActionAllowed(state, "buyTransistor", { target: buyTarget }, config).allowed) {
            const ok = engine.purchaseElement("transistor", qty, false, { automated: true, skipSave: true, target: buyTarget });
            if (ok) {
              purchasedAny = true;
              statsAuto.autoBuyActions = (statsAuto.autoBuyActions ?? 0) + 1;
              statsAuto.autoBuyUnits = (statsAuto.autoBuyUnits ?? 0) + qty;
              auto.lastResults.allocation = `Bought ${qty}× T → ${buyTarget}`;
            }
          }
        }
      }
    }

    // 4b. Allocate/Reallocate existing Transistors if enabled
    if (auto.transistorAllocEnabled && (state.devices?.transistorsPurchased ?? 0) > 0) {
      if (hasPresets) {
        const chCheck = checkChallengeActionAllowed(state, "applyPreset", {}, config);
        if (chCheck.allowed) {
          const before = { ...(state.devices?.transistorAllocations ?? {}) };
          const res = engine.applyDevicePreset(auto.activePresetIndex, {
            skipNotify: true,
            preserveMicroTarget: Boolean(explicitPrimaryTarget || switchedPrimary),
          });
          if (res?.ok) {
            const after = state.devices.transistorAllocations;
            const changed = STUDY_TIE_BREAK.some((t) => (before[t] ?? 0) !== (after[t] ?? 0));
            if (changed) {
              statsAuto.autoReallocations = (statsAuto.autoReallocations ?? 0) + 1;
              auto.lastResults.allocation = `Synced Preset ${auto.activePresetIndex + 1}`;
            }
          } else if (res?.reason) {
            auto.lastResults.allocation = res.reason;
          }
        }
      }
    }
  }

  // 5. Auto Backpropagation (a8 & EC07) — max 1 level per cycle
  if (hasSciencePerk(state, "a8") && Boolean(state.challenges?.completed?.ec07) && auto.backpropEnabled) {
    const bpEval = evaluateBackpropagatorAutoBuy(state, config, auto);
    if (bpEval.canBuy) {
      const ok = engine.purchaseElement("backpropagator", 1, false, { automated: true, skipSave: true });
      if (ok) {
        statsAuto.autoBackpropBuys = (statsAuto.autoBackpropBuys ?? 0) + 1;
        auto.lastResults.backprop = `Bought Lv. ${bpEval.nextLevel}`;
      }
    } else {
      auto.lastResults.backprop = bpEval.reason;
    }
  }

  return { executed: true, didReset, purchasedAny };
}
