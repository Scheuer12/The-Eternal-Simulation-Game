import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createInitialState, normalizeState, serializeState } from "../../js/state.js";
import { GameEngine } from "../../js/engine.js";
import { ACHIEVEMENTS, collectStartupAchievementNotifications, evaluateAchievements } from "../../js/achievements.js";
import { simulateOfflineProgress } from "../../js/offline-progress.js";
import { big } from "../../js/numeric.js";
const config = JSON.parse(await readFile(new URL("../../config/game-config.json", import.meta.url)));

test("achievement registry, migration and serialization preserve unlocks and timestamps", () => {
  assert.equal(new Set(ACHIEVEMENTS.map(x => x.id)).size, 8);
  const state = createInitialState(config);
  state.stats.totalMachineLearnings = 1;
  state.stats.highestStoredEnergy = big("3e-6");
  state.discovery.firstTransistorBoardGranted = true;
  state.devices.capacitors = 1;
  state.telemetryMilestones.first_autocalc_purchase = true;
  state.facilityOptimizations = 1;
  assert.equal(evaluateAchievements(state, 1700000000000).length, 8);
  assert.equal(evaluateAchievements(state).length, 0);
  const restored = normalizeState(JSON.parse(serializeState(state)), config);
  assert.deepEqual(restored.achievements, state.achievements);
  const engine = new GameEngine({state: restored, config});
  engine.resetCurrentRun();
  assert.deepEqual(engine.state.achievements, state.achievements);
  engine.resetAllProgress();
  assert.deepEqual(engine.state.achievements, state.achievements);
});

test("returning players receive retroactive notifications once after offline simulation", () => {
  for (const elapsed of [0, 60000]) {
    const state = createInitialState(config);
    state.stats.totalMachineLearnings = 1;
    state.stats.highestStoredEnergy = big("3e-6");
    state.achievements.alpha_pioneer = "2026-01-01T00:00:00.000Z";
    const previouslyUnlocked = new Set(Object.keys(state.achievements));
    const now = 1700000000000;
    state.lastSavedAt = now - elapsed;
    simulateOfflineProgress(state, config, { now });
    const engine = new GameEngine({ state, config, enableAutosave: false });
    const notifications = collectStartupAchievementNotifications(
      previouslyUnlocked, engine.state.achievements, engine.achievementNotifications,
    );
    assert.ok(notifications.includes("smart_computers"));
    assert.ok(notifications.includes("powerhouse"));
    assert.ok(notifications.includes("flea_jump"));
    assert.ok(!notifications.includes("alpha_pioneer"));
    assert.equal(new Set(notifications).size, notifications.length);
    const reloaded = new GameEngine({ state: engine.state, config, enableAutosave: false });
    assert.deepEqual(collectStartupAchievementNotifications(
      new Set(Object.keys(engine.state.achievements)), reloaded.state.achievements, reloaded.achievementNotifications,
    ), []);
  }
});
