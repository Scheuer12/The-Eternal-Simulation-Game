import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameEngine } from "../../js/engine.js";
import { normalizeState, serializeState, deserializeState, SAVE_VERSION, LEGACY_V6_AUTOMATION_COSTS } from "../../js/state.js";
import { big } from "../../js/numeric.js";
import {
  buildPowerCellPriceTable,
  calculatePowerCellCost,
  calculateBulkPowerCellCost,
  calculateMaxAffordablePowerCells,
} from "../../js/science-economy.js";
import {
  SCIENCE_NODES,
  canAddNode,
  computeBuildCost,
  validateScienceBuild,
} from "../../js/science-tree.js";
import {
  ENERGY_CHALLENGES,
  CHALLENGE_START_WARNING,
  checkChallengeActionAllowed,
  evaluateChallengeTerminal,
  isChallengeUnlocked,
} from "../../js/challenges.js";
import {
  computePresetAllocation,
  evaluateBackpropagatorAutoBuy,
  getAutomationIntervalSeconds,
} from "../../js/automation-controller.js";
import { simulateOfflineProgress } from "../../js/offline-progress.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, "../../config/game-config.json"), "utf8"));

function makeScienceEngine(totalSp = 10, completedChallenges = {}) {
  const e = new GameEngine({ config, enableAutosave: false });
  e.state.science.unlocked = true;
  e.state.science.decayActive = true;
  e.state.science.totalSp = totalSp;
  e.state.science.quarks = big("1e20");
  e.state.science.synthesisCount = 1;
  e.state.challenges.discovered = true;
  e.state.challenges.completed = { ...completedChallenges };
  return e;
}

test("§CHP.1: Power Cells 48-term variable-ratio BigNum table matches anchors, checkpoints, and bulk sum", () => {
  const table = buildPowerCellPriceTable(config);
  assert.equal(table.length, 48);
  assert.equal(table[0].toString(), "10000");
  assert.equal(table[1].toString(), "1500000");

  // Check approximate spec values
  const checkRel = (idx, expected, tol = 0.02) => {
    const val = table[idx].toNumber();
    const rel = Math.abs(val - expected) / expected;
    assert.ok(rel <= tol, `PC${idx + 1} expected ~${expected}, got ${val} (rel=${rel})`);
  };
  checkRel(2, 19.56e6, 0.01);
  checkRel(9, 4.71e13, 0.01);
  checkRel(19, 1.49e23, 0.01);
  checkRel(29, 1.43e33, 0.01);
  checkRel(39, 3.77e43, 0.01);
  checkRel(47, 1.58e52, 0.01);

  // Bulk cost equals exact sum of individual terms
  let manualSum = big(0);
  for (let i = 0; i < 6; i += 1) manualSum = manualSum.add(calculatePowerCellCost(i, config));
  assert.ok(calculateBulkPowerCellCost(0, 6, config).eq(manualSum));

  // Max affordable matches exact budget boundaries
  assert.equal(calculateMaxAffordablePowerCells(0, manualSum.sub(1), config), 5);
  assert.equal(calculateMaxAffordablePowerCells(0, manualSum, config), 6);
  assert.equal(calculateMaxAffordablePowerCells(47, big("1e60"), config), 1);
  assert.equal(calculateMaxAffordablePowerCells(48, big("1e90"), config), 0);
});

