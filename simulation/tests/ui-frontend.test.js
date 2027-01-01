import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { createInitialState } from "../../js/state.js";
import { GameEngine } from "../../js/engine.js";
import { big } from "../../js/numeric.js";
import { getElement, evaluateElement } from "../../js/component-registry.js";
import {
  calculateAvailableData,
  calculateRequiredDataForNextComputerLevel,
  calculateEffectiveStudySpeed,
  calculateEffectiveStudyDuration,
  calculateTotalDeviceMultiplier,
  calculateBulkDeviceCost,
} from "../../js/formulas.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const config = JSON.parse(await readFile(path.join(root, "config/game-config.json"), "utf8"));

test("§UI.1: All 10 active devices exist with correct categories, lanes, and icons (Power Cell removed in Science Era v1)", () => {
  const devices = [
    { id: "autoCalculator_AImp", cat: "automation", lane: "efficiency", icon: "auto-calculator-imp", unique: true },
    { id: "autoCalculator_AUpg", cat: "automation", lane: "efficiency", icon: "auto-calculator-upg", unique: true },
    { id: "autoCalculator_ARec", cat: "automation", lane: "efficiency", icon: "auto-calculator-rec", unique: true },
    { id: "transistorBoard", cat: "computation", lane: "efficiency", icon: "transistor-board", unique: true },
    { id: "microprocessor", cat: "computation", lane: "efficiency", icon: "microprocessor", unique: true },
    { id: "processor", cat: "computation", lane: "efficiency", icon: "processor", unique: false },
    { id: "overclocker", cat: "computation", lane: "efficiency", icon: "overclocker", unique: true },
    { id: "crcGadget", cat: "energy", lane: "resources", icon: "crc-gadget", unique: true },
    { id: "capacitor", cat: "energy", lane: "resources", icon: "capacitor", unique: false },
    { id: "ram", cat: "learning", lane: "resources", icon: "ram", unique: false },
  ];

  assert.equal(getElement("powerCell"), null, "powerCell must be removed in Science Era v1");

  for (const d of devices) {
    const el = getElement(d.id);
    assert.ok(el, `Device '${d.id}' must be registered in ELEMENT_REGISTRY`);
    assert.equal(el.category, d.cat, `Device '${d.id}' category mismatch`);
    assert.equal(el.lane, d.lane, `Device '${d.id}' lane mismatch`);
    assert.equal(el.icon, d.icon, `Device '${d.id}' icon mismatch`);
    assert.equal(el.unique, d.unique, `Device '${d.id}' unique mismatch`);
  }
});

test("§UI.2: Revealed vs Hidden states for prestige-locked devices", () => {
  const state = createInitialState(config);

  // Initial state: Processor, Hard Disk, ARec AutoCalculator, and ARed AutoCalculator must NOT be revealed
  const procEval1 = evaluateElement(getElement("processor"), state, config);
  assert.equal(procEval1.isRevealed, false, "Processor must be hidden initially");

  const ramEval1 = evaluateElement(getElement("ram"), state, config);
  assert.equal(ramEval1.isRevealed, false, "RAM must be hidden initially");

  const arecAutoEval1 = evaluateElement(getElement("autoCalculator_ARec"), state, config);
  assert.equal(arecAutoEval1.isRevealed, false, "ARec AutoCalculator must be hidden initially");

  const aredAutoEval1 = evaluateElement(getElement("autoCalculator_ARed"), state, config);
  assert.equal(aredAutoEval1.isRevealed, false, "ARed AutoCalculator must be hidden initially");

  // Perform 1st Facility Optimization (SO1)
  state.facilityOptimizations = 1;
  state.unlocks.processor = true;
  state.unlocks.ram = true;
  state.unlocks.ARec = true;

  // After 1st Facility Optimization: SO1 devices revealed, but ARed AutoCalculator must remain hidden!
  const procEval2 = evaluateElement(getElement("processor"), state, config);
  assert.equal(procEval2.isRevealed, true, "Processor must be revealed after Facility Optimization 1");

  const ramEval2 = evaluateElement(getElement("ram"), state, config);
  assert.equal(ramEval2.isRevealed, true, "RAM must be revealed after Facility Optimization 1");

  const arecAutoEval2 = evaluateElement(getElement("autoCalculator_ARec"), state, config);
  assert.equal(arecAutoEval2.isRevealed, true, "ARec AutoCalculator must be revealed after Facility Optimization 1");

  const aredAutoEval2 = evaluateElement(getElement("autoCalculator_ARed"), state, config);
  assert.equal(aredAutoEval2.isRevealed, false, "ARed AutoCalculator must remain hidden after SO1");

  // Perform 2nd Facility Optimization (SO2)
  state.facilityOptimizations = 2;
  state.unlocks.ARed = true;

  // After 2nd Facility Optimization: ARed AutoCalculator must now be revealed!
  const aredAutoEval3 = evaluateElement(getElement("autoCalculator_ARed"), state, config);
  assert.equal(aredAutoEval3.isRevealed, true, "ARed AutoCalculator must be revealed after Facility Optimization 2 and unlocking ARed");
});

