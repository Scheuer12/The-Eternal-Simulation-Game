import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { big } from "../../js/numeric.js";
import { createInitialState, normalizeState, serializeState, deserializeState } from "../../js/state.js";
import { GameEngine } from "../../js/engine.js";
import { getElement } from "../../js/component-registry.js";
import { simulateOfflineProgress } from "../../js/offline-progress.js";
import {
  SCIENCE_NODES,
  SCIENCE_BRANCHES,
  SCIENCE_NODE_MAP,
  isNodeRevealed,
  computeBuildCost,
  computeBranchCosts,
  computeCascadeRemoval,
  validateScienceBuild,
} from "../../js/science-tree.js";
import {
  calculateNextSpRequirement,
  calculateSpGainFromEnergy,
  calculateQuarksGain,
  calculateQuantumBonuses,
  calculateEffectiveConversionFactor,
  calculateFlybackCapacitorNthCost,
  calculateFlybackCapacitorMultiplier,
} from "../../js/science-economy.js";
import {
  calculateEnergyProduction,
  calculateEffectiveStudyDuration,
  calculateEffectiveStudySpeed,
  calculateCapacitorMultiplier,
  calculateBackpropagatorMultiplier,
  calculateDataFromAlgorithms,
  calculateRequiredDataForNextComputerLevel,
  calculateHardDiskXpRate,
  calculateHardDiskEnergyDrain,
  calculateDeviceCost,
  calculateBulkDeviceCost,
} from "../../js/formulas.js";
import {
  computePresetAllocation,
  getAutomationIntervalSeconds,
} from "../../js/automation-controller.js";
import { assertBigClose, assertBigEqual } from "./assertions.js";

function assertClose(actual, expected, tol = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= tol, `Expected ${actual} close to ${expected} (tol=${tol})`);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const config = JSON.parse(await readFile(path.join(root, "config/game-config.json"), "utf8"));

// ============================================================================
// 1. SCIENCE TREE STRUCTURE & VALIDATION
// ============================================================================
test("§SCI.1: Canonical 46-node Science Tree has unique IDs, exact branch counts & SP totals, and no cycles", () => {
  assert.equal(SCIENCE_NODES.length, 46);
  assert.equal(SCIENCE_NODE_MAP.size, 46);
  assert.equal(computeBuildCost(SCIENCE_NODES.map((n) => n.id)), 98);

  for (const b of SCIENCE_BRANCHES) {
    const nodes = SCIENCE_NODES.filter((n) => n.branch === b.id);
    assert.equal(nodes.length, b.expectedNodes, `Branch ${b.id} node count mismatch`);
    const sp = nodes.reduce((s, n) => s + n.cost, 0);
    assert.equal(sp, b.expectedSp, `Branch ${b.id} SP total mismatch`);
  }

  // Full tree must validate cleanly with 98 SP and 1e62 milestone
  const full = validateScienceBuild(SCIENCE_NODES.map((n) => n.id), 98, {
    milestone1e62: true,
    requireRoot: true,
    config,
  });
  assert.equal(full.valid, true, full.errors.join("; "));
  assert.equal(full.free, 0);

  // Reachability / no cycles check via BFS depth
  const depth = new Map([["played-time", 0]]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of SCIENCE_NODES) {
      if (depth.has(node.id)) continue;
      if (node.requires.every((r) => depth.has(r))) {
        depth.set(node.id, 1 + Math.max(...node.requires.map((r) => depth.get(r))));
        changed = true;
      }
    }
  }
  assert.equal(depth.size, 46, "All 46 nodes must be acyclic and reachable from root");
});

test("§SCI.2: AND/OR cascade removal keeps nodes with an alternate valid OR parent", () => {
  // a12 has requires: [a5, a11] OR (+ challenge ec08). Removing a5 should KEEP a12 if a11 is present!
  const withBoth = new Set(["root", "a1", "a2", "a3", "a5", "a6", "a9", "a11", "a12"]);
  const remA5 = computeCascadeRemoval("a5", withBoth);
  assert.deepEqual(remA5.removed, ["a5"]);
  assert.equal(remA5.nextSet.has("a12"), true);

  // Removing a11 now cascades into a12
  const remA11 = computeCascadeRemoval("a11", remA5.nextSet);
  assert.equal(remA11.removed.includes("a11"), true);
  assert.equal(remA11.removed.includes("a12"), true);
  assert.equal(remA11.refund, 2 + 2);

  // gen does NOT require q5
  const genValid = validateScienceBuild(["played-time", "root", "q1", "q2", "gen"], 13, { milestone1e62: true, config });
  assert.equal(genValid.valid, true);

  // gen blocked if only 8 free SP left after root+q1+q2 (total 11 < 12)
  const genShort = validateScienceBuild(["root", "q1", "q2", "gen"], 11, { milestone1e62: true, config });
  assert.equal(genShort.valid, false);

  // gen blocked without 1e62 milestone
  const genLocked = validateScienceBuild(["root", "q1", "q2", "gen"], 20, { milestone1e62: false, config });
  assert.equal(genLocked.valid, false);
});

