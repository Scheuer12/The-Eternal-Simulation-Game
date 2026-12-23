/**
 * science-economy.js
 * Pure mathematical formulas for Particle Synthesizer, SP, Quarks, Quantum bonuses,
 * Flyback Capacitor scaling, and Science Era build projections.
 */

import { big, bigFloor, bigMax, bigMin, bigLog10 } from "./numeric.js";
import { hasSciencePerk, getActivePerkSet, SCIENCE_NODE_MAP } from "./science-tree.js";

/**
 * R(S) = 10^((11000 + 600*S + 12*S^2) / 1000) J
 * Computed in BigNum without converting Stored Energy to Number.
 */
export function calculateNextSpRequirement(historicalSp = 0, config = {}) {
  const S = Math.max(0, Math.floor(Number(historicalSp) || 0));
  const sc = config.science ?? {};
  const b0 = Number(sc.spExponentBaseMilli ?? 11000);
  const b1 = Number(sc.spExponentLinearMilli ?? 600);
  const b2 = Number(sc.spExponentQuadMilli ?? 12);
  const expMilli = b0 + b1 * S + b2 * S * S;
  const exponent = expMilli / 1000;
  return big(10).pow(exponent);
}

/**
 * Monotonic search for the largest integer N >= 1 with E >= R(N - 1).
 * Returns 0 if E < R(0).
 * Compares E against R(k) strictly in BigNum.
 */
