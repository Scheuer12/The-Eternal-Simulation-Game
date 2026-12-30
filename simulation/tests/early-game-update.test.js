import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { createInitialState, normalizeState, isDevicesUnlocked, isEnergyObjectiveRevealed } from "../../js/state.js";
import { GameEngine } from "../../js/engine.js";
import { big } from "../../js/numeric.js";
import { getElement, evaluateElement } from "../../js/component-registry.js";
import {
  calculateRequiredDataForNextComputerLevel,
  calculateAutoCalculatorFixedCost,
  calculateFacilityOptimizationRequirement,
} from "../../js/formulas.js";
import { getTooltipContent } from "../../js/ui-tooltip-content.js";
import {
  getDiscoveredMechanicsArticles,
  reconstructDiscoveredMechanics,
  renderMechanicsArticleHtml,
  syncDiscoveredMechanics,
} from "../../js/mechanics-info.js";
import { createTelemetryClient } from "../../js/telemetry.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const config = JSON.parse(await readFile(path.join(root, "config/game-config.json"), "utf8"));

test("§EGU.1: ML baseRequirement=281, scaleMultiplier=2304 matches exact ML1..ML6 requirements", () => {
  assert.equal(config.dataXP.machineLearning.baseRequirement, 281);
  assert.equal(config.dataXP.machineLearning.earlyPressureCoeff, 0.55);
  assert.equal(config.dataXP.machineLearning.scaleMultiplier, 2304);
  assert.equal(calculateRequiredDataForNextComputerLevel(1, config), 281);
  assert.equal(calculateRequiredDataForNextComputerLevel(2, config), 2585);
  assert.equal(calculateRequiredDataForNextComputerLevel(3, config), 7585);
  assert.equal(calculateRequiredDataForNextComputerLevel(4, config), 14622);
  assert.equal(calculateRequiredDataForNextComputerLevel(5, config), 23430);
  assert.equal(calculateRequiredDataForNextComputerLevel(6, config), 33841);
  assert.equal(calculateFacilityOptimizationRequirement(0, config), 6);
});

test("§EGU.2: AUpg and ARec unlock by Study inventory before ML; Devices unlock at ML2 and discoveries survive SO", () => {
  const engine = new GameEngine({ config, developmentMode: false });

  // Fresh ML1 state: AUpg, ARec, ARed, and Devices all locked
  assert.equal(isDevicesUnlocked(engine.state), false);
  assert.equal(engine.state.unlocks.AUpg, false);
  assert.equal(engine.state.unlocks.ARec, false);
  assert.equal(engine.state.unlocks.ARed, false);

  // Study both conversions before any Machine Learning, without Dev Mode.
  for (let n = 0; n < 12; n += 1) {
    assert.equal(engine.startManualStudy("AImp", 12), true);
    engine.tick(6);
    assert.equal(engine.state.unlocks.AUpg, true);
    assert.equal(engine.startManualStudy("AUpg"), true);
    engine.tick(0.5);
  }
  assert.equal(engine.state.unlocks.ARec, true);
  assert.equal(isDevicesUnlocked(engine.state), false);
  assert.equal(engine.purchaseElement("autoCalculator_AImp"), false);
  assert.equal(evaluateElement(getElement("autoCalculator_ARec"), engine.state, config).strictUnlocked, false);

  // A first ARec at low stored Energy does not reveal ML.
  engine.state.energy = big(0);
  engine.state.stats.highestStoredEnergy = big(0);
  assert.equal(engine.startManualStudy("ARec"), true);
  engine.tick(0.5);
  assert.equal(engine.state.algorithms.ARec.produced, 1);
  assert.equal(engine.state.discovery.machineLearningRevealed, false);
  assert.equal(engine.runMachineLearning(), false);

  // Keep playing until both gates and the Data requirement are met.
  assert.equal(engine.startManualStudy("AImp", 200), true);
  engine.tick(100);
  assert.equal(engine.state.discovery.machineLearningRevealed, true);
  assert.equal(engine.runMachineLearning(), true);
  assert.equal(engine.state.computerLevel, 2);
  assert.equal(isDevicesUnlocked(engine.state), true);
  assert.equal(engine.state.unlocks.AUpg, true);
  assert.equal(engine.state.unlocks.ARec, true);
  assert.equal(engine.state.unlocks.ARed, false);
  const e2 = engine;

  // All 3 AutoCalculators available for purchase at ML2 (no ML3 gate on ARec)
  e2.state.energy = big("1e-7");
  assert.equal(evaluateElement(getElement("autoCalculator_AImp"), e2.state, config).naturallyEligible, true);
  assert.equal(evaluateElement(getElement("autoCalculator_AUpg"), e2.state, config).naturallyEligible, true);
  assert.equal(evaluateElement(getElement("autoCalculator_ARec"), e2.state, config).naturallyEligible, true);
  assert.equal(e2.purchaseElement("autoCalculator_ARec", 1), true);
  assert.equal(e2.state.devices.chips.allocations.ARec, 1);

  // studyAffordedThisSo resets on SO1 while AUpg/ARec/Devices persist
  e2.state.studyAffordedThisSo = { AUpg: true, ARec: true, ARed: false };
  e2.state.computerLevel = 6;
  assert.equal(e2.performFacilityOptimization(), true);
  assert.equal(e2.state.facilityOptimizations, 1);
  assert.equal(e2.state.unlocks.AUpg, true);
  assert.equal(e2.state.unlocks.ARec, true);
  assert.equal(isDevicesUnlocked(e2.state), true);
  assert.equal(e2.state.unlocks.ram, true);
  assert.equal(e2.state.unlocks.ARed, false);
  assert.deepEqual(e2.state.studyAffordedThisSo, { AUpg: false, ARec: false, ARed: false });
});

