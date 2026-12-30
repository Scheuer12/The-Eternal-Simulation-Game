import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GameEngine } from "../../js/engine.js";
import { calculateEffectiveStudySpeed, calculatePlayedTimeStudyMultiplier } from "../../js/formulas.js";
import { getHotkey, getHotkeyAction } from "../../js/hotkeys.js";
import { big } from "../../js/numeric.js";
import { exportSaveCode, importSaveCode } from "../../js/save-system.js";
import { computeBuildCost } from "../../js/science-tree.js";
import { isMachineLearningRevealed, normalizeState } from "../../js/state.js";

const config = JSON.parse(await readFile(new URL("../../config/game-config.json", import.meta.url), "utf8"));

test("Study discoveries and completions survive conversion and serialization before first ML", () => {
  const engine = new GameEngine({ config, persistSaves: false });
  const state = engine.state;
  assert.equal(engine.startManualStudy("AImp", 24), true);
  engine.tick(12);
  assert.equal(engine.startManualStudy("AUpg", 2), true);
  engine.tick(1);

  assert.equal(state.algorithms.AImp.owned, 0);
  assert.equal(state.studyImproves.AImp.completions, 24);
  assert.equal(state.unlocks.AUpg, true);
  assert.equal(isMachineLearningRevealed(state), false);

  const restored = importSaveCode(exportSaveCode(state), config).state;
  assert.equal(restored.unlocks.AUpg, true);
  assert.equal(restored.studyImproves.AImp.completions, 24);
  assert.equal(restored.discovery.firstImprovementCompleted, true);
  assert.equal(engine.claimStudyImprove("AImp"), true);

  const legacy = normalizeState({
    computerLevel: 1,
    stats: { highestComputerLevel: 4, totalMachineLearnings: 3 },
    unlocks: { AUpg: true, ARec: true },
  }, config);
  assert.equal(isMachineLearningRevealed(legacy), true);
  assert.equal(legacy.narrative.firstMlCompleted, true);
  assert.equal(legacy.unlocks.ARec, true);
});

test("the first SP must be spent and the study multiplier uses total game hours", () => {
  const engine = new GameEngine({ config, persistSaves: false });
  engine.state.stats.gameTime = 7200;
  engine.state.energy = big("1e11");

  const initialSynthesis = engine.confirmParticleSynthesis(null);
  assert.equal(initialSynthesis.ok, true);
  assert.equal(initialSynthesis.spGain, 1);
  assert.deepEqual(engine.state.science.activePerks, []);
  assert.equal(calculatePlayedTimeStudyMultiplier(engine.state), 1);
  assert.equal(engine.allocateSciencePerk("root").ok, false);
  assert.equal(engine.allocateSciencePerk("played-time").freeSp, 0);

  const expected = 1 + 8 * Math.log(3);
  assert.equal(calculatePlayedTimeStudyMultiplier(engine.state), expected);
  for (const id of ["AImp", "AUpg", "ARec", "ARed"]) {
    assert.equal(calculateEffectiveStudySpeed(id, engine.state, config), expected);
  }
  engine.state.algorithms.AImp.owned = 281;
  assert.equal(engine.runMachineLearning(), true);
  engine.state.computerLevel = 6;
  assert.equal(engine.performFacilityOptimization(), true);
  assert.equal(calculatePlayedTimeStudyMultiplier(engine.state), expected);
});

test("a previously purchased Microprocessor perk retains its price and build without a free new perk", () => {
  const legacy = {
    energy: "1e12",
    science: { unlocked: true, totalSp: 2, activePerks: ["root", "s1"], synthesisCount: 1, automationV7Migrated: true },
    stats: { gameTime: 3600 },
  };
  const e = new GameEngine({ state: legacy, config, persistSaves: false });
  const before = e.state.science.totalSp;
  assert.equal(computeBuildCost(e.state.science.activePerks), before);
  assert.equal(calculatePlayedTimeStudyMultiplier(e.state), 1);
  const synthesis = e.confirmParticleSynthesis(null);
  assert.equal(synthesis.ok, true, synthesis.reason);
  assert.deepEqual(synthesis.activePerks, ["root", "s1"]);
  assert.equal(e.state.science.totalSp, before + synthesis.spGain);
  assert.equal(calculatePlayedTimeStudyMultiplier(e.state), 1);
});

test("keyboard layouts keep action order, reject conflicts and preserve custom bindings", () => {
  const e = new GameEngine({ config, persistSaves: false });
  assert.equal(getHotkey(e.state, "A"), "A");
  assert.equal(e.setHotkeyLayout("sequential"), true);
  assert.deepEqual(["A", "U", "R", "G", "T", "M"].map((action) => getHotkey(e.state, action)), ["Q", "W", "E", "R", "A", "S"]);
  assert.equal(getHotkeyAction(e.state, "s"), "M");
  assert.equal(e.remapHotkey("A", "U"), false);
  assert.equal(e.remapHotkey("A", "Z"), true);
  assert.equal(e.setHotkeyLayout("classic"), true);
  assert.equal(e.setHotkeyLayout("custom"), true);
  e.resetCurrentRun();
  const saved = importSaveCode(exportSaveCode(e.state), config).state;
  assert.equal(getHotkey(saved, "A"), "Z");
  assert.equal(getHotkeyAction(saved, "z"), "A");
  assert.equal(getHotkeyAction(saved, "a"), undefined);
});
