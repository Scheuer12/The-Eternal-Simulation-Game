/**
 * science-sim.mjs
 * Sophisticated multi-horizon Science Era balance simulator running on the real GameEngine.
 * Evaluates active, automated, and idle strategies across 0-45 SP, canonical regression builds,
 * Overclocker bursts, Flyback Capacitor pushes, Backpropagator scaling, and I Am Speed viability.
 *
 * For multi-hour macro runs with a14 (Singularity, 10 ms), a separate 60 s exact sub-tick
 * benchmark validates 10 ms chronological execution while macro horizons (1 h, 6 h, 24 h)
 * evaluate macro progression using 1 s decision ticks so total runtime stays fast and repeatable.
 *
 * Usage:
 *   node simulation/science-sim.mjs
 *   node simulation/science-sim.mjs --json
 */

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { big } from "../js/numeric.js";
import { GameEngine } from "../js/engine.js";
import {
  calculateSpGainFromEnergy,
  calculateQuarksGain,
  calculateEffectiveConversionFactor,
} from "../js/science-economy.js";
import { validateScienceBuild } from "../js/science-tree.js";
import { calculateEnergyProduction } from "../js/formulas.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(await readFile(path.join(root, "config/game-config.json"), "utf8"));
const asJson = process.argv.includes("--json");

const BUILDS = [
  { label: "0 SP Baseline (active)", sp: 0, q: 0, perks: [], mode: "active", targetSo: 4 },
  { label: "1 SP root (active)", sp: 1, q: 1, perks: ["root"], mode: "active", targetSo: 4 },
  { label: "3 SP root+e1+s1 (active)", sp: 3, q: 50, perks: ["root", "e1", "s1"], mode: "active", targetSo: 4 },
  { label: "5 SP Auto (a1+a2+e1+s1)", sp: 5, q: 500, perks: ["root", "a1", "a2", "e1", "s1"], mode: "auto", targetSo: 4 },
  { label: "10 SP Flyback+Studies", sp: 10, q: 1e4, perks: ["root", "e1", "e2", "e4", "e6", "s1", "s2"], mode: "active", targetSo: 5 },
  { label: "15 SP Auto+Flyback", sp: 15, q: 1e7, perks: ["root", "a1", "a2", "a4", "a8", "e1", "e2", "e4", "e6", "s1", "s2"], mode: "auto", targetSo: 5 },
  { label: "25 SP Resonance", sp: 25, q: 1e12, perks: "root s1 s2 s4 s8 s10 s11 e1 e3 e7 e9 q1 q2 q4".split(" "), mode: "active", targetSo: 5 },
  { label: "25 SP Cap. Overload", sp: 25, q: 1e12, perks: "root e1 e2 e6 e8 e10 e11 e12 s1 s2 s4 s8".split(" "), mode: "active", targetSo: 6 },
  { label: "35 SP Pre-Gen Push", sp: 35, q: 1e24, perks: "root e1 e2 e4 e6 e8 e10 e11 e12 s1 s2 s4 s8 s10 s11 q1 q2".split(" "), mode: "active", targetSo: 6 },
  { label: "45 SP Speedrunner (auto)", sp: 45, q: 1e32, perks: "root a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12 a13 a14 e1 e2 e6 e8 e10 e11 e12 s1 s2".split(" "), mode: "auto", targetSo: 6 },
  { label: "45 SP Idle (study AImp only)", sp: 45, q: 1e32, perks: "root e1 e2 e6 e8 e10 e11 e12 s1 s2 s4 s8 s10 s11 q1 q2 q4".split(" "), mode: "idle", targetSo: 0 },
];

const PRIORITY_BUY_ORDER = [
  "crcGadget",
  "autoCalculator_AImp",
  "transistorBoard",
  "microprocessor",
  "autoCalculator_AUpg",
  "autoCalculator_ARec",
  "autoCalculator_ARed",
  "capacitor",
  "processor",
  "backpropagator",
  "overclocker",
  "hardDisk",
];

function createSimConfig(macroMode) {
  if (!macroMode) return config;
  // Clone config with 1 s minimum automation step for 6h-24h macro runs to avoid O(10^7) empty cycles.
  const cloned = structuredClone(config);
  cloned.science.automation.a14IntervalMs = 1000;
  cloned.science.automation.a13IntervalMs = 1000;
  return cloned;
}

