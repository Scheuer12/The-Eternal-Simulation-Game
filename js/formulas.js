/**
 * formulas.js
 * Pure mathematical formulas for The Eternal Simulation (Energy Era + Science Era v1).
 * Strictly decoupled from state mutation and UI.
 * Power Cells and Energy Overflow Decay removed for Science Era v1.
 */

import { big, bigMax, bigMin, BigNum } from "./numeric.js";
import { defaultFormulaRegistry } from "./formula-registry.js";
import { hasSciencePerk } from "./science-tree.js";
import {
  calculateQuantumBonuses,
  calculateEffectiveConversionFactor,
  calculateFlybackCapacitorMultiplier,
  calculateFlybackCapacitorNthCost,
} from "./science-economy.js";

// ============================================================================
// 1. ALGORITHM STRENGTHS & PERFORMANCE
// ============================================================================

export function calculateAlgorithmStrengths(computerLevel = 1, config = {}, capacitorMultiplier = 1.0) {
  const L = Math.max(1, Math.floor(computerLevel ?? 1));
  const B = config.economy?.algorithmBaseStrength ?? 1e-15;
  // Unit output strength always uses original configured reference conversion factor (12),
  // NEVER reduced by Algorithm Fusion (s10) or Quantum Annealing (q3).
  const F = config.economy?.algorithmConversionFactor ?? 12;
  const C = big(capacitorMultiplier ?? 1);
  const safeC = C.gte(0) ? C : big(1);

  const aImp = big(B).mul(L).mul(safeC);
  const aUpg = aImp.mul(F).mul(L + 1);
  const aRec = aUpg.mul(F).mul(L + 1);
  const aRed = aRec.mul(F).mul(L + 1);

  const toNumOrBig = (d) => (d.lte(1e300) && d.gte(-1e300) ? d.toNumber() : d);

  return {
    AImp: toNumOrBig(aImp),
    AUpg: toNumOrBig(aUpg),
    ARec: toNumOrBig(aRec),
    ARed: toNumOrBig(aRed),
  };
}

export function calculateAlgorithmBaseStrengths(config = {}) {
  return calculateAlgorithmStrengths(1, config, 1.0);
}

export function calculateComputerPerformanceMultiplier() {
  return 1.0;
}

export function calculateCapacitorMultiplier(
  capacitorsOwned = 0,
  config = {},
  deviceMultiplier = 1,
  state = null,
) {
  const c = Math.max(0, Math.floor(capacitorsOwned ?? 0));
  if (state && hasSciencePerk(state, "e2")) {
    const procs = state.devices?.processors ?? 0;
    return calculateFlybackCapacitorMultiplier(c, deviceMultiplier, procs, state, config);
  }
  const bonusPerUnit = config.devices?.capacitor?.bonusPerUnit ?? 0.5;
  return 1 + bonusPerUnit * c * deviceMultiplier;
}

export function calculateAlgorithmPerformance(state = {}, config = {}, statResolver = null) {
  const compLevel = state.computerLevel ?? 1;
  const aImpOwned = state.algorithms?.AImp?.owned ?? 0;
  const aUpgOwned = state.algorithms?.AUpg?.owned ?? 0;
  const aRecOwned = state.algorithms?.ARec?.owned ?? 0;
  const aRedOwned = state.algorithms?.ARed?.owned ?? 0;

  const deviceMultiplier = statResolver
    ? statResolver.resolve("devices.globalMultiplier", { state, config })
    : calculateTotalDeviceMultiplier(state, config);

  const capacitorMult = statResolver
    ? statResolver.resolve("algorithms.AImp.capacitorMultiplier", { state, config })
    : calculateCapacitorMultiplier(state.devices?.capacitors ?? 0, config, deviceMultiplier, state);

  const strengths = calculateAlgorithmStrengths(compLevel, config, capacitorMult);

  const aImpContrib = big(strengths.AImp).mul(aImpOwned);
  const aUpgContrib = big(strengths.AUpg).mul(aUpgOwned);
  const aRecContrib = big(strengths.ARec).mul(aRecOwned);
  const aRedContrib = big(strengths.ARed ?? 0).mul(aRedOwned);

  return aImpContrib.add(aUpgContrib).add(aRecContrib).add(aRedContrib);
}

export function calculateCrcMultiplier(state = {}, config = {}, deviceMultiplier = 1) {
  const hasGadget = (state.devices?.crcGadget?.owned ?? 0) > 0;
  if (!hasGadget) return 1.0;
  let baseMult = config.devices?.crcGadget?.productionMultiplier ?? 2.0;
  if (hasSciencePerk(state, "e3")) {
    baseMult *= (config.science?.perks?.e3CrcGadgetMult ?? 2.0);
  }
  return 1.0 + (baseMult - 1.0) * deviceMultiplier;
}

export function getBackpropagatorGate(state, config) {
  const revealARed = Math.max(0, Math.floor(Number(config.devices?.backpropagator?.revealARedThreshold ?? 3000) || 3000));
  const curARed = Math.max(0, Math.floor(state.algorithms?.ARed?.owned ?? 0));
  const owned = Math.max(0, Math.floor(Number(state.devices?.backpropagator?.owned ?? state.devices?.backpropagator ?? 0) || 0));
  const revealed = Boolean(state.unlocks?.backpropagator) || owned > 0 || curARed >= revealARed;
  return { revealARed, curARed, owned, revealed };
}

