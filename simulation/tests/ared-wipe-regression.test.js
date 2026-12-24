import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createInitialState, normalizeState } from "../../js/state.js";
import { GameEngine } from "../../js/engine.js";
const config = JSON.parse(await readFile(new URL("../../config/game-config.json", import.meta.url)));

test("ARed previously produced is recognized after loading even if afford flag was false", () => {
  const state = createInitialState(config);
  state.facilityOptimizations = 2;
  state.unlocks.ARed = true;
  state.algorithms.ARed.owned = 50;
  state.algorithms.ARed.produced = 50;
  state.studyAffordedThisSo.ARed = false;
  assert.equal(normalizeState(state, config).studyAffordedThisSo.ARed, true);
});

test("completing an ARed study marks it reached immediately", () => {
  const engine = new GameEngine({config, enableAutosave: false});
  engine.state.facilityOptimizations = 2;
  engine.state.unlocks.ARed = true;
  engine.state.algorithms.ARec.owned = 12;
  assert.equal(engine._executeSingleStudyCompletion("ARed"), true);
  assert.equal(engine.state.studyAffordedThisSo.ARed, true);
});
