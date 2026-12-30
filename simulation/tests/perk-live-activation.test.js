import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameEngine } from "../../js/engine.js";
import { createInitialState } from "../../js/state.js";
import { big, formatNumber } from "../../js/numeric.js";
import {
  calculateBackpropagatorDetails,
  calculateCapacitorMultiplier,
  calculateDeviceCost,
  calculateEffectiveMicroBase,
  calculateEffectiveStudyDuration,
  calculateEffectiveStudySpeed,
  calculateEnergyProduction,
  calculateAvailableData,
  calculateOverclockPreview,
  calculateRamBonusCap,
  calculateRequiredDataForNextComputerLevel,
  calculateTotalDeviceMultiplier,
  calculateTransistorStudySpeedMultiplier,
} from "../../js/formulas.js";
import { calculateEffectiveConversionFactor } from "../../js/science-economy.js";
import { getTooltipContent } from "../../js/ui-tooltip-content.js";
import { StatResolver } from "../../js/stat-resolver.js";
import { EffectRegistry } from "../../js/effect-registry.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(__dirname, "../..");
const config = JSON.parse(fs.readFileSync(path.join(repoRoot, "config/game-config.json"), "utf8"));

function makeRichEngine(overrides = {}) {
  const cfg = structuredClone(config);
  const state = createInitialState(cfg);
  state.computerLevel = 12;
  state.facilityOptimizations = 11;
  state.energy = big("1e20");
  state.peakEnergy = big("1e20");
  state.unlocks.AUpg = true;
  state.unlocks.ARec = true;
  state.unlocks.ARed = true;
  state.unlocks.capacitor = true;
  state.unlocks.processor = true;
  state.unlocks.ram = true;
  state.unlocks.crcGadget = true;
  state.unlocks.transistorBoard = true;
  state.unlocks.microprocessor = true;
  state.unlocks.overclocker = true;
  state.unlocks.backpropagator = true;

  state.algorithms.AImp.owned = 100000;
  state.algorithms.AUpg.owned = 10000;
  state.algorithms.ARec.owned = 1000;
  state.algorithms.ARed.owned = 5000;

  state.devices.capacitors = 37;
  state.devices.processors = 4;
  state.devices.ram = 12;
  state.devices.crcGadget.owned = 1;
  state.devices.transistorBoard.owned = 1;
  state.devices.transistorsPurchased = 40;
  state.devices.transistorAllocations = { AImp: 20, AUpg: 10, ARec: 6, ARed: 4 };
  state.devices.microprocessor.owned = 1;
  state.devices.microprocessor.target = "AImp";
  state.devices.overclocker.owned = 1;
  state.devices.backpropagator.owned = 4;

  state.science.unlocked = true;
  state.science.synthesisCount = 3;
  state.science.totalSp = 200;
  state.science.quarks = big("1e24");
  state.science.lifetimeQuarks = big("1e24");
  state.science.peakEnergySinceSynthesis = big("1e20");
  state.science.activePerks = [];

  if (typeof overrides === "function") overrides(state, cfg);

  const effectRegistry = new EffectRegistry();
  const statResolver = new StatResolver({ registry: effectRegistry });
  const engine = new GameEngine({
    config: cfg,
    state,
    statResolver,
    effectRegistry,
    enableAutosave: false,
  });
  return engine;
}

test("§LIVE.1: Screenshot scenario (SO=11, 37 caps) matches exact non-Flyback vs Flyback math", () => {
  const engine = makeRichEngine((state) => {
    state.science.activePerks = ["root", "e1"];
    state.devices.capacitors = 37;
    state.facilityOptimizations = 11;
  });

  const devMult = calculateTotalDeviceMultiplier(engine.state, engine.config);
  const capNoE2 = calculateCapacitorMultiplier(37, engine.config, devMult, engine.state);
  const costNoE2 = calculateDeviceCost("capacitor", 37, engine.config, engine.state);
  const bonusPctNoE2 = formatNumber(big(capNoE2).sub(1).mul(100), 1);

  assert.equal(bonusPctNoE2, "8,056.1");
  assert.ok(costNoE2.toNumber() > 9.1e7 && costNoE2.toNumber() < 9.2e7, `Expected ~91.30e6 J, got ${costNoE2.toString()}`);

  // Warm cache, then allocate e2 mid-run
  engine.tick(0.05);
  const prodBefore = calculateEnergyProduction(engine.state, engine.config, engine.statResolver);
  const res = engine.allocateSciencePerk("e2");
  assert.equal(res.ok, true);

  const capWithE2 = engine.statResolver.resolve("algorithms.AImp.capacitorMultiplier", {
    state: engine.state,
    config: engine.config,
  });
  const costWithE2 = calculateDeviceCost("capacitor", 37, engine.config, engine.state);
  const prodAfter = calculateEnergyProduction(engine.state, engine.config, engine.statResolver);

  assert.ok(big(capWithE2).gt(16700) && big(capWithE2).lt(16850), `Expected ~16770x Flyback, got ${capWithE2.toString()}`);
  assert.ok(costWithE2.toNumber() > 4.49e9 && costWithE2.toNumber() < 4.52e9, `Expected ~4.50 GJ Flyback cost, got ${costWithE2.toString()}`);
  assert.ok(prodAfter.gt(prodBefore.mul(100)), "Production must jump immediately when e2 is allocated mid-run");
});