export function calculateBackpropagatorDetails(stateOrCount = 0, config = {}, isOwnedOrResolver = null) {
  let level = 0;
  let aRed = 0;
  let stateObj = null;

  const devConfig = config.devices?.backpropagator ?? {};
  const perks = config.science?.perks ?? {};
  const offset = Math.max(0, Math.floor(Number(devConfig.redesignOffset ?? 1000) || 0));
  const capBase = Math.max(1, Number(devConfig.capBase ?? 10) || 10);

  if (typeof stateOrCount === "object" && stateOrCount !== null) {
    stateObj = stateOrCount;
    const rawOwned = stateObj.devices?.backpropagator?.owned ?? stateObj.devices?.backpropagator ?? 0;
    level = Math.max(0, Math.floor(Number(rawOwned) || 0));
    aRed = Math.max(0, Math.floor(stateObj.algorithms?.ARed?.owned ?? 0));
  } else {
    // Numeric overload: treats argument directly as effective raw R above offset (or 0) for unit helpers
    aRed = Math.max(0, Math.floor(Number(stateOrCount) || 0)) + offset;
    level = isOwnedOrResolver === false ? 0 : 1000;
  }

  let q = Number(devConfig.resonanceBase ?? 3.39);
  let Rsoft = Number(devConfig.softcapStart ?? 63);
  const Rhard = Number(devConfig.hardcapStart ?? 999);
  let s = Number(devConfig.softcapScale ?? 100);

  if (stateObj && hasSciencePerk(stateObj, "e7")) {
    q = Number(perks.e7BackpropagatorBase ?? 3.75);
  }
  if (stateObj && hasSciencePerk(stateObj, "e9")) {
    Rsoft = Number(perks.e9BackpropagatorSoftcapStart ?? 120);
    s = Number(perks.e9BackpropagatorSoftcapScale ?? 150);
  }

  const rawR = Math.max(0, aRed - offset);
  const Rbounded = Math.min(rawR, Rhard);
  const effectiveR = Rbounded > Rsoft
    ? Rsoft + s * Math.log1p((Rbounded - Rsoft) / s)
    : Rbounded;

  const capMult = level > 0 ? big(capBase).pow(level) : big(1.0);
  const nextCapMult = big(capBase).pow(level + 1);
  const uncappedMult = rawR > 0 ? big(q).pow(Math.sqrt(effectiveR)) : big(1.0);
  const activeMult = level > 0 && rawR > 0 ? bigMin(uncappedMult, capMult) : big(1.0);
  const isCapped = level > 0 && rawR > 0 && uncappedMult.gt(capMult);

  return {
    level,
    aRed,
    offset,
    rawR,
    effectiveR,
    resonanceBase: q,
    softcapStart: Rsoft,
    softcapScale: s,
    hardcapStart: Rhard,
    capBase,
    uncappedMult,
    capMult,
    nextCapMult,
    activeMult,
    isCapped,
  };
}

export function calculateBackpropagatorARedCost(currentLevel = 0, config = {}) {
  const bpCfg = config.devices?.backpropagator ?? {};
  const initCost = Math.max(1, Number(bpCfg.initialARedCost ?? 1024) || 1024);
  const mult = Math.max(1, Number(bpCfg.aRedCostMultiplier ?? 2) || 2);
  const N = Math.max(0, Math.floor(Number(currentLevel) || 0));
  return Math.ceil(initCost * (mult ** N));
}

export function calculateBulkBackpropagatorARedCost(currentLevel = 0, count = 1, config = {}) {
  const bpCfg = config.devices?.backpropagator ?? {};
  const initCost = Math.max(1, Number(bpCfg.initialARedCost ?? 1024) || 1024);
  const mult = Math.max(1, Number(bpCfg.aRedCostMultiplier ?? 2) || 2);
  const N = Math.max(0, Math.floor(Number(currentLevel) || 0));
  const k = Math.max(1, Math.floor(Number(count) || 1));
  if (k === 1) return Math.ceil(initCost * (mult ** N));
  if (mult === 1) return Math.ceil(initCost * k);
  return Math.ceil(initCost * (mult ** N) * ((mult ** k) - 1) / (mult - 1));
}

export function calculateBackpropagatorMultiplier(stateOrCount = 0, config = {}, isOwnedOrResolver = null) {
  return calculateBackpropagatorDetails(stateOrCount, config, isOwnedOrResolver).activeMult;
}

export function calculateEnergyProduction(state = {}, config = {}, statResolver = null) {
  const ap = calculateAlgorithmPerformance(state, config, statResolver);
  if (ap.lte(0)) return big(0);

  const deviceMultiplier = statResolver
    ? statResolver.resolve("devices.globalMultiplier", { state, config })
    : calculateTotalDeviceMultiplier(state, config);

  const crcMult = statResolver
    ? statResolver.resolve("devices.crc.multiplier", { state, config })
    : calculateCrcMultiplier(state, config, deviceMultiplier);

  const backpropagatorMult = calculateBackpropagatorMultiplier(state, config, statResolver);
  const perks = config.science?.perks ?? {};

  let prod = ap.mul(crcMult).mul(backpropagatorMult);

  // e1: Energy Conservation (x2 gross production)
  if (hasSciencePerk(state, "e1")) {
    prod = prod.mul(perks.e1GrossProductionMult ?? 2.0);
  }

  // e5: Amplification (apply Processor multiplier once to CRC production)
  if (hasSciencePerk(state, "e5")) {
    const procMult = calculateProcessorDeviceMultiplier(state.devices?.processors ?? 0, config);
    prod = prod.mul(procMult);
  }

  // e10: Energy Recursion (1.12 ^ historical SP)
  if (hasSciencePerk(state, "e10")) {
    const totalSp = Math.max(0, Math.floor(state.science?.totalSp ?? 0));
    if (totalSp > 0) {
      prod = prod.mul(big(perks.e10EnergyRecursionBase ?? 1.12).pow(totalSp));
    }
  }

  // e11: Vacuum Energy (10 ^ SO in current run)
  if (hasSciencePerk(state, "e11")) {
    const so = Math.max(0, Math.floor(state.facilityOptimizations ?? 0));
    if (so > 0) {
      prod = prod.mul(big(perks.e11VacuumEnergyBase ?? 10).pow(so));
    }
  }

  // q2: Quantum Superposition (+5% per log10(max(1, Q_current)))
  if (hasSciencePerk(state, "q2")) {
    const { q2ProdMult } = calculateQuantumBonuses(state.science?.quarks ?? 0, state, config);
    prod = prod.mul(q2ProdMult);
  }

  // e12: Zero Point Energy (LAST! Single application above 1 J/s)
  if (hasSciencePerk(state, "e12") && prod.gt(1)) {
    const exp = perks.e12ZeroPointExponent ?? 1.15;
    prod = prod.pow(exp);
  }

  return prod;
}