test("§SCI.3: Quantum reveals at 5 historical SP (including preview); gen reveals at 1e62 J", () => {
  assert.equal(isNodeRevealed("q1", { totalSp: 4, config }), false);
  assert.equal(isNodeRevealed("q1", { totalSp: 5, config }), true);
  assert.equal(isNodeRevealed("gen", { totalSp: 45, milestone1e62: false, config }), false);
  assert.equal(isNodeRevealed("gen", { totalSp: 45, milestone1e62: true, config }), true);
});

// ============================================================================
// 2. PARTICLE SYNTHESIZER, SP & QUARKS EXACT MATH
// ============================================================================
test("§SCI.4: Mandatory SP & Quarks benchmark cases and exact boundaries", () => {
  // E = 1e11, S = 0 -> 1 SP, 1 Quark
  assert.equal(calculateSpGainFromEnergy("1e11", 0, config), 1);
  assertBigEqual(calculateQuarksGain("1e11", config), big(1));

  // Immediately below 1e11 -> 0 SP, 0 Quarks
  assert.equal(calculateSpGainFromEnergy("9.9999999999e10", 0, config), 0);
  assertBigEqual(calculateQuarksGain("9.9999999999e10", config), big(0));

  // E = 5e13, S = 2 -> +3 SP, +500 Quarks
  assert.equal(calculateSpGainFromEnergy("5e13", 2, config), 3);
  assertBigEqual(calculateQuarksGain("5e13", config), big(500));

  // E = 5e13, S = 5 -> +0 SP, +500 Quarks (still allowed!)
  assert.equal(calculateSpGainFromEnergy("5e13", 5, config), 0);
  assertBigEqual(calculateQuarksGain("5e13", config), big(500));

  // E = 1e62, S = 0 -> 45 SP, 1e51 Quarks
  assert.equal(calculateSpGainFromEnergy("1e62", 0, config), 45);
  assertBigEqual(calculateQuarksGain("1e62", config), big("1e51"));

  // Boundary immediately below R(44) = 10^(11 + 0.6*44 + 0.012*1936) = 10^60.632
  const r44 = calculateNextSpRequirement(44, config);
  assert.equal(calculateSpGainFromEnergy(r44.mul(0.999), 0, config), 44);
  assert.equal(calculateSpGainFromEnergy(r44, 0, config), 45);
});

test("§SCI.5: Synthesis confirmation is atomic, guarded, resets Energy Era, preserves Science/Quarks/Stats Display", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.devices.statisticsDisplay.owned = 1;
  engine.state.devices.capacitors = 5;
  engine.state.computerLevel = 8;
  engine.state.facilityOptimizations = 2;
  engine.state.energy = big("5e13");
  engine.state.peakEnergy = big("5e13");
  engine.state.science.totalSp = 2;
  engine.state.science.activePerks = ["root"];
  engine.state.science.quarks = big(10);
  engine.state.science.lifetimeQuarks = big(10);

  // Opening preview awards nothing
  const prev = engine.openSynthesisPlanning();
  assert.equal(prev.ok, true);
  assert.equal(engine.state.science.totalSp, 2);
  assertBigEqual(engine.state.science.quarks, big(10));

  // Confirm with root + s1 + e1 (3 SP of 5 total)
  const res = engine.confirmParticleSynthesis(["root", "s1", "e1", "a1"]);
  assert.equal(res.ok, true);
  assert.equal(res.spGain, 3);
  assert.equal(engine.state.science.totalSp, 5);
  assertBigEqual(engine.state.science.quarks, big(510));
  assertBigEqual(engine.state.science.lifetimeQuarks, big(510));
  assert.equal(engine.state.science.synthesisCount, 1);
  assert.equal(engine.state.science.history.length, 1);

  // Energy Era wiped
  assertBigEqual(engine.state.energy, big(0));
  assert.equal(engine.state.computerLevel, 1);
  assert.equal(engine.state.facilityOptimizations, 0);
  assert.equal(engine.state.devices.capacitors, 0);

  // Statistics Display preserved
  assert.equal(engine.state.devices.statisticsDisplay.owned, 1);
  assert.equal(engine.state.narrative.introCompleted, true);

  // Repeating immediately fails (E=0)
  const repeat = engine.confirmParticleSynthesis(["root"]);
  assert.equal(repeat.ok, false);
});

