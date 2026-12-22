/**
 * automation-controller.js
 * Deterministic cycle-based Science Automation (a1..a14) & Transistor Presets (a3).
 * Never runs setInterval per perk; driven strictly by simulation clock inside GameEngine.
 */

import { big } from "./numeric.js";
import { hasSciencePerk } from "./science-tree.js";
import { getElement, evaluateElement } from "./component-registry.js";
import { calculateRamMaxUsefulUnits } from "./formulas.js";

export const AUTOMATION_DEVICE_ORDER = Object.freeze([
  "crcGadget",
  "autoCalculator_AImp",
  "autoCalculator_AUpg",
  "autoCalculator_ARec",
  "autoCalculator_ARed",
  "transistorBoard",
  "transistor",
  "microprocessor",
  "overclocker",
  "capacitor",
  "processor",
  "ram",
  "backpropagator",
  "statisticsDisplay",
]);

export const STUDY_TIE_BREAK = Object.freeze(["AImp", "AUpg", "ARec", "ARed"]);

export function createDefaultScienceAutomation(config = {}) {
  const autoCfg = config.science?.automation ?? {};
  const defaultPresets = (autoCfg.defaultPresets ?? [
    { name: "Push Energy", weights: { AImp: 70, AUpg: 20, ARec: 8, ARed: 2 } },
    { name: "Balanced", weights: { AImp: 40, AUpg: 30, ARec: 20, ARed: 10 } },
    { name: "Equal Split", weights: { AImp: 25, AUpg: 25, ARec: 25, ARed: 25 } },
  ]).map((p, idx) => ({
    name: p.name || `Preset ${idx + 1}`,
    weights: {
      AImp: Math.max(0, Math.floor(p.weights?.AImp ?? 25)),
      AUpg: Math.max(0, Math.floor(p.weights?.AUpg ?? 25)),
      ARec: Math.max(0, Math.floor(p.weights?.ARec ?? 25)),
      ARed: Math.max(0, Math.floor(p.weights?.ARed ?? 25)),
    },
  }));

  const buyLimits = {};
  for (const id of AUTOMATION_DEVICE_ORDER) {
    buyLimits[id] = null; // null = unlimited (unique devices still cap at 1)
  }

  return {
    masterEnabled: false,
    cycleAccumulator: 0,
    autoBuyerEnabled: false,
    buyMode: "unit", // 'unit' | 'bulk10' | 'max'
    buyOrder: [...AUTOMATION_DEVICE_ORDER],
    buyEnabled: Object.fromEntries(AUTOMATION_DEVICE_ORDER.map((id) => [id, true])),
    buyLimits,
    energyReserveEnabled: false,
    energyReserveDeviceId: null,
    presets: defaultPresets,
    activePresetIndex: 0,
    autoAllocationEnabled: false,
    autoRoutingEnabled: false,
    routingRules: {
      "0": { presetIndex: 0, microTarget: "AImp" },
      "1": { presetIndex: 1, microTarget: "ARec" },
      "2": { presetIndex: 2, microTarget: "ARec" },
      "3": { presetIndex: 2, microTarget: "ARec" },
    },
    lastRoutedSo: null,
    autoMlEnabled: false,
    targetMlLevel: 6,
    autoSoEnabled: false,
    targetSoLevel: 3,
    lastResults: {
      buyer: "Idle",
      allocation: "Idle",
      routing: "Idle",
      ml: "Idle",
      so: "Idle",
    },
  };
}

