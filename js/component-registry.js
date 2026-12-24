/**
 * component-registry.js
 * Component Registry for The Eternal Simulation (Rebuild specification).
 * Declarative definitions for Devices, Storage, and Prestige Resets.
 */

import { big, formatEnergy } from "./numeric.js";
import {
  calculateDeviceCost,
  calculateAutoCalculatorFixedCost,
  calculateBulkDeviceCost,
  calculateAvailableData,
  calculateRequiredDataForNextComputerLevel,
  calculateFacilityOptimizationRequirement,
  calculateRamMaxUsefulUnits,
  calculateRamAImpBonus,
  calculateBulkBackpropagatorARedCost,
} from "./formulas.js";
import { checkChallengeActionAllowed } from "./challenges.js";
import { isDevicesUnlocked } from "./state.js";

export const ELEMENT_REGISTRY = new Map();

export function registerElement(definition) {
  if (!definition.id) throw new Error("Element must have an id");
  ELEMENT_REGISTRY.set(definition.id, definition);
}

export function getElement(id) {
  return ELEMENT_REGISTRY.get(id) ?? null;
}

export function getAllElements() {
  return Array.from(ELEMENT_REGISTRY.values());
}

// ----------------------------------------------------------------------------
// 1. AutoCalculator Chip (Base Generic & Specific Targets)
// ----------------------------------------------------------------------------
registerElement({
  id: "chip",
  name: "AutoCalculator Chip",
  category: "automation",
  lane: "efficiency",
  icon: "auto-calculator",
  description: "Automates studies of one selected A-Feature. Independent worker respecting conversion costs and duration.",
  unique: false,
  getCost: (state, config, count = 1) =>
    calculateBulkDeviceCost("chip", state.devices?.chips?.owned ?? 0, count, config, state),
  getOwned: (state) => state.devices?.chips?.owned ?? 0,
  isRevealed: (state) => isDevicesUnlocked(state),
  isUnlocked: (state) => isDevicesUnlocked(state),
  isEligible: (state, config, count = 1) => {
    const strictUnlocked = isDevicesUnlocked(state);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateBulkDeviceCost("chip", state.devices?.chips?.owned ?? 0, count, config, state);
    const canAfford = big(state.energy).gte(cost);
    const reasons = [];
    if (!strictUnlocked) reasons.push("Unlocks after your first Machine Learning.");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { count = 1, isForced = false } = {}) => {
    const k = Math.max(1, Math.floor(count ?? 1));
    const cost = calculateBulkDeviceCost("chip", state.devices?.chips?.owned ?? 0, k, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: state.devices?.chips?.owned ?? 0, cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.chips.owned = (state.devices.chips.owned ?? 0) + k;
    // Newly acquired chips default to AImp
    state.devices.chips.allocations.AImp = (state.devices.chips.allocations.AImp ?? 0) + k;
    state.unlocks.chips = true;
    state.unlocks.transistorBoard = true; // Purchasing first chip reveals Transistor Board
    return { success: true, newCount: state.devices.chips.owned, cost, count: k };
  },
});

// AutoCalculator — Improvements
registerElement({
  id: "autoCalculator_AImp",
  name: "AutoCalculator — Improvements",
  category: "automation",
  lane: "efficiency",
  icon: "auto-calculator-imp",
  description: "Automates Algorithm Improvement studies continuously.",
  unique: true,
  getCost: (state, config) => calculateAutoCalculatorFixedCost("AImp", config, state),
  getOwned: (state) => (state.devices?.chips?.allocations?.AImp > 0 ? 1 : 0),
  isRevealed: (state) => isDevicesUnlocked(state),
  isUnlocked: (state) => isDevicesUnlocked(state),
  isEligible: (state, config) => {
    const strictUnlocked = isDevicesUnlocked(state);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateAutoCalculatorFixedCost("AImp", config, state);
    const canAfford = big(state.energy).gte(cost);
    const notOwned = (state.devices?.chips?.allocations?.AImp ?? 0) === 0;
    const reasons = [];
    if (!strictUnlocked) reasons.push("Unlocks after your first Machine Learning.");
    if (!notOwned) reasons.push("Already installed (1/1)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford && notOwned,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { isForced = false } = {}) => {
    const cost = calculateAutoCalculatorFixedCost("AImp", config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: (state.devices?.chips?.allocations?.AImp ?? 0), cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.chips.owned = (state.devices.chips.owned ?? 0) + 1;
    state.devices.chips.allocations.AImp = (state.devices.chips.allocations.AImp ?? 0) + 1;
    if (state.discovery) {
      state.discovery.autoCalculatorHighlights ??= {};
      if (!state.discovery.autoCalculatorHighlights.AImp) state.discovery.autoCalculatorHighlights.AImp = 1;
    }
    if (!state.devices.chips.enabled) state.devices.chips.enabled = { AImp: true, AUpg: true, ARec: true, ARed: true };
    state.devices.chips.enabled.AImp = true;
    state.unlocks.chips = true;
    state.unlocks.transistorBoard = true;
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

// AutoCalculator — Upgrades
registerElement({
  id: "autoCalculator_AUpg",
  name: "AutoCalculator — Upgrades",
  category: "automation",
  lane: "efficiency",
  icon: "auto-calculator-upg",
  description: "Automates Algorithm Upgrade studies continuously.",
  unique: true,
  getCost: (state, config) => calculateAutoCalculatorFixedCost("AUpg", config, state),
  getOwned: (state) => (state.devices?.chips?.allocations?.AUpg > 0 ? 1 : 0),
  isRevealed: (state) => isDevicesUnlocked(state),
  isUnlocked: (state) => isDevicesUnlocked(state),
  isEligible: (state, config) => {
    const strictUnlocked = isDevicesUnlocked(state);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateAutoCalculatorFixedCost("AUpg", config, state);
    const canAfford = big(state.energy).gte(cost);
    const notOwned = (state.devices?.chips?.allocations?.AUpg ?? 0) === 0;
    const reasons = [];
    if (!strictUnlocked) reasons.push("Unlocks after your first Machine Learning.");
    if (!notOwned) reasons.push("Already installed (1/1)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford && notOwned,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { isForced = false } = {}) => {
    const cost = calculateAutoCalculatorFixedCost("AUpg", config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: (state.devices?.chips?.allocations?.AUpg ?? 0), cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.chips.owned = (state.devices.chips.owned ?? 0) + 1;
    state.devices.chips.allocations.AUpg = (state.devices.chips.allocations.AUpg ?? 0) + 1;
    if (state.discovery) {
      state.discovery.autoCalculatorHighlights ??= {};
      if (!state.discovery.autoCalculatorHighlights.AUpg) state.discovery.autoCalculatorHighlights.AUpg = 1;
    }
    if (!state.devices.chips.enabled) state.devices.chips.enabled = { AImp: true, AUpg: true, ARec: true, ARed: true };
    state.devices.chips.enabled.AUpg = true;
    state.unlocks.chips = true;
    state.unlocks.transistorBoard = true;
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

// AutoCalculator — Recalculations
registerElement({
  id: "autoCalculator_ARec",
  name: "AutoCalculator — Recalculations",
  category: "automation",
  lane: "efficiency",
  icon: "auto-calculator-rec",
  description: "Automates Algorithm Recalculation studies continuously.",
  unique: true,
  getCost: (state, config) => calculateAutoCalculatorFixedCost("ARec", config, state),
  getOwned: (state) => (state.devices?.chips?.allocations?.ARec > 0 ? 1 : 0),
  isRevealed: (state) => Boolean(state.unlocks?.ARec || (state.computerLevel ?? 1) >= 2 || (state.facilityOptimizations ?? 0) >= 1 || (state.devices?.chips?.allocations?.ARec ?? 0) > 0),
  isUnlocked: (state) => Boolean(state.unlocks?.ARec || (state.computerLevel ?? 1) >= 2 || (state.facilityOptimizations ?? 0) >= 1 || (state.devices?.chips?.allocations?.ARec ?? 0) > 0),
  isEligible: (state, config) => {
    const strictUnlocked = Boolean(state.unlocks?.ARec || (state.computerLevel ?? 1) >= 2 || (state.facilityOptimizations ?? 0) >= 1 || (state.devices?.chips?.allocations?.ARec ?? 0) > 0);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateAutoCalculatorFixedCost("ARec", config, state);
    const canAfford = big(state.energy).gte(cost);
    const notOwned = (state.devices?.chips?.allocations?.ARec ?? 0) === 0;
    const reasons = [];
    if (!strictUnlocked) reasons.push("Requires Machine Learning (Facility Level 2)");
    if (!notOwned) reasons.push("Already installed (1/1)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford && notOwned,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { isForced = false } = {}) => {
    const cost = calculateAutoCalculatorFixedCost("ARec", config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: (state.devices?.chips?.allocations?.ARec ?? 0), cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.chips.owned = (state.devices.chips.owned ?? 0) + 1;
    state.devices.chips.allocations.ARec = (state.devices.chips.allocations.ARec ?? 0) + 1;
    if (state.discovery) {
      state.discovery.autoCalculatorHighlights ??= {};
      if (!state.discovery.autoCalculatorHighlights.ARec) state.discovery.autoCalculatorHighlights.ARec = 1;
    }
    if (!state.devices.chips.enabled) state.devices.chips.enabled = { AImp: true, AUpg: true, ARec: true, ARed: true };
    state.devices.chips.enabled.ARec = true;
    state.unlocks.chips = true;
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

// AutoCalculator — Redesigns
registerElement({
  id: "autoCalculator_ARed",
  name: "AutoCalculator — Redesigns",
  category: "automation",
  lane: "efficiency",
  icon: "auto-calculator-red",
  description: "Automates Algorithm Redesign studies continuously.",
  unique: true,
  getCost: (state, config) => calculateAutoCalculatorFixedCost("ARed", config, state),
  getOwned: (state) => (state.devices?.chips?.allocations?.ARed > 0 ? 1 : 0),
  isRevealed: (state) => Boolean(state.unlocks?.ARed && (state.facilityOptimizations ?? 0) >= 2),
  isUnlocked: (state) => Boolean(state.unlocks?.ARed && (state.facilityOptimizations ?? 0) >= 2),
  isEligible: (state, config) => {
    const strictUnlocked = Boolean(state.unlocks?.ARed && (state.facilityOptimizations ?? 0) >= 2);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateAutoCalculatorFixedCost("ARed", config, state);
    const canAfford = big(state.energy).gte(cost);
    const notOwned = (state.devices?.chips?.allocations?.ARed ?? 0) === 0;
    const reasons = [];
    if (!strictUnlocked) reasons.push("Requires unlocking Algorithm Redesign via Setup Optimization 2");
    if (!notOwned) reasons.push("Already installed (1/1)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford && notOwned,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { isForced = false } = {}) => {
    const cost = calculateAutoCalculatorFixedCost("ARed", config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: (state.devices?.chips?.allocations?.ARed ?? 0), cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.chips.owned = (state.devices.chips.owned ?? 0) + 1;
    if (!state.devices.chips.allocations) state.devices.chips.allocations = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
    state.devices.chips.allocations.ARed = (state.devices.chips.allocations.ARed ?? 0) + 1;
    if (state.discovery) {
      state.discovery.autoCalculatorHighlights ??= {};
      if (!state.discovery.autoCalculatorHighlights.ARed) state.discovery.autoCalculatorHighlights.ARed = 1;
    }
    if (!state.devices.chips.enabled) state.devices.chips.enabled = { AImp: true, AUpg: true, ARec: true, ARed: true };
    state.devices.chips.enabled.ARed = true;
    state.unlocks.chips = true;
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

function hasAnyAutoCalculator(state) {
  const chips = state?.devices?.chips;
  if (!chips) return false;
  if ((chips.owned ?? 0) >= 1) return true;
  const a = chips.allocations;
  if (!a) return false;
  return (a.AImp ?? 0) > 0 || (a.AUpg ?? 0) > 0 || (a.ARec ?? 0) > 0 || (a.ARed ?? 0) > 0;
}

// ----------------------------------------------------------------------------
// 2. Transistor Board
// ----------------------------------------------------------------------------
registerElement({
  id: "transistorBoard",
  name: "Transistor Board",
  category: "computation",
  lane: "efficiency",
  icon: "transistor-board",
  description: "Distributes computational resources between studies. Includes 1 Transistor installed on AImp.",
  unique: true,
  getCost: (state, config) => calculateDeviceCost("transistorBoard", 0, config, state),
  getOwned: (state) => (state.devices?.transistorBoard?.owned ? 1 : 0),
  isRevealed: (state) => Boolean(state.unlocks?.transistorBoard) || hasAnyAutoCalculator(state),
  isUnlocked: (state) => {
    if (state.unlocks?.transistorBoard) return true;
    return hasAnyAutoCalculator(state);
  },
  isEligible: (state, config) => {
    const strictUnlocked = (state.unlocks?.transistorBoard) || hasAnyAutoCalculator(state);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateDeviceCost("transistorBoard", 0, config, state);
    const canAfford = big(state.energy).gte(cost);
    const notOwned = !state.devices?.transistorBoard?.owned;
    const reasons = [];
    if (!strictUnlocked) reasons.push("Requires purchasing at least 1 AutoCalculator Chip");
    if (!notOwned) reasons.push("Already owned (unique)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford && notOwned,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { isForced = false } = {}) => {
    const cost = calculateDeviceCost("transistorBoard", 0, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: 0, cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    const wasAlreadyOwned = Boolean(state.devices.transistorBoard.owned);
    state.devices.transistorBoard.owned = true;
    state.unlocks.transistorBoard = true;
    if (!state.discovery || typeof state.discovery !== "object") {
      state.discovery = {};
    }
    if (!wasAlreadyOwned && !state.discovery.firstTransistorBoardGranted) {
      state.discovery.firstTransistorBoardGranted = true;
      state.devices.transistorsPurchased = (state.devices.transistorsPurchased ?? 0) + 1;
      if (!state.devices.transistorAllocations || typeof state.devices.transistorAllocations !== "object") {
        state.devices.transistorAllocations = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
      }
      state.devices.transistorAllocations.AImp = (state.devices.transistorAllocations.AImp ?? 0) + 1;
      if (!state.discovery.tutorialsUnlocked || typeof state.discovery.tutorialsUnlocked !== "object") {
        state.discovery.tutorialsUnlocked = {};
      }
      state.discovery.tutorialsUnlocked.transistors = true;
    }
    const reqT = config.devices?.microprocessor?.transistorsRequiredToUnlock ?? 0;
    if ((state.devices.transistorsPurchased ?? 0) >= reqT) {
      state.unlocks.microprocessor = true;
    }
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

// ----------------------------------------------------------------------------
// 3. Transistor
// ----------------------------------------------------------------------------
registerElement({
  id: "transistor",
  name: "Transistor",
  category: "computation",
  lane: "efficiency",
  icon: "transistor",
  description: "Accelerates study speed when allocated.",
  unique: false,
  getCost: (state, config, count = 1) =>
    calculateBulkDeviceCost("transistor", state.devices?.transistorsPurchased ?? 0, count, config, state),
  getOwned: (state) => state.devices?.transistorsPurchased ?? 0,
  isRevealed: (state) => Boolean(state.devices?.transistorBoard?.owned),
  isUnlocked: (state, config) => Boolean(state.devices?.transistorBoard?.owned),
  isEligible: (state, config, count = 1) => {
    const strictUnlocked = Boolean(state.devices?.transistorBoard?.owned);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateBulkDeviceCost("transistor", state.devices?.transistorsPurchased ?? 0, count, config, state);
    const canAfford = big(state.energy).gte(cost);
    const reasons = [];
    if (!strictUnlocked) reasons.push("Requires Transistor Board");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { count = 1, isForced = false, target = "AImp" } = {}) => {
    const k = Math.max(1, Math.floor(count ?? 1));
    const cost = calculateBulkDeviceCost("transistor", state.devices?.transistorsPurchased ?? 0, k, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: state.devices?.transistorsPurchased ?? 0, cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.transistorsPurchased = (state.devices.transistorsPurchased ?? 0) + k;
    const dest = ["AImp", "AUpg", "ARec", "ARed"].includes(target) ? target : "AImp";
    state.devices.transistorAllocations[dest] = (state.devices.transistorAllocations[dest] ?? 0) + k;

    // Check Microprocessor unlock: Board + required Transistors
    const reqT = config.devices?.microprocessor?.transistorsRequiredToUnlock ?? 0;
    if (state.devices.transistorBoard.owned && (state.devices.transistorsPurchased ?? 0) >= reqT) {
      state.unlocks.microprocessor = true;
    }

    return { success: true, newCount: state.devices.transistorsPurchased, cost, count: k };
  },
});

// ----------------------------------------------------------------------------
// 4. Microprocessor
// ----------------------------------------------------------------------------
registerElement({
  id: "microprocessor",
  name: "Microprocessor",
  category: "computation",
  lane: "efficiency",
  icon: "microprocessor",
  description: "Amplifies the speed of the selected study.",
  unique: true,
  getCost: (state, config) => calculateDeviceCost("microprocessor", 0, config, state),
  getOwned: (state) => state.devices?.microprocessor?.owned ?? 0,
  isRevealed: (state, config) => Boolean(state.devices?.transistorBoard?.owned),
  isUnlocked: (state, config) => {
    if (state.unlocks?.microprocessor) return true;
    const reqT = config.devices?.microprocessor?.transistorsRequiredToUnlock ?? 0;
    return Boolean(state.devices?.transistorBoard?.owned) && (state.devices?.transistorsPurchased ?? 0) >= reqT;
  },
  isEligible: (state, config, count = 1) => {
    const isOwned = (state.devices?.microprocessor?.owned ?? 0) >= 1;
    const reqT = config.devices?.microprocessor?.transistorsRequiredToUnlock ?? 0;
    const hasBoard = Boolean(state.devices?.transistorBoard?.owned);
    const hasTransistors = (state.devices?.transistorsPurchased ?? 0) >= reqT;
    const strictUnlocked = (state.unlocks?.microprocessor) || (hasBoard && hasTransistors);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateDeviceCost("microprocessor", 0, config, state);
    const canAfford = big(state.energy).gte(cost);
    const reasons = [];
    if (isOwned) reasons.push("Microprocessor is already installed (Unique device)");
    if (!hasBoard) reasons.push("Requires Transistor Board");
    if (!hasTransistors && reqT > 0) reasons.push(`Requires at least ${reqT} Transistors (have ${state.devices?.transistorsPurchased ?? 0})`);
    if (!canAfford) reasons.push(`Insufficient energy (needs ${formatEnergy(cost)})`);
    return {
      eligible: unlocked && canAfford && !isOwned,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { count = 1, isForced = false } = {}) => {
    const isOwned = (state.devices?.microprocessor?.owned ?? 0) >= 1;
    if (isOwned && !isForced) {
      return { success: false, newCount: 1, cost: big(0), count: 0 };
    }
    const cost = calculateDeviceCost("microprocessor", 0, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: state.devices?.microprocessor?.owned ?? 0, cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.microprocessor.owned = 1;
    state.unlocks.microprocessor = true;
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

// ----------------------------------------------------------------------------
// 5. Overclocker
// ----------------------------------------------------------------------------
registerElement({
  id: "overclocker",
  name: "Overclocker",
  category: "computation",
  lane: "efficiency",
  icon: "overclocker",
  description: "Temporarily accelerates the selected computation.",
  unique: true,
  getCost: (state, config) => calculateDeviceCost("overclocker", 0, config, state),
  getOwned: (state) => state.devices?.overclocker?.owned ?? 0,
  isRevealed: (state) => (state.devices?.microprocessor?.owned ?? 0) > 0 || Boolean(state.unlocks?.overclocker),
  isUnlocked: (state, config) => {
    if (state.unlocks?.overclocker) return true;
    const microOwned = (state.devices?.microprocessor?.owned ?? 0) > 0;
    const target = state.devices?.microprocessor?.target ?? "AImp";
    const tCount = state.devices?.transistorAllocations?.[target] ?? 0;
    return microOwned && tCount >= 2;
  },
  isEligible: (state, config) => {
    const microOwned = (state.devices?.microprocessor?.owned ?? 0) > 0;
    const target = state.devices?.microprocessor?.target ?? "AImp";
    const tCount = state.devices?.transistorAllocations?.[target] ?? 0;
    const strictUnlocked = (state.unlocks?.overclocker) || (microOwned && tCount >= 2);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateDeviceCost("overclocker", 0, config, state);
    const canAfford = big(state.energy).gte(cost);
    const notOwned = (state.devices?.overclocker?.owned ?? 0) === 0;
    const reasons = [];
    if (!strictUnlocked) reasons.push("Requires Microprocessor and at least 2 Transistors allocated to its target");
    if (!notOwned) reasons.push("Already owned (unique)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford && notOwned,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { isForced = false } = {}) => {
    const cost = calculateDeviceCost("overclocker", 0, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: 0, cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.overclocker.owned = 1;
    state.unlocks.overclocker = true;
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

// ----------------------------------------------------------------------------
// 6. CRC Gadget
// ----------------------------------------------------------------------------
registerElement({
  id: "crcGadget",
  name: "CRC Gadget",
  category: "energy",
  lane: "resources",
  icon: "crc-gadget",
  description: "Amplifies Cosmic Radiation Condenser energy output.",
  unique: true,
  getCost: (state, config) => calculateDeviceCost("crcGadget", 0, config, state),
  getOwned: (state) => state.devices?.crcGadget?.owned ?? 0,
  isRevealed: () => true,
  isUnlocked: (state) => isDevicesUnlocked(state),
  isEligible: (state, config) => {
    const strictUnlocked = isDevicesUnlocked(state);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateDeviceCost("crcGadget", 0, config, state);
    const canAfford = big(state.energy).gte(cost);
    const notOwned = (state.devices?.crcGadget?.owned ?? 0) === 0;
    const reasons = [];
    if (!strictUnlocked) reasons.push("Unlocks after your first Machine Learning.");
    if (!notOwned) reasons.push("Already owned (unique)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford && notOwned,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { isForced = false } = {}) => {
    const cost = calculateDeviceCost("crcGadget", 0, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: 0, cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.crcGadget.owned = 1;
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

// ----------------------------------------------------------------------------
// 7. Capacitor
// ----------------------------------------------------------------------------
registerElement({
  id: "capacitor",
  name: "Capacitor",
  category: "energy",
  lane: "resources",
  icon: "capacitor",
  description: "Amplifies the energy contribution of the entire Algorithm Feature chain.",
  unique: false,
  getCost: (state, config, count = 1) =>
    calculateBulkDeviceCost("capacitor", state.devices?.capacitors ?? 0, count, config, state),
  getOwned: (state) => state.devices?.capacitors ?? 0,
  isRevealed: (state) => (state.computerLevel ?? 1) >= 2 || Boolean(state.unlocks?.capacitor),
  isUnlocked: (state, config) => {
    if (state.unlocks?.capacitor) return true;
    return (state.computerLevel ?? 1) >= 2;
  },
  isEligible: (state, config, count = 1) => {
    const strictUnlocked = (state.unlocks?.capacitor) || (state.computerLevel ?? 1) >= 2;
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateBulkDeviceCost("capacitor", state.devices?.capacitors ?? 0, count, config, state);
    const canAfford = big(state.energy).gte(cost);
    const reasons = [];
    if (!strictUnlocked) reasons.push("Requires completing your first Machine Learning operation (Computer Level 2)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { count = 1, isForced = false } = {}) => {
    const k = Math.max(1, Math.floor(count ?? 1));
    const cost = calculateBulkDeviceCost("capacitor", state.devices?.capacitors ?? 0, k, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: (state.devices?.capacitors ?? 0), cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.capacitors = (state.devices.capacitors ?? 0) + k;
    state.unlocks.capacitor = true;
    return { success: true, newCount: state.devices.capacitors, cost, count: k };
  },
});

// ----------------------------------------------------------------------------
// 8. Processor
// ----------------------------------------------------------------------------
registerElement({
  id: "processor",
  name: "Processor",
  category: "computation",
  lane: "efficiency",
  icon: "processor",
  description: "Improves the effectiveness of study speed-efficiency devices (+5% per unit).",
  unique: false,
  getCost: (state, config, count = 1) =>
    calculateBulkDeviceCost("processor", state.devices?.processors ?? 0, count, config, state),
  getOwned: (state) => state.devices?.processors ?? 0,
  isRevealed: (state) => Boolean(state.unlocks?.processor) || big(state.energy).gte(1e-6) || big(state.peakEnergy ?? 0).gte(1e-6),
  isUnlocked: (state, config) => Boolean(state.unlocks?.processor) || big(state.energy).gte(1e-6) || big(state.peakEnergy ?? 0).gte(1e-6),
  isEligible: (state, config, count = 1) => {
    const strictUnlocked = Boolean(state.unlocks?.processor) || big(state.energy).gte(1e-6) || big(state.peakEnergy ?? 0).gte(1e-6);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateBulkDeviceCost("processor", state.devices?.processors ?? 0, count, config, state);
    const canAfford = big(state.energy).gte(cost);
    const reasons = [];
    if (!strictUnlocked) reasons.push("Requires reaching 1 µJ (1e-6 J) stored energy");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && canAfford,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { count = 1, isForced = false } = {}) => {
    const k = Math.max(1, Math.floor(count ?? 1));
    const cost = calculateBulkDeviceCost("processor", state.devices?.processors ?? 0, k, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: (state.devices?.processors ?? 0), cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    state.devices.processors = (state.devices.processors ?? 0) + k;
    state.unlocks.processor = true;
    return { success: true, newCount: state.devices.processors, cost, count: k };
  },
});

// ----------------------------------------------------------------------------
// 9. RAM (replaces Hard Disk — passive AImp Data multiplier, capped by SO / s7)
// ----------------------------------------------------------------------------
registerElement({
  id: "ram",
  name: "RAM",
  category: "learning",
  lane: "resources",
  icon: "ram",
  description: "Passively multiplies AImp Data contribution up to a cap scaled by Setup Optimizations (no energy drain).",
  unique: false,
  getCost: (state, config, count = 1) =>
    calculateBulkDeviceCost("ram", state.devices?.ram?.owned ?? 0, count, config, state),
  getOwned: (state) => state.devices?.ram?.owned ?? 0,
  isRevealed: (state) => Boolean(state.unlocks?.ram) || (state.facilityOptimizations ?? 0) >= 1,
  isUnlocked: (state) => {
    if (state.unlocks?.ram) return true;
    return (state.facilityOptimizations ?? 0) >= 1;
  },
  isEligible: (state, config, count = 1) => {
    const strictUnlocked = Boolean(state.unlocks?.ram) || (state.facilityOptimizations ?? 0) >= 1;
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const owned = Math.max(0, Math.floor(state.devices?.ram?.owned ?? 0));
    const maxUseful = calculateRamMaxUsefulUnits(state, config);
    const remaining = Math.max(0, maxUseful - owned);
    const isMaxed = maxUseful > 0 && remaining <= 0;
    const effectiveCount = Math.max(1, Math.min(Math.floor(count ?? 1), Math.max(1, remaining)));
    const cost = calculateBulkDeviceCost("ram", owned, effectiveCount, config, state);
    const canAfford = !isMaxed && big(state.energy).gte(cost);
    const bonus = calculateRamAImpBonus(state, config);
    const reasons = [];
    if (!strictUnlocked) reasons.push("Unlocked after the first Setup Optimization (SO1)");
    if (isMaxed) reasons.push(`MAX (${owned}/${maxUseful} useful units)`);
    else if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && !isMaxed && canAfford,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
      meta: { owned, maxUseful, remaining, isMaxed, bonus, effectiveCount },
    };
  },
  applyPurchase: (state, config, { count = 1, isForced = false } = {}) => {
    const owned = Math.max(0, Math.floor(state.devices?.ram?.owned ?? 0));
    const maxUseful = calculateRamMaxUsefulUnits(state, config);
    const remaining = Math.max(0, maxUseful - owned);
    if (remaining <= 0) {
      return { success: false, newCount: owned, cost: big(0), count: 0, maxed: true };
    }
    const k = Math.min(remaining, Math.max(1, Math.floor(count ?? 1)));
    const cost = calculateBulkDeviceCost("ram", owned, k, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: owned, cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    if (!state.devices.ram) state.devices.ram = { owned: 0 };
    state.devices.ram.owned = owned + k;
    state.unlocks.ram = true;
    return { success: true, newCount: state.devices.ram.owned, cost, count: k };
  },
});

// ----------------------------------------------------------------------------
// 9b. Statistics Display (Unique Learning Device)
// ----------------------------------------------------------------------------
registerElement({
  id: "statisticsDisplay",
  name: "Statistics Display",
  category: "learning",
  lane: "resources",
  icon: "icon-statistics",
  description: "Unlocks advanced facility statistics and energy production records.",
  unique: true,
  getCost: (state, config) => calculateDeviceCost("statisticsDisplay", 0, config, state),
  getOwned: (state) => (((state.devices?.statisticsDisplay?.owned ?? state.devices?.statisticsDisplay) ?? 0) >= 1 ? 1 : 0),
  isRevealed: () => true,
  isUnlocked: (state) => isDevicesUnlocked(state),
  isEligible: (state, config) => {
    const isOwned = ((state.devices?.statisticsDisplay?.owned ?? state.devices?.statisticsDisplay ?? 0) >= 1);
    const strictUnlocked = isDevicesUnlocked(state);
    const unlocked = strictUnlocked || Boolean(state.devMode);
    const cost = calculateDeviceCost("statisticsDisplay", 0, config, state);
    const canAfford = big(state.energy).gte(cost);
    const reasons = [];
    if (!strictUnlocked) reasons.push("Unlocks after your first Machine Learning.");
    if (isOwned) reasons.push("Statistics Display is already installed (Unique device)");
    if (!canAfford) reasons.push("Insufficient energy");
    return {
      eligible: unlocked && !isOwned && canAfford,
      isUnlocked: unlocked,
      strictUnlocked,
      canAfford,
      cost,
      reasons,
    };
  },
  applyPurchase: (state, config, { isForced = false } = {}) => {
    const isOwned = ((state.devices?.statisticsDisplay?.owned ?? state.devices?.statisticsDisplay ?? 0) >= 1);
    if (isOwned && !isForced) {
      return { success: false, newCount: 1, cost: big(0), count: 0 };
    }
    const cost = calculateDeviceCost("statisticsDisplay", 0, config, state);
    if (!big(state.energy).gte(cost) && !isForced) {
      return { success: false, newCount: 0, cost: big(0), count: 0 };
    }
    if (big(state.energy).gte(cost)) {
      state.energy = big(state.energy).sub(cost);
    }
    if (!state.devices.statisticsDisplay || typeof state.devices.statisticsDisplay !== "object") {
      state.devices.statisticsDisplay = { owned: 0 };
    }
    state.devices.statisticsDisplay.owned = 1;
    state.unlocks.statisticsDisplay = true;
    state.stats.totalPurchases = (state.stats.totalPurchases ?? 0) + 1;
    return { success: true, newCount: 1, cost, count: 1 };
  },
});

// ----------------------------------------------------------------------------
// 10b. Backpropagator (Study below A.Red, revealed at 3000 ARed, paid in ARed)
// ----------------------------------------------------------------------------
function isBackpropagatorGateMet(state, config) {
  const bpCfg = config.devices?.backpropagator ?? {};
  const revealARed = Math.max(0, Math.floor(Number(bpCfg.revealARedThreshold ?? 3000) || 3000));
  const curARed = Math.max(0, Math.floor(state.algorithms?.ARed?.owned ?? 0));
  const owned = Math.max(0, Math.floor(Number(state.devices?.backpropagator?.owned ?? state.devices?.backpropagator ?? 0) || 0));
  const revealed = Boolean(state.unlocks?.backpropagator) || owned > 0 || curARed >= revealARed;
  return { revealARed, curARed, owned, revealed, gateOk: revealed };
}

registerElement({
  id: "backpropagator",
  name: "Backpropagator",
  category: "study",
  currency: "ARed",
  lane: "resources",
  icon: "backpropagator",
  description: "Study unlocked at 3,000 A.Red. Spent in A.Red to cap resonance potential at 10^N (R = max(0, A.Red - 1000)).",
  unique: false,
  getCost: (state, config, count = 1) => {
    const owned = Math.max(0, Math.floor(Number(state.devices?.backpropagator?.owned ?? state.devices?.backpropagator ?? 0) || 0));
    return big(calculateBulkBackpropagatorARedCost(owned, count, config));
  },
  getOwned: (state) => {
    const val = state.devices?.backpropagator?.owned ?? state.devices?.backpropagator ?? 0;
    return Math.max(0, Math.floor(Number(val) || 0));
  },
  isRevealed: (state, config) => isBackpropagatorGateMet(state, config).revealed,
  isUnlocked: (state, config) => isBackpropagatorGateMet(state, config).revealed,
  isEligible: (state, config, count = 1) => {
    const { revealARed, curARed, owned, revealed } = isBackpropagatorGateMet(state, config);
    const bpCfg = config.devices?.backpropagator ?? {};
    const maxLevel = Math.max(0, Math.floor(Number(bpCfg.maxLevel ?? 0) || 0));
    const isMaxed = maxLevel > 0 && owned >= maxLevel;
    const k = Math.max(1, Math.floor(count ?? 1));
    const effectiveK = maxLevel > 0 ? Math.max(1, Math.min(k, Math.max(1, maxLevel - owned))) : k;
    const costNum = calculateBulkBackpropagatorARedCost(owned, effectiveK, config);
    const cost = big(costNum);
    const unlocked = revealed || Boolean(state.devMode);
    const canAfford = !isMaxed && curARed >= costNum;
    const reasons = [];
    if (!revealed) reasons.push(`Requires reaching ${revealARed} A.Red`);
    if (isMaxed) reasons.push(`MAX level reached (${owned}/${maxLevel})`);
    else if (!canAfford) reasons.push(`Needs ${costNum} A.Red (have ${curARed})`);

    return {
      eligible: unlocked && canAfford && !isMaxed,
      isUnlocked: unlocked,
      strictUnlocked: revealed,
      canAfford,
      cost,
      reasons,
      meta: { level: owned, maxLevel, isMaxed, currency: "ARed", costARed: costNum },
    };
  },
  applyPurchase: (state, config, { count = 1, isForced = false } = {}) => {
    const bpCfg = config.devices?.backpropagator ?? {};
    const owned = Math.max(0, Math.floor(Number(state.devices?.backpropagator?.owned ?? state.devices?.backpropagator ?? 0) || 0));
    const maxLevel = Math.max(0, Math.floor(Number(bpCfg.maxLevel ?? 0) || 0));
    const remaining = maxLevel > 0 ? Math.max(0, maxLevel - owned) : Infinity;
    if (remaining <= 0) {
      return { success: false, newCount: owned, cost: big(0), count: 0, maxed: true };
    }
    const k = Math.min(remaining, Math.max(1, Math.floor(count ?? 1)));
    const costNum = calculateBulkBackpropagatorARedCost(owned, k, config);
    const curARed = Math.max(0, Math.floor(state.algorithms?.ARed?.owned ?? 0));
    if (curARed < costNum && !isForced) {
      return { success: false, newCount: owned, cost: big(0), count: 0 };
    }
    if (curARed >= costNum) {
      state.algorithms.ARed.owned = curARed - costNum;
    }
    const nextOwned = owned + k;
    if (typeof state.devices.backpropagator === "object" && state.devices.backpropagator !== null) {
      state.devices.backpropagator.owned = nextOwned;
    } else {
      state.devices.backpropagator = { owned: nextOwned };
    }
    state.unlocks.backpropagator = true;
    return { success: true, newCount: nextOwned, cost: big(costNum), count: k, currency: "ARed" };
  },
});

// ----------------------------------------------------------------------------
// 11. Run Machine Learning (Soft Reset)
// ----------------------------------------------------------------------------
registerElement({
  id: "machineLearning",
  name: "Run Machine Learning",
  category: "reset",
  description: "Advances Computer Level, strengthening Algorithm Features and conversion efficiency.",
  unique: false,
  getCost: () => null,
  getOwned: (state) => state.computerLevel ?? 1,
  isUnlocked: () => true,
  isEligible: (state, config) => {
    const rawData = calculateAvailableData(state, config);
    const requiredData = calculateRequiredDataForNextComputerLevel(state.computerLevel ?? 1, config, state);
    const currentData = Math.min(Math.max(0, rawData), requiredData);
    const naturallyEligible = currentData >= requiredData;
    const eligible = naturallyEligible || Boolean(state.devMode);
    const reasons = [];
    if (!naturallyEligible) {
      reasons.push(`Requires ${requiredData} Available Data (have ${currentData})`);
    }
    return {
      eligible,
      isUnlocked: true,
      strictUnlocked: naturallyEligible,
      canAfford: true,
      cost: null,
      reasons,
      meta: { currentData, rawData, requiredData },
    };
  },
  applyPurchase: (state, config) => {
    state.computerLevel = (state.computerLevel ?? 1) + 1;
    // Reset algorithm inventories and cycle stats
    state.algorithms.AImp.owned = 0;
    state.algorithms.AImp.produced = 0;
    state.algorithms.AUpg.owned = 0;
    state.algorithms.AUpg.produced = 0;
    state.algorithms.ARec.owned = 0;
    state.algorithms.ARec.produced = 0;
    if (state.algorithms.ARed) {
      state.algorithms.ARed.owned = 0;
      state.algorithms.ARed.produced = 0;
    }

    // Reset study improve milestones & multipliers on Machine Learning (Section 1.8)
    if (state.studyImproves) {
      state.studyImproves.AImp = { completions: 0, claimed: 0 };
      state.studyImproves.AUpg = { completions: 0, claimed: 0 };
      state.studyImproves.ARec = { completions: 0, claimed: 0 };
      state.studyImproves.ARed = { completions: 0, claimed: 0 };
    }

    // Clear study queues and pending worker reservations
    state.studyQueues.AImp = 0;
    state.studyQueues.AUpg = 0;
    state.studyQueues.ARec = 0;
    state.studyQueues.ARed = 0;
    state.reservedInputs.AImp = 0;
    state.reservedInputs.AUpg = 0;
    state.reservedInputs.ARec = 0;
    state.manualStudy.active = false;
    state.manualStudy.elapsed = 0;
    if (state.manualStudies) {
      for (const t of ["AImp", "AUpg", "ARec", "ARed"]) {
        if (state.manualStudies[t]) {
          state.manualStudies[t].active = false;
          state.manualStudies[t].elapsed = 0;
        }
      }
    }

    // RAM persists across Machine Learning!
    // Record ML duration telemetry cleanly
    if (state.stats) {
      const mlDur = Math.max(0, Number(state.stats.timeSinceLastML ?? 0));
      state.stats.lastMlDuration = mlDur;
      if (!Array.isArray(state.stats.mlTimesHistory)) state.stats.mlTimesHistory = [];
      state.stats.mlTimesHistory = [
        { level: state.computerLevel, duration: mlDur, at: state.stats.gameTime ?? 0 },
        ...state.stats.mlTimesHistory,
      ].slice(0, 20);
      state.stats.timeSinceLastML = 0;
    }

    // Preserve active Overclocker and its transistor reservation coherently across ML
    state.stats.totalMachineLearningsEra = (state.stats.totalMachineLearningsEra ?? 0) + 1;

    // Check unlocks (Devices, AutoCalculators, Capacitor, AUpg, and ARec unlock at ML2)
    if (state.computerLevel >= 2) {
      state.unlocks.capacitor = true;
      state.unlocks.devices = true;
      state.unlocks.chips = true;
      state.unlocks.AUpg = true;
      state.unlocks.ARec = true;
    }

    state.stats.totalMachineLearnings = (state.stats.totalMachineLearnings ?? 0) + 1;

    return { newCount: state.computerLevel, cost: null, count: 1 };
  },
});

// ----------------------------------------------------------------------------
// 12. Facility Optimization (Hard Reset)
// ----------------------------------------------------------------------------
registerElement({
  id: "facilityOptimization",
  name: "Facility Optimization",
  category: "reset",
  description: "Permanently improves operational device effectiveness across future cycles.",
  unique: false,
  getCost: () => null,
  getOwned: (state) => state.facilityOptimizations ?? 0,
  isUnlocked: (state, config) => {
    return (state.computerLevel ?? 1) >= calculateFacilityOptimizationRequirement(state.facilityOptimizations ?? 0, config);
  },
  isEligible: (state, config) => {
    const requiredLevel = calculateFacilityOptimizationRequirement(state.facilityOptimizations ?? 0, config);
    const currentLevel = state.computerLevel ?? 1;
    const naturallyEligible = currentLevel >= requiredLevel;
    const eligible = naturallyEligible || Boolean(state.devMode);
    const reasons = [];
    if (!naturallyEligible) {
      reasons.push(`Requires Computer Level ${requiredLevel} (current Level: ${currentLevel})`);
    }
    return {
      eligible,
      isUnlocked: eligible,
      strictUnlocked: naturallyEligible,
      canAfford: true,
      cost: null,
      reasons,
      meta: { currentLevel, requiredLevel },
    };
  },
  applyPurchase: (state, config) => {
    state.facilityOptimizations = (state.facilityOptimizations ?? 0) + 1;

    // Reset all Study Improvements
    state.studyImproves = {
      AImp: { completions: 0, claimed: 0 },
      AUpg: { completions: 0, claimed: 0 },
      ARec: { completions: 0, claimed: 0 },
      ARed: { completions: 0, claimed: 0 },
    };

    // 1. Reset A-Feature inventories
    state.algorithms.AImp.owned = 0;
    state.algorithms.AImp.produced = 0;
    state.algorithms.AUpg.owned = 0;
    state.algorithms.AUpg.produced = 0;
    state.algorithms.ARec.owned = 0;
    state.algorithms.ARec.produced = 0;
    if (state.algorithms.ARed) {
      state.algorithms.ARed.owned = 0;
      state.algorithms.ARed.produced = 0;
    }

    // 2. Clear pending studies and reservations
    state.studyQueues.AImp = 0;
    state.studyQueues.AUpg = 0;
    state.studyQueues.ARec = 0;
    state.studyQueues.ARed = 0;
    state.reservedInputs.AImp = 0;
    state.reservedInputs.AUpg = 0;
    state.reservedInputs.ARec = 0;
    state.manualStudy.active = false;
    state.manualStudy.elapsed = 0;
    if (state.manualStudies) {
      for (const t of ["AImp", "AUpg", "ARec", "ARed"]) {
        if (state.manualStudies[t]) {
          state.manualStudies[t].active = false;
          state.manualStudies[t].elapsed = 0;
        }
      }
    }

    // 3. Reset Stored Energy and Peak Energy to zero
    state.energy = big(0);
    state.peakEnergy = big(0);

    // 4. Reset RAM on Setup Optimization
    if (!state.devices.ram) state.devices.ram = { owned: 0 };
    state.devices.ram.owned = 0;

    // 5. Remove conventional purchased hardware
    state.devices.chips.owned = 0;
    state.devices.chips.allocations = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
    state.devices.chips.freePersistent = { AImp: false, AUpg: false, ARec: false, ARed: false };
    state.devices.transistorBoard.owned = false;
    state.devices.transistorsPurchased = 0;
    state.devices.transistorAllocations = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
    state.devices.microprocessor.owned = 0;
    state.devices.microprocessor.target = "AImp";
    state.devices.microprocessor.secondaryTarget = null;
    state.devices.overclocker.owned = 0;
    state.devices.overclocker.active = false;
    state.devices.overclocker.remainingDuration = 0;
    state.devices.overclocker.target = null;
    state.devices.overclocker.initialTransistors = 0;
    state.devices.overclocker.reservedTransistors = 0;
    state.devices.overclocker.consumedTransistors = 0;
    state.devices.overclocker.duration = 0;
    state.devices.overclocker.activeSeconds = 0;
    state.devices.overclocker.frozenOverclockBonus = 1;
    state.devices.overclocker.legacyPreDebited = false;
    state.devices.crcGadget.owned = 0;
    state.devices.capacitors = 0;
    state.devices.processors = 0;
    state.devices.backpropagator = { owned: 0 };

    // 6. Quark-paid Science Era Power Cells persist across Setup Optimization!

    // 7. Tech unlocks:
    // AUpg, ARec, Devices, and RAM are unlocked permanently across facility optimizations!
    state.unlocks.AUpg = true;
    state.unlocks.ARec = true;
    state.unlocks.devices = true;
    state.unlocks.ram = true;
    state.studyAffordedThisSo = { AUpg: false, ARec: false, ARed: false };
    if (state.facilityOptimizations >= 2) {
      state.unlocks.ARed = true;
    }
    state.unlocks.backpropagator = false;
    state.unlocks.processor = false; // Only appears when 1e-6 J is reached
    state.unlocks.transistorBoard = false;
    state.unlocks.microprocessor = false;
    state.unlocks.overclocker = false;
    state.unlocks.capacitor = true;
    state.unlocks.chips = true;

    state.stats.totalFacilityOptimizations = (state.stats.totalFacilityOptimizations ?? 0) + 1;
    if (state.stats) {
      const soDur = Math.max(0, Number(state.stats.timeSinceLastSO ?? 0));
      state.stats.lastSoDuration = soDur;
      if (!Array.isArray(state.stats.soTimesHistory)) state.stats.soTimesHistory = [];
      state.stats.soTimesHistory = [
        { stage: state.facilityOptimizations, duration: soDur, at: state.stats.gameTime ?? 0 },
        ...state.stats.soTimesHistory,
      ].slice(0, 20);
      state.stats.timeSinceLastSO = 0;
    }
    if (((state.devices?.statisticsDisplay?.owned ?? state.devices?.statisticsDisplay) ?? 0) > 0) {
      state.unlocks.statisticsDisplay = true;
    }

    return { newCount: state.facilityOptimizations, cost: null, count: 1 };
  },
});

export function evaluateElement(element, state, config, count = 1) {
  const k = Math.max(1, Math.floor(count ?? 1));
  const check = element.isEligible(state, config, k);
  const cost = element.getCost ? element.getCost(state, config, k) : null;
  const owned = element.getOwned ? element.getOwned(state) : 0;
  const isRevealed = element.isRevealed ? element.isRevealed(state, config) : (check.isUnlocked || check.strictUnlocked);

  const strictUnlocked = Boolean(check.strictUnlocked);
  const canAfford = Boolean(check.canAfford);
  const isDevMode = Boolean(state.devMode);

  // Eligible naturally: unlocked + affordable + eligible (e.g. unique not owned)
  const naturallyEligible = Boolean(strictUnlocked && canAfford && check.eligible);

  // In devMode, player can bypass tech milestone locks, but MUST ALWAYS AFFORD THE COST!
  const devBypassUnlocked = Boolean(isDevMode && !strictUnlocked && canAfford && check.eligible);

  let visualStatus = "locked";
  let canClick = false;

  const chCheck = checkChallengeActionAllowed(
    state,
    "buyDevice",
    { elementId: element.id },
    config,
  );
  const challengeBlocked = !chCheck.allowed;
  const challengeReason = challengeBlocked ? (chCheck.reason || "Disabled by challenge") : "";

  if (challengeBlocked) {
    visualStatus = "locked";
    canClick = false;
  } else if (naturallyEligible) {
    visualStatus = "eligible";
    canClick = true;
  } else if (devBypassUnlocked) {
    visualStatus = "dev-bypass";
    canClick = true;
  } else if (!canAfford) {
    visualStatus = "unaffordable";
    canClick = false;
  } else {
    visualStatus = "locked";
    canClick = false;
  }

  const reasons = challengeBlocked
    ? [challengeReason, ...(check.reasons ?? [])]
    : (check.reasons ?? []);

  return {
    element,
    id: element.id,
    name: element.name,
    category: element.category,
    lane: element.lane ?? "efficiency",
    icon: element.icon ?? "auto-calculator",
    description: element.description,
    unique: element.unique ?? false,
    owned,
    cost,
    count: k,
    isRevealed,
    isUnlocked: check.isUnlocked,
    strictUnlocked: check.strictUnlocked,
    canAfford: check.canAfford,
    naturallyEligible: naturallyEligible && !challengeBlocked,
    challengeBlocked,
    challengeReason,
    visualStatus,
    canClick,
    reasons,
    meta: check.meta ?? {},
  };
}