function configureEngine(build, simConfig) {
  const engine = new GameEngine({ config: simConfig, developmentMode: false, enableAutosave: false });
  engine.state.science.unlocked = build.sp > 0;
  engine.state.science.totalSp = build.sp;
  engine.state.science.activePerks = [...build.perks];
  engine.state.science.quarks = big(build.q);
  engine.state.science.lifetimeQuarks = big(build.q);

  if (build.mode === "auto" && build.perks.includes("a1")) {
    const a = engine.state.scienceAutomation;
    a.masterEnabled = true;
    a.autoBuyerEnabled = true;
    a.buyMode = build.perks.includes("a4") ? "max" : build.perks.includes("a2") ? "bulk10" : "unit";
    a.buyOrder = [...PRIORITY_BUY_ORDER, "transistor", "statisticsDisplay"];
    a.autoAllocationEnabled = build.perks.includes("a5");
    a.autoRoutingEnabled = build.perks.includes("a7");
    a.autoMlEnabled = build.perks.includes("a8");
    a.targetMlLevel = 40;
    a.autoSoEnabled = build.perks.includes("a9");
    a.targetSoLevel = build.targetSo;
    a.presets[0] = { name: "Focus Top", weights: { AImp: 10, AUpg: 15, ARec: 25, ARed: 50 } };
    a.activePresetIndex = 0;
  }

  return engine;
}

function smartStepPolicy(engine, build, simConfig, tNow, horizonSeconds) {
  const st = engine.state;
  const d = st.devices;

  // Smart conversion policy: always feed AImp; convert upwards when surplus >= 2x conversion cost.
  engine.setHotkeyState("A", true);
  if (build.mode === "idle") {
    return;
  }

  const factor = calculateEffectiveConversionFactor(st, simConfig);
  engine.setHotkeyState("U", (st.algorithms.AImp.owned ?? 0) >= factor * 2);
  engine.setHotkeyState("R", Boolean(st.unlocks.ARec && (st.algorithms.AUpg.owned ?? 0) >= factor * 2));
  engine.setHotkeyState("G", Boolean(st.unlocks.ARed && (st.algorithms.ARec.owned ?? 0) >= factor * 2));

  for (const feat of ["AImp", "AUpg", "ARec", "ARed"]) {
    engine.claimStudyImprove(feat);
  }

  if (build.mode === "active" || !build.perks.includes("a1")) {
    for (const id of PRIORITY_BUY_ORDER) {
      if (id === "hardDisk" && st.facilityOptimizations < 1) continue;
      if (id === "overclocker" && d.transistorsPurchased < 4) continue;
      const ev = engine.evaluateElement(id, 1);
      if (ev?.strictUnlocked && ev?.naturallyEligible) {
        engine.purchaseElement(id, 1, false, { automated: true, skipSave: true });
      }
    }
    if (d.transistorBoard.owned && d.transistorsPurchased < 40) {
      const topTarget = st.unlocks.ARed ? "ARed" : st.unlocks.ARec ? "ARec" : "AImp";
      const tEval = engine.evaluateElement("transistor", 1);
      if (tEval?.strictUnlocked && tEval?.naturallyEligible) {
        engine.purchaseElement("transistor", 1, false, { target: topTarget, automated: true, skipSave: true });
      }
    }
    if (d.hardDisks.owned > 0 && d.hardDisks.state !== "active") {
      engine.setHardDiskState("active");
    }
  }

  // Microprocessor targeting + Overclocker bursts when pushing
  if (d.microprocessor.owned && !d.overclocker.active) {
    const desired = st.unlocks.ARed ? "ARed" : st.unlocks.ARec ? "ARec" : "AImp";
    if (d.microprocessor.target !== desired) {
      engine.setMicroprocessorTarget(desired, { skipNotify: true });
    }
    const tOnTarget = d.transistorAllocations?.[desired] ?? 0;
    if (build.mode === "active" && d.overclocker.owned && tOnTarget >= 8 && st.facilityOptimizations >= 2) {
      engine.activateOverclocker(desired);
    }
  }

  // Strategic ML/SO: avoid wiping energy in final 15% push window
  const allowSo = tNow < horizonSeconds * 0.85 && st.facilityOptimizations < build.targetSo;
  if (allowSo && (!build.perks.includes("a9") || build.mode === "active")) {
    if (engine.evaluateElement("facilityOptimization")?.naturallyEligible) {
      engine.purchaseElement("facilityOptimization", 1, false, { automated: true, skipSave: true });
      return;
    }
  }
  if (tNow < horizonSeconds * 0.9 && (!build.perks.includes("a8") || build.mode === "active")) {
    if (engine.evaluateElement("machineLearning")?.naturallyEligible) {
      engine.purchaseElement("machineLearning", 1, false, { automated: true, skipSave: true });
    }
  }
}