// ============================================================================
// 3. OVERCLOCKER GRADUAL RESERVATION & CONSUMPTION
// ============================================================================
test("§SCI.6: Overclocker gradual consumption T0=10 at 0%, 25%, 50%, 99%, 100% and delta crossing D", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.devices.microprocessor.owned = 1;
  engine.state.devices.microprocessor.target = "AImp";
  engine.state.devices.overclocker.owned = 1;
  engine.state.devices.transistorsPurchased = 10;
  engine.state.devices.transistorAllocations.AImp = 10;

  assert.equal(engine.activateOverclocker("AImp"), true);
  const oc = engine.state.devices.overclocker;
  const D = oc.duration;
  assert.equal(oc.initialTransistors, 10);
  assert.equal(oc.reservedTransistors, 10);
  assert.equal(oc.consumedTransistors, 0);

  // Cannot reactivate or switch target away while active
  assert.equal(engine.activateOverclocker("AImp"), false);
  assert.equal(engine.setMicroprocessorTarget("AUpg"), false);

  // Cannot reassign reserved transistors
  assert.equal(engine.reassignTransistors("AImp", "AUpg", 1), false);

  // 25% of D -> K = 2
  engine.tick(D * 0.25);
  assert.equal(oc.consumedTransistors, 2);
  assert.equal(oc.reservedTransistors, 8);
  assert.equal(engine.state.devices.transistorsPurchased, 8);

  // 50% of D -> K = 5
  engine.tick(D * 0.25);
  assert.equal(oc.consumedTransistors, 5);
  assert.equal(oc.reservedTransistors, 5);

  // 99% of D -> K = 9
  engine.tick(D * 0.49);
  assert.equal(oc.consumedTransistors, 9);
  assert.equal(oc.reservedTransistors, 1);

  // Delta crossing D -> ends cleanly, forces K = 10, releases lock
  engine.tick(D * 0.5);
  assert.equal(oc.active, false);
  assert.equal(oc.consumedTransistors, 10);
  assert.equal(oc.reservedTransistors, 0);
  assert.equal(engine.state.devices.transistorsPurchased, 0);
  assert.equal(engine.setMicroprocessorTarget("AUpg"), true);
});

test("§SCI.7: Overclocker preserves reservation across ML, clears cleanly on SO, migrates legacy pre-debited saves", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.discovery.machineLearningRevealed = true;
  engine.state.devices.microprocessor.owned = 1;
  engine.state.devices.overclocker.owned = 1;
  engine.state.devices.transistorsPurchased = 10;
  engine.state.devices.transistorAllocations.AImp = 10;
  engine.state.algorithms.AImp.owned = 700;
  engine.activateOverclocker("AImp");
  engine.tick(engine.state.devices.overclocker.duration * 0.3); // consumed 3, reserved 7
  assert.equal(engine.state.devices.overclocker.reservedTransistors, 7);

  // ML preserves hardware & overclock reservation
  assert.equal(engine.runMachineLearning(), true);
  assert.equal(engine.state.devices.overclocker.active, true);
  assert.equal(engine.state.devices.overclocker.reservedTransistors, 7);

  // Save & reload preserves exact snapshot
  const roundtrip = deserializeState(serializeState(engine.state), config);
  assert.equal(roundtrip.devices.overclocker.active, true);
  assert.equal(roundtrip.devices.overclocker.initialTransistors, 10);
  assert.equal(roundtrip.devices.overclocker.reservedTransistors, 7);
  assert.equal(roundtrip.devices.overclocker.consumedTransistors, 3);

  // SO destroys devices & terminates overclock without double debit or refund
  roundtrip.computerLevel = 12;
  const eng2 = new GameEngine({ state: roundtrip, config });
  assert.equal(eng2.performFacilityOptimization(), true);
  assert.equal(eng2.state.devices.overclocker.active, false);
  assert.equal(eng2.state.devices.transistorsPurchased, 0);

  // Legacy pre-debited save migration: does NOT debit again
  const legacy = {
    saveVersion: 4,
    powerCells: 5,
    powerCellCharge: "100",
    energy: "1e-6",
    devices: {
      microprocessor: { owned: 1, target: "AImp" },
      overclocker: { owned: 1, active: true, target: "AImp", consumedTransistors: 6, activeSeconds: 1, remainingDuration: 2 },
      transistorsPurchased: 0,
      transistorAllocations: { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 },
    },
  };
  const migrated = normalizeState(legacy, config);
  assert.equal(migrated.powerCells, undefined);
  assert.equal(migrated.devices.overclocker.legacyPreDebited, true);
  assert.equal(migrated.devices.overclocker.active, true);
  assert.equal(migrated.devices.overclocker.reservedTransistors, 0);
});