test("§EGU.3: AutoCalculator prices match spec (AImp 30pJ, AUpg 120pJ, ARec 1.92nJ, ARed 1.92nJ)", () => {
  const st = createInitialState(config);
  assert.equal(calculateAutoCalculatorFixedCost("AImp", config, st).toNumber(), 3e-11);
  assert.equal(calculateAutoCalculatorFixedCost("AUpg", config, st).toNumber(), 1.2e-10);
  assert.equal(calculateAutoCalculatorFixedCost("ARec", config, st).toNumber(), 1.92e-9);
  assert.equal(calculateAutoCalculatorFixedCost("ARed", config, st).toNumber(), 1.92e-9);
});

test("§EGU.4: Beta-tester save migration preserves hardware access & suppresses floods/retroactive transmission", () => {
  // Case A: ML1 beta tester who already bought CRC Gadget
  const legacyMl1 = normalizeState({
    saveVersion: 7,
    computerLevel: 1,
    energy: "1e-9",
    devices: { crcGadget: { owned: 1 } },
    stats: { gameTime: 120, totalPurchases: 1 },
  }, config);
  assert.equal(isDevicesUnlocked(legacyMl1), true, "Existing hardware owner at ML1 must keep Devices access");
  assert.equal(legacyMl1.discovery.hotkeyHintShown, true, "Returning player should not get beginner hotkey hint");
  assert.equal(legacyMl1.discovery.devicesUnlocked, true, "Returning player should not get discovery flood");

  // Case B: Advanced ML4 / SO1 player
  const legacyAdv = normalizeState({
    saveVersion: 7,
    computerLevel: 4,
    facilityOptimizations: 1,
    energy: "1e-3",
    stats: { gameTime: 1800, highestComputerLevel: 6, totalPurchases: 15 },
  }, config);
  assert.equal(legacyAdv.unlocks.ARec, true);
  assert.equal(legacyAdv.unlocks.ram, true);
  assert.equal(legacyAdv.narrative.ml2AutomationCompleted, true, "Advanced player must NOT see retroactive ML2 transmission");
  assert.equal(legacyAdv.discovery.soVisible, true);
  assert.equal(legacyAdv.telemetryMilestones.ml2_reached, true);
  assert.equal(legacyAdv.telemetryMilestones.ml3_reached, true);

  // Case C: ML2 player with < 40% Data can still receive the new transmission
  const legacyMl2 = normalizeState({
    saveVersion: 7,
    computerLevel: 2,
    energy: "1e-10",
    devices: { chips: { owned: 1, allocations: { AImp: 1, AUpg: 0, ARec: 0, ARed: 0 } } },
    stats: { gameTime: 30, highestComputerLevel: 2, totalPurchases: 1 },
  }, config);
  assert.equal(legacyMl2.narrative.ml2AutomationCompleted, false);

  // Case D: An existing AUpg unlock stays available before ML.
  const staleMl1Aupg = normalizeState({
    saveVersion: 7,
    computerLevel: 1,
    algorithms: { AImp: { owned: 12, produced: 12 }, AUpg: { owned: 0, produced: 0 } },
    unlocks: { AUpg: true, ARec: false, devices: false },
  }, config);
  assert.equal(staleMl1Aupg.unlocks.AUpg, true);
  assert.equal(staleMl1Aupg.studyAffordedThisSo.AUpg, false, "The current run can observe affordability separately");

  // Case E: ML1 save that already produced/owned an AUpg keeps access
  const legacyMl1WithAupg = normalizeState({
    saveVersion: 7,
    computerLevel: 1,
    algorithms: { AImp: { owned: 0, produced: 12 }, AUpg: { owned: 1, produced: 1 } },
    unlocks: { AUpg: true },
  }, config);
  assert.equal(legacyMl1WithAupg.unlocks.AUpg, true, "ML1 save with actual AUpg ownership must preserve access");
});