export function calculateEnergyEraProgress(storedEnergy = 0, config = {}) {
  const eVal = big(storedEnergy);
  const targetVal = big(config.energyEraProgress?.targetStoredEnergy ?? 100000000000);
  const scaleVal = big(config.energyEraProgress?.logScale ?? 1e-12);

  if (eVal.lte(0) || targetVal.lte(0) || scaleVal.lte(0)) {
    return 0;
  }
  if (eVal.gte(targetVal)) {
    return 1.0;
  }

  const clampedE = bigMin(eVal, targetVal);
  const ratioE = clampedE.div(scaleVal);
  const ratioT = targetVal.div(scaleVal);

  let num;
  if (ratioE.lt(1e-4)) {
    num = Math.log1p(ratioE.toNumber());
  } else {
    num = ratioE.add(1).ln().toNumber();
  }

  const den = ratioT.add(1).ln().toNumber();
  if (den <= 0 || !Number.isFinite(den)) return 0;

  const progress = num / den;
  return Math.min(1.0, Math.max(0, Number.isFinite(progress) ? progress : 0));
}

export function calculateEnergyEraPercent(storedEnergy = 0, config = {}) {
  const progress = calculateEnergyEraProgress(storedEnergy, config);
  if (progress >= 1.0) return 100.0;
  return Math.floor(progress * 1000) / 10;
}

// ============================================================================
// 2. DATA (XP), RAM & COMPUTER LEVEL PROGRESSION
// ============================================================================

export function calculateRamBonusCap(state = {}, config = {}) {
  const ramCfg = config.devices?.ram ?? {};
  if (state && hasSciencePerk(state, "s7")) {
    return Number(config.science?.perks?.s7RamBonusCap ?? ramCfg.s7BonusCap ?? 5.0);
  }
  return Number(ramCfg.defaultBonusCap ?? 3.0);
}

export function calculateRamMaxUsefulUnits(state = {}, config = {}) {
  const ramCfg = config.devices?.ram ?? {};
  const bonusPerUnit = Number(ramCfg.bonusPerUnit ?? 0.09);
  const D = calculateFacilityDeviceMultiplier(state?.facilityOptimizations ?? 0, config);
  const perUnit = bonusPerUnit * D;
  const cap = calculateRamBonusCap(state, config);
  if (perUnit <= 0 || !Number.isFinite(perUnit)) return 0;
  return Math.ceil(cap / perUnit - 1e-12);
}

export function calculateRamAImpBonus(state = {}, config = {}) {
  const n = Math.max(0, Math.floor(state?.devices?.ram?.owned ?? 0));
  if (n <= 0) return 0;
  const ramCfg = config.devices?.ram ?? {};
  const bonusPerUnit = Number(ramCfg.bonusPerUnit ?? 0.09);
  const D = calculateFacilityDeviceMultiplier(state?.facilityOptimizations ?? 0, config);
  const cap = calculateRamBonusCap(state, config);
  return Math.min(cap, bonusPerUnit * n * D);
}

export function calculateRamExtraData(state = {}, config = {}) {
  const aImpVal = config.dataXP?.aImpData ?? 1;
  const aImpOwned = state?.algorithms?.AImp?.owned ?? 0;
  const bonus = calculateRamAImpBonus(state, config);
  return aImpOwned * aImpVal * bonus;
}

export function calculateDataFromAlgorithms(state = {}, config = {}, { includeRam = true } = {}) {
  const aImpVal = config.dataXP?.aImpData ?? 1;
  const aUpgVal = config.dataXP?.aUpgData ?? 9;
  const aRecVal = config.dataXP?.aRecData ?? 81;
  const aRedVal = config.dataXP?.aRedData ?? 729;

  const aImpOwned = state.algorithms?.AImp?.owned ?? 0;
  const aUpgOwned = state.algorithms?.AUpg?.owned ?? 0;
  const aRecOwned = state.algorithms?.ARec?.owned ?? 0;
  const aRedOwned = state.algorithms?.ARed?.owned ?? 0;

  const ramBonus = includeRam ? calculateRamAImpBonus(state, config) : 0;
  let total = aImpOwned * aImpVal * (1 + ramBonus)
    + aUpgOwned * aUpgVal
    + aRecOwned * aRecVal
    + aRedOwned * aRedVal;

  // s3: Data Compression (1.5x total data once)
  if (hasSciencePerk(state, "s3")) {
    total *= (config.science?.perks?.s3ConversionDataMult ?? 1.5);
  }
  return total;
}

export function calculateAvailableData(state = {}, config = {}) {
  return calculateDataFromAlgorithms(state, config, { includeRam: true });
}

export function calculateEffectiveAvailableData(state = {}, config = {}) {
  const raw = calculateAvailableData(state, config);
  const required = calculateRequiredDataForNextComputerLevel(state.computerLevel ?? 1, config, state);
  return Math.min(Math.max(0, raw), required);
}

export function calculateUsefulHardDiskCapacity() {
  return 0;
}

export function calculatePolynomialDataRequirement(level = 1, config = {}) {
  const k = Math.max(1, Math.floor(level ?? 1));
  const base = config.dataXP?.machineLearning?.baseRequirement ?? 100;
  const scale = config.dataXP?.machineLearning?.scaleMultiplier ?? 2304;
  const exp = config.dataXP?.machineLearning?.powerExponent ?? 1.6643485138;
  return Math.ceil(base + scale * ((k - 1) ** exp));
}