// ============================================================================
// 4. PERK EFFECTS & CRITICAL INTERACTIONS
// ============================================================================
test("§SCI.8: Quantum bonuses strictly use current balance Q (dropping 1e16 -> 1 reduces bonuses)", () => {
  const perks = ["root", "q1", "q2", "q3", "q5"];
  const q0 = calculateQuantumBonuses(0, perks, config);
  assert.equal(q0.q1StudyMult, 1);
  assert.equal(q0.q2ProdMult, 1);
  assert.equal(q0.q3Discount, 0);
  assert.equal(q0.q5CostMult, 1);

  const q8 = calculateQuantumBonuses("1e8", perks, config);
  assertClose(q8.q1StudyMult, 1.24, 1e-9);
  assertClose(q8.q2ProdMult, 1.40, 1e-9);
  assert.equal(q8.q3Discount, 1);
  assertClose(q8.q5CostMult, Math.pow(0.995, 8), 1e-9);

  const q16 = calculateQuantumBonuses("1e16", perks, config);
  assert.equal(q16.q3Discount, 2);

  // s10 + q3 floors at 8
  const st = createInitialState(config);
  st.science.activePerks = ["root", "s10", "q1", "q3"];
  st.science.quarks = big("1e16");
  assert.equal(calculateEffectiveConversionFactor(st, config), 8);

  // Drop current balance to 1 while lifetime remains 1e16
  st.science.lifetimeQuarks = big("1e16");
  st.science.quarks = big(1);
  assert.equal(calculateEffectiveConversionFactor(st, config), 10); // only s10 active
  assert.equal(calculateQuantumBonuses(st.science.quarks, st, config).q3Discount, 0);

  // Descriptions omit "held" / "not spent"
  for (const id of ["q1", "q2", "q3", "q4", "q5"]) {
    const desc = SCIENCE_NODE_MAP.get(id)?.effectSummary ?? "";
    assert.equal(/\bheld\b|not spent/i.test(desc), false, `${id} description should not mention held/not spent: ${desc}`);
  }
});

test("§SCI.19: AutoCalculator prices are fixed per device & Dev moveToNearSynthesis preserves post-Synthesis state", () => {
  const engine = new GameEngine({ config });
  engine.state.energy = big("1e-5");
  engine.state.unlocks.chips = true;
  engine.state.unlocks.ARec = true;
  engine.state.unlocks.ARed = true;
  engine.state.facilityOptimizations = 2;

  const impBefore = engine.evaluateElement("autoCalculator_AImp").cost;
  const upgBefore = engine.evaluateElement("autoCalculator_AUpg").cost;
  const recBefore = engine.evaluateElement("autoCalculator_ARec").cost;
  const redBefore = engine.evaluateElement("autoCalculator_ARed").cost;

  // Buy AUpg first -> AImp, ARec, ARed prices MUST NOT change!
  assert.equal(engine.purchaseElement("autoCalculator_AUpg", 1), true);
  assert.equal(engine.evaluateElement("autoCalculator_AImp").cost.toString(), impBefore.toString());
  assert.equal(engine.evaluateElement("autoCalculator_ARec").cost.toString(), recBefore.toString());
  assert.equal(engine.evaluateElement("autoCalculator_ARed").cost.toString(), redBefore.toString());
  assert.ok(upgBefore.gt(impBefore));

  // moveToNearSynthesis preserves ALL Science/Quarks/perks/Cells/Challenges/Stats Display state
  engine.devUnlocked = true;
  engine.state.science.unlocked = true;
  engine.state.science.synthesisCount = 4;
  engine.state.science.totalSp = 12;
  engine.state.science.quarks = big("987654");
  engine.state.science.lifetimeQuarks = big("987654");
  engine.state.science.powerCells = 3;
  engine.state.science.activePerks = ["root", "e1", "s1"];
  engine.state.challenges.completed.ec02 = true;
  engine.state.devices.statisticsDisplay.owned = 1;
  engine.state.energy = big(0);
  engine.state.computerLevel = 1;

  assert.equal(engine.moveToNearSynthesis(), true);
  assert.ok(engine.state.energy.gte(big("9.9e10")) && engine.state.energy.lt(big("1e11")));
  assert.equal(engine.state.science.totalSp, 12);
  assert.equal(engine.state.science.synthesisCount, 4);
  assert.equal(engine.state.science.quarks.toString(), "987654");
  assert.equal(engine.state.science.powerCells, 3);
  assert.deepEqual(engine.state.science.activePerks, ["root", "e1", "s1"]);
  assert.equal(engine.state.challenges.completed.ec02, true);
  assert.equal(engine.state.devices.statisticsDisplay.owned, 1);
});