export function normalizeScienceAutomation(raw = null, config = {}) {
  const base = createDefaultScienceAutomation(config);
  if (!raw || typeof raw !== "object") return base;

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

  const buyOrder = Array.isArray(raw.buyOrder)
    ? [
        ...raw.buyOrder.filter((id) => AUTOMATION_DEVICE_ORDER.includes(id)),
        ...AUTOMATION_DEVICE_ORDER.filter((id) => !raw.buyOrder.includes(id)),
      ]
    : base.buyOrder;

  const buyEnabled = { ...base.buyEnabled };
  if (raw.buyEnabled && typeof raw.buyEnabled === "object") {
    for (const id of AUTOMATION_DEVICE_ORDER) {
      if (raw.buyEnabled[id] !== undefined) buyEnabled[id] = Boolean(raw.buyEnabled[id]);
    }
  }

  const buyLimits = { ...base.buyLimits };
  if (raw.buyLimits && typeof raw.buyLimits === "object") {
    for (const id of AUTOMATION_DEVICE_ORDER) {
      const v = raw.buyLimits[id];
      buyLimits[id] = v === null || v === undefined || v === "" ? null : Math.max(0, Math.floor(Number(v) || 0));
    }
  }

  const routingRules = { ...base.routingRules };
  if (raw.routingRules && typeof raw.routingRules === "object") {
    for (const [k, v] of Object.entries(raw.routingRules)) {
      if (v && typeof v === "object") {
        routingRules[String(k)] = {
          presetIndex: Math.min(2, Math.max(0, Math.floor(Number(v.presetIndex) || 0))),
          microTarget: ["AImp", "AUpg", "ARec"].includes(v.microTarget) ? v.microTarget : "AImp",
        };
      }
    }
  }

  return {
    masterEnabled: Boolean(raw.masterEnabled),
    cycleAccumulator: Math.max(0, Number(raw.cycleAccumulator) || 0),
    autoBuyerEnabled: Boolean(raw.autoBuyerEnabled),
    buyMode: ["unit", "bulk10", "max"].includes(raw.buyMode) ? raw.buyMode : "unit",
    buyOrder,
    buyEnabled,
    buyLimits,
    energyReserveEnabled: Boolean(raw.energyReserveEnabled),
    energyReserveDeviceId: AUTOMATION_DEVICE_ORDER.includes(raw.energyReserveDeviceId)
      ? raw.energyReserveDeviceId
      : null,
    presets,
    activePresetIndex: Math.min(2, Math.max(0, Math.floor(Number(raw.activePresetIndex) || 0))),
    autoAllocationEnabled: Boolean(raw.autoAllocationEnabled),
    autoRoutingEnabled: Boolean(raw.autoRoutingEnabled),
    routingRules,
    lastRoutedSo: raw.lastRoutedSo !== null && raw.lastRoutedSo !== undefined ? Number(raw.lastRoutedSo) : null,
    autoMlEnabled: Boolean(raw.autoMlEnabled),
    targetMlLevel: Math.max(1, Math.floor(Number(raw.targetMlLevel ?? 6) || 6)),
    autoSoEnabled: Boolean(raw.autoSoEnabled),
    targetSoLevel: Math.max(0, Math.floor(Number(raw.targetSoLevel ?? 3) || 0)),
    lastResults: {
      buyer: String(raw.lastResults?.buyer ?? "Idle"),
      allocation: String(raw.lastResults?.allocation ?? "Idle"),
      routing: String(raw.lastResults?.routing ?? "Idle"),
      ml: String(raw.lastResults?.ml ?? "Idle"),
      so: String(raw.lastResults?.so ?? "Idle"),
    },
  };
}

/**
 * Shared automation cycle interval in seconds (origin separated from application for future Challenges).
 */
export function getAutomationIntervalSources(state = {}, config = {}) {
  const autoCfg = config.science?.automation ?? {};
  let baseMs = autoCfg.defaultIntervalMs ?? 2000;
  let source = "Base (2 s)";
  if (hasSciencePerk(state, "a14")) {
    baseMs = autoCfg.a14IntervalMs ?? 10;
    source = "Singularity (a14)";
  } else if (hasSciencePerk(state, "a13")) {
    baseMs = autoCfg.a13IntervalMs ?? 100;
    source = "Photonics (a13)";
  } else if (hasSciencePerk(state, "a11")) {
    baseMs = autoCfg.a11IntervalMs ?? 500;
    source = "Servo Motors (a11)";
  } else if (hasSciencePerk(state, "a10")) {
    baseMs = autoCfg.a10IntervalMs ?? 1000;
    source = "Clock Divider (a10)";
  }
  return { intervalMs: baseMs, intervalSeconds: baseMs / 1000, source };
}

export function getAutomationIntervalSeconds(state = {}, config = {}) {
  return getAutomationIntervalSources(state, config).intervalSeconds;
}

export function isAnyAutomationPerkOwned(state = {}) {
  return hasSciencePerk(state, "a1");
}