export function calculateRequiredDataForNextComputerLevel(currentLevel = 1, config = {}, state = null) {
  const L = Math.max(1, Math.floor(currentLevel ?? 1));

  const rawAnchor = config.dataXP?.machineLearning?.xpExponentialStartLevel
    ?? config.dataXP?.xpExponentialStartLevel
    ?? config.xpExponentialStartLevel
    ?? 5;
  const A = Number.isFinite(rawAnchor) && rawAnchor >= 1 ? Math.floor(rawAnchor) : 5;

  const rawGrowth = config.dataXP?.machineLearning?.xpGrowthFactor
    ?? config.dataXP?.xpGrowthFactor
    ?? config.xpGrowthFactor
    ?? 1.45;
  const G = Number.isFinite(rawGrowth) && rawGrowth > 1 ? rawGrowth : 1.45;

  let baseXp = 0;
  if (L <= A) {
    baseXp = calculatePolynomialDataRequirement(L, config);
  } else {
    const xpA = calculatePolynomialDataRequirement(A, config);
    const power = L - A;
    const mult = G ** power;

    if (!Number.isFinite(mult)) {
      try {
        baseXp = big(xpA).mul(big(G).pow(power)).ceil();
      } catch {
        baseXp = big(Number.MAX_SAFE_INTEGER);
      }
    } else {
      baseXp = Math.ceil(xpA * mult);
    }
  }

  const mlCfg = config.dataXP?.machineLearning ?? {};
  const earlyStart = Number(mlCfg.earlyPressureStartLevel ?? 7);
  const earlyCoeff = Number(mlCfg.earlyPressureCoeff ?? 0.88);
  const lateStart = Number(mlCfg.latePressureStartLevel ?? 9);
  const lateRamp = Number(mlCfg.latePressureRampLevels ?? 3);
  const lateFactor = Number(mlCfg.latePressureFactor ?? 99);
  const hasS9 = state && hasSciencePerk(state, "s9");
  const hasS5 = state && hasSciencePerk(state, "s5");
  const perks = config.science?.perks ?? {};

  // New unified pressure curve (always active, no old guard before ML10):
  //   early = 0.88 * sqrt(max(0, L - 7))
  //   x = max(0, L - 9)
  //   late = x * min(1, x / 3)
  //   pressure = max(early, late)
  //   exponent = pressure * (hasS9 ? 0.8 : 1)
  //   required = ceil(baseXP(L) * pow(99, exponent))
  const early = earlyCoeff * Math.sqrt(Math.max(0, L - earlyStart));
  const x = Math.max(0, L - lateStart);
  const late = x * (lateRamp > 0 ? Math.min(1, x / lateRamp) : 1);
  const pressure = Math.max(early, late);
  const expScale = hasS9 ? (perks.s9LateXpExponentMult ?? 0.8) : 1.0;
  const exponent = pressure * expScale;

  let finalXp;
  if (exponent > 0 && lateFactor > 1) {
    try {
      finalXp = big(baseXp).mul(big(lateFactor).pow(exponent)).ceil();
    } catch {
      finalXp = big(1e300);
    }
  } else {
    finalXp = big(baseXp);
  }

  // s5: Deep Learning reduces ML Data requirement by 25%
  if (hasS5) {
    finalXp = finalXp.mul(perks.s5MlRequirementMult ?? 0.75).ceil();
  }

  if (finalXp.gt(1e300)) {
    return 1e300 * (1 + L * 1e-14);
  }
  const num = finalXp.toNumber();
  return Number.isFinite(num) ? Math.max(1, num) : 1e300;
}

// ============================================================================
// 3. FACILITY OPTIMIZATION & DEVICE AMPLIFIERS
// ============================================================================

export function calculateFacilityOptimizationRequirement(completedCount = 0, config = {}) {
  const H = Math.max(0, Math.floor(completedCount ?? 0));
  const fo = config.facilityOptimization || config.setupOptimization || {};
  const initial = fo.initialLevelRequired ?? fo.requiredLevel ?? 6;
  const step = fo.levelIncrement ?? fo.levelStep ?? 3;
  return initial + step * H;
}

export const calculateSetupOptimizationRequirement = calculateFacilityOptimizationRequirement;

export function calculateFacilityDeviceMultiplier(completedCount = 0, config = {}) {
  const S = Math.max(0, Math.floor(completedCount ?? 0));
  const fo = config.facilityOptimization || config.setupOptimization || {};
  const mode = fo.curveMode ?? (fo.deviceEffectCoefficient !== undefined ? "logarithmic" : "exponential");

  if (mode === "exponential") {
    const base = fo.deviceMultiplierBase ?? fo.multiplierBase ?? 1.09;
    return base ** S;
  }

  const alpha = fo.deviceEffectCoefficient ?? 1.35;
  return 1 + alpha * Math.log1p(S);
}

export const calculateSetupDeviceMultiplier = calculateFacilityDeviceMultiplier;

export function calculateProcessorDeviceMultiplier(processorsOwned = 0, config = {}) {
  const P = Math.max(0, Math.floor(processorsOwned ?? 0));
  const bonusPerUnit = config.devices?.processor?.bonusPerUnit ?? 0.05;
  return 1 + bonusPerUnit * P;
}

export function calculateStudySpeedDeviceMultiplier(state = {}, config = {}) {
  const facilityMult = calculateFacilityDeviceMultiplier(state.facilityOptimizations ?? 0, config);
  const procMult = calculateProcessorDeviceMultiplier(state.devices?.processors ?? 0, config);
  return facilityMult * procMult;
}

export function calculateTotalDeviceMultiplier(state = {}, config = {}) {
  return calculateFacilityDeviceMultiplier(state.facilityOptimizations ?? 0, config);
}

// ============================================================================
// 4. STUDY SPEED, TRANSISTORS, MICROPROCESSOR & OVERCLOCK
// ============================================================================

