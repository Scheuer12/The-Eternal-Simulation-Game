import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { createChallengeAttempt } from "../../js/challenges.js";
import { GameEngine } from "../../js/engine.js";
import { big } from "../../js/numeric.js";
import { simulateOfflineProgress, simulateOfflineProgressAsync } from "../../js/offline-progress.js";
import { exportSaveCode, importSaveCode } from "../../js/save-system.js";
import { createInitialState, normalizeState } from "../../js/state.js";

const config = JSON.parse(await readFile(new URL("../../config/game-config.json", import.meta.url), "utf8"));

test("offline accuracy defaults to Balanced and survives save codes and resets", () => {
  assert.equal(normalizeState({}, config).settings.offlineAccuracy, "balanced");
  assert.equal(normalizeState({ settings: { offlineAccuracy: "constructor" } }, config).settings.offlineAccuracy, "balanced");

  const game = new GameEngine({ config, persistSaves: false });
  assert.equal(game.setOfflineAccuracy("maximum"), true);
  assert.equal(game.setOfflineAccuracy("invalid"), false);
  game.state.discovery.machineLearningRevealed = true;
  game.state.algorithms.AImp.owned = 281;
  assert.equal(game.runMachineLearning(), true);
  assert.equal(game.state.settings.offlineAccuracy, "maximum");
  game.state.computerLevel = 6;
  assert.equal(game.performFacilityOptimization(), true);
  assert.equal(game.state.settings.offlineAccuracy, "maximum");
  game.state.energy = big("1e20");
  assert.equal(game.confirmParticleSynthesis(null).ok, true);
  assert.equal(game.state.settings.offlineAccuracy, "maximum");
  assert.equal(game.startChallenge("ec01").ok, true);
  assert.equal(game.state.settings.offlineAccuracy, "maximum");
  const imported = importSaveCode(exportSaveCode(game.state), config);
  assert.equal(imported.ok, true);
  assert.equal(imported.state.settings.offlineAccuracy, "maximum");
  game.resetCurrentRun();
  assert.equal(game.state.settings.offlineAccuracy, "maximum");
  game.resetAllProgress();
  assert.equal(game.state.settings.offlineAccuracy, "maximum");
});

test("the elapsed-time schedule changes within the simulation and consumes the final partial step", () => {
  const calls = [];
  const tick = GameEngine.prototype.tick;
  GameEngine.prototype.tick = function (step) {
    if (calls.at(-1)?.step === step) calls.at(-1).count += 1;
    else calls.push({ step, count: 1 });
  };

  try {
    const totalMs = 86406050;
    for (const [accuracy, expected] of [
      ["performance", [{ step: 1, count: 86400 }, { step: 5, count: 1 }, { step: 1.05, count: 1 }]],
      ["balanced", [{ step: 0.25, count: 345600 }, { step: 1, count: 6 }, { step: 0.05, count: 1 }]],
      ["high", [{ step: 0.25, count: 345624 }, { step: 0.05, count: 1 }]],
      ["maximum", [{ step: 0.1, count: 864060 }, { step: 0.05, count: 1 }]],
    ]) {
      calls.length = 0;
      const state = createInitialState(config);
      state.lastSavedAt = 1000;
      state.devices.chips.owned = 1;
      state.settings.offlineAccuracy = accuracy;
      const summary = simulateOfflineProgress(state, {
        ...config, offlineProgress: { ...config.offlineProgress, maxSteps: 1, stepSeconds: 100 },
      }, { now: 1000 + totalMs });
      assert.deepEqual(calls, expected, accuracy);
      assert.equal(summary.simulatedSeconds, totalMs / 1000, accuracy);
    }
  } finally {
    GameEngine.prototype.tick = tick;
  }
});

test("seven days of steady-state production are credited at full efficiency in every mode", () => {
  const outcomes = [];
  for (const accuracy of ["performance", "balanced", "high", "maximum"]) {
    const state = createInitialState(config);
    state.algorithms.AImp.owned = 10;
    state.settings.offlineAccuracy = accuracy;
    state.lastSavedAt = 1000;
    const summary = simulateOfflineProgress(state, config, { now: 1000 + 8 * 86400000 });
    assert.equal(summary.simulatedSeconds, 604800);
    assert.equal(state.stats.gameTime, 604800);
    assert.equal(summary.capped, true);
    outcomes.push(summary.netEnergy.toNumber());
  }
  assert.ok(outcomes[0] > 0);
  assert.ok(outcomes.every((value) => value === outcomes[0]));
});

test("offline batches yield without saving partial progress, and retain exact EC09 and Overclock timing", async () => {
  const game = new GameEngine({ config, persistSaves: false });
  const state = game.state;
  state.science.activePerks = ["root", "a1", "a4", "a7", "a10", "a14"];
  state.scienceAutomation.masterEnabled = true;
  state.devices.microprocessor.owned = 1;
  state.devices.overclocker.owned = 1;
  state.devices.transistorsPurchased = 6;
  state.devices.transistorAllocations.AImp = 6;
  assert.equal(game.activateOverclocker("AImp"), true);
  const overclockSeconds = state.devices.overclocker.remainingDuration;
  state.challenges.active = createChallengeAttempt("ec09", 0, 0);
  state.challenges.active.elapsedSeconds = 3599.95;
  state.settings.offlineAccuracy = "maximum";
  state.lastSavedAt = 1000;
  let eventLoopYielded = false;
  let lastFraction = 0;
  setTimeout(() => { eventLoopYielded = true; }, 0);

  const summary = await simulateOfflineProgressAsync(state, config, {
    now: 121000,
    onProgress(fraction) {
      assert.ok(fraction > lastFraction && fraction <= 1);
      assert.equal(state.stats.gameTime, 0);
      assert.equal(state.lastSavedAt, 1000);
      lastFraction = fraction;
    },
  });

  assert.ok(eventLoopYielded && lastFraction > 0);
  assert.equal(summary.simulatedSeconds, 120);
  assert.ok(Math.abs(state.stats.gameTime - 120) < 1e-8);
  assert.equal(state.challenges.active, null);
  assert.equal(state.challenges.pendingModals[0].time, 3600);
  assert.equal(state.stats.automation.cyclesExecuted, 12000);
  assert.ok(Math.abs(state.stats.overclocker.totalActiveSeconds - overclockSeconds) < 1e-8);
  assert.equal(state.stats.overclocker.totalTransistorsConsumed, 6);
});