test("§CHP.2: v6 -> v7 migration refunds exact old Automation SP once, converts presets, never grants challenges", () => {
  assert.equal(SAVE_VERSION, 7);
  const oldTotalSp = 30;
  const legacySave = {
    saveVersion: 6,
    energy: "1e15",
    peakEnergy: "1e16",
    science: {
      unlocked: true,
      decayActive: true,
      totalSp: oldTotalSp,
      activePerks: ["root", "a1", "a2", "a4", "a6", "a8", "s1"],
      synthesisCount: 4,
      quarks: "500000",
      powerCells: 2,
    },
    scienceAutomation: {
      presets: [
        { name: "My Push", weights: { AImp: 80, AUpg: 10, ARec: 5, ARed: 5 } },
        { name: "My Bal", weights: { AImp: 40, AUpg: 40, ARec: 10, ARed: 10 } },
        { name: "My Eq", weights: { AImp: 25, AUpg: 25, ARec: 25, ARed: 25 } },
      ],
    },
  };
  const expectedRefund =
    LEGACY_V6_AUTOMATION_COSTS.a1 +
    LEGACY_V6_AUTOMATION_COSTS.a2 +
    LEGACY_V6_AUTOMATION_COSTS.a4 +
    LEGACY_V6_AUTOMATION_COSTS.a6 +
    LEGACY_V6_AUTOMATION_COSTS.a8;

  const migrated = normalizeState(legacySave, config, { isLegacyMigration: true });
  assert.equal(migrated.science.totalSp, oldTotalSp, "totalSp must NEVER increase");
  assert.deepEqual(migrated.science.activePerks, ["root", "s1"]);
  assert.equal(migrated.migrationNotice?.refundedAutomationSp, expectedRefund);
  assert.equal(migrated.science.powerCells, 2);
  assert.equal(migrated.devicePresets.length, 5);
  assert.equal(migrated.devicePresets[0].name, "My Push");
  assert.equal(Object.keys(migrated.challenges.completed).length, 0, "Never grant challenges retroactively");

  // Double reload is idempotent (no double refund!)
  const reloaded = deserializeState(serializeState(migrated), config);
  assert.equal(reloaded.science.totalSp, oldTotalSp);
  assert.deepEqual(reloaded.science.activePerks, ["root", "s1"]);
});

test("§CHP.3: Challenge start resets run with zero rewards, blocks Synthesis & double start", () => {
  const engine = makeScienceEngine(10);
  engine.state.energy = big("1e20");
  engine.state.science.quarks = big("12345");
  engine.state.science.activePerks = ["root"];
  engine.state.science.peakEnergySinceSynthesis = big("1e20");

  assert.equal(CHALLENGE_START_WARNING.includes("You won’t earn Science Points or Quarks"), true);

  const started = engine.startChallenge("ec02");
  assert.equal(started.ok, true);
  assert.equal(engine.state.energy.toString(), "0");
  assert.equal(engine.state.science.totalSp, 10);
  assert.equal(engine.state.science.quarks.toString(), "12345");
  assert.equal(engine.state.science.synthesisCount, 1);
  assert.equal(engine.state.science.peakEnergySinceSynthesis.toString(), "0");
  assert.deepEqual(engine.state.science.activePerks, ["root"]);

  // Block second start & voluntary Synthesis while active
  assert.equal(engine.startChallenge("ec01").ok, false);
  assert.equal(engine.confirmParticleSynthesis(["root"]).ok, false);

  // Abandon preserves run & grants no reward
  engine.state.energy = big("1e8");
  const ab = engine.abandonChallenge();
  assert.equal(ab.ok, true);
  assert.ok(engine.state.energy.eq(big("1e8")));
  assert.equal(Boolean(engine.state.challenges.completed.ec02), false);
});