export function calculateEffectiveMicroBase(transistorsAllocated = 0, state = {}, config = {}, overrideFrozenBase = null) {
  if (overrideFrozenBase !== null && Number.isFinite(overrideFrozenBase)) {
    return overrideFrozenBase;
  }
  const perks = config.science?.perks ?? {};
  let base = hasSciencePerk(state, "root")
    ? (perks.rootMicroBase ?? 1.21)
    : (config.devices?.microprocessor?.multiplierBase ?? 1.12);
  if (hasSciencePerk(state, "s8")) {
    const T = Math.max(0, Math.floor(transistorsAllocated ?? 0));
    base += Math.floor(T / 10) * (perks.s8NeuralBasePer10Transistors ?? 0.012);
  }
  return base;
}

export function calculateTransistorStudySpeedMultiplier(
  transistorsAllocated = 0,
  config = {},
  deviceMultiplier = 1,
  state = null,
) {
  const T = Math.max(0, Math.floor(transistorsAllocated ?? 0));
  let rate = config.devices?.transistor?.speedBonusPerUnit ?? 0.05;
  if (state && hasSciencePerk(state, "s2")) {
    rate *= (config.science?.perks?.s2TransistorEfficiencyMult ?? 1.2);
  }
  return 1 + rate * T * deviceMultiplier;
}

export function calculateMicroprocessorStudyMultiplier(
  transistorsAllocated = 0,
  config = {},
  deviceMultiplier = 1,
  microprocessorsOwned = 1,
  state = null,
) {
  const T = Math.max(0, Math.floor(transistorsAllocated ?? 0));
  const M = Math.max(0, Math.floor(microprocessorsOwned ?? 1));
  if (M <= 0 || T <= 0) return 1.0;
  const base = state ? calculateEffectiveMicroBase(T, state, config) : (config.devices?.microprocessor?.multiplierBase ?? 1.12);
  const rawBonus = (base ** T - 1) * M;
  return 1 + rawBonus * deviceMultiplier;
}

export function calculateOverclockDuration(transistorsCount = 2, config = {}, state = null) {
  const T = Math.max(2, Math.floor(transistorsCount ?? 2));
  const base = config.devices?.overclocker?.durationBase ?? 1.5;
  let dur = Math.log(T) / Math.log(base);
  if (state && hasSciencePerk(state, "s6")) {
    dur *= (config.science?.perks?.s6OverdriveDurationMult ?? 2.0);
  }
  return dur;
}

export function calculateOverclockBonusMultiplier(transistorsCount = 2, config = {}, state = null) {
  const T = Math.max(2, Math.floor(transistorsCount ?? 2));
  const div = config.devices?.overclocker?.bonusDivisor ?? 3.0;
  const overdriveMult = state && hasSciencePerk(state, "s6")
    ? (config.science?.perks?.s6OverdriveBonusMult ?? 1.5)
    : 1.0;
  return 1 + (T / div) * overdriveMult;
}

/**
 * Overclocker preview using the exact same formula as engine activation.
 */
export function calculateOverclockPreview(target = "AImp", state = {}, config = {}) {
  const T0 = Math.max(0, Math.floor(state.devices?.transistorAllocations?.[target] ?? 0));
  const minT = config.devices?.overclocker?.minTransistors ?? 2;
  const duration = T0 >= minT ? calculateOverclockDuration(T0, config, state) : 0;
  const bonusMult = T0 >= minT ? calculateOverclockBonusMultiplier(T0, config, state) : 1;
  const microBase = calculateEffectiveMicroBase(T0, state, config);
  const deviceMult = calculateStudySpeedDeviceMultiplier(state, config);
  const microOwned = state.devices?.microprocessor?.owned ?? 0;
  const overclockMicroMult = T0 >= minT && microOwned > 0
    ? 1 + (microBase ** T0 - 1) * microOwned * bonusMult * deviceMult
    : 1;
  return {
    target,
    T0,
    minT,
    eligible: T0 >= minT && microOwned > 0 && (state.devices?.overclocker?.owned ?? 0) > 0 && !state.devices?.overclocker?.active,
    duration,
    bonusMult,
    microBase,
    overclockMicroMult,
    hasOverdrive: hasSciencePerk(state, "s6"),
  };
}

export function calculateStudyImproveMilestone(claimedCount = 0, config = {}) {
  const k = Math.max(0, Math.floor(claimedCount ?? 0));
  const initial = config.studyImprove?.initialMilestones ?? [33, 66, 188];
  const growth = config.studyImprove?.milestoneGrowthFactor ?? 2;

  const level = k + 1;
  if (level <= initial.length) {
    return initial[level - 1] ?? 33;
  }

  const anchor = initial[initial.length - 1] ?? 188;
  const power = level - initial.length;
  return Math.ceil(anchor * (growth ** power));
}

export function calculateStudyImproveMultiplier(claimedCount = 0, config = {}) {
  const k = Math.max(0, Math.floor(claimedCount ?? 0));
  const A = config.studyImprove?.speedCoefficient ?? 0.5;
  return 1 + A * Math.log2(k + 1);
}

const STUDY_TIER_ORDER = ["AImp", "AUpg", "ARec", "ARed"];

function getDirectMicroMultiplierForTarget(featureId, state, config, deviceMultiplier) {
  const micro = state.devices?.microprocessor;
  const microOwned = micro?.owned ?? 0;
  if (microOwned <= 0) return { active: false, mult: 1.0 };

  const primary = micro.target ?? "AImp";
  const secondary = hasSciencePerk(state, "s12") && micro.secondaryTarget && micro.secondaryTarget !== primary
    ? micro.secondaryTarget
    : null;

  const isDirectTarget = featureId === primary || featureId === secondary;
  if (!isDirectTarget) return { active: false, mult: 1.0 };

  const oc = state.devices?.overclocker;
  if (oc?.active && oc.target === featureId) {
    const T0 = Math.max(2, Math.floor(oc.initialTransistors || oc.consumedTransistors || 2));
    const microBase = oc.frozenMicroBase !== undefined
      ? oc.frozenMicroBase
      : calculateEffectiveMicroBase(T0, state, config);
    const ocBonus = oc.frozenOverclockBonus !== undefined
      ? oc.frozenOverclockBonus
      : calculateOverclockBonusMultiplier(T0, config, state);
    const mult = 1 + (microBase ** T0 - 1) * microOwned * ocBonus * deviceMultiplier;
    return { active: true, mult, isOverclocked: true, T0 };
  }

  const T = state.devices?.transistorAllocations?.[featureId] ?? 0;
  const mult = calculateMicroprocessorStudyMultiplier(T, config, deviceMultiplier, microOwned, state);
  return { active: true, mult, isOverclocked: false, T };
}