test("§EGU.5: EC05 counts ARec produced only from SO1 onward; higher-order resets adapt ARec to ML2", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.science.unlocked = true;
  engine.state.science.totalSp = 10;
  engine.state.challenges.discovered = true;
  engine.state.challenges.completed.ec02 = { completedAtGameTime: 100, completionTime: 100, completedAt: Date.now() };
  engine.state.challenges.completed.ec04 = { completedAtGameTime: 200, completionTime: 200, completedAt: Date.now() };

  const start = engine.startChallenge("ec05");
  assert.equal(start.ok, true);
  assert.equal(engine.state.unlocks.ARec, false, "ARec resets on Challenge start until ML2");
  // EC02 grants persistent AImp AutoCalc immediately; EC04 waits until ML2
  assert.equal(engine.state.devices.chips.allocations.AImp, 1);
  assert.equal(engine.state.devices.chips.allocations.ARec, 0);

  // Reach ML2 (SO0) -> ARec & EC04 persistent ARec AutoCalc unlock
  engine.state.algorithms.AImp.owned = 281;
  assert.equal(engine.runMachineLearning(), true);
  assert.equal(engine.state.unlocks.ARec, true);
  assert.equal(engine.state.devices.chips.allocations.ARec, 1);

  // Produce 250 ARec BEFORE SO1 -> EC05 must NOT count or fail!
  engine._recordARecProducedForChallenge(250);
  assert.equal(engine.state.challenges.active.aRecProducedSinceSo1, 0);
  assert.equal(engine.state.challenges.active.id, "ec05");

  // Reach SO1 -> ARec production now counts
  engine.state.computerLevel = 6;
  assert.equal(engine.performFacilityOptimization(), true);
  engine._recordARecProducedForChallenge(50);
  assert.equal(engine.state.challenges.active.aRecProducedSinceSo1, 50);
});

test("§EGU.6: Study tooltips reflect effective conversion costs and Data per algorithm", () => {
  const fresh = createInitialState(config);
  const energyTip = getTooltipContent("energy-summary", { state: fresh, config });
  assert.ok(energyTip.body.includes("first layer of The Eternal Simulation"));
  assert.ok(energyTip.body.includes("View full mechanics"));

  const dataTip = getTooltipContent("data-xp", { state: fresh, config });
  assert.ok(dataTip.body.includes("computational knowledge"));
  assert.ok(dataTip.body.includes("Algorithm Improvement"));
  assert.ok(!dataTip.body.includes("Algorithm Redesign"), "Fresh Data table must not expose undiscovered ARed");

  const arecTip = getTooltipContent("arec", { state: fresh, config });
  assert.ok(arecTip.body.includes("Unlocks the first time you hold 12 Algorithm Upgrades"));
  assert.ok(!arecTip.body.includes("Setup Optimization 1"), "ARec tooltip must not reference SO1");

  const foTip = getTooltipContent("fo", { state: fresh, config });
  assert.ok(foTip.body.includes("RAM"));
  assert.ok(!foTip.body.includes("SO1 &rarr; A.Rec"));

  const sci = createInitialState(config);
  sci.science.activePerks = ["root", "s1", "s2", "s3", "s10", "q3"];
  sci.science.quarks = big("1e20");
  const aupgTip = getTooltipContent("aupg", { state: sci, config });
  assert.ok(aupgTip.body.includes("<div>Requires 8 Algorithm Improvements (previous study);</div>"));
  assert.ok(aupgTip.body.includes("<div>Provides energy based on facility level (machine learnings);</div>"));
  assert.ok(aupgTip.body.includes("<div>Each Algorithm Upgrade provides 13.50 Data (XP).</div>"));
  assert.ok(aupgTip.body.includes('data-article="aupg"'));
  assert.ok(!aupgTip.body.includes("Data gain"));

  const crcTip = getTooltipContent("crc", { state: sci, config });
  assert.ok(crcTip.body.includes("<div>Produces energy based on algorithms studied.</div>"));
  assert.ok(!crcTip.body.includes("Production Multiplier"));
});