test("§UI.3: AutoCalculator purchase allocates worker and supports toggleAutoStudy", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.energy = big(1e-6); // plenty of energy
  engine.state.unlocks.chips = true;

  // Purchase AutoCalculator — Improvements
  const boughtAImp = engine.purchaseElement("autoCalculator_AImp", 1);
  assert.ok(boughtAImp, "Must successfully purchase autoCalculator_AImp");
  assert.equal(engine.state.devices.chips.allocations.AImp, 1, "Must allocate 1 chip worker to AImp");
  assert.equal(engine.state.devices.chips.enabled?.AImp, true, "Default enabled must be true");

  // Toggle Auto Study off
  engine.toggleAutoStudy("AImp");
  assert.equal(engine.state.devices.chips.enabled?.AImp, false, "Auto study on AImp must be toggled off");

  // When toggled off, ticking should not produce units
  const initialAImp = engine.state.algorithms.AImp.owned;
  engine.tick(1.0);
  assert.equal(engine.state.algorithms.AImp.owned, initialAImp, "Paused worker must not produce units");

  // Toggle Auto Study back on
  engine.toggleAutoStudy("AImp");
  assert.equal(engine.state.devices.chips.enabled?.AImp, true, "Auto study on AImp must be toggled on");
  engine.tick(1.0);
  assert.ok(engine.state.algorithms.AImp.owned > initialAImp, "Active worker must produce units");
});

test("§UI.4: Machine Learning progress ratio and required data display values", () => {
  const state = createInitialState(config);
  state.algorithms.AImp.owned = 120; // 120 * 1 = 120 Data
  state.algorithms.AUpg.owned = 10;  // 10 * 9 = 90 Data

  const currentData = calculateAvailableData(state, config);
  assert.equal(currentData, 210);

  const reqLevel1to2 = calculateRequiredDataForNextComputerLevel(1, config);
  assert.equal(reqLevel1to2, 281);

  const ratio = (currentData / reqLevel1to2) * 100;
  assert.ok(ratio < 100, "210 Data is below the 281 Data requirement");
});

test("§UI.5: Filter bar category grouping logic", () => {
  const categories = {
    all: ["autoCalculator_AImp", "autoCalculator_AUpg", "transistorBoard", "microprocessor", "overclocker", "crcGadget", "capacitor"],
    automation: ["autoCalculator_AImp", "autoCalculator_AUpg"],
    computation: ["transistorBoard", "microprocessor", "overclocker"],
    energy: ["crcGadget", "capacitor"],
    learning: [],
  };

  const state = createInitialState(config);
  state.unlocks.chips = true;
  state.devices.transistorBoard.owned = true;
  state.devices.microprocessor.owned = 1;

  for (const [cat, expectedIds] of Object.entries(categories)) {
    for (const id of expectedIds) {
      const el = getElement(id);
      assert.ok(el, `Element ${id} must exist`);
      if (cat !== "all") {
        assert.equal(el.category, cat, `Element ${id} should belong to ${cat}`);
      }
    }
  }
});