function runScenario(build, horizonSeconds, { exactClock = false } = {}) {
  const simConfig = createSimConfig(!exactClock && horizonSeconds >= 3600);
  if (build.sp > 0) {
    const v = validateScienceBuild(build.perks, build.sp, { milestone1e62: false, requireRoot: true, config: simConfig });
    if (!v.valid) return { label: build.label, horizon: `${horizonSeconds}s`, error: v.errors.join("; ") };
  }

  const engine = configureEngine(build, simConfig);
  let t = 0;
  let peakE = big(0);
  let peakProd = big(0);

  while (t < horizonSeconds) {
    const dt = exactClock
      ? Math.min(horizonSeconds - t, 0.05)
      : Math.min(horizonSeconds - t, t < 120 ? 1.0 : t < 3600 ? 5.0 : 15.0);

    smartStepPolicy(engine, build, simConfig, t, horizonSeconds);
    engine.tick(dt);
    t += dt;

    if (engine.state.energy.gt(peakE)) peakE = engine.state.energy;
    const p = calculateEnergyProduction(engine.state, simConfig);
    if (p.gt(peakProd)) peakProd = p;
  }

  const spGainPeak = calculateSpGainFromEnergy(peakE, build.sp, config);
  const qGainPeak = calculateQuarksGain(peakE, config);
  const qPerMinPeak = qGainPeak.div(horizonSeconds / 60);

  return {
    label: build.label,
    horizon: horizonSeconds >= 3600 ? `${Math.round(horizonSeconds / 3600)}h` : `${horizonSeconds}s`,
    peakE: peakE.toExponential(2),
    peakProd: peakProd.toExponential(2),
    ml: engine.state.computerLevel,
    so: engine.state.facilityOptimizations,
    caps: engine.state.devices.capacitors,
    procs: engine.state.devices.processors,
    bp: engine.state.devices.backpropagator.owned,
    t100e9: engine.state.stats.run100e9Time != null ? `${engine.state.stats.run100e9Time.toFixed(1)}s` : "—",
    spGain: spGainPeak,
    qPerMin: qPerMinPeak.toExponential(2),
    m62: engine.state.science.milestone1e62Reached,
    iAmSpeed: engine.state.science.records.iAmSpeedUnlocked,
  };
}

function testIAmSpeedMathematicalFloor() {
  const e = new GameEngine({ config, developmentMode: false, enableAutosave: false });
  e.state.science.totalSp = 45;
  e.state.science.quarks = big("1e32");
  e.state.science.lifetimeQuarks = big("1e32");
  e.state.science.activePerks = "root a1 a2 a3 a4 a5 a6 a7 a8 a9 a10 a11 a12 a13 a14 e1 e2 e6 e8 e10 e11 e12 s1 s2".split(" ");
  e.state.scienceAutomation.masterEnabled = true;
  e.state.scienceAutomation.autoBuyerEnabled = true;
  e.setHotkeyState("A", true);
  e.tick(0.999);
  return {
    energyAt0999s: e.state.energy.toExponential(3),
    required: "1.000e+11",
    algorithmsAt0999s: e.state.algorithms.AImp.owned,
    unlocked: e.state.science.records.iAmSpeedUnlocked,
  };
}

const t0 = Date.now();
const results = [];

// 1 h across all 11 builds
for (const b of BUILDS) results.push(runScenario(b, 3600));

// 6 h across all active/auto builds (skip idle duplication)
for (const b of BUILDS.filter((x) => x.mode !== "idle")) results.push(runScenario(b, 21600));

// 24 h endurance runs on 25/35/45 SP builds
for (const b of BUILDS.filter((x) => (x.sp === 25 || x.sp === 35 || x.sp === 45) && x.mode !== "idle")) {
  results.push(runScenario(b, 86400));
}

// Exact 10 ms sub-tick Singularity burst benchmark (60 s wall-equivalent)
const speedBuild = BUILDS.find((b) => b.label.includes("Speedrunner"));
const exactBurst = runScenario(speedBuild, 60, { exactClock: true });
const iAmSpeedCheck = testIAmSpeedMathematicalFloor();
const elapsedMs = Date.now() - t0;

if (asJson) {
  console.log(JSON.stringify({ elapsedMs, results, exactBurst, iAmSpeedCheck }, null, 2));
} else {
  console.log(`=== SCIENCE ERA SOPHISTICATED LONG SIMULATIONS (real engine, completed in ${(elapsedMs / 1000).toFixed(2)}s) ===`);
  console.table(results);
  console.log("\n=== EXACT 10 ms SINGULARITY BURST (60s) ===");
  console.log(exactBurst);
  console.log("\n=== I AM SPEED MATHEMATICAL FLOOR CHECK (45 SP Speedrunner, Q=1e32, t=0.999s) ===");
  console.log(iAmSpeedCheck);
}