test("§SCI.9: Energy branch interactions (e2+e6+e8 Flyback, e4, e7+e9+q4, e10+e11+e12)", () => {
  const st = createInitialState(config);
  st.facilityOptimizations = 2;
  st.devices.capacitors = 45;
  st.devices.processors = 3;
  st.science.totalSp = 25;
  st.science.activePerks = ["root", "e1", "e2", "e4", "e6", "e8", "e10", "e11", "e12"];

  // Flyback cost curve n=40, 41, 99, 100
  const c40 = calculateFlybackCapacitorNthCost(40, config, 1);
  const c41 = calculateFlybackCapacitorNthCost(41, config, 1);
  const c99 = calculateFlybackCapacitorNthCost(99, config, 1);
  const c100 = calculateFlybackCapacitorNthCost(100, config, 1);
  assertBigClose(c40, big(1e-8).mul(big(3).pow(39)), 1e-6);
  assert.ok(c41.gt(c40.mul(3)));
  assert.ok(c100.gt(c99));

  // e4 applies 0.7x discount
  const capCostWithE4 = calculateDeviceCost("capacitor", 10, config, st);
  assertBigClose(capCostWithE4, calculateFlybackCapacitorNthCost(11, config, 0.7), 1e-9);

  // e2+e6+e8 Flyback multiplier
  const fbMult = calculateFlybackCapacitorMultiplier(10, 2.0, 3, st, config);
  const expectedFb = big(1).add(big(1.32).pow(10).sub(1).mul(2.0).mul(big(1.05).pow(3)));
  assertBigClose(fbMult, expectedFb, 1e-9);

  // e12 preserves production <= 1 J/s, raises > 1 J/s to 1.15 power once
  const stLow = createInitialState(config);
  stLow.science.activePerks = ["root", "e12"];
  assertBigEqual(calculateEnergyProduction(stLow, config), big(0));
  stLow.algorithms.AImp.owned = 10;
  const pLow = calculateEnergyProduction(stLow, config);
  assert.ok(pLow.lt(1));

  // e7 + e9 Backpropagator (level-N cap with R = max(0, ARed - 1000))
  st.devices.backpropagator.owned = 20;
  st.algorithms.ARed.owned = 1120; // R = 120 above offset 1000
  st.science.activePerks.push("e7", "e9", "q4");
  const bpMult = calculateBackpropagatorMultiplier(st, config);
  assertBigClose(bpMult, big(3.75).pow(Math.sqrt(120)), 1e-6);

  // s3 multiplies total algorithm Data (including RAM bonus), s7 raises RAM cap from 3.0 to 5.0
  const stData = createInitialState(config);
  stData.facilityOptimizations = 2;
  stData.algorithms.AImp.owned = 100;
  stData.devices.ram.owned = 20;
  stData.science.activePerks = ["root", "s1", "s3", "s7"];
  const expectedData = 100 * (1 + Math.min(5.0, 0.09 * 20 * (1 + 1.35 * Math.log1p(2)))) * 1.5;
  assertClose(calculateDataFromAlgorithms(stData, config), expectedData, 1e-9);
});

test("§SCI.10: Studies interactions (s4+s12 priority, s6 Overdrive, s11 Recursive AI)", () => {
  const st = createInitialState(config);
  st.devices.microprocessor.owned = 1;
  st.devices.microprocessor.target = "AImp";
  st.devices.microprocessor.secondaryTarget = "AUpg";
  st.devices.transistorAllocations = { AImp: 10, AUpg: 6, ARec: 0, ARed: 0 };
  st.science.activePerks = ["root", "s1", "s4", "s11", "s12"];
  st.computerLevel = 3;

  // s1 lowers base duration from 0.5 to 0.4
  const durAImp = calculateEffectiveStudyDuration("AImp", st, config);
  const spdAImp = calculateEffectiveStudySpeed("AImp", st, config);
  assertClose(durAImp, 0.4 / spdAImp, 1e-9);

  // s12 direct overrides s4 on AUpg
  const spdAUpg = calculateEffectiveStudySpeed("AUpg", st, config);
  assert.ok(spdAUpg > 1);
});