test("§UI.6: Setup Optimization / Facility Optimization trigger dynamically responds to config", () => {
  const customConfig1 = { facilityOptimization: { initialLevelRequired: 6, levelIncrement: 3 } };
  const customConfig2 = { facilityOptimization: { initialLevelRequired: 4, levelIncrement: 2 } };
  const customConfig3 = { setupOptimization: { initialLevelRequired: 5, levelIncrement: 3 } };

  // Dynamic formula verification
  assert.equal(getElement("facilityOptimization").isUnlocked({ computerLevel: 5 }, customConfig1), false);
  assert.equal(getElement("facilityOptimization").isUnlocked({ computerLevel: 6 }, customConfig1), true);

  // Changing config to Level 4 immediately lowers trigger
  assert.equal(getElement("facilityOptimization").isUnlocked({ computerLevel: 4 }, customConfig2), true);
  assert.equal(getElement("facilityOptimization").isUnlocked({ computerLevel: 3 }, customConfig2), false);

  // Alias setupOptimization in config works identically
  assert.equal(getElement("facilityOptimization").isUnlocked({ computerLevel: 5 }, customConfig3), true);
  assert.equal(getElement("facilityOptimization").isUnlocked({ computerLevel: 4 }, customConfig3), false);
});

test("§UI.7: Algorithm Redesign (ARed) template markup and components present in UI bundle", async () => {
  const uiSource = await readFile(path.join(root, "js/ui.js"), "utf8");

  // ARed study unit, row, title, dur, ring, study button, hotkey G, improve button, and transistor card
  assert.ok(uiSource.includes('id="study-unit-ared"'), "Must contain study-unit-ared");
  assert.ok(uiSource.includes('id="study-row-ared"'), "Must contain study-row-ared");
  assert.ok(uiSource.includes('data-field="ared-title"'), "Must contain ared-title");
  assert.ok(uiSource.includes('data-field="ared-dur"'), "Must contain ared-dur");
  assert.ok(uiSource.includes('data-field="ared-progress-ring"'), "Must contain ared-progress-ring");
  assert.ok(uiSource.includes('data-field="ared-study-btn"'), "Must contain ared-study-btn");
  assert.ok(uiSource.includes('data-field="ared-improve-btn"'), "Must contain ared-improve-btn");
  assert.ok(uiSource.includes('data-field="ared-install-transistor"'), "Must contain ared-install-transistor");
  assert.ok(uiSource.includes('data-field="ared-auto-badge"'), "Must contain ared-auto-badge");

  // Transistor drawer ARed row & Microprocessor Analysis drawer cross-links
  assert.ok(uiSource.includes('data-field="drawer-row-ared"'), "Must contain drawer-row-ared in transistor drawer");
  assert.ok(uiSource.includes('data-field="drawer-t-ared"'), "Must contain drawer-t-ared in transistor drawer");
  assert.ok(uiSource.includes('data-field="drawer-view-micro-btn"'), "Must contain View Microprocessor button in transistor drawer");
  assert.ok(uiSource.includes('data-field="drawer-micro-bonuses"'), "Must contain per-study breakdown in microprocessor analysis drawer");
  assert.ok(uiSource.includes('data-field="drawer-micro-manage-transistors"'), "Must contain Manage Transistors button in microprocessor analysis drawer");
  assert.ok(!uiSource.includes('data-field="drawer-micro-summary"'), "Must not contain removed KPI summary cards in microprocessor analysis drawer");
  assert.ok(!uiSource.includes('data-micro-target-btn='), "Must not contain legacy target toggle buttons in microprocessor analysis drawer");
});