test("§EGU.7: Mechanics Info encyclopedia hides undiscovered systems & persists history across resets", () => {
  const fresh = createInitialState(config);
  const earlyIds = new Set(getDiscoveredMechanicsArticles(fresh, config).map((a) => a.id));
  assert.ok(earlyIds.has("energy"));
  assert.ok(earlyIds.has("aimp"));
  assert.ok(!earlyIds.has("data-xp"));
  assert.ok(!earlyIds.has("machine-learning"));
  assert.ok(!earlyIds.has("arec"), "ARec must not appear before discovery");
  assert.ok(!earlyIds.has("ared"), "ARed must not appear before SO2");
  assert.ok(!earlyIds.has("ram"), "RAM must not appear before SO1");
  assert.ok(!earlyIds.has("science-tree"), "Science Tree must not appear before PS");
  assert.ok(!earlyIds.has("challenges"), "Challenges must not appear before Science");

  // Render every early discovered article without error
  for (const id of earlyIds) {
    const html = renderMechanicsArticleHtml(id, fresh, config);
    assert.ok(html.length > 50, `Article '${id}' rendered empty`);
  }

  // Simulate discovery then reset -> history stays persisted
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.computerLevel = 6;
  engine.state.unlocks.ARec = true;
  engine.state.unlocks.ram = true;
  engine.state.facilityOptimizations = 1;
  syncDiscoveredMechanics(engine.state, config);
  assert.ok(engine.state.mechanicsDiscovered.includes("arec"));
  assert.ok(engine.state.mechanicsDiscovered.includes("ram"));
  assert.ok(engine.state.mechanicsDiscovered.includes("setup-optimization"));

  engine.resetCurrentRun();
  assert.ok(engine.state.mechanicsDiscovered.includes("arec"), "Encyclopedia history must persist across resets");
  assert.ok(reconstructDiscoveredMechanics(engine.state, config).includes("ram"));
});

test("§EGU.8: Telemetry records new first-occurrence milestones with dedup & consent", async () => {
  const mem = new Map();
  const storage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  const sent = [];
  const fetchImpl = async (url, opts) => {
    if (String(url).includes("/tes_events")) {
      sent.push(...JSON.parse(opts.body));
    }
    return { ok: true, status: 201, json: async () => ({}) };
  };
  const engine = new GameEngine({ config, developmentMode: false });
  const tel = createTelemetryClient(engine, config, { storage, fetchImpl });

  // Before consent: zero queued
  assert.equal(tel.recordMilestone("first_manual_study", { target: "AImp" }), false);
  assert.equal(tel.getQueueLength(), 0);

  tel.accept();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(tel.recordMilestone("first_manual_study", { target: "AImp" }), true);
  assert.equal(tel.recordMilestone("first_manual_study", { target: "AImp" }), false, "Must dedup duplicate milestone");
  assert.equal(tel.recordMilestone("hotkey_hint_shown", { target: "AImp" }), true);
  assert.equal(tel.recordMilestone("devices_unlocked", { trigger: "ml2" }), true);
  assert.equal(tel.recordMilestone("not_a_real_milestone", {}), false, "Allowlist must block unknown keys");
  await tel.flush();

  const milestones = sent.filter((e) => e.event_type === "milestone").map((e) => e.payload.milestone);
  assert.deepEqual(milestones, ["first_manual_study", "hotkey_hint_shown", "devices_unlocked"]);
});

test("§EGU.9: UI source hides undiscovered ARec and has no stale ML placeholder", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  const narrativeSrc = await readFile(path.join(root, "js/narratives.js"), "utf8");
  assert.ok(uiSrc.includes('id="study-unit-arec" style="display: none;"'), "Undiscovered ARec starts hidden");
  assert.ok(uiSrc.includes('class="tes-study-locked-slot" data-field="arec-locked-hint"'), "Requires Machine Learning must occupy the Study button slot");
  assert.ok(uiSrc.includes("Resets studies for making them stronger."), "ML card must show the requested description");
  assert.ok(uiSrc.includes("Unlocks after your first Machine Learning."), "Devices tab tooltip must match spec");
  assert.ok(narrativeSrc.includes("INCOMING TRANSMISSION"), "New ML2 narrative title must be present");
  assert.ok(narrativeSrc.includes("Interesting... You're already automating things."), "New ML2 narrative body must be present");
  assert.ok(uiSrc.includes('id="btn-mechanics-info"'), "Mechanics Info main menu button must exist");
  assert.ok(!uiSrc.includes(">0 / 693<"), "Stale rail 0 / 693 placeholder must be removed");
  assert.ok(!uiSrc.includes(">0 / 693 Data<"), "Stale ML card 0 / 693 Data placeholder must be removed");
  assert.ok(!uiSrc.includes(">480.00 pJ<"), "Stale ARec AutoCalculator 480.00 pJ placeholder must be removed");
});

