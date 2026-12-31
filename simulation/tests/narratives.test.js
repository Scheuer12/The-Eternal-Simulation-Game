import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { GameEngine } from "../../js/engine.js";
import { big } from "../../js/numeric.js";
import { getDiscoveredNarratives, recordStoryDiscovery } from "../../js/narratives.js";
import { exportSaveCode, importSaveCode } from "../../js/save-system.js";
import { normalizeState } from "../../js/state.js";

const config = JSON.parse(await readFile(new URL("../../config/game-config.json", import.meta.url), "utf-8"));

test("Backpropagation is recorded at its configured gate and survives progression resets and save codes", () => {
  const customConfig = structuredClone(config);
  customConfig.devices.backpropagator.revealARedThreshold = 7;
  const engine = new GameEngine({ config: customConfig, enableAutosave: false });
  // Exercise persistence through the transactions without replacing other tests' saves.
  engine.save = () => ({ ok: true });

  engine.state.facilityOptimizations = 2;
  engine.state.algorithms.ARed.owned = 6;
  engine.tick(0.05);
  assert.deepEqual(engine.state.narrative.storyHistory, []);

  engine.state.algorithms.ARed.owned = 7;
  engine.tick(0.05);
  assert.equal(engine.state.unlocks.backpropagator, true);
  assert.equal(engine.state.narrative.backpropagationPending, true);
  assert.deepEqual(engine.state.narrative.storyHistory, ["backpropagation"]);

  engine.state.narrative.backpropagationPending = false;
  engine.state.algorithms.AImp.owned = 100;
  assert.equal(engine.runMachineLearning(), true);
  engine.state.computerLevel = 99;
  assert.equal(engine.performFacilityOptimization(), true);
  assert.equal(engine.state.unlocks.backpropagator, false);
  engine.state.algorithms.ARed.owned = 7;
  engine.tick(0.05);
  assert.equal(engine.state.unlocks.backpropagator, true);
  assert.equal(engine.state.narrative.backpropagationPending, false);

  engine.state.energy = big("1e20");
  assert.equal(engine.confirmParticleSynthesis(null).ok, true);
  assert.equal(engine.startChallenge("ec01").ok, true);

  const imported = importSaveCode(exportSaveCode(engine.state), customConfig, true);
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.state.narrative.storyHistory, ["backpropagation"]);
  assert.equal(imported.state.narrative.backpropagationPending, false);
});

test("Story history backfills legacy discoveries and filters out undiscovered or non-story entries", () => {
  const legacy = normalizeState({
    stats: { highestComputerLevel: 3 },
    mechanicsDiscovered: ["backpropagator"],
    narrative: { introCompleted: true, iAmSpeedNotified: true },
  }, config);
  assert.deepEqual(legacy.narrative.storyHistory, [
    "intro",
    "first-aimp",
    "aupg-discovery",
    "arec-discovery",
    "ml-online",
    "first-ml",
    "ml3-reveal",
    "backpropagation",
  ]);
  assert.equal(legacy.narrative.backpropagationPending, false);
  assert.equal(legacy.narrative.backpropagationHighlightPending, false);

  const modern = normalizeState({
    narrative: { storyHistory: ["backpropagation", "intro", "i-am-speed", "backpropagation", "invalid"] },
  }, config);
  assert.deepEqual(modern.narrative.storyHistory, ["backpropagation", "intro"]);
  assert.deepEqual(getDiscoveredNarratives(modern).map((entry) => entry.id), ["intro", "backpropagation"]);
  assert.equal(recordStoryDiscovery(modern, "i-am-speed"), false);
  assert.equal(recordStoryDiscovery(modern, "intro"), false);
});