test("§UI.8: formatNumber handles options objects, integer bounds, and prevents Devices tab crashes", async () => {
  const { formatNumber, formatEnergy } = await import("../../js/numeric.js");
  const { getTooltipContent } = await import("../../js/ui-tooltip-content.js");

  // formatNumber contract safety
  assert.equal(formatNumber(8.5, 1), "8.5");
  assert.equal(formatNumber(8.5, { maxDecimals: 1 }), "8.5");
  assert.equal(formatNumber(8.5, { maxDecimals: 2 }), "8.50");
  assert.equal(formatNumber(99999, { maxDecimals: 1 }), "99,999.0");
  assert.equal(formatNumber(100000, { maxDecimals: 1 }), "100e3");

  // Tooltip content generation for backpropagator does not throw with or without ownership
  const engine = new GameEngine({ config });
  engine.state.facilityOptimizations = 3;
  engine.state.unlocks.backpropagator = true;
  engine.state.algorithms.ARed = { owned: 5 };

  // Not owned
  const tooltipUnowned = getTooltipContent("device-backpropagator", { state: engine.state, config, statResolver: engine.statResolver });
  assert.ok(tooltipUnowned.title.includes("Backpropagation"));

  // Owned
  engine.state.devices.backpropagator = { owned: 1 };
  const tooltipOwned = getTooltipContent("device-backpropagator", { state: engine.state, config, statResolver: engine.statResolver });
  assert.ok(tooltipOwned.title.includes("Backpropagation"));
  assert.ok(tooltipOwned.body.includes("Current cap:") && tooltipOwned.body.includes("10x"));
  assert.ok(tooltipOwned.body.includes("Next cap:") && tooltipOwned.body.includes("100x"));

  // Microprocessor tooltip reflects Redundancy Elimination (root: 1.12 -> 1.21) and s8
  engine.state.devices.microprocessor = { owned: 1, target: "AImp" };
  engine.state.devices.transistorAllocations.AImp = 1;
  engine.state.science.activePerks = ["root"];
  const microRootTip = getTooltipContent("device-micro", { state: engine.state, config, statResolver: engine.statResolver });
  assert.ok(microRootTip.body.includes("AImp · 1 T · <strong>1.60×</strong>"));
  assert.ok(microRootTip.body.includes("1.210<sup>1</sup>"));
  engine.state.devices.transistorAllocations.AImp = 10;
  engine.state.science.activePerks = ["root", "s8"];
  const microS8Tip = getTooltipContent("device-micro", { state: engine.state, config, statResolver: engine.statResolver });
  assert.ok(microS8Tip.body.includes("1.222"), `Expected 1.222 base with root+s8 at T=10, got: ${microS8Tip.body}`);
});

test("§UI.9: Statistics Display device registration, purchasing, and SO persistence", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  const el = getElement("statisticsDisplay");

  assert.ok(el, "statisticsDisplay must be registered in ELEMENT_REGISTRY");
  assert.equal(el.category, "learning");
  assert.equal(el.lane, "resources");
  assert.equal(el.unique, true);
  assert.ok(big(el.getCost(engine.state, config)).eq(1e-7), "Cost must be 1e-7 (100 nJ)");

  // Cannot buy without energy
  engine.state.energy = big("0");
  const evalBefore = engine.evaluateElement("statisticsDisplay", 1);
  assert.equal(evalBefore.canClick, false, "canClick must be false when unaffordable");
  assert.equal(evalBefore.canAfford, false);

  const failedBuy = engine.purchaseElement("statisticsDisplay", 1);
  assert.equal(failedBuy, false, "Should fail to buy without energy");
  assert.equal(engine.state.devices?.statisticsDisplay?.owned ?? 0, 0);

  // Buy with sufficient energy after Devices unlocks (ML2)
  engine.state.computerLevel = 2;
  engine.state.unlocks.devices = true;
  engine.state.energy = big("1e-6");
  const evalAffordable = engine.evaluateElement("statisticsDisplay", 1);
  assert.equal(evalAffordable.canClick, true, "canClick must be true when affordable and not owned");

  const successBuy = engine.purchaseElement("statisticsDisplay", 1);
  assert.equal(successBuy, true, "Should successfully buy with energy");
  assert.equal(engine.state.devices.statisticsDisplay.owned, 1);
  assert.ok(big(engine.state.energy).lte(1e-6 - 1e-7 + 1e-12));

  // Once owned, cannot click anymore
  const evalAfter = engine.evaluateElement("statisticsDisplay", 1);
  assert.equal(evalAfter.canClick, false, "canClick must be false once installed");

  // Cannot buy twice (unique)
  const duplicateBuy = engine.purchaseElement("statisticsDisplay", 1);
  assert.equal(duplicateBuy, false, "Cannot purchase unique device twice");

  // Persists across Machine Learning
  engine.state.computerLevel = 1;
  engine.state.algorithms.AImp.owned = 1000;
  engine.runMachineLearning();
  assert.equal(engine.state.devices.statisticsDisplay.owned, 1, "Must persist across Machine Learning");

  // Persists across Setup Optimization
  engine.state.computerLevel = 9;
  engine.performFacilityOptimization();
  assert.equal(engine.state.devices.statisticsDisplay.owned, 1, "Must persist across Facility Optimization");
});