export function calculateEffectiveStudySpeed(featureId = "AImp", state = {}, config = {}, statResolver = null) {
  const deviceMultiplier = statResolver
    ? statResolver.resolve("devices.studySpeedMultiplier", { state, config })
    : calculateStudySpeedDeviceMultiplier(state, config);

  const oc = state.devices?.overclocker;
  const isOverclocked = Boolean(oc?.active && oc.target === featureId);
  // During Overclock, target keeps T0 for ordinary transistor speed calculations as well.
  const effectiveT = isOverclocked
    ? Math.max(2, Math.floor(oc.initialTransistors || oc.consumedTransistors || 2))
    : (state.devices?.transistorAllocations?.[featureId] ?? 0);

  const transistorSpeed = calculateTransistorStudySpeedMultiplier(effectiveT, config, deviceMultiplier, state);

  // Microprocessor direct effect (primary, or secondary with s12)
  const direct = getDirectMicroMultiplierForTarget(featureId, state, config, deviceMultiplier);
  let microMult = direct.mult;

  // s4: Multithread — transfer 15% of previous tier's DIRECT bonus (M - 1), no recursion,
  // and direct effect (including s12) takes priority over transferred bonus.
  if (!direct.active && hasSciencePerk(state, "s4")) {
    const idx = STUDY_TIER_ORDER.indexOf(featureId);
    if (idx > 0) {
      const prevTier = STUDY_TIER_ORDER[idx - 1];
      const prevDirect = getDirectMicroMultiplierForTarget(prevTier, state, config, deviceMultiplier);
      if (prevDirect.active && prevDirect.mult > 1) {
        const transfer = config.science?.perks?.s4MultithreadTransfer ?? 0.15;
        microMult = 1 + transfer * (prevDirect.mult - 1);
      }
    }
  }

  let speed = Math.max(0.01, transistorSpeed * microMult);

  // Study Improvement multiplier
  const claimed = state.studyImproves?.[featureId]?.claimed ?? 0;
  speed *= calculateStudyImproveMultiplier(claimed, config);

  // s11: Recursive AI — 1.15^(L - 1)
  if (hasSciencePerk(state, "s11")) {
    const L = Math.max(1, Math.floor(state.computerLevel ?? 1));
    if (L > 1) {
      speed *= (config.science?.perks?.s11RecursiveAiBase ?? 1.15) ** (L - 1);
    }
  }

  // q1: Quantum Calculation — +3% per log10(max(1, Q_current))
  if (hasSciencePerk(state, "q1")) {
    const { q1StudyMult } = calculateQuantumBonuses(state.science?.quarks ?? 0, state, config);
    speed *= q1StudyMult;
  }

  // q4: Entanglement — multiply by BackpropagatorMult^0.15
  if (hasSciencePerk(state, "q4")) {
    const bpOwned = (state.devices?.backpropagator?.owned ?? 0) > 0;
    if (bpOwned) {
      const bpMult = calculateBackpropagatorMultiplier(state, config, statResolver);
      const exp = config.science?.perks?.q4BackpropagatorExponent ?? 0.15;
      const q4Mult = bpMult.pow(exp).toNumber();
      if (Number.isFinite(q4Mult) && q4Mult > 0) {
        speed *= q4Mult;
      }
    }
  }

  return speed;
}

export function calculateEffectiveStudyDuration(featureId = "AImp", state = {}, config = {}, statResolver = null) {
  const baseDuration = hasSciencePerk(state, "s1")
    ? (config.science?.perks?.s1BaseStudyDuration ?? 0.4)
    : (config.economy?.baseStudyDurationSeconds ?? 0.5);
  const speed = calculateEffectiveStudySpeed(featureId, state, config, statResolver);
  return speed > 0 ? baseDuration / speed : baseDuration;
}

// ============================================================================
// 5. LEGACY HARD DISK STUBS (Replaced by RAM in playtest-ram-cells-quarks-v1)
// ============================================================================

export function calculateHardDiskXpRate() {
  return 0;
}

export function calculateHardDiskEnergyDrain() {
  return big(0);
}

// ============================================================================
// 6. GENERIC DEVICE PRICING & BULK CALCULATIONS
// ============================================================================

export function calculateGeometricCost(initialCost, multiplier, currentOwned) {
  const N = Math.max(0, Math.floor(currentOwned ?? 0));
  return big(initialCost).mul(big(multiplier).pow(N));
}

export function calculateBulkGeometricCost(initialCost, multiplier, currentOwned, count = 1) {
  const k = Math.max(1, Math.floor(count ?? 1));
  const N = Math.max(0, Math.floor(currentOwned ?? 0));

  if (k === 1) {
    return calculateGeometricCost(initialCost, multiplier, N);
  }

  const r = big(multiplier);
  if (r.eq(1)) {
    return big(initialCost).mul(k);
  }

  const c0 = big(initialCost);
  const rPowN = r.pow(N);
  const rPowK = r.pow(k);
  const numerator = rPowK.sub(1);
  const denominator = r.sub(1);

  return c0.mul(rPowN).mul(numerator).div(denominator);
}