test("§CHP.4: EC01 short route vs pure ML4 route & blocks reassignment", () => {
  // Short route enabled (default)
  const eShort = makeScienceEngine(1);
  eShort.startChallenge("ec01");
  eShort.state.computerLevel = 2;
  eShort.state.unlocks.AUpg = true;
  eShort.state.devices.transistorBoard.owned = true;
  eShort.state.energy = big("1e10");
  assert.equal(eShort.installTransistor("AImp"), true);
  assert.equal(eShort.reassignTransistors("AImp", "AUpg", 1), false, "Reassignment blocked");
  assert.equal(eShort.rebalanceTransistors(), false, "Rebalance blocked");
  assert.equal(eShort.challengesCompleted, undefined);
  assert.equal(eShort.installTransistor("AUpg"), true);
  assert.equal(Boolean(eShort.state.challenges.completed.ec01), true);

  // Pure ML4 route when flag disabled
  const pureCfg = JSON.parse(JSON.stringify(config));
  pureCfg.science.challenges.ec01AllowShortRoute = false;
  const ePure = new GameEngine({ config: pureCfg, enableAutosave: false });
  ePure.state.science.unlocked = true;
  ePure.state.science.totalSp = 1;
  ePure.state.challenges.discovered = true;
  ePure.startChallenge("ec01");
  ePure.state.computerLevel = 2;
  ePure.state.unlocks.AUpg = true;
  ePure.state.devices.transistorBoard.owned = true;
  ePure.state.energy = big("1e10");
  ePure.installTransistor("AImp");
  ePure.installTransistor("AUpg");
  assert.equal(Boolean(ePure.state.challenges.completed.ec01), false, "Short route disabled");
  ePure.state.computerLevel = 4;
  ePure._checkChallengeTerminal();
  assert.equal(Boolean(ePure.state.challenges.completed.ec01), true);
});

test("§CHP.5: EC02-EC05 restrictions, persistent AutoCalculators, EC04 15 cap, EC05 199/200 crossing", () => {
  // EC02 blocks Capacitors (both purchase AND UI evaluation)
  const e2 = makeScienceEngine(1);
  e2.startChallenge("ec02");
  e2.state.computerLevel = 2;
  e2.state.energy = big("1e10");
  const capEvalBlocked = e2.evaluateElement("capacitor", 1);
  assert.equal(capEvalBlocked.canClick, false);
  assert.equal(capEvalBlocked.challengeBlocked, true);
  assert.equal(capEvalBlocked.challengeReason, "Disabled by Static Electricity");
  assert.equal(e2.purchaseElement("capacitor", 1), false);
  e2.state.computerLevel = 9;
  assert.equal(e2.performFacilityOptimization(), true);
  assert.equal(Boolean(e2.state.challenges.completed.ec02), true);
  e2.state.computerLevel = 2;
  e2.state.energy = big("1e10");
  const capEvalAfter = e2.evaluateElement("capacitor", 1);
  assert.equal(capEvalAfter.challengeBlocked, false);
  assert.equal(capEvalAfter.canClick, true);
  assert.equal(e2.state.devices.chips.allocations.AImp, 1, "Free persistent AImp chip granted");
  assert.equal(e2.state.devices.chips.owned, 0, "Paid chip counter NOT inflated");

  // EC03 blocks AImp Transistors
  const e3 = makeScienceEngine(1);
  e3.startChallenge("ec03");
  e3.state.computerLevel = 2;
  e3.state.unlocks.AUpg = true;
  e3.state.devices.transistorBoard.owned = true;
  e3.state.energy = big("1e10");
  assert.equal(e3.installTransistor("AImp"), false);
  assert.equal(e3.installTransistor("AUpg"), true);

  // EC04 cumulative 15 cap clamps bulk buy
  const e4 = makeScienceEngine(4);
  e4.startChallenge("ec04");
  e4.state.devices.transistorBoard.owned = true;
  e4.state.energy = big("1e30");
  assert.equal(e4.purchaseElement("transistor", 20, false, { target: "AImp" }), true);
  assert.equal(e4.state.challenges.active.transistorsPurchasedTotal, 15, "Clamped to 15");
  assert.equal(e4.installTransistor("AImp"), false, "16th Transistor blocked");

  // EC05: 199 safe, 200 fails
  const e5 = makeScienceEngine(4);
  e5.startChallenge("ec05");
  e5.state.facilityOptimizations = 1;
  e5._recordARecProducedForChallenge(199);
  assert.equal(Boolean(e5.state.challenges.active), true);
  e5._recordARecProducedForChallenge(1);
  assert.equal(e5.state.challenges.active, null, "Failed at 200th ARec");
  assert.equal(e5.state.challenges.pendingModals[0]?.type, "failed");
});