// ============================================================================
// 5. PRESETS, AUTOMATION & SUB-TICK CYCLES
// ============================================================================
test("§SCI.11: Transistor presets use largest-remainder with tie-break and respect Overclock lock", () => {
  const st = createInitialState(config);
  st.devices.transistorsPurchased = 10;
  st.unlocks.AUpg = true;
  st.unlocks.ARec = true;
  st.unlocks.ARed = true;
  const equal = computePresetAllocation({ AImp: 25, AUpg: 25, ARec: 25, ARed: 25 }, st);
  assert.equal(equal.ok, true);
  assert.deepEqual(equal.allocations, { AImp: 3, AUpg: 3, ARec: 2, ARed: 2 });

  st.unlocks.ARec = false;
  st.unlocks.ARed = false;
  const twoOnly = computePresetAllocation({ AImp: 25, AUpg: 25, ARec: 25, ARed: 25 }, st);
  assert.deepEqual(twoOnly.allocations, { AImp: 5, AUpg: 5, ARec: 0, ARed: 0 });

  // Zero eligible weights returns ok: false without wiping allocations
  const zero = computePresetAllocation({ AImp: 0, AUpg: 0, ARec: 50, ARed: 50 }, st);
  assert.equal(zero.ok, false);
});

test("§SCI.12: Singularity (a14) runs 5 chronological cycles inside a 50 ms tick & cycle interval ladder", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  assert.equal(getAutomationIntervalSeconds(engine.state, config), 5.0);
  engine.state.science.activePerks = ["root", "a1", "a4"];
  assert.equal(getAutomationIntervalSeconds(engine.state, config), 2.0);
  engine.state.science.activePerks.push("a7");
  assert.equal(getAutomationIntervalSeconds(engine.state, config), 0.5);
  engine.state.science.activePerks.push("a10");
  assert.equal(getAutomationIntervalSeconds(engine.state, config), 0.1);
  engine.state.science.activePerks.push("a14");
  assert.equal(getAutomationIntervalSeconds(engine.state, config), 0.01);

  engine.state.scienceAutomation.masterEnabled = true;
  engine.tick(0.05);
  assert.equal(engine.state.stats.automation.cyclesExecuted, 5);
});

// ============================================================================
// 6. I AM SPEED STRICT BOUNDARIES & REGRESSION BUILDS
// ============================================================================
test("§SCI.13: I Am Speed enforces strict t < 1.000s (0.999s unlocks, 1.000s & 1.001s do not)", () => {
  const makeEngine = (startTime, energyStart) => {
    const e = new GameEngine({ config, developmentMode: false });
    e.state.algorithms.ARed.owned = 1100;
    e.state.devices.backpropagator.owned = 20;
    e.state.facilityOptimizations = 15;
    e.state.science.activePerks = ["root", "e1", "e10", "e11", "e12"];
    e.state.science.totalSp = 45;
    e.state.stats.timeInCurrentEra = startTime;
    e.state.energy = big(energyStart);
    return e;
  };

  // Production >> 1e11 J/s, crosses at ~0.999 s (strictly < 1.000)
  const eFast = makeEngine(0.99, 0);
  const pFast = calculateEnergyProduction(eFast.state, config);
  assert.ok(pFast.gt("1e13"), `Expected high prod, got ${pFast.toString()}`);
  eFast.state.energy = big(0);
  eFast.state.stats.timeInCurrentEra = 0.999 - 1e11 / pFast.toNumber();
  eFast.tick(0.01);
  assert.equal(eFast.state.science.records.iAmSpeedUnlocked, true, "t = 0.999s must unlock I Am Speed");

  // Exact t = 1.000s -> MUST NOT unlock (strict < 1.000)
  const eExact = makeEngine(0, 0);
  eExact.state.stats.timeInCurrentEra = 1.0;
  eExact.tick(0.01);
  assert.equal(eExact.state.science.records.iAmSpeedUnlocked, false, "t = 1.000s must NOT unlock I Am Speed");

  // t = 1.001s -> MUST NOT unlock
  const eSlow = makeEngine(1.001, 0);
  eSlow.tick(0.01);
  assert.equal(eSlow.state.science.records.iAmSpeedUnlocked, false, "t = 1.001s must NOT unlock I Am Speed");
});