function getDeviceDiscountMultiplier(type, state = null, config = {}) {
  if (!state) return 1.0;
  let mult = 1.0;
  if (type === "capacitor" && hasSciencePerk(state, "e4")) {
    mult *= (config.science?.perks?.e4CapacitorCostMult ?? 0.7);
  }
  if (hasSciencePerk(state, "q5")) {
    const { q5CostMult } = calculateQuantumBonuses(state.science?.quarks ?? 0, state, config);
    mult *= q5CostMult;
  }
  return mult;
}

export function calculateAutoCalculatorFixedCost(target = "AImp", config = {}, state = null) {
  const discount = getDeviceDiscountMultiplier("chip", state, config);
  const priceMap = config.devices?.chip?.autoCalculatorPrices;
  if (priceMap && priceMap[target] !== undefined) {
    return big(priceMap[target]).mul(discount);
  }
  const tierIdx = { AImp: 0, AUpg: 1, ARec: 2, ARed: 3 }[target] ?? 0;
  const init = config.devices?.chip?.initialCost ?? 3e-11;
  const mult = config.devices?.chip?.costMultiplier ?? 4.0;
  return calculateGeometricCost(init, mult, tierIdx).mul(discount);
}

export function calculateDeviceCost(type, owned = 0, config = {}, state = null) {
  const discount = getDeviceDiscountMultiplier(type, state, config);
  switch (type) {
    case "chip": {
      const init = config.devices?.chip?.initialCost ?? 3e-11;
      const mult = config.devices?.chip?.costMultiplier ?? 4.0;
      return calculateGeometricCost(init, mult, owned).mul(discount);
    }
    case "transistorBoard": {
      return big(config.devices?.transistorBoard?.initialCost ?? 5e-10).mul(discount);
    }
    case "transistor": {
      const init = config.devices?.transistor?.initialCost ?? 250e-12;
      const mult = config.devices?.transistor?.costMultiplier ?? 1.6;
      const N = Math.max(0, Math.floor(owned ?? 0));
      const baseCost = calculateGeometricCost(init, mult, N);

      const N0 = config.devices?.transistor?.latePressureStart ?? 24;
      const kappa = config.devices?.transistor?.latePressureKappa ?? 0.18;

      if (N > N0 && kappa > 0) {
        const excess = N - N0;
        const pressure = big(Math.exp(1)).pow(kappa * Math.pow(excess, 1.5));
        return baseCost.mul(pressure).mul(discount);
      }
      return baseCost.mul(discount);
    }
    case "microprocessor": {
      return big(config.devices?.microprocessor?.initialCost ?? 3e-9).mul(discount);
    }
    case "overclocker": {
      return big(config.devices?.overclocker?.initialCost ?? 9e-8).mul(discount);
    }
    case "crcGadget": {
      return big(config.devices?.crcGadget?.initialCost ?? 1e-8).mul(discount);
    }
    case "capacitor": {
      if (state && hasSciencePerk(state, "e2")) {
        return calculateFlybackCapacitorNthCost(Math.floor(owned ?? 0) + 1, config, discount);
      }
      const init = config.devices?.capacitor?.initialCost ?? 1e-8;
      const mult = config.devices?.capacitor?.costMultiplier ?? 2.7;
      return calculateGeometricCost(init, mult, owned).mul(discount);
    }
    case "processor": {
      const init = config.devices?.processor?.initialCost ?? 3.3e-5;
      const mult = config.devices?.processor?.costMultiplier ?? 30.0;
      return calculateGeometricCost(init, mult, owned).mul(discount);
    }
    case "ram":
    case "hardDisk": {
      const init = config.devices?.ram?.initialCost ?? 1e-5;
      const mult = config.devices?.ram?.costMultiplier ?? 1.6;
      return calculateGeometricCost(init, mult, owned).mul(discount);
    }
    case "backpropagator": {
      const init = config.devices?.backpropagator?.initialCost ?? 1;
      const mult = config.devices?.backpropagator?.costMultiplier ?? 1000;
      return calculateGeometricCost(init, mult, owned).mul(discount);
    }
    case "statisticsDisplay": {
      return big(config.devices?.statisticsDisplay?.initialCost ?? 1e-7).mul(discount);
    }
    default:
      return big(0);
  }
}

export function calculateBulkDeviceCost(type, currentOwned = 0, count = 1, config = {}, state = null) {
  const kCount = Math.max(1, Math.floor(count ?? 1));
  const discount = getDeviceDiscountMultiplier(type, state, config);

  switch (type) {
    case "chip": {
      const init = config.devices?.chip?.initialCost ?? 3e-11;
      const mult = config.devices?.chip?.costMultiplier ?? 4.0;
      return calculateBulkGeometricCost(init, mult, currentOwned, kCount).mul(discount);
    }
    case "microprocessor":
    case "transistorBoard":
    case "overclocker":
    case "crcGadget":
    case "statisticsDisplay": {
      return calculateDeviceCost(type, currentOwned, config, state);
    }
    case "backpropagator": {
      const init = config.devices?.backpropagator?.initialCost ?? 1;
      const mult = config.devices?.backpropagator?.costMultiplier ?? 1000;
      return calculateBulkGeometricCost(init, mult, currentOwned, kCount).mul(discount);
    }
    case "transistor": {
      const init = config.devices?.transistor?.initialCost ?? 250e-12;
      const mult = config.devices?.transistor?.costMultiplier ?? 1.6;
      const N0 = config.devices?.transistor?.latePressureStart ?? 24;
      const kappa = config.devices?.transistor?.latePressureKappa ?? 0.18;

      if (kappa <= 0 || (currentOwned + kCount) <= N0) {
        return calculateBulkGeometricCost(init, mult, currentOwned, kCount).mul(discount);
      }

      let total = big(0);
      let i = 0;
      if (currentOwned < N0) {
        const geomCount = N0 - currentOwned;
        total = total.add(calculateBulkGeometricCost(init, mult, currentOwned, geomCount));
        i = geomCount;
      }
      for (; i < kCount; i++) {
        total = total.add(calculateDeviceCost("transistor", currentOwned + i, config, null));
      }
      return total.mul(discount);
    }
    case "capacitor": {
      if (state && hasSciencePerk(state, "e2")) {
        let total = big(0);
        const startOwned = Math.max(0, Math.floor(currentOwned ?? 0));
        for (let i = 0; i < kCount; i++) {
          total = total.add(calculateFlybackCapacitorNthCost(startOwned + i + 1, config, 1));
        }
        return total.mul(discount);
      }
      const init = config.devices?.capacitor?.initialCost ?? 1e-8;
      const mult = config.devices?.capacitor?.costMultiplier ?? 2.7;
      return calculateBulkGeometricCost(init, mult, currentOwned, kCount).mul(discount);
    }
    case "processor": {
      const init = config.devices?.processor?.initialCost ?? 3.3e-5;
      const mult = config.devices?.processor?.costMultiplier ?? 30.0;
      return calculateBulkGeometricCost(init, mult, currentOwned, kCount).mul(discount);
    }
    case "ram":
    case "hardDisk": {
      const init = config.devices?.ram?.initialCost ?? 1e-5;
      const mult = config.devices?.ram?.costMultiplier ?? 1.6;
      return calculateBulkGeometricCost(init, mult, currentOwned, kCount).mul(discount);
    }
    default:
      return big(0);
  }
}