test("§CHP.6: EC06 5th/6th Study Level cap, EC07 BP3 vs ML12, EC08 Micro block, EC09 3599.99 vs 3600s", () => {
  // EC06
  const e6 = makeScienceEngine(4);
  e6.startChallenge("ec06");
  e6.state.studyImproves.AImp.completions = 100000;
  for (let i = 0; i < 5; i += 1) {
    assert.equal(e6.claimStudyImprove("AImp"), true);
  }
  assert.equal(e6.claimStudyImprove("AImp"), false, "6th Study Level blocked");
  e6.state.computerLevel = 9;
  e6._checkChallengeTerminal();
  assert.equal(Boolean(e6.state.challenges.completed.ec06), true);

  // EC07 win at BP3 before ML12; fail at ML12 if BP < 3
  const e7Win = makeScienceEngine(8);
  e7Win.startChallenge("ec07");
  e7Win.state.devices.backpropagator.owned = 3;
  e7Win._checkChallengeTerminal();
  assert.equal(Boolean(e7Win.state.challenges.completed.ec07), true);

  const e7Fail = makeScienceEngine(8);
  e7Fail.startChallenge("ec07");
  e7Fail.state.devices.backpropagator.owned = 2;
  e7Fail.state.computerLevel = 12;
  e7Fail._checkChallengeTerminal();
  assert.equal(e7Fail.state.challenges.active, null);
  assert.equal(e7Fail.state.challenges.pendingModals[0]?.type, "failed");

  // EC08 blocks Microprocessor
  const e8 = makeScienceEngine(8);
  e8.startChallenge("ec08");
  e8.state.devices.transistorBoard.owned = true;
  e8.state.energy = big("1e10");
  assert.equal(e8.purchaseElement("microprocessor", 1), false);

  // EC09 strict 3600s boundary: 3599.99 wins, 3600.0 fails
  const e9Win = makeScienceEngine(8);
  e9Win.startChallenge("ec09");
  e9Win.state.challenges.active.elapsedSeconds = 3599.99;
  e9Win.state.facilityOptimizations = 3;
  assert.equal(evaluateChallengeTerminal(e9Win.state, config)?.outcome, "completed");

  const e9Fail = makeScienceEngine(8);
  e9Fail.startChallenge("ec09");
  e9Fail.state.challenges.active.elapsedSeconds = 3600.0;
  e9Fail.state.facilityOptimizations = 3;
  assert.equal(evaluateChallengeTerminal(e9Fail.state, config)?.outcome, "failed");
});

test("§CHP.7: a8 Safe mode avoids Lv. 1 purchase with 2100 ARed (prevents drop)", () => {
  const engine = makeScienceEngine(20, { ec07: { completedAtGameTime: 1 } });
  engine.state.algorithms.ARed.owned = 2100;
  engine.state.devices.backpropagator.owned = 1;
  engine.state.unlocks.backpropagator = true;

  const evalSafe = evaluateBackpropagatorAutoBuy(engine.state, config, { backpropMode: "safe", backpropCap: 12 });
  assert.equal(evalSafe.canBuy, false, "Safe mode must avoid dropping mult by spending 2048 of 2100 ARed");
  assert.equal(engine.state.algorithms.ARed.owned, 2100, "Simulation must not mutate state");

  const evalImm = evaluateBackpropagatorAutoBuy(engine.state, config, { backpropMode: "immediate", backpropCap: 12 });
  assert.equal(evalImm.canBuy, true);
});

