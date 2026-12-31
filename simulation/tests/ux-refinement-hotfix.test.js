import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameEngine } from "../../js/engine.js";
import { big } from "../../js/numeric.js";
import { getNarrative } from "../../js/narratives.js";
import { setLanguage, t } from "../../js/i18n.js";
import { exportSaveCode, importSaveCode } from "../../js/save-system.js";
import { createInitialState, normalizeState } from "../../js/state.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const config = JSON.parse(await readFile(path.join(root, "config/game-config.json"), "utf8"));

test("§UXR.1: Milestones card expanded preference defaults to true and persists across reload, ML, SO, Synthesis, and resetCurrentRun", () => {
  const engine = new GameEngine({ config, persistSaves: false });
  engine.save = () => ({ ok: true });

  assert.equal(engine.state.ui.milestonesExpanded, true);
  assert.equal(engine.toggleMilestonesExpanded(), false);
  assert.equal(engine.state.ui.milestonesExpanded, false);

  // Save code roundtrip
  const restored = importSaveCode(exportSaveCode(engine.state), config).state;
  assert.equal(restored.ui.milestonesExpanded, false);

  // ML preserves collapsed choice
  engine.state.discovery.machineLearningRevealed = true;
  engine.state.algorithms.AImp.owned = 281;
  assert.equal(engine.runMachineLearning(), true);
  assert.equal(engine.state.ui.milestonesExpanded, false);

  // SO preserves collapsed choice
  engine.state.computerLevel = 6;
  assert.equal(engine.performFacilityOptimization(), true);
  assert.equal(engine.state.ui.milestonesExpanded, false);

  // Synthesis preserves collapsed choice
  engine.state.energy = big("1e11");
  assert.equal(engine.confirmParticleSynthesis(null).ok, true);
  assert.equal(engine.state.ui.milestonesExpanded, false);

  // Challenge entry preserves collapsed choice
  assert.equal(engine.startChallenge("ec01").ok, true);
  assert.equal(engine.state.ui.milestonesExpanded, false);

  // resetCurrentRun preserves collapsed choice
  engine.resetCurrentRun();
  assert.equal(engine.state.ui.milestonesExpanded, false);

  // Legacy saves without the property default to expanded (true)
  const legacy = normalizeState({ saveVersion: 7, ui: { activeTab: "energy" } }, config);
  assert.equal(legacy.ui.milestonesExpanded, true);
});

test("§UXR.2: Silent ARec discovery unlocks Story entry without modal and preserves ML online trigger", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  assert.ok(!uiSrc.includes('showNarrativeModal("arec-discovery")'), "arec-discovery must never open automatically");
  assert.ok(uiSrc.includes('showNarrativeModal("ml-online")'), "ml-online narrative must remain active");
  assert.ok(uiSrc.includes('showNarrativeModal("aupg-discovery")'), "aupg-discovery narrative must remain active");
  assert.ok(getNarrative("arec-discovery"), "arec-discovery authored content must remain available in Story");

  // Silent discovery records variant and Story history entry
  const engine = new GameEngine({ config, persistSaves: false });
  engine.save = () => ({ ok: true });
  engine.state.algorithms.AUpg.owned = 12;
  engine.tick(0.05);
  assert.equal(engine.state.unlocks.ARec, true);
  assert.equal(engine.state.narrative.aRecDiscoveryCompleted, true);
  assert.equal(engine.state.narrative.aRecVariant, "default");
  assert.ok(engine.state.narrative.storyHistory.includes("arec-discovery"));

  // Variant when 5e-12 J already reached before ARec discovery
  const eRich = new GameEngine({ config, persistSaves: false });
  eRich.save = () => ({ ok: true });
  eRich.state.energy = big("5e-12");
  eRich.state.stats.highestStoredEnergy = big("5e-12");
  eRich.state.algorithms.AUpg.owned = 12;
  eRich.tick(0.05);
  assert.equal(eRich.state.narrative.aRecVariant, "energy-already-reached");
  assert.equal(eRich.state.narrative.aRecDiscoveryCompleted, true);
  assert.ok(eRich.state.narrative.storyHistory.includes("arec-discovery"));
});

test("§UXR.3: Study cards remove obsolete descriptions, show dynamic Cost/Custo labels, and preserve balance constants", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  assert.ok(!uiSrc.includes('data-i18n="study.aimp.desc"'), "AImp description must be removed");
  assert.ok(!uiSrc.includes('data-field="aupg-desc"'), "AUpg description must be removed");
  assert.ok(!uiSrc.includes('data-field="arec-desc"'), "ARec description must be removed");
  assert.ok(!uiSrc.includes('data-field="ared-desc"'), "ARed description must be removed");
  assert.ok(uiSrc.includes('data-field="aupg-cost"'));
  assert.ok(uiSrc.includes('data-field="arec-cost"'));
  assert.ok(uiSrc.includes('data-field="ared-cost"'));
  assert.ok(uiSrc.includes('data-field="bp-study-desc"'), "Backpropagation description must remain untouched");

  // PT-BR dynamic Cost labels and guidance keys
  setLanguage("pt-BR");
  try {
    assert.equal(t("milestone.label", null, "Next Milestones"), "Próximos Marcos");
    assert.equal(t("study.cost.aupg", { cost: "12" }, "Cost: {cost} A.Improvements"), "Custo: 12 A.Improvements");
    assert.equal(t("study.cost.arec", { cost: "10" }, "Cost: {cost} A.Upgrades"), "Custo: 10 A.Upgrades");
    assert.equal(t("study.cost.ared", { cost: "8" }, "Cost: {cost} A.Recalculations"), "Custo: 8 A.Recalculations");
    assert.equal(t("voice.accumulateAupg", { count: 12 }, "Accumulate {count} Algorithm Upgrades."), "Acumule 12 Algorithm Upgrades.");
  } finally {
    setLanguage("en");
  }

  // Balance preservation
  assert.equal(config.studyImprove.speedCoefficient, 1.0);
  assert.deepEqual(config.studyImprove.initialMilestones, [21, 36, 99]);
  assert.equal(config.studyImprove.milestoneGrowthFactor, 1.8);
  assert.equal(config.dataXP.machineLearning.baseRequirement, 281);
  assert.equal(config.dataXP.machineLearning.earlyPressureCoeff, 0.55);
  assert.equal(createInitialState(config).ui.milestonesExpanded, true);
});