// Re-export effective conversion factor helper for convenience
export { calculateEffectiveConversionFactor };

// ============================================================================
// REGISTER FORMULAS IN DEFAULT FORMULA REGISTRY
// ============================================================================

defaultFormulaRegistry.register("algorithmBaseStrengths", calculateAlgorithmBaseStrengths);
defaultFormulaRegistry.register("algorithmStrengths", calculateAlgorithmStrengths);
defaultFormulaRegistry.register("computerPerformanceMultiplier", calculateComputerPerformanceMultiplier);
defaultFormulaRegistry.register("capacitorMultiplier", calculateCapacitorMultiplier);
defaultFormulaRegistry.register("algorithmPerformance", calculateAlgorithmPerformance);
defaultFormulaRegistry.register("crcMultiplier", calculateCrcMultiplier);
defaultFormulaRegistry.register("backpropagatorDetails", calculateBackpropagatorDetails);
defaultFormulaRegistry.register("backpropagatorARedCost", calculateBackpropagatorARedCost);
defaultFormulaRegistry.register("backpropagatorMultiplier", calculateBackpropagatorMultiplier);
defaultFormulaRegistry.register("energyProduction", calculateEnergyProduction);
defaultFormulaRegistry.register("energyEraProgress", calculateEnergyEraProgress);
defaultFormulaRegistry.register("energyEraPercent", calculateEnergyEraPercent);
defaultFormulaRegistry.register("ramBonusCap", calculateRamBonusCap);
defaultFormulaRegistry.register("ramMaxUsefulUnits", calculateRamMaxUsefulUnits);
defaultFormulaRegistry.register("ramAImpBonus", calculateRamAImpBonus);
defaultFormulaRegistry.register("ramExtraData", calculateRamExtraData);
defaultFormulaRegistry.register("dataFromAlgorithms", calculateDataFromAlgorithms);
defaultFormulaRegistry.register("availableData", calculateAvailableData);
defaultFormulaRegistry.register("effectiveAvailableData", calculateEffectiveAvailableData);
defaultFormulaRegistry.register("usefulHardDiskCapacity", calculateUsefulHardDiskCapacity);
defaultFormulaRegistry.register("polynomialDataRequirement", calculatePolynomialDataRequirement);
defaultFormulaRegistry.register("requiredDataForNextComputerLevel", calculateRequiredDataForNextComputerLevel);
defaultFormulaRegistry.register("facilityOptimizationRequirement", calculateFacilityOptimizationRequirement);
defaultFormulaRegistry.register("setupOptimizationRequirement", calculateFacilityOptimizationRequirement);
defaultFormulaRegistry.register("facilityDeviceMultiplier", calculateFacilityDeviceMultiplier);
defaultFormulaRegistry.register("setupDeviceMultiplier", calculateFacilityDeviceMultiplier);
defaultFormulaRegistry.register("processorDeviceMultiplier", calculateProcessorDeviceMultiplier);
defaultFormulaRegistry.register("studySpeedDeviceMultiplier", calculateStudySpeedDeviceMultiplier);
defaultFormulaRegistry.register("totalDeviceMultiplier", calculateTotalDeviceMultiplier);
defaultFormulaRegistry.register("transistorStudySpeedMultiplier", calculateTransistorStudySpeedMultiplier);
defaultFormulaRegistry.register("microprocessorStudyMultiplier", calculateMicroprocessorStudyMultiplier);
defaultFormulaRegistry.register("overclockDuration", calculateOverclockDuration);
defaultFormulaRegistry.register("overclockBonusMultiplier", calculateOverclockBonusMultiplier);
defaultFormulaRegistry.register("studyImproveMilestone", calculateStudyImproveMilestone);
defaultFormulaRegistry.register("studyImproveMultiplier", calculateStudyImproveMultiplier);
defaultFormulaRegistry.register("effectiveStudySpeed", calculateEffectiveStudySpeed);
defaultFormulaRegistry.register("effectiveStudyDuration", calculateEffectiveStudyDuration);
defaultFormulaRegistry.register("hardDiskXpRate", calculateHardDiskXpRate);
defaultFormulaRegistry.register("hardDiskEnergyDrain", calculateHardDiskEnergyDrain);
defaultFormulaRegistry.register("deviceCost", calculateDeviceCost);
defaultFormulaRegistry.register("bulkDeviceCost", calculateBulkDeviceCost);
defaultFormulaRegistry.register("effectiveConversionFactor", calculateEffectiveConversionFactor);

export const calculateProduction = calculateEnergyProduction;