test("§CHP.8: New Automation branch peak gates & challenge gates enforced + 10ms offline batching", () => {
  const autoNodes = SCIENCE_NODES.filter((n) => n.branch === "automation");
  assert.equal(autoNodes.length, 14);
  assert.equal(computeBuildCost(autoNodes.map((n) => n.id)), 25);

  const cA4Low = canAddNode("a4", new Set(["root", "a1"]), 20, { peakEnergy: big("1e13"), config });
  assert.equal(cA4Low.ok, false);
  assert.equal(cA4Low.blockType, "peak_energy");
  const cA4Ok = canAddNode("a4", new Set(["root", "a1"]), 20, { peakEnergy: big("1e14"), config });
  assert.equal(cA4Ok.ok, true);

  const cA6NoCh = canAddNode("a6", new Set(["root", "a1", "a3"]), 20, { completedChallenges: {}, config });
  assert.equal(cA6NoCh.ok, false);
  assert.equal(cA6NoCh.blockType, "challenge");

  const cA12Mixed = canAddNode("a12", new Set(["root", "a1", "a2", "a5"]), 20, { completedChallenges: { ec08: true }, config });
  assert.equal(cA12Mixed.ok, true);

  // Offline 10ms Singularity batching preserves full elapsed time
  const eOff = makeScienceEngine(25, { ec01: true, ec07: true, ec08: true, ec09: true });
  eOff.state.science.activePerks = ["root", "a1", "a4", "a7", "a10", "a14"];
  eOff.state.scienceAutomation.masterEnabled = true;
  eOff.state.lastSavedAt = Date.now() - 2000;
  assert.equal(getAutomationIntervalSeconds(eOff.state, config), 0.01);
  const offRes = simulateOfflineProgress(eOff.state, config, { now: eOff.state.lastSavedAt + 2000 });
  assert.ok(offRes.simulatedSeconds >= 1.99, `Expected ~2s simulated, got ${offRes.simulatedSeconds}`);
  assert.ok(eOff.state.stats.automation.cyclesExecuted >= 195);
});

test("§CHP.9: loadState never wipes a valid legacy save on QuotaExceededError and compacts oversized auditLogs", async () => {
  const { loadState, importSaveJson, getStorage, getSaveKey, deleteAllStates } = await import("../../js/save-system.js");
  deleteAllStates();
  const storage = getStorage();
  const legacyV5 = {
    saveVersion: 5,
    energy: "5.614392333092423",
    peakEnergy: "22.9147",
    computerLevel: 11,
    facilityOptimizations: 2,
    devices: { hardDisks: { owned: 7, buffer: 87166 }, capacitors: 21, processors: 4 },
    auditLogs: Array.from({ length: 400 }, (_, i) => ({ id: i, msg: "x".repeat(500) })),
  };
  storage.setItem("the-eternal-simulation.save.v5", JSON.stringify(legacyV5));

  // Simulate full localStorage throwing QuotaExceededError on EVERY setItem call
  const origSet = storage.setItem.bind(storage);
  storage.setItem = () => {
    const err = new Error("Quota exceeded");
    err.name = "QuotaExceededError";
    throw err;
  };
  try {
    const loaded = loadState(config, false);
    assert.equal(loaded.computerLevel, 11, "Must NEVER fall back to Level 1 on QuotaExceededError");
    assert.equal(loaded.facilityOptimizations, 2);
    assert.equal(loaded.devices.ram.owned, 7);
    assert.ok(loaded.auditLogs.length <= 50, "auditLogs must be compacted");
  } finally {
    storage.setItem = origSet;
  }

  // importSaveJson restores & compacts cleanly when storage has room
  const imp = importSaveJson(JSON.stringify(legacyV5), config, false);
  assert.equal(imp.ok, true);
  assert.equal(imp.state.computerLevel, 11);
  assert.equal(imp.state.auditLogs.length, 50);
  const roundTrip = JSON.parse(storage.getItem(getSaveKey(false)));
  assert.equal(roundTrip.computerLevel, 11);
  deleteAllStates();
});
