/**
 * playtest-ram-cells-quarks.test.js
 * Comprehensive verification suite for playtest-ram-cells-quarks-v1 (SAVE_VERSION = 6).
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { big } from "../../js/numeric.js";
import {
  SAVE_VERSION,
  createInitialState,
  normalizeState,
  serializeState,
  serializeSnapshot,
} from "../../js/state.js";
import {
  getStorage,
  saveState,
  loadState,
  getSaveKey,
  getSaveBackupKey,
  getPreMigrationSaveRaw,
  deleteAllStates,
} from "../../js/save-system.js";
import { GameEngine } from "../../js/engine.js";
import {
  calculateRequiredDataForNextComputerLevel,
  calculateFacilityOptimizationRequirement,
  calculateFacilityDeviceMultiplier,
  calculateRamBonusCap,
  calculateRamMaxUsefulUnits,
  calculateRamAImpBonus,
  calculateDataFromAlgorithms,
  calculateAvailableData,
  calculateDeviceCost,
  calculateBulkDeviceCost,
  calculateEffectiveMicroBase,
} from "../../js/formulas.js";
import {
  calculatePowerCellCapacity,
  calculatePowerCellCost,
  calculateBulkPowerCellCost,
  calculateMaxAffordablePowerCells,
  calculateOverflowDecayRate,
  calculateOverflowEquilibrium,
  advanceEnergyWithDecay,
  calculateSynthesisPreview,
} from "../../js/science-economy.js";
import {
  canAddNode,
  validateScienceBuild,
  getNodeMinQuarks,
} from "../../js/science-tree.js";
import { simulateOfflineProgress } from "../../js/offline-progress.js";
import { executeAutomationCycle } from "../../js/automation-controller.js";
import { getElement } from "../../js/component-registry.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../config/game-config.json"), "utf8"),
);

function assertClose(actual, expected, relTol = 1e-6, msg = "") {
  const a = typeof actual === "object" && actual?.toNumber ? actual.toNumber() : Number(actual);
  const e = typeof expected === "object" && expected?.toNumber ? expected.toNumber() : Number(expected);
  if (e === 0) {
    assert.ok(Math.abs(a) <= relTol, `${msg} expected ~0, got ${a}`);
    return;
  }
  const rel = Math.abs(a - e) / Math.abs(e);
  assert.ok(rel <= relTol, `${msg} expected ${e}, got ${a} (rel err ${rel})`);
}

function assertBigClose(actual, expected, relTol = 1e-6, msg = "") {
  const a = big(actual);
  const e = big(expected);
  if (e.eq(0)) {
    assert.ok(a.abs().lte(relTol), `${msg} expected ~0, got ${a.toString()}`);
    return;
  }
  const rel = a.sub(e).abs().div(e.abs()).toNumber();
  assert.ok(rel <= relTol, `${msg} expected ${e.toString()}, got ${a.toString()} (rel err ${rel})`);
}

// ============================================================================
// 1. PERSISTENCE & SINGLE-DEPTH SNAPSHOT FIX
// ============================================================================

test("§PT.1: 60 consecutive syntheses produce strictly single-depth flat snapshots", () => {
  deleteAllStates();
  const engine = new GameEngine({ config, enableAutosave: false });
  const byteSizes = [];

  for (let i = 1; i <= 60; i += 1) {
    engine.state.energy = big("1e12");
    engine.state.peakEnergy = big("1e12");
    const res = engine.confirmParticleSynthesis(["played-time"]);
    assert.equal(res.ok, true, `Synthesis #${i} failed: ${res.reason}`);
    const savedRaw = getStorage().getItem(getSaveKey(false));
    assert.ok(savedRaw, `Missing saved state after synthesis #${i}`);
    byteSizes.push(savedRaw.length);

    // Ensure snapshot inside saved state has quicksaveSnapshot === null (never nested!)
    const parsed = JSON.parse(savedRaw);
    assert.ok(parsed.quicksaveSnapshot, "Expected pre-synthesis snapshot");
    const inner = JSON.parse(parsed.quicksaveSnapshot);
    assert.equal(inner.quicksaveSnapshot, null, `Snapshot nested at synthesis #${i}!`);
  }

  // After history fills (20 entries), save size must stay bounded (no exponential growth!)
  const sizeAt25 = byteSizes[24];
  const sizeAt60 = byteSizes[59];
  assert.ok(
    sizeAt60 < sizeAt25 * 1.5,
    `Save size grew unexpectedly: #25=${sizeAt25} bytes, #60=${sizeAt60} bytes`,
  );
});

test("§PT.2: Restore after Cell purchase, reload, reimport, and rollback on quota error", () => {
  deleteAllStates();
  const storage = getStorage();
  const engine = new GameEngine({ config, enableAutosave: false });
  engine.state.energy = big("1e18");
  engine.state.peakEnergy = big("1e18");

  const s1 = engine.confirmParticleSynthesis(["played-time"]);
  assert.equal(s1.ok, true);
  assert.equal(engine.state.science.decayActive, true);
  assert.ok(engine.state.science.quarks.gte(1510000));

  // Take quicksave BEFORE buying Power Cells
  assert.equal(engine.quicksave(), true);
  const qBefore = engine.state.science.quarks;
  const spBefore = engine.state.science.totalSp;

  const buyCell = engine.purchasePowerCells(2); // costs 10,000 + 1,500,000 = 1,510,000 Q
  assert.equal(buyCell.ok, true);
  assert.equal(engine.state.science.powerCells, 2);
  assertBigClose(engine.state.science.quarks, qBefore.sub(1510000), 1e-12);
  assertBigClose(engine.state.science.lifetimeQuarks, qBefore, 1e-12, "Lifetime Q must NOT decrease");

  // Restore quicksave => rolls back Q, Cells, capacity, no duplicate SP/Q
  assert.equal(engine.restoreQuicksave(), true);
  assert.equal(engine.state.science.powerCells, 0);
  assertBigClose(engine.state.science.quarks, qBefore, 1e-12);
  assert.equal(engine.state.science.totalSp, spBefore);

  // Round-trip reload
  const reloaded = loadState(config, false);
  assert.equal(reloaded.saveVersion, SAVE_VERSION);
  assert.equal(reloaded.science.powerCells, 0);
  assertBigClose(reloaded.science.quarks, qBefore, 1e-12);

  // Quota failure during confirmParticleSynthesis rolls back in-memory state and preserves backup!
  engine.state.energy = big("1e16");
  engine.save();
  const backupBeforeFail = storage.getItem(getSaveBackupKey(false));
  const origSetItem = storage.setItem.bind(storage);
  storage.setItem = () => {
    const err = new Error("QuotaExceededError");
    err.name = "QuotaExceededError";
    throw err;
  };
  try {
    const failRes = engine.confirmParticleSynthesis(["played-time"]);
    assert.equal(failRes.ok, false);
    assert.match(failRes.reason, /rolled back/i);
    assertBigClose(engine.state.energy, big("1e16"), 1e-12, "Energy must remain intact on rollback");
    assert.equal(engine.state.science.synthesisCount, 1, "Synthesis count must not increment on rollback");
  } finally {
    storage.setItem = origSetItem;
  }
  assert.equal(storage.getItem(getSaveBackupKey(false)), backupBeforeFail);
});

// ============================================================================
// 2. XP & MACHINE LEARNING CURVE
// ============================================================================

test("§PT.3: New ML XP curve matches reference values, monotonicity, s9 & s5", () => {
  const expected = {
    1: 281,
    2: 2585,
    3: 7585,
    4: 14622,
    5: 23430,
    6: 33841,
    8: 1868451,
    9: 11177423,
    10: 52410558,
    11: 632975219,
    12: 2816207461189,
    13: 585489415909464,
    14: 121723245763617060,
  };

  for (const [lvlStr, expVal] of Object.entries(expected)) {
    const L = Number(lvlStr);
    const actual = calculateRequiredDataForNextComputerLevel(L, config);
    assertClose(actual, expVal, 1e-5, `ML L=${L}`);
  }

  // Strictly monotonic L = 1..25
  let prev = 0;
  for (let L = 1; L <= 25; L += 1) {
    const cur = calculateRequiredDataForNextComputerLevel(L, config);
    assert.ok(cur > prev, `Non-monotonic at L=${L}: ${cur} <= ${prev}`);
    prev = cur;
  }

  // Equality with original linear-late curve for L >= 12 (with baseRequirement = 281)
  for (let L = 12; L <= 18; L += 1) {
    const xp6 = Math.ceil(281 + 2304 * (5 ** 1.6643485138));
    const baseXp = Math.ceil(xp6 * (2.1 ** (L - 6)));
    const origFormula = Math.ceil(baseXp * (99 ** (L - 9)));
    const actual = calculateRequiredDataForNextComputerLevel(L, config);
    assertClose(actual, origFormula, 1e-5, `Original equality at L=${L}`);
  }

  // s9 multiplies pressure exponent by 0.8 once; s5 multiplies final requirement by 0.75
  const stS9 = createInitialState(config);
  stS9.science.activePerks = ["root", "s1", "s3", "s5", "s9"];
  const xpS9S5 = calculateRequiredDataForNextComputerLevel(12, config, stS9);
  const xp6 = Math.ceil(281 + 2304 * (5 ** 1.6643485138));
  const base12 = Math.ceil(xp6 * (2.1 ** 6));
  const expS9 = Math.ceil(base12 * (99 ** (3 * 0.8)));
  const expS9S5 = Math.ceil(expS9 * 0.75);
  assertClose(xpS9S5, expS9S5, 1e-5, "s9 + s5 combined");

  // SO requirements preserved (SO3 at ML12, SO4 at ML15)
  assert.equal(calculateFacilityOptimizationRequirement(2, config), 12);
  assert.equal(calculateFacilityOptimizationRequirement(3, config), 15);
});

// ============================================================================
// 3. RAM SYSTEM & LEGACY MIGRATION
// ============================================================================

test("§PT.4: RAM pricing, bonus cap, s7 upgrade, useful cap, and SO/ML lifecycle", () => {
  const st = createInitialState(config);
  st.facilityOptimizations = 2; // SO2
  st.unlocks.ram = true;
  st.energy = big(1);

  // Geometric pricing 1e-5 * 1.6^n
  assertBigClose(calculateDeviceCost("ram", 0, config, st), big(1e-5), 1e-12);
  assertBigClose(calculateDeviceCost("ram", 1, config, st), big(1e-5).mul(1.6), 1e-12);
  assertBigClose(
    calculateBulkDeviceCost("ram", 0, 5, config, st),
    big(1e-5).mul(big(1.6).pow(5).sub(1)).div(0.6),
    1e-12,
  );

  // Useful units cap: SO2 without s7 => 14, SO3 without s7 => 12
  assert.equal(calculateRamMaxUsefulUnits(st, config), 14);
  st.facilityOptimizations = 3;
  assert.equal(calculateRamMaxUsefulUnits(st, config), 12);

  // With s7 (cap 5.0): SO2 => 23, SO3 => 20
  st.facilityOptimizations = 2;
  st.science.activePerks = ["root", "s1", "s3", "s7"];
  assert.equal(calculateRamBonusCap(st, config), 5.0);
  assert.equal(calculateRamMaxUsefulUnits(st, config), 23);

  // Without s7 at SO2, bulk buy of 20 clamps strictly to 14 and charges only 14!
  st.science.activePerks = ["root", "s1", "s3"];
  const expectedCost14 = calculateBulkDeviceCost("ram", 0, 14, config, st);
  const eng = new GameEngine({ state: st, config, enableAutosave: false });
  const energyBefore = eng.state.energy;
  const bought = eng.purchaseElement("ram", 20);
  assert.equal(bought, true);
  assert.equal(eng.state.devices.ram.owned, 14);
  assertBigClose(energyBefore.sub(eng.state.energy), expectedCost14, 1e-12);
  // Bonus capped at +300% (3.0)
  assertClose(calculateRamAImpBonus(eng.state, config), 3.0, 1e-12);
  // Further purchase blocked!
  assert.equal(eng.purchaseElement("ram", 1), false);

  // Data formula: (AImp * (1 + 3.0) + 9*AUpg + 81*ARec + 729*ARed) * 1.5 (s3)
  eng.state.algorithms.AImp.owned = 10;
  eng.state.algorithms.AUpg.owned = 2;
  eng.state.algorithms.ARec.owned = 1;
  eng.state.algorithms.ARed.owned = 1;
  const expectedBase = 10 * (1 + 3.0) + 9 * 2 + 81 * 1 + 729 * 1;
  assertClose(calculateDataFromAlgorithms(eng.state, config), expectedBase * 1.5, 1e-12);
  assertClose(calculateAvailableData(eng.state, config), expectedBase * 1.5, 1e-12);

  // Persists across ML, resets on SO
  eng.state.computerLevel = 5;
  eng.runMachineLearning();
  assert.equal(eng.state.devices.ram.owned, 14, "RAM must persist across ML");
  eng.state.computerLevel = 15;
  eng.performFacilityOptimization();
  assert.equal(eng.state.devices.ram.owned, 0, "RAM must reset on SO");

  // Legacy v5 Hard Disk migration preserves pre-migration copy & caps 1:1
  deleteAllStates();
  const legacyV5 = {
    saveVersion: 5,
    energy: "100",
    peakEnergy: "100",
    computerLevel: 10,
    facilityOptimizations: 2,
    devices: {
      hardDisks: { owned: 25, state: "active", activeSeconds: 99, buffer: 500, dataPaused: false },
    },
    unlocks: { hardDisk: true, powerCell: true },
    science: { unlocked: false, totalSp: 0, quarks: "0", activePerks: [] },
  };
  getStorage().setItem("the-eternal-simulation.save.v5", JSON.stringify(legacyV5));
  const migrated = loadState(config, false);
  assert.equal(migrated.saveVersion, SAVE_VERSION);
  assert.equal(migrated.devices.ram.owned, 14, "Capped at SO2 max useful units (14)");
  assert.equal(migrated.science.powerCells, 0, "Never convert old energy Power Cells to Quark Cells");
  assert.equal(migrated.devices.hardDisks, undefined, "Obsolete hardDisks field dropped");
  assert.ok(migrated.migrationNotice, "Expected one-time migration notice");
  assert.ok(getPreMigrationSaveRaw(false), "Pre-migration backup must be stored");
});

// ============================================================================
// 4. POWER CELLS & ANALYTICAL OVERFLOW DECAY
// ============================================================================

test("§PT.5: First Energy Era is decay-free; post-synthesis decay matches exact expm1 math", () => {
  // 1st Energy Era: zero decay even far above 1e14 J
  const e1 = new GameEngine({ config, enableAutosave: false });
  e1.state.energy = big("1e20");
  e1.tick(10);
  assertBigClose(e1.state.stats.totalDecayLoss, big(0), 1e-12);
  assert.equal(e1.state.science.decayActive, false);

  // Capacity & Cost curve
  assertBigClose(calculatePowerCellCapacity(0, config), big("1e14"), 1e-12);
  assertBigClose(calculatePowerCellCapacity(48, config), big("1e62"), 1e-12);
  assertBigClose(calculatePowerCellCost(0, config), big(10000), 1e-12);
  assertBigClose(calculatePowerCellCost(1, config), big(1500000), 1e-12);
  assert.equal(calculateMaxAffordablePowerCells(0, big(1510000), config), 2); // 10,000 + 1,500,000

  // Analytical solution with P = 0: pure decay y1 = y0 * exp(-0.01 * h)
  const resZeroP = advanceEnergyWithDecay(big("2e14"), big(0), big("1e14"), 100, true, config);
  const expY1 = big("1e14").mul(Math.exp(-1));
  assertBigClose(resZeroP.energyAfter, big("1e14").add(expY1), 1e-12);
  assertBigClose(resZeroP.decayLoss, big("1e14").sub(expY1), 1e-12);

  // Analytical solution with constant P > 0 above capacity
  const P = big("1e12");
  const C = big("1e14");
  const eq = calculateOverflowEquilibrium(P, C, config); // C + 100*P = 2e14
  assertBigClose(eq, big("2e14"), 1e-12);

  const resBigDt = advanceEnergyWithDecay(C, P, C, 10000, true, config);
  assertBigClose(resBigDt.energyAfter, eq, 1e-12);
  assert.ok(resBigDt.decayLoss.gt(0));

  // Tiny dt non-negative precision check
  const resTiny = advanceEnergyWithDecay(C, P, C, 1e-6, true, config);
  assert.ok(resTiny.decayLoss.gte(0));

  // Online vs Offline equivalence under active decay
  const sOn = createInitialState(config);
  sOn.science.unlocked = true;
  sOn.science.decayActive = true;
  sOn.energy = big("5e14");
  sOn.algorithms.AImp.owned = 1000;
  sOn.lastSavedAt = 0;

  const sOff = normalizeState(JSON.parse(serializeState(sOn)), config);
  const engOn = new GameEngine({ state: sOn, config, enableAutosave: false });
  engOn.tick(60);

  simulateOfflineProgress(sOff, config, { now: 60000 });
  assertBigClose(sOff.energy, engOn.state.energy, 1e-9);
  assertBigClose(sOff.stats.totalDecayLoss, engOn.state.stats.totalDecayLoss, 1e-9);
});

// ============================================================================
// 5. QUANTUM Q-MINIMUMS, ATOMIC PREVIEW, GENERATOR & S8
// ============================================================================

test("§PT.6: Quantum Q-minimums enforced below/exact/above, retained exemption, and Generator gate", () => {
  assert.equal(getNodeMinQuarks("q1", config), 1e5);
  assert.equal(getNodeMinQuarks("q2", config), 1e5);
  assert.equal(getNodeMinQuarks("q3", config), 1e14);
  assert.equal(getNodeMinQuarks("q4", config), 1e11);
  assert.equal(getNodeMinQuarks("q5", config), 1e23);

  const baseDraft = new Set(["root"]);
  // q1 below & exact (100e3 = 1e5)
  assert.equal(canAddNode("q1", baseDraft, 10, { config, currentQuarks: big(99999) }).blockType, "quarks");
  assert.equal(canAddNode("q1", baseDraft, 10, { config, currentQuarks: big(1e5) }).ok, true);

  // q4 below & exact (100e9 = 1e11)
  const q2Draft = new Set(["root", "q2"]);
  assert.equal(canAddNode("q4", q2Draft, 10, { config, currentQuarks: big("9.99e10") }).blockType, "quarks");
  assert.equal(canAddNode("q4", q2Draft, 10, { config, currentQuarks: big(1e11) }).ok, true);

  // q3 below & exact (100e12 = 1e14)
  const q1Draft = new Set(["root", "q1"]);
  assert.equal(canAddNode("q3", q1Draft, 10, { config, currentQuarks: big("9.99e13") }).blockType, "quarks");
  assert.equal(canAddNode("q3", q1Draft, 10, { config, currentQuarks: big(1e14) }).ok, true);

  // q5 below & exact (100e21 = 1e23)
  const q34Draft = new Set(["root", "q1", "q2", "q3", "q4"]);
  assert.equal(canAddNode("q5", q34Draft, 20, { config, currentQuarks: big("9.99e22") }).blockType, "quarks");
  assert.equal(canAddNode("q5", q34Draft, 20, { config, currentQuarks: big("1e23") }).ok, true);

  // Retained perk stays valid even when Q drops to 0!
  const retainedCheck = validateScienceBuild(["root", "q1", "q2"], 10, {
    config,
    currentQuarks: big(0),
    retainedPerks: ["root", "q1", "q2"],
  });
  assert.equal(retainedCheck.valid, true);

  // Removing and re-adding without Q fails!
  const reAddCheck = validateScienceBuild(["root", "q1", "q2"], 10, {
    config,
    currentQuarks: big(0),
    retainedPerks: ["root"],
  });
  assert.equal(reAddCheck.valid, false);

  // 45 SP alone does NOT unlock Particle Generator without 1e62 J milestone!
  const genNoMilestone = validateScienceBuild(["root", "q1", "q2", "gen"], 45, {
    milestone1e62: false,
    config,
    currentQuarks: big(100),
  });
  assert.equal(genNoMilestone.valid, false);

  // Crossing 1e62 J allows acquiring gen via respec even with spGain === 0!
  const stGen = createInitialState(config);
  stGen.energy = big("1e62");
  stGen.peakEnergy = big("1e62");
  stGen.science.unlocked = true;
  stGen.science.decayActive = true;
  stGen.science.totalSp = 45;
  stGen.science.activePerks = ["root", "q1", "q2"];
  const engGen = new GameEngine({ state: stGen, config, enableAutosave: false });
  const synGen = engGen.confirmParticleSynthesis(["root", "q1", "q2", "gen"], { plannedCellsToBuy: 2 });
  assert.equal(synGen.ok, true);
  assert.equal(synGen.spGain, 0);
  assert.equal(synGen.cellsBought, 2);
  assert.equal(engGen.state.science.particlesUnlocked, true);
  assert.equal(engGen.state.science.powerCells, 2);
});

test("§PT.7: s8 Neural Processor uses parameterized playtest coeff (+0.012) vs control (+0.005)", () => {
  const st = createInitialState(config);
  st.science.activePerks = ["root", "s8"];
  assertClose(calculateEffectiveMicroBase(25, st, config), 1.21 + 2 * 0.012, 1e-12);

  // Control config restoration check
  const ctrlConfig = {
    ...config,
    science: {
      ...config.science,
      perks: { ...config.science.perks, s8NeuralBasePer10Transistors: config.science.perks.s8NeuralBasePer10TransistorsControl },
    },
  };
  assertClose(calculateEffectiveMicroBase(25, st, ctrlConfig), 1.21 + 2 * 0.005, 1e-12);
});

test("§PT.8: Bulk transistor move (1, 10, max) respects Overclocker reservation", () => {
  const engine = new GameEngine({ config, enableAutosave: false });
  engine.state.unlocks.AUpg = true;
  engine.state.devices.transistorsPurchased = 30;
  engine.state.devices.transistorAllocations = { AImp: 30, AUpg: 0, ARec: 0, ARed: 0 };

  assert.equal(engine.setTransistorMoveMode(10), 10);
  assert.equal(engine.reassignTransistors("AImp", "AUpg", 10), true);
  assert.equal(engine.state.devices.transistorAllocations.AImp, 20);
  assert.equal(engine.state.devices.transistorAllocations.AUpg, 10);

  // Simulate 5 reserved transistors on AImp
  engine.state.devices.overclocker.active = true;
  engine.state.devices.overclocker.target = "AImp";
  engine.state.devices.overclocker.reservedTransistors = 5;

  assert.equal(engine.setTransistorMoveMode("max"), "max");
  assert.equal(engine.reassignTransistors("AImp", "AUpg", "max"), true);
  assert.equal(engine.state.devices.transistorAllocations.AImp, 5, "Must preserve reserved transistors");
  assert.equal(engine.state.devices.transistorAllocations.AUpg, 25);
});

test("§PT.9: Dev Mode requires password and supports live device config overrides & reset", () => {
  const engine = new GameEngine({ config, enableAutosave: false });
  assert.equal(engine.devUnlocked, false);
  assert.equal(engine.toggleDevMode(), false);
  assert.equal(engine.addEnergy(100), false);
  assert.equal(engine.applyDevConfigOverrides({ "devices.ram.bonusPerUnit": 0.5 }).ok, false);

  // Wrong password fails
  assert.equal(engine.unlockDevMode("wrong").ok, false);
  assert.equal(engine.devUnlocked, false);

  // Correct password unlocks
  assert.equal(engine.unlockDevMode("didyoujusthackdevmode?1").ok, true);
  assert.equal(engine.devUnlocked, true);
  assert.equal(engine.toggleDevMode(), true);
  assert.equal(engine.state.devMode, true);

  // Live config override takes effect immediately
  const res = engine.applyDevConfigOverrides({
    "devices.backpropagator.redesignOffset": 500,
    "devices.backpropagator.capBase": 20,
  });
  assert.equal(res.ok, true);
  assert.equal(engine.getDevConfigValue("devices.backpropagator.redesignOffset"), 500);
  assert.equal(engine.getDevConfigValue("devices.backpropagator.capBase"), 20);

  // Reset restores default config
  assert.equal(engine.resetDevConfigOverrides().ok, true);
  assert.equal(engine.getDevConfigValue("devices.backpropagator.redesignOffset"), 1000);
  assert.equal(engine.getDevConfigValue("devices.backpropagator.capBase"), 10);

  // Lock clears session and devMode
  assert.equal(engine.lockDevMode(), true);
  assert.equal(engine.devUnlocked, false);
  assert.equal(engine.state.devMode, false);
});