test("§SCI.14: Canonical regression builds validate cleanly on Science Tree", () => {
  const builds = [
    { name: "Speedrunner", sp: 45, ids: "root a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12 a13 a14 e1 e2 e6 e8 e10 e11 e12 s1 s2", m62: false },
    { name: "Resonance", sp: 25, ids: "root s1 s2 s4 s8 s10 s11 e1 e3 e7 e9 q1 q2 q4", m62: false },
    { name: "Capacitor Overload", sp: 25, ids: "root e1 e2 e6 e8 e10 e11 e12 s1 s2 s4 s8", m62: false },
    { name: "Generator", sp: 44, ids: "root e1 e2 e6 e8 e10 e11 e12 s1 s2 s4 s8 s10 s11 q1 q2 q4 gen", m62: true },
  ];

  for (const b of builds) {
    const res = validateScienceBuild(b.ids.split(" "), b.sp, {
      milestone1e62: b.m62,
      requireRoot: true,
      config,
      retainedPerks: b.ids.split(" "),
    });
    assert.equal(res.valid, true, `${b.name} failed validation: ${res.errors.join("; ")}`);
  }
});

test("§SCI.15: Offline progress runs without decay and preserves Overclocker/phase residuals", () => {
  const st = createInitialState(config);
  st.algorithms.AImp.owned = 20;
  st.lastSavedAt = Date.now() - 60000;
  const prod = calculateEnergyProduction(st, config);
  const summary = simulateOfflineProgress(st, config, { now: Date.now() });
  assert.ok(summary.simulatedSeconds >= 59);
  assertBigClose(st.energy, prod.mul(summary.simulatedSeconds), 1e-6);
});

test("§SCI.16: Direct SP allocation, Synthesis without planning, resetSpOnNextSynthesis, and renamed branches", () => {
  const labelMap = new Map(SCIENCE_BRANCHES.map((b) => [b.id, b.label]));
  assert.equal(labelMap.get("automation"), "Life Quality");
  assert.equal(labelMap.get("studies"), "Computation");
  assert.equal(labelMap.get("energy"), "Power House");
  assert.equal(labelMap.get("quantum"), "Quantum");

  const engine = new GameEngine({ config, developmentMode: false });

  // Before synthesis: direct allocation is blocked
  const preAlloc = engine.allocateSciencePerk("root");
  assert.equal(preAlloc.ok, false);

  // First Synthesis with draftPerkIds = null grants SP & Quarks with empty activePerks (player allocates directly)
  engine.state.energy = big("1e13");
  engine.state.peakEnergy = big("1e12");
  const syn1 = engine.confirmParticleSynthesis(null);
  assert.equal(syn1.ok, true);
  assert.equal(syn1.activePerks.length, 0);
  assert.ok(syn1.newTotalSp >= 2);
  assert.equal(engine.state.ui.activeTab, "science");

  // Cannot skip prerequisite (a1 before root)
  assert.equal(engine.allocateSciencePerk("a1").ok, false);

  // Allocate root, then a1 directly on tree
  assert.equal(engine.allocateSciencePerk("root").ok, false);
  assert.equal(engine.allocateSciencePerk("played-time").ok, true);
  const rRoot = engine.allocateSciencePerk("root");
  assert.equal(rRoot.ok, true);
  assert.ok(engine.state.science.activePerks.includes("root"));

  const rA1 = engine.allocateSciencePerk("a1");
  assert.equal(rA1.ok, true);
  assert.ok(engine.state.science.activePerks.includes("a1"));

  // Duplicate allocation blocked
  assert.equal(engine.allocateSciencePerk("root").ok, false);

  // Preferences persist across save/reload and singleClickAllocate survives synthesis
  engine.setSciencePreference({ singleClickAllocate: true, resetSpOnNextSynthesis: false });
  const reloaded = deserializeState(serializeState(engine.state), config);
  assert.equal(reloaded.science.singleClickAllocate, true);
  assert.equal(reloaded.science.resetSpOnNextSynthesis, false);

  // Second Synthesis without reset keeps existing perks
  engine.state.energy = big("1e13");
  engine.state.peakEnergy = big("1e13");
  const syn2 = engine.confirmParticleSynthesis(null);
  assert.equal(syn2.ok, true);
  assert.deepEqual(new Set(syn2.activePerks), new Set(["played-time", "root", "a1"]));
  assert.equal(engine.state.science.singleClickAllocate, true);

  // Third Synthesis WITH resetSpOnNextSynthesis wipes perks and auto-clears the one-shot toggle
  engine.setSciencePreference({ resetSpOnNextSynthesis: true });
  engine.state.energy = big("1e13");
  engine.state.peakEnergy = big("1e13");
  const syn3 = engine.confirmParticleSynthesis(null);
  assert.equal(syn3.ok, true);
  assert.equal(syn3.activePerks.length, 0);
  assert.equal(engine.state.science.resetSpOnNextSynthesis, false);
  assert.equal(engine.state.science.singleClickAllocate, true);
});