test("§LIVE.2: All 29 numeric Science perks activate immediately mid-run after cache warmup", () => {
  const cases = [
    {
      id: "root",
      prereqs: ["played-time"],
      measure: (e) => calculateEffectiveMicroBase(20, e.state, e.config),
      assertChanged: (b, a) => assert.ok(a > b, `root microBase: ${b} -> ${a}`),
    },
    {
      id: "s1",
      prereqs: ["root"],
      measure: (e) => calculateEffectiveStudyDuration("AImp", e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a < b, `s1 study duration: ${b} -> ${a}`),
    },
    {
      id: "s2",
      prereqs: ["root", "s1"],
      measure: (e) => calculateTransistorStudySpeedMultiplier(20, e.config, 1, e.state),
      assertChanged: (b, a) => assert.ok(a > b, `s2 transistor eff: ${b} -> ${a}`),
    },
    {
      id: "s3",
      prereqs: ["root", "s1"],
      measure: (e) => Number(calculateAvailableData(e.state, e.config)),
      assertChanged: (b, a) => assert.ok(a > b, `s3 data compression: ${b} -> ${a}`),
    },
    {
      id: "s4",
      prereqs: ["root", "s1", "s2"],
      setup: (e) => { e.state.devices.transistorAllocations.AUpg = 0; },
      measure: (e) => calculateEffectiveStudySpeed("AUpg", e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a > b, `s4 multithread AUpg speed: ${b} -> ${a}`),
    },
    {
      id: "s5",
      prereqs: ["root", "s1", "s3"],
      measure: (e) => big(calculateRequiredDataForNextComputerLevel(12, e.config, e.state)),
      assertChanged: (b, a) => assert.ok(a.lt(b), `s5 deep learning XP req: ${b} -> ${a}`),
    },
    {
      id: "s6",
      prereqs: ["root", "s1", "s2"],
      measure: (e) => calculateOverclockPreview("AImp", e.state, e.config).duration,
      assertChanged: (b, a) => assert.ok(a > b, `s6 overdrive duration: ${b} -> ${a}`),
    },
    {
      id: "s7",
      prereqs: ["root", "s1", "s3"],
      measure: (e) => calculateRamBonusCap(e.state, e.config),
      assertChanged: (b, a) => assert.ok(a > b, `s7 RAM cap: ${b} -> ${a}`),
    },
    {
      id: "s8",
      prereqs: ["root", "s1", "s2", "s4"],
      measure: (e) => calculateEffectiveMicroBase(20, e.state, e.config),
      assertChanged: (b, a) => assert.ok(a > b, `s8 neural processor microBase: ${b} -> ${a}`),
    },
    {
      id: "s9",
      prereqs: ["root", "s1", "s3", "s5"],
      measure: (e) => big(calculateRequiredDataForNextComputerLevel(12, e.config, e.state)),
      assertChanged: (b, a) => assert.ok(a.lt(b), `s9 reinforcement XP req: ${b} -> ${a}`),
    },
    {
      id: "s10",
      prereqs: ["root", "s1", "s2", "s4", "s8"],
      measure: (e) => calculateEffectiveConversionFactor(e.state, e.config),
      assertChanged: (b, a) => assert.ok(a < b, `s10 conversion factor: ${b} -> ${a}`),
    },
    {
      id: "s11",
      prereqs: ["root", "s1", "s2", "s4", "s8", "s10"],
      measure: (e) => calculateEffectiveStudySpeed("AImp", e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a > b, `s11 recursive AI speed: ${b} -> ${a}`),
    },
    {
      id: "e1",
      prereqs: ["root"],
      measure: (e) => calculateEnergyProduction(e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a.gt(b), `e1 production: ${b} -> ${a}`),
    },
    {
      id: "e2",
      prereqs: ["root", "e1"],
      measure: (e) => e.statResolver.resolve("algorithms.AImp.capacitorMultiplier", { state: e.state, config: e.config }),
      assertChanged: (b, a) => assert.ok(big(a).gt(b), `e2 flyback cap mult: ${b} -> ${a}`),
    },
    {
      id: "e3",
      prereqs: ["root", "e1"],
      measure: (e) => e.statResolver.resolve("devices.crc.multiplier", { state: e.state, config: e.config }),
      assertChanged: (b, a) => assert.ok(big(a).gt(b), `e3 crc mult: ${b} -> ${a}`),
    },
    {
      id: "e4",
      prereqs: ["root", "e1", "e2"],
      measure: (e) => calculateDeviceCost("capacitor", 37, e.config, e.state),
      assertChanged: (b, a) => assert.ok(a.lt(b), `e4 dielectric cost: ${b} -> ${a}`),
    },
    {
      id: "e5",
      prereqs: ["root", "e1", "e3"],
      measure: (e) => calculateEnergyProduction(e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a.gt(b), `e5 crc amplification production: ${b} -> ${a}`),
    },
    {
      id: "e6",
      prereqs: ["root", "e1", "e2"],
      measure: (e) => e.statResolver.resolve("algorithms.AImp.capacitorMultiplier", { state: e.state, config: e.config }),
      assertChanged: (b, a) => assert.ok(big(a).gt(b), `e6 induction cap mult: ${b} -> ${a}`),
    },
    {
      id: "e7",
      prereqs: ["root", "e1", "e3"],
      setup: (e) => { e.state.devices.backpropagator.owned = 12; e.state.algorithms.ARed.owned = 1050; },
      measure: (e) => calculateBackpropagatorDetails(e.state, e.config, e.statResolver).uncappedMult,
      assertChanged: (b, a) => assert.ok(big(a).gt(b), `e7 feedback uncappedMult: ${b} -> ${a}`),
    },
    {
      id: "e8",
      prereqs: ["root", "e1", "e2", "e4"],
      measure: (e) => e.statResolver.resolve("algorithms.AImp.capacitorMultiplier", { state: e.state, config: e.config }),
      assertChanged: (b, a) => assert.ok(big(a).gt(b), `e8 supercapacitors cap mult: ${b} -> ${a}`),
    },
    {
      id: "e9",
      prereqs: ["root", "e1", "e3", "e7"],
      measure: (e) => calculateBackpropagatorDetails(e.state, e.config, e.statResolver).softcapStart,
      assertChanged: (b, a) => assert.equal(a, 120, `e9 softcapStart: ${b} -> ${a}`),
    },
    {
      id: "e10",
      prereqs: ["root", "e1", "e2", "e4", "e8"],
      measure: (e) => calculateEnergyProduction(e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a.gt(b), `e10 energy recursion: ${b} -> ${a}`),
    },
    {
      id: "e11",
      prereqs: ["root", "e1", "e2", "e4", "e8", "e10"],
      measure: (e) => calculateEnergyProduction(e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a.gt(b), `e11 vacuum energy: ${b} -> ${a}`),
    },
    {
      id: "e12",
      prereqs: ["root", "e1", "e2", "e4", "e8", "e10", "e11"],
      measure: (e) => calculateEnergyProduction(e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a.gt(b), `e12 zero point energy: ${b} -> ${a}`),
    },
    {
      id: "q1",
      prereqs: ["root"],
      measure: (e) => calculateEffectiveStudySpeed("AImp", e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a > b, `q1 study speed: ${b} -> ${a}`),
    },
    {
      id: "q2",
      prereqs: ["root"],
      measure: (e) => calculateEnergyProduction(e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a.gt(b), `q2 production: ${b} -> ${a}`),
    },
    {
      id: "q3",
      prereqs: ["root", "q1"],
      measure: (e) => calculateEffectiveConversionFactor(e.state, e.config),
      assertChanged: (b, a) => assert.ok(a < b, `q3 conversion discount: ${b} -> ${a}`),
    },
    {
      id: "q4",
      prereqs: ["root", "q2"],
      measure: (e) => calculateEffectiveStudySpeed("AImp", e.state, e.config, e.statResolver),
      assertChanged: (b, a) => assert.ok(a > b, `q4 entanglement study speed: ${b} -> ${a}`),
    },
    {
      id: "q5",
      prereqs: ["root", "q1", "q2", "q3", "q4"],
      measure: (e) => calculateDeviceCost("capacitor", 10, e.config, e.state),
      assertChanged: (b, a) => assert.ok(a.lt(b), `q5 device discount: ${b} -> ${a}`),
    },
  ];

  for (const c of cases) {
    const engine = makeRichEngine((state) => {
      state.science.activePerks = [...c.prereqs];
    });
    if (c.setup) c.setup(engine);

    // Warm StatResolver cache
    engine.tick(0.05);
    const before = c.measure(engine);
    const res = engine.allocateSciencePerk(c.id);
    assert.equal(res.ok, true, `Failed to allocate ${c.id}: ${res.reason}`);
    const after = c.measure(engine);
    c.assertChanged(before, after);
  }
});