export function calculateTotalReachableSp(energy, config = {}) {
  const E = big(energy);
  const r0 = calculateNextSpRequirement(0, config);
  if (E.lt(r0)) return 0;

  // Guard against sub-ULP rounding right at exact integer powers like 1e11 or 1e62
  // using direct integer-power threshold comparison in BigNum via log10 + local step check.
  const logE = E.log10().toNumber();
  const sc = config.science ?? {};
  const b0 = Number(sc.spExponentBaseMilli ?? 11000) / 1000;
  const b1 = Number(sc.spExponentLinearMilli ?? 600) / 1000;
  const b2 = Number(sc.spExponentQuadMilli ?? 12) / 1000;

  let guessS = 0;
  if (Number.isFinite(logE) && logE >= b0) {
    if (b2 > 0) {
      const disc = b1 * b1 + 4 * b2 * (logE - b0);
      guessS = Math.max(0, Math.floor((-b1 + Math.sqrt(Math.max(0, disc))) / (2 * b2)));
    } else if (b1 > 0) {
      guessS = Math.max(0, Math.floor((logE - b0) / b1));
    }
  }

  // Exact BigNum refinement around guessS (exponential bracket if guess was off)
  let low = 0;
  let high = Math.max(1, guessS + 2);
  while (E.gte(calculateNextSpRequirement(high, config))) {
    low = high;
    high = high * 2;
    if (high > 1e9) break;
  }

  // Binary search for largest s such that E >= R(s)
  while (low < high) {
    const mid = Math.floor((low + high + 1) / 2);
    if (E.gte(calculateNextSpRequirement(mid, config))) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  // N = low + 1 because R(low) = R(N - 1)
  return low + 1;
}

/**
 * SP gained on synthesis given current Stored Energy E and historical SP S.
 * Never sums thresholds, never subtracts costs, never caps to 1 SP.
 */
export function calculateSpGainFromEnergy(energy, currentHistoricalSp = 0, config = {}) {
  const S = Math.max(0, Math.floor(Number(currentHistoricalSp) || 0));
  const N = calculateTotalReachableSp(energy, config);
  return Math.max(0, N - S);
}

/**
 * Quarks gained on synthesis: floor(E / 1e11) using BigNum.
 */
export function calculateQuarksGain(energy, config = {}) {
  const E = big(energy);
  const unit = big(config.science?.quarkEnergyUnit ?? 1e11);
  if (E.lt(unit) || unit.lte(0)) return big(0);
  return bigFloor(E.div(unit));
}

/**
 * Continuous order of magnitude L = log10(max(1, Q)).
 * Strictly uses CURRENT available Quarks balance Q (never lifetime!).
 */
export function calculateQuantumLog10(currentQuarks) {
  const Q = big(currentQuarks ?? 0);
  if (Q.lte(1)) return 0;
  const logVal = bigLog10(Q).toNumber();
  if (!Number.isFinite(logVal) || logVal < 0) return 0;
  // Clean floating point noise right at integer powers (e.g. 1e8 -> 8, 1e16 -> 16)
  const nearest = Math.round(logVal);
  if (Math.abs(logVal - nearest) < 1e-11) return nearest;
  return logVal;
}

export function calculateQuantumBonuses(currentQuarks, perksOrState, config = {}) {
  const Q = big(currentQuarks ?? 0);
  const L = calculateQuantumLog10(Q);
  const p = config.science?.perks ?? {};
  const set = getActivePerkSet(perksOrState);

  const q1Active = set.has("q1");
  const q2Active = set.has("q2");
  const q3Active = set.has("q3");
  const q5Active = set.has("q5");

  const q1StudyMult = q1Active ? 1 + (p.q1StudySpeedPerLogQ ?? 0.03) * L : 1;
  const q2ProdMult = q2Active ? 1 + (p.q2ProductionPerLogQ ?? 0.05) * L : 1;

  // Exact integer comparison at 1e8 and 1e16 boundaries for q3
  const step = p.q3LogQStep ?? 8;
  const maxDisc = p.q3MaxDiscount ?? 2;
  let q3Discount = 0;
  if (q3Active && step > 0) {
    if (Q.gte(big(10).pow(step * 2))) {
      q3Discount = Math.min(maxDisc, 2);
    } else if (Q.gte(big(10).pow(step))) {
      q3Discount = Math.min(maxDisc, 1);
    } else {
      q3Discount = Math.min(maxDisc, Math.floor(L / step));
    }
    // Support higher steps if config changes maxDisc > 2
    if (maxDisc > 2 && Q.gte(big(10).pow(step * 2))) {
      q3Discount = Math.min(maxDisc, Math.floor((L + 1e-11) / step));
    }
  }

  const q5Factor = p.q5DeviceCostFactorPerLogQ ?? 0.995;
  const q5CostMult = q5Active ? Math.pow(q5Factor, L) : 1;

  return {
    logQ: L,
    q1StudyMult,
    q2ProdMult,
    q3Discount,
    q5CostMult,
  };
}

/**
 * Effective Algorithm conversion factor (base - s10 - q3, floored at minConversionFactor = 8).
 */
export function calculateEffectiveConversionFactor(state = {}, config = {}, quarksOverride = null) {
  const base = config.economy?.algorithmConversionFactor ?? 12;
  const p = config.science?.perks ?? {};
  const minFactor = p.minConversionFactor ?? 8;
  const s10Disc = hasSciencePerk(state, "s10") ? (p.s10ConversionDiscount ?? 2) : 0;
  const Q = quarksOverride !== null ? quarksOverride : (state.science?.quarks ?? 0);
  const { q3Discount } = calculateQuantumBonuses(Q, state, config);
  return Math.max(minFactor, base - s10Disc - q3Discount);
}

/**
 * Flyback Capacitor multiplier (with e2, e6, e8).
 * M = 1 + D(S) * (b^n - 1) * (e6 ? 1.05^Processors : 1)
 */
export function calculateFlybackCapacitorMultiplier(capacitorsOwned = 0, deviceMultiplier = 1, processorsOwned = 0, perksOrState = null, config = {}) {
  const n = Math.max(0, Math.floor(capacitorsOwned ?? 0));
  if (n <= 0) return big(1);
  const p = config.science?.perks ?? {};
  const hasE8 = hasSciencePerk(perksOrState, "e8");
  const hasE6 = hasSciencePerk(perksOrState, "e6");
  const b = hasE8 ? (p.e8FlybackBase ?? 1.32) : (p.e2FlybackBase ?? 1.25);
  const baseBonus = big(b).pow(n).sub(1).mul(deviceMultiplier);
  const inductionMult = hasE6
    ? big(p.e6InductionBase ?? 1.05).pow(Math.max(0, Math.floor(processorsOwned ?? 0)))
    : big(1);
  return big(1).add(baseBonus.mul(inductionMult));
}

/**
 * Experimental n-th Capacitor cost under Flyback (n >= 1, 1-indexed!).
 * C(n) = 1e-8 * 3^(n - 1) * 10^[9.7e-12 * max(0, n - 40)^7.21]
 * Multiplied by 0.7 if e4 (Dielectric), and q5CostMult if q5 (Quantum Tunneling).
 */
export function calculateFlybackCapacitorNthCost(n = 1, config = {}, costMultiplier = 1) {
  const idx = Math.max(1, Math.floor(n));
  const p = config.science?.perks ?? {};
  const c0 = p.e2FlybackInitialCost ?? 1e-8;
  const r = p.e2FlybackCostRatio ?? 3.0;
  const start = p.e2FlybackSuperExpStart ?? 40;
  const coeff = p.e2FlybackSuperExpCoeff ?? 9.7e-12;
  const power = p.e2FlybackSuperExpPower ?? 7.21;

  const base = big(c0).mul(big(r).pow(idx - 1));
  const excess = Math.max(0, idx - start);
  let superFactor = big(1);
  if (excess > 0) {
    const exp10 = coeff * Math.pow(excess, power);
    superFactor = big(10).pow(exp10);
  }
  return base.mul(superFactor).mul(costMultiplier);
}

/**
 * Power Cells & Energy Overflow Decay (active only after first confirmed Particle Synthesis).
 *  - Free base protected capacity: 1e14 J (0 paid Cells)
 *  - n paid Cells protect C(n) = 10^(14 + n) J
 *  - Variable-ratio precomputed BigNum table (48 cells):
 *      P(0) = 10000
 *      P(1) = 1500000
 *      P(n+1) = ceil(P(n) * (7.5 + 0.105 * n) * 20^(0.18^n))  for n = 1..maxCells-2
 *  - Max purchasable Cells cap: config.science.powerCells.maxCells (default 48 => 1e62 J)
 */
const _powerCellTableCache = new Map();

function getPowerCellParams(config = {}) {
  const pc = config.science?.powerCells ?? {};
  const maxCells = Math.max(2, Math.floor(Number(pc.maxCells ?? 48) || 48));
  const p0 = Number(pc.initialQuarkCost ?? 10000);
  const p1 = Number(pc.secondQuarkCost ?? 1500000);
  const linearBase = Number(pc.ratioLinearBase ?? 7.5);
  const linearSlope = Number(pc.ratioLinearSlope ?? 0.105);
  const decayAmp = Number(pc.ratioDecayAmp ?? 20);
  const decayExpBase = Number(pc.ratioDecayExpBase ?? 0.18);
  return { maxCells, p0, p1, linearBase, linearSlope, decayAmp, decayExpBase };
}

export function buildPowerCellPriceTable(config = {}) {
  const params = getPowerCellParams(config);
  const key = `${params.maxCells}|${params.p0}|${params.p1}|${params.linearBase}|${params.linearSlope}|${params.decayAmp}|${params.decayExpBase}`;
  if (_powerCellTableCache.has(key)) {
    return _powerCellTableCache.get(key);
  }
  const table = new Array(params.maxCells);
  table[0] = big(params.p0).ceil();
  if (params.maxCells > 1) {
    table[1] = big(params.p1).ceil();
  }
  for (let n = 1; n <= params.maxCells - 2; n += 1) {
    const ratio = (params.linearBase + params.linearSlope * n) * Math.pow(params.decayAmp, Math.pow(params.decayExpBase, n));
    table[n + 1] = table[n].mul(big(ratio)).ceil();
  }
  _powerCellTableCache.set(key, table);
  return table;
}

export function calculatePowerCellCapacity(cellsOwned = 0, config = {}) {
  const pc = config.science?.powerCells ?? {};
  const baseCap = big(pc.baseCapacity ?? 1e14);
  const mult = big(pc.capacityMultiplier ?? 10);
  const n = Math.max(0, Math.floor(Number(cellsOwned) || 0));
  if (n === 0) return baseCap;
  return baseCap.mul(mult.pow(n));
}

export function calculatePowerCellCost(cellsOwned = 0, config = {}) {
  const table = buildPowerCellPriceTable(config);
  const n = Math.max(0, Math.floor(Number(cellsOwned) || 0));
  if (n >= table.length) return table[table.length - 1];
  return table[n];
}

export function calculateBulkPowerCellCost(cellsOwned = 0, count = 1, config = {}) {
  const k = Math.max(0, Math.floor(Number(count) || 0));
  if (k <= 0) return big(0);
  const table = buildPowerCellPriceTable(config);
  const n = Math.max(0, Math.floor(Number(cellsOwned) || 0));
  const end = Math.min(table.length, n + k);
  let total = big(0);
  for (let i = n; i < end; i += 1) {
    total = total.add(table[i]);
  }
  return total;
}

export function calculateMaxAffordablePowerCells(cellsOwned = 0, availableQuarks = 0, config = {}) {
  const table = buildPowerCellPriceTable(config);
  const n = Math.max(0, Math.floor(Number(cellsOwned) || 0));
  const remaining = Math.max(0, table.length - n);
  if (remaining <= 0) return 0;

  const Q = big(availableQuarks ?? 0);
  let spent = big(0);
  let bought = 0;
  for (let i = n; i < table.length; i += 1) {
    const nextTotal = spent.add(table[i]);
    if (Q.gte(nextTotal)) {
      spent = nextTotal;
      bought += 1;
    } else {
      break;
    }
  }
  return bought;
}

export function calculateOverflowDecayRate(energy = 0, capacity = 1e14, config = {}) {
  const lambda = Number(config.science?.powerCells?.decayRate ?? 0.01);
  if (lambda <= 0) return big(0);
  const E = big(energy ?? 0);
  const C = big(capacity ?? 1e14);
  if (E.lte(C)) return big(0);
  return E.sub(C).mul(lambda);
}

export function calculateOverflowEquilibrium(production = 0, capacity = 1e14, config = {}) {
  const lambda = Number(config.science?.powerCells?.decayRate ?? 0.01);
  const C = big(capacity ?? 1e14);
  const P = big(production ?? 0);
  if (lambda <= 0 || P.lte(0)) return C;
  return C.add(P.div(lambda));
}

/**
 * Exact analytical solution of dE/dt = P - lambda * max(0, E - C) over constant-P step dt.
 * Uses expm1 / Taylor series to avoid catastrophic cancellation and guarantee decayLoss >= 0.
 */
export function advanceEnergyWithDecay(energyBefore = 0, production = 0, capacity = 1e14, dt = 0, decayActive = false, config = {}) {
  const E0 = big(energyBefore ?? 0);
  const P = big(production ?? 0);
  const safeDt = Math.max(0, Number(dt) || 0);
  const gained = P.gt(0) ? P.mul(safeDt) : big(0);

  if (!decayActive || safeDt <= 0) {
    return { energyAfter: E0.add(gained), decayLoss: big(0), grossGained: gained };
  }

  const lambda = Number(config.science?.powerCells?.decayRate ?? 0.01);
  const C = big(capacity ?? 1e14);
  if (lambda <= 0) {
    return { energyAfter: E0.add(gained), decayLoss: big(0), grossGained: gained };
  }

  let h = safeDt;
  let y0 = big(0);

  if (E0.lt(C)) {
    if (P.lte(0)) {
      return { energyAfter: E0, decayLoss: big(0), grossGained: gained };
    }
    const gap = C.sub(E0);
    const tCapBig = gap.div(P);
    if (tCapBig.gte(safeDt)) {
      return { energyAfter: E0.add(gained), decayLoss: big(0), grossGained: gained };
    }
    const tCap = Math.max(0, tCapBig.toNumber());
    h = Math.max(0, safeDt - tCap);
    y0 = big(0);
  } else {
    y0 = E0.sub(C);
  }

  if (h <= 0) {
    return { energyAfter: C, decayLoss: big(0), grossGained: gained };
  }

  const u = lambda * h;
  const oneMinusExp = u > 700 ? 1 : -Math.expm1(-u); // 1 - e^(-u) in [0, 1]
  const expFactor = u > 700 ? 0 : Math.exp(-u);       // e^(-u) in [0, 1]

  if (P.lte(0)) {
    const y1 = y0.mul(expFactor);
    const loss = y0.mul(oneMinusExp);
    return {
      energyAfter: C.add(y1),
      decayLoss: loss.gt(0) ? loss : big(0),
      grossGained: big(0),
    };
  }

  const eqExcess = P.div(lambda);
  const y1 = y0.mul(expFactor).add(eqExcess.mul(oneMinusExp));

  // Algebraically exact non-negative loss: (u + expm1(-u)) * (P / lambda) + y0 * (1 - exp(-u))
  let prodLossCoeff;
  if (u < 1e-4) {
    // Taylor series of u + expm1(-u) = u^2/2 - u^3/6 + u^4/24 - u^5/120
    const u2 = u * u;
    prodLossCoeff = u2 * 0.5 - u2 * u / 6 + (u2 * u2) / 24;
  } else if (u > 700) {
    prodLossCoeff = u - 1;
  } else {
    prodLossCoeff = u + Math.expm1(-u);
  }
  const decayLoss = eqExcess.mul(Math.max(0, prodLossCoeff)).add(y0.mul(oneMinusExp));
  const energyAfter = bigMax(C, C.add(y1));

  return {
    energyAfter,
    decayLoss: decayLoss.gt(0) ? decayLoss : big(0),
    grossGained: gained,
  };
}

/**
 * Full read-only Particle Synthesizer preview snapshot (does not mutate state).
 */
export function calculateSynthesisPreview(state = {}, config = {}, { plannedCellsToBuy = 0 } = {}) {
  const E = big(state.energy ?? 0);
  const threshold = big(config.science?.synthesisEnergyThreshold ?? 1e11);
  const canSynthesize = E.gte(threshold);
  const currentSp = Math.max(0, Math.floor(state.science?.totalSp ?? 0));
  const spGain = canSynthesize ? calculateSpGainFromEnergy(E, currentSp, config) : 0;
  const projectedTotalSp = currentSp + spGain;
  const quarksGain = canSynthesize ? calculateQuarksGain(E, config) : big(0);
  const currentQuarks = big(state.science?.quarks ?? 0);
  const projectedQuarks = currentQuarks.add(quarksGain);

  const currentCells = Math.max(0, Math.floor(state.science?.powerCells ?? 0));
  const maxCells = Math.max(0, Math.floor(Number(config.science?.powerCells?.maxCells ?? 48) || 48));
  const safePlannedCells = Math.max(0, Math.min(maxCells - currentCells, Math.floor(Number(plannedCellsToBuy) || 0)));
  const plannedCellsCost = safePlannedCells > 0 ? calculateBulkPowerCellCost(currentCells, safePlannedCells, config) : big(0);
  const projectedQuarksAfterCells = projectedQuarks.sub(plannedCellsCost);
  const projectedCells = currentCells + safePlannedCells;
  const projectedCapacity = calculatePowerCellCapacity(projectedCells, config);

  const nextSpReq = calculateNextSpRequirement(currentSp, config);
  const nextAfterGainReq = calculateNextSpRequirement(projectedTotalSp, config);
  const genThresh = big(config.science?.generatorEnergyThreshold ?? 1e62);
  const milestone1e62 = Boolean(
    state.science?.milestone1e62Reached ||
      E.gte(genThresh) ||
      big(state.peakEnergy ?? 0).gte(genThresh),
  );

  return {
    canSynthesize,
    energy: E,
    threshold,
    currentSp,
    spGain,
    projectedTotalSp,
    currentQuarks,
    quarksGain,
    projectedQuarks,
    currentCells,
    maxCells,
    plannedCellsToBuy: safePlannedCells,
    plannedCellsCost,
    projectedCells,
    projectedCapacity,
    projectedQuarksAfterCells,
    cellsAffordable: projectedQuarksAfterCells.gte(0),
    nextSpReq,
    nextAfterGainReq,
    runDuration: Number(state.stats?.timeInCurrentEra ?? 0),
    timeTo100e9: state.stats?.fastest100e9Time ?? null,
    peakEnergy: big(state.peakEnergy ?? 0),
    mlCount: state.stats?.totalMachineLearningsEra ?? state.stats?.totalMachineLearnings ?? 0,
    soCount: state.facilityOptimizations ?? 0,
    activeBuild: Array.from(getActivePerkSet(state)),
    milestone1e62,
    particlesUnlocked: Boolean(state.science?.particlesUnlocked),
  };
}