test("§EGU.10: Restored vertical Energy layout, progressive disclosure, first-ML narrative, and telemetry tag", async () => {
  // Fresh state hides Energy progression bar until first ML and has firstMlCompleted=false
  const fresh = createInitialState(config);
  assert.equal(isEnergyObjectiveRevealed(fresh), false, "Fresh ML1 save must hide Energy objective bar");
  assert.equal(fresh.discovery.energyBarRevealed, false);
  assert.equal(fresh.narrative.firstMlCompleted, false);

  // Performing first ML reveals Energy bar permanently
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.discovery.machineLearningRevealed = true;
  engine.state.algorithms.AImp.owned = 281;
  assert.equal(engine.runMachineLearning(), true);
  assert.equal(isEnergyObjectiveRevealed(engine.state), true, "ML2 must reveal Energy objective bar");
  assert.equal(engine.state.narrative.firstMlCompleted, false, "First ML modal waits to be dismissed by player");

  // Legacy saves with ML history retain Energy bar visibility and skip retroactive modal
  const legacyAdv = normalizeState({
    saveVersion: 7,
    computerLevel: 1,
    stats: { highestComputerLevel: 2, totalMachineLearnings: 1 },
  }, config);
  assert.equal(isEnergyObjectiveRevealed(legacyAdv), true, "Save with ML history must keep Energy bar visible");
  assert.equal(legacyAdv.discovery.energyBarRevealed, true);
  assert.equal(legacyAdv.narrative.firstMlCompleted, true, "Existing players must NOT see retroactive SYSTEM UPDATE modal");

  // Layout structure & narrative copy verification
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  const narrativeSrc = await readFile(path.join(root, "js/narratives.js"), "utf8");
  assert.ok(!uiSrc.includes('class="tes-energy-top-row"'), "Original vertical hierarchy must NOT use top-row wrapper");
  assert.ok(uiSrc.includes('class="tes-prestige-row"'), "ML and SO must live side by side in bottom prestige row");
  assert.ok(uiSrc.includes("tes-energy-era-section--hidden"), "Energy bar must start hidden in template before first ML");
  assert.ok(narrativeSrc.includes("SYSTEM UPDATE"), "First ML narrative title must be SYSTEM UPDATE");
  assert.ok(narrativeSrc.includes("Total Stored Energy Required."), "Narrative must quote exact Energy bar label");
  assert.ok(uiSrc.includes("rail-ml-ready-btn"), "Desktop offscreen ML indicator must exist");
  assert.ok(uiSrc.includes("mobile-ml-ready-toast"), "Mobile offscreen ML indicator must exist");
  assert.equal(config.telemetry.gameVersion, "beta-v0-ui2", "Telemetry gameVersion must identify UI refinement");
});

test("§EGU.11: Energy+CRC top row, consolidated rates, and compact Study cards", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  assert.ok(uiSrc.includes('class="tes-energy-header-row"'), "Stored Energy and CRC must share first row");
  assert.ok(uiSrc.includes('data-field="crc-gross-label"'), "CRC must support Gross label when Gross != Net");
  assert.ok(uiSrc.includes("const ratesDiffer = !netRate.eq(prodRate);"), "Gross vs Net comparison must use numeric equality");
  assert.ok(!uiSrc.includes(">BASE STUDY<"), "Redundant BASE STUDY eyebrow must be removed");
  assert.ok(!uiSrc.includes(">UPGRADE STUDY<"), "Redundant UPGRADE STUDY eyebrow must be removed");
  assert.ok(!uiSrc.includes(">RECALCULATION STUDY<"), "Redundant RECALCULATION STUDY eyebrow must be removed");
  assert.ok(!uiSrc.includes(">REDESIGN STUDY<"), "Redundant REDESIGN STUDY eyebrow must be removed");
  assert.ok(!uiSrc.includes('data-field="aupg-cost-hint"'), "Separate Req line on AUpg must be removed");
  assert.ok(!uiSrc.includes('data-field="arec-cost-hint"'), "Separate Req line on ARec must be removed");
  assert.ok(!uiSrc.includes('data-field="ared-cost-hint"'), "Separate Req line on ARed must be removed");
  assert.ok(uiSrc.includes('class="tes-conv-num"'), "Dynamic conversion number must be emphasized in Study description");
});