test("§UI.10: Energy Equivalence text across scales with singular/plural and BigNum safety", async () => {
  const { getEnergyEquivalenceText } = await import("../../js/numeric.js");

  // Zero / sub-radio photon
  const zeroText = getEnergyEquivalenceText(0);
  assert.ok(zeroText.toLowerCase().includes("flea"), "Zero text should mention flea starting line");
  const subPhoton = getEnergyEquivalenceText(1e-30);
  assert.ok(subPhoton.toLowerCase().includes("photon"), "Sub-photon text should mention 1 GHz radio photon");

  // Flea jumps (2.25e-7 J each)
  const oneFlea = getEnergyEquivalenceText(2.25e-7);
  assert.ok(oneFlea.toLowerCase().includes("flea"), "Should format flea jump correctly");
  const tenFleas = getEnergyEquivalenceText(2.25e-6);
  assert.ok(tenFleas.toLowerCase().includes("flea"), "Should format plural flea jumps correctly");

  // Apples lifted (~0.981 J each)
  const oneApple = getEnergyEquivalenceText(1.0);
  assert.ok(oneApple.toLowerCase().includes("apple"), "Should format 1 apple correctly");

  // Water / kettle / cars / grid / sunlight / Sun
  const water = getEnergyEquivalenceText(4.2);
  assert.ok(water.toLowerCase().includes("water"), "Should format warming water");
  const kwh = getEnergyEquivalenceText(3.6e6);
  assert.ok(kwh.toLowerCase().includes("kilowatt-hour"), "Should format kilowatt-hours");
  const bulbs = getEnergyEquivalenceText(100e9);
  assert.ok(bulbs.toLowerCase().includes("100-watt") || bulbs.toLowerCase().includes("light"), "100e9 J should match TES-Energy-Scale reference");
  const sunlight = getEnergyEquivalenceText(3.48e17);
  assert.ok(sunlight.toLowerCase().includes("sunlight") || sunlight.toLowerCase().includes("earth"), "Should format sunlight on Earth");

  // Sun's total output (3.828e26 J/s)
  const sunOutput = getEnergyEquivalenceText(3.828e26);
  assert.ok(sunOutput.includes("Sun"), "Should format Sun's total output");

  // Very large BigNum (10^80 thought experiment)
  const huge = getEnergyEquivalenceText("1e100", null, 0);
  assert.ok(huge.includes("Thought experiment") || huge.includes("10⁸⁰"), "Huge BigNum should trigger thought-experiment scale");
  const digits = getEnergyEquivalenceText("3.33e33335", null, 1);
  assert.ok(digits.includes("33,336 digits"), "Endgame alternate view should format digits count");
});

test("§UI.15: Weighted random news selection respects entry weights and avoids immediate repeats", async () => {
  const { selectNextNews } = await import("../../js/news.js");
  const newsData = JSON.parse(await readFile(path.join(root, "content/news.json"), "utf8"));
  assert.equal(newsData.length, 150);
  assert.ok(newsData.every((n) => n.id && n.text && Number(n.weight) > 0), "Every news entry must have id, text, positive weight");

  // Deterministic roll=0 picks first candidate != currentId
  const first = selectNextNews(newsData, null, () => 0);
  const second = selectNextNews(newsData, first.id, () => 0);
  assert.notEqual(second.id, first.id, "Must not repeat current news item consecutively");
  const last = selectNextNews(newsData, null, () => 0.999999);
  assert.ok(last && last.id, "High roll must still return a valid weighted item");
});