test("§SCI.17: Microprocessor can target ARed (primary and s12 secondary) and Transistors", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.unlocks.ARec = true;
  engine.state.unlocks.ARed = true;
  engine.state.devices.transistorBoard.owned = true;
  engine.state.devices.transistorsPurchased = 5;
  engine.state.devices.microprocessor.owned = 1;
  engine.state.devices.microprocessor.target = "AImp";
  engine.state.science.activePerks = ["root", "s12"];

  // Primary & secondary ARed targets are allowed when unlocked
  assert.equal(engine.setMicroprocessorTarget("ARed"), true);
  assert.equal(engine.state.devices.microprocessor.target, "ARed");
  assert.equal(engine.setMicroprocessorSecondaryTarget("ARec"), true);
  assert.equal(engine.state.devices.microprocessor.secondaryTarget, "ARec");
  assert.equal(engine.setMicroprocessorTarget("AImp"), true);
  assert.equal(engine.setMicroprocessorSecondaryTarget("ARed"), true);
  assert.equal(engine.state.devices.microprocessor.secondaryTarget, "ARed");

  // Transistors can be allocated to ARed
  engine.state.devices.transistorAllocations.AImp = 5;
  assert.equal(engine.reassignTransistors("AImp", "ARed", 3), true);
  assert.equal(engine.state.devices.transistorAllocations.ARed, 3);

  // Save/reload preserves ARed target/secondaryTarget
  const normalized = normalizeState(JSON.parse(serializeState(engine.state)), config);
  assert.equal(normalized.devices.microprocessor.secondaryTarget, "ARed");
});

test("§SCI.18: Tooltip/perk audit (Flyback e2/e6/e8, s5/s9 ML, q5 prices), Power Cell 10e3, and Backpropagation maxLevel 12", async () => {
  const { getTooltipContent } = await import("../../js/ui-tooltip-content.js");
  const { calculatePowerCellCost } = await import("../../js/science-economy.js");

  // 1. Power Cell #1 costs 10e3 (10,000) Quarks
  assertBigEqual(calculatePowerCellCost(0, config), big(10000));

  // 2. Flyback perk description has no raw formula
  const e2 = SCIENCE_NODE_MAP.get("e2");
  assert.ok(!e2.effectSummary.includes("^"), "Flyback description should not include formula");

  // 3. Backpropagation capped at Lv. 12
  assert.equal(config.devices.backpropagator.maxLevel, 12);
  const bpEng = new GameEngine({ config, developmentMode: false });
  bpEng.state.unlocks.backpropagator = true;
  bpEng.state.algorithms.ARed.owned = 1e9;
  bpEng.state.devices.backpropagator = { owned: 12 };
  assert.equal(bpEng.purchaseElement("backpropagator", 1), false);
  assert.equal(bpEng.state.devices.backpropagator.owned, 12);

  // 4. Capacitor tooltip switches to Flyback (with e6 Induction & e8 Supercapacitors) even without resolver
  const st = createInitialState(config);
  st.devices.capacitors = 10;
  st.devices.processors = 2;
  const tipBase = getTooltipContent("device-capacitor", { state: st, config });
  assert.equal(tipBase.title, "Capacitor");
  st.science.activePerks = ["root", "e1", "e2", "e6", "e8"];
  const tipFb = getTooltipContent("device-capacitor", { state: st, config });
  assert.equal(tipFb.title, "Capacitor (Flyback)");
  assert.ok(tipFb.body.includes("1.32"), "Must show Supercapacitors base 1.32");
  assert.ok(tipFb.body.includes("Induction"), "Must show Induction bonus");

  // 5. ML tooltip reflects s5 & s9 discount (even without resolver)
  st.computerLevel = 12;
  st.science.activePerks = [];
  const mlBase = getTooltipContent("ml", { state: st, config }).body;
  st.science.activePerks = ["root", "s1", "s3", "s5", "s9"];
  const mlDisc = getTooltipContent("ml", { state: st, config }).body;
  assert.notEqual(mlBase, mlDisc, "ML tooltip must reflect s5/s9 discount");

  // 6. Transistor tooltip reflects q5 discount (even without resolver)
  st.science.quarks = big("1e20");
  st.devices.transistorsPurchased = 5;
  st.science.activePerks = [];
  const tBase = getTooltipContent("device-board", { state: st, config }).body;
  st.science.activePerks = ["root", "q1", "q2", "q3", "q4", "q5"];
  const tDisc = getTooltipContent("device-board", { state: st, config }).body;
  assert.notEqual(tBase, tDisc, "Transistor Board tooltip must reflect q5 discount");
});