/**
 * Pure preset distribution solver using largest-remainder method with tie-break AImp -> AUpg -> ARec -> ARed.
 * Respects locked studies and currently Overclock-reserved target (kept intact, excluded from redistribution).
 */
export function computePresetAllocation(presetWeights = {}, state = {}) {
  const totalPurchased = Math.max(0, Math.floor(state.devices?.transistorsPurchased ?? 0));
  const oc = state.devices?.overclocker;
  const lockedTarget = oc?.active && oc?.target ? oc.target : null;
  const reservedCount = lockedTarget
    ? Math.max(0, Math.min(totalPurchased, Math.floor(oc.reservedTransistors ?? 0)))
    : 0;
  const currentAlloc = state.devices?.transistorAllocations ?? { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };

  // Locked target keeps its current physical allocation (subset includes reserved transistors)
  const lockedHeld = lockedTarget ? Math.max(reservedCount, Math.floor(currentAlloc[lockedTarget] ?? 0)) : 0;
  const distributable = Math.max(0, totalPurchased - lockedHeld);

  const eligible = STUDY_TIE_BREAK.filter((t) => {
    if (t === lockedTarget) return false;
    if (t === "AImp") return true;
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

  let leftover = distributable - assigned;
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

  // Exact iterative check with exponential bracketing + binary search for large quantities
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

/**
 * Executes a single deterministic automation cycle.
 * Order: (1) SO or ML (max 1 reset) -> (2) Auto Routing -> (3) Auto Buyer -> (4) Auto Allocation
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
  });

  statsAuto.cyclesExecuted = (statsAuto.cyclesExecuted ?? 0) + 1;

  // 1. Reset phase: SO takes priority over ML; at most one reset per cycle
  let didReset = false;
  if (hasSciencePerk(state, "a9") && auto.autoSoEnabled) {
    const curSo = state.facilityOptimizations ?? 0;
    if (curSo < auto.targetSoLevel) {
      const soEval = engine.evaluateElement("facilityOptimization", 1);
      if (soEval?.strictUnlocked && soEval?.naturallyEligible) {
        const ok = engine.purchaseElement("facilityOptimization", 1, false, { automated: true, skipSave: true });
        if (ok) {
          didReset = true;
          statsAuto.autoSoCount = (statsAuto.autoSoCount ?? 0) + 1;
          auto.lastResults.so = `SO ${state.facilityOptimizations}`;
        }
      }
    }
  }

  if (!didReset && hasSciencePerk(state, "a8") && auto.autoMlEnabled) {
    const curMl = state.computerLevel ?? 1;
    if (curMl < auto.targetMlLevel) {
      const mlEval = engine.evaluateElement("machineLearning", 1);
      if (mlEval?.strictUnlocked && mlEval?.naturallyEligible) {
        const ok = engine.purchaseElement("machineLearning", 1, false, { automated: true, skipSave: true });
        if (ok) {
          didReset = true;
          statsAuto.autoMlCount = (statsAuto.autoMlCount ?? 0) + 1;
          auto.lastResults.ml = `Level ${state.computerLevel}`;
        }
      }
    }
  }

  // 2. Auto Routing (a7): check SO stage transition or restore pending micro target
  if (hasSciencePerk(state, "a7") && auto.autoRoutingEnabled) {
    const curSo = state.facilityOptimizations ?? 0;
    const rule = auto.routingRules?.[String(curSo)] ?? auto.routingRules?.[String(Math.min(3, curSo))];
    if (rule) {
      if (auto.lastRoutedSo !== curSo) {
        auto.activePresetIndex = rule.presetIndex;
        auto.lastRoutedSo = curSo;
        auto.lastResults.routing = `SO ${curSo} → Preset ${rule.presetIndex + 1}`;
      }
      if ((state.devices?.microprocessor?.owned ?? 0) > 0 && !state.devices?.overclocker?.active) {
        const desired = ["AImp", "AUpg", "ARec"].includes(rule.microTarget) ? rule.microTarget : "AImp";
        const isUnlocked = desired === "AImp" || desired === "AUpg" || Boolean(state.unlocks?.[desired]);
        const targetToUse = isUnlocked ? desired : "AImp";
        if (state.devices.microprocessor.target !== targetToUse) {
          engine.setMicroprocessorTarget(targetToUse, { skipNotify: true });
          auto.lastResults.routing = `SO ${curSo} → ${targetToUse}${isUnlocked ? "" : " (pending)"}`;
        }
      }
    }
  }

  // 3. Auto Buyer (a1, a2, a4, a6, a12)
  let purchasedAny = false;
  if (hasSciencePerk(state, "a1") && auto.autoBuyerEnabled) {
    const canBulk10 = hasSciencePerk(state, "a2");
    const canBuyMax = hasSciencePerk(state, "a4");
    const canReserve = hasSciencePerk(state, "a6") && auto.energyReserveEnabled && auto.energyReserveDeviceId;
    const maxTypes = hasSciencePerk(state, "a12") ? (config.science?.automation?.parallelOrderLimit ?? 4) : 1;

    // Determine effective reserve cost if a6 active and target is eligible (strictly unlocked, not maxed)
    let reserveCost = big(0);
    let reserveDevice = null;
    if (canReserve) {
      const rEl = getElement(auto.energyReserveDeviceId);
      if (rEl && auto.buyEnabled[rEl.id] !== false) {
        const rOwned = rEl.getOwned(state);
        const rLimit = getBuyLimitForDevice(auto, rEl.id, state, config);
        const rEval = evaluateElement(rEl, state, config, 1);
        if (rOwned < rLimit && rEval.strictUnlocked && (!rEl.unique || rOwned === 0)) {
          reserveCost = big(rEval.cost ?? 0);
          reserveDevice = rEl.id;
        }
      }
    }

    const effectiveMode =
      auto.buyMode === "max" && canBuyMax
        ? "max"
        : auto.buyMode === "bulk10" && canBulk10
          ? "bulk10"
          : "unit";

    let typesBought = 0;
    const actionsSummary = [];

    for (const deviceId of auto.buyOrder) {
      if (typesBought >= maxTypes) break;
      if (auto.buyEnabled[deviceId] === false) continue;

      const el = getElement(deviceId);
      if (!el || el.currency === "ARed") continue;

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
      let desiredQty = 1;
      if (effectiveMode === "bulk10") {
        desiredQty = Math.min(config.science?.automation?.bulkOrderLimit ?? 10, remainingCap);
        desiredQty = Math.min(desiredQty, computeMaxAffordableCount(el, state, config, spendable, desiredQty));
      } else if (effectiveMode === "max") {
        desiredQty = computeMaxAffordableCount(el, state, config, spendable, remainingCap);
      }

      if (desiredQty <= 0) continue;

      const ok = engine.purchaseElement(deviceId, desiredQty, false, { automated: true, skipSave: true });
      if (ok) {
        purchasedAny = true;
        typesBought += 1;
        statsAuto.autoBuyActions = (statsAuto.autoBuyActions ?? 0) + 1;
        statsAuto.autoBuyUnits = (statsAuto.autoBuyUnits ?? 0) + desiredQty;
        actionsSummary.push(`${desiredQty}× ${el.name}`);
      }
    }

    auto.lastResults.buyer = actionsSummary.length > 0 ? actionsSummary.join(", ") : "Waiting";
  }

  // 4. Auto Allocation (a5)
  if (hasSciencePerk(state, "a5") && auto.autoAllocationEnabled && (state.devices?.transistorsPurchased ?? 0) > 0) {
    const preset = auto.presets?.[auto.activePresetIndex];
    if (preset) {
      const before = { ...(state.devices?.transistorAllocations ?? {}) };
      const res = engine.applyTransistorPreset(auto.activePresetIndex, { skipNotify: true });
      if (res?.ok) {
        const after = state.devices.transistorAllocations;
        const changed = STUDY_TIE_BREAK.some((t) => (before[t] ?? 0) !== (after[t] ?? 0));
        if (changed) {
          statsAuto.autoReallocations = (statsAuto.autoReallocations ?? 0) + 1;
          auto.lastResults.allocation = `Applied ${preset.name}`;
        } else {
          auto.lastResults.allocation = `Synced (${preset.name})`;
        }
      } else {
        auto.lastResults.allocation = res?.reason || "Skipped";
      }
    }
  }

  return { executed: true, didReset, purchasedAny };
}