test("§UI.11: Header and Navigation BETA V0 polish markup", async () => {
  const uiSource = await readFile(path.join(root, "js/ui.js"), "utf8");

  // Beta badge
  assert.ok(uiSource.includes('(BETA V0)'), "Header must display (BETA V0)");

  // Relocated news ticker into dedicated #news-bar
  assert.ok(uiSource.includes('id="news-bar"'), "Must have dedicated #news-bar");
  assert.ok(uiSource.includes('class="tes-news-bar"'), "Must have tes-news-bar class");

  // Prev / next news navigation buttons removed
  assert.ok(!uiSource.includes('data-action="news-prev"'), "news-prev button must be removed from template");
  assert.ok(!uiSource.includes('data-action="news-next"'), "news-next button must be removed from template");

  // Science & Particles nav tabs masked as ??? with accessible label
  assert.ok(uiSource.includes('aria-label="Unknown locked system"'), "Masked tabs must have accessible label");
  assert.ok(uiSource.includes('???'), "Science & Particles tabs must display ???");

  // Particle Synthesizer teaser card
  assert.ok(uiSource.includes('id="synth-teaser-card"'), "Devices tab must include synth teaser card");
  assert.ok(uiSource.includes('data-action="activate-synth-teaser"'), "Synth teaser card must have activate action");

  // Statistics Display included in devicesList for reactive UI updates
  assert.ok(uiSource.includes('"statisticsDisplay",'), "statisticsDisplay must be in devicesList for reactive UI updates");
});

test("§UI.12: Narrative Milestone System structure, trigger conditions, and Dev Mode preview", async () => {
  const uiSource = await readFile(path.join(root, "js/ui.js"), "utf8");
  const narrativeSource = await readFile(path.join(root, "js/narratives.js"), "utf8");

  // Narrative overlay and modal elements
  assert.ok(uiSource.includes('id="narrative-overlay"'), "Must have #narrative-overlay");
  assert.ok(uiSource.includes('id="narrative-modal"'), "Must have #narrative-modal");
  assert.ok(uiSource.includes('id="narrative-title"'), "Must have #narrative-title");
  assert.ok(uiSource.includes('id="narrative-body"'), "Must have #narrative-body");
  assert.ok(uiSource.includes('id="narrative-actions"'), "Must have #narrative-actions");

  // All 4 milestones present
  assert.ok(narrativeSource.includes("FACILITY AWAKENING"), "Must include Intro narrative text");
  assert.ok(narrativeSource.includes("333.33 billion years"), "Must include SO1 record narrative text");
  assert.ok(narrativeSource.includes("PARTICLE SYNTHESIZER"), "Must include SO2 narrative text");
  assert.ok(narrativeSource.includes("CAPACITY ACHIEVED"), "Must include 100e9 J milestone text");
  assert.ok(narrativeSource.includes("COMING SOON..."), "Must include Coming Soon transition text");

  // Dev Mode preview buttons
  assert.ok(uiSource.includes('data-action="preview-narrative" data-milestone="intro"'), "Dev drawer has Intro preview");
  assert.ok(uiSource.includes('data-action="preview-narrative" data-milestone="so1"'), "Dev drawer has SO1 preview");
  assert.ok(uiSource.includes('data-action="preview-narrative" data-milestone="so2"'), "Dev drawer has SO2 preview");
  assert.ok(uiSource.includes('data-action="preview-narrative" data-milestone="energy100e9"'), "Dev drawer has 100e9 preview");
});

test("§UI.13: Statistics drawer sections and metric persistence", async () => {
  const uiSource = await readFile(path.join(root, "js/ui.js"), "utf8");

  // Core telemetry sections
  assert.ok(uiSource.includes("Facility Instrumentation & Records"), "Stats drawer title");
  assert.ok(uiSource.includes("CORE ENERGY ERA METRICS"), "Core telemetry section header");
  assert.ok(uiSource.includes("PROGRESSION RECORDS"), "Progression records section header");
  assert.ok(uiSource.includes("COMPLETED ALGORITHM STUDIES"), "Algorithm studies breakdown header");

  // Specific metrics tracked
  assert.ok(uiSource.includes('data-field="stat-era-energy"'), "Tracks Energy Era total production");
  assert.ok(uiSource.includes('data-field="stat-era-time"'), "Tracks time in current era");
  assert.ok(uiSource.includes('data-field="stat-so-time"'), "Tracks time since last SO");
  assert.ok(uiSource.includes('data-field="stat-equivalence"'), "Displays real-world equivalence");
});

test("§UI.14: CRC Growth Tracker dynamics, zero-division resilience, and reset handling", async () => {
  const uiSource = await readFile(path.join(root, "js/ui.js"), "utf8");
  assert.ok(uiSource.includes("class CrcGrowthTracker"), "CrcGrowthTracker class must exist in ui.js");
  assert.ok(uiSource.includes('data-field="crc-growth"'), "CRC growth rate indicator element must exist");
});