test("§LIVE.3: s12 secondary target & mutators invalidate StatResolver cache immediately even with skipNotify", () => {
  const engine = makeRichEngine((state) => {
    state.science.activePerks = ["root", "s1", "s2", "s4", "s8", "s10", "s11", "s12"];
    state.challenges.completed.ec01 = true;
    state.devicePresets[0] = {
      name: "Test",
      weights: { AImp: 25, AUpg: 25, ARec: 25, ARed: 25 },
      microTarget: "AUpg",
      secondaryTarget: "ARec",
    };
  });

  // Warm cache
  engine.tick(0.05);

  // 1. purchaseElement with skipNotify: true invalidates capacitor multiplier
  const capBefore = big(engine.statResolver.resolve("algorithms.AImp.capacitorMultiplier", {
    state: engine.state,
    config: engine.config,
  }));
  const buyOk = engine.purchaseElement("capacitor", 1, false, { skipNotify: true, skipSave: true });
  assert.equal(buyOk, true);
  const capAfter = big(engine.statResolver.resolve("algorithms.AImp.capacitorMultiplier", {
    state: engine.state,
    config: engine.config,
  }));
  assert.ok(capAfter.gt(capBefore), "purchaseElement(capacitor) must invalidate StatResolver cache immediately");

  // 2. purchaseElement(processor) with skipNotify: true invalidates studySpeedMultiplier
  const speedBefore = engine.statResolver.resolve("devices.studySpeedMultiplier", {
    state: engine.state,
    config: engine.config,
  });
  const procOk = engine.purchaseElement("processor", 1, false, { skipNotify: true, skipSave: true });
  assert.equal(procOk, true);
  const speedAfter = engine.statResolver.resolve("devices.studySpeedMultiplier", {
    state: engine.state,
    config: engine.config,
  });
  assert.ok(speedAfter > speedBefore, "purchaseElement(processor) must invalidate StatResolver cache immediately");

  // 3. setMicroprocessorSecondaryTarget with skipNotify: true invalidates cache
  const revBeforeSec = engine.statResolver.revision;
  assert.equal(engine.setMicroprocessorSecondaryTarget("ARec", { skipNotify: true }), true);
  assert.ok(engine.statResolver.revision > revBeforeSec, "setMicroprocessorSecondaryTarget must invalidate cache");

  // 4. setMicroprocessorTarget with skipNotify: true invalidates cache
  const revBeforePri = engine.statResolver.revision;
  assert.equal(engine.setMicroprocessorTarget("AUpg", { skipNotify: true }), true);
  assert.ok(engine.statResolver.revision > revBeforePri, "setMicroprocessorTarget must invalidate cache");

  // 5. reassignTransistors / rebalanceTransistors / activateOverclocker / applyDevicePreset invalidate cache
  const revBeforeReassign = engine.statResolver.revision;
  assert.equal(engine.reassignTransistors("AImp", "ARec", 2), true);
  assert.ok(engine.statResolver.revision > revBeforeReassign);

  const revBeforeRebal = engine.statResolver.revision;
  assert.equal(engine.rebalanceTransistors(), true);
  assert.ok(engine.statResolver.revision > revBeforeRebal);

  const revBeforePreset = engine.statResolver.revision;
  const presetRes = engine.applyDevicePreset(0, { skipNotify: true });
  assert.equal(presetRes.ok, true);
  assert.ok(engine.statResolver.revision > revBeforePreset);

  const revBeforeOc = engine.statResolver.revision;
  assert.equal(engine.activateOverclocker("AUpg"), true);
  assert.ok(engine.statResolver.revision > revBeforeOc);
});

test("§LIVE.4: e8FlybackBase config override is honored by capacitor tooltip (no stale e8SupercapacitorBase key)", () => {
  const engine = makeRichEngine((state, cfg) => {
    state.science.activePerks = ["root", "e1", "e2", "e8"];
    cfg.science.perks.e8FlybackBase = 1.44;
  });

  const tip = getTooltipContent("capacitor", {
    state: engine.state,
    config: engine.config,
    engine,
  });
  assert.ok(tip.body.includes("1.44"), `Expected overridden e8FlybackBase 1.44 in tooltip, got: ${tip.body}`);

  const uiSrc = fs.readFileSync(path.join(repoRoot, "js/ui.js"), "utf8");
  const tipSrc = fs.readFileSync(path.join(repoRoot, "js/ui-tooltip-content.js"), "utf8");
  assert.equal(uiSrc.includes("e8SupercapacitorBase"), false);
  assert.equal(tipSrc.includes("e8SupercapacitorBase"), false);
});
