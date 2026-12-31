import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameEngine } from "../../js/engine.js";
import { big } from "../../js/numeric.js";
import { getNarrative } from "../../js/narratives.js";
import { setLanguage } from "../../js/i18n.js";
import { renderMechanicsArticleHtml } from "../../js/mechanics-info.js";
import { createInitialState, normalizeState, isMachineLearningRevealed, isEnergyObjectiveRevealed } from "../../js/state.js";
import { calculatePlayedTimeStudyMultiplier } from "../../js/formulas.js";
import { createTelemetryClient } from "../../js/telemetry.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const config = JSON.parse(await readFile(path.join(root, "config/game-config.json"), "utf8"));

const stripHtml = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

test("§OCP.1: All approved English narrative scenes match exact wording", () => {
  setLanguage("en");
  const base = createInitialState(config);

  const intro = getNarrative("intro");
  assert.equal(intro.pages.length, 2);
  const introP1 = stripHtml(intro.pages[0](base));
  assert.equal((introP1.match(/A soft female voice fills the air\./g) || []).length, 1);
  assert.equal(
    stripHtml(intro.pages[1](base)),
    `"You see that device on the screen? The Cosmic Radiation Condenser. It seems to capture radiation from space and convert it into energy, based on an algorithm. Improve the algorithm to improve energy production."`,
  );

  const firstAimp = getNarrative("first-aimp");
  const firstAimpHtml = firstAimp.pages[0](base);
  assert.ok(firstAimpHtml.includes("<strong>1e-15 Joules per second?</strong>"));
  assert.equal(
    stripHtml(firstAimpHtml),
    `A stored energy counter starts to load on the screen. 1e-15 Joules per second? That’s 15 decimal places! That's 0.000000000000001 Joules per second. "Just too little. You will need a whole lot more energy to move further. Improve your algorithm 12 times."`,
  );

  const aupg = getNarrative("aupg-discovery");
  const aupgHtml = aupg.pages[0](base);
  assert.ok(aupgHtml.includes("<strong>5e-12 J</strong>"));
  assert.ok(aupgHtml.includes('class="tes-narrative-note"'));
  assert.equal(
    stripHtml(aupgHtml),
    `"You improved your algorithm 12 times. You learned so much that you can now upgrade it with a higher-level study. Try it and go for 5e-12 J of stored energy." Higher-level studies cost 12 algorithms from the previous tier, but produce way more energy through a better algorithm.`,
  );

  const arec = getNarrative("arec-discovery");
  const arecDefault = createInitialState(config);
  arecDefault.narrative.aRecVariant = "default";
  assert.equal(
    stripHtml(arec.pages[0](arecDefault)),
    `"You upgraded your algorithm 12 times. You learned so much that you can now recalculate it with a higher-level study. Try it and go for 5e-12 J of stored energy." Higher-level studies cost 12 algorithms from the previous tier, but produce way more energy through a better algorithm. You may lose some Data (XP) along the way, though.`,
  );
  const arecReached = createInitialState(config);
  arecReached.narrative.aRecVariant = "energy-already-reached";
  assert.equal(
    stripHtml(arec.pages[0](arecReached)),
    `"You upgraded your algorithm 12 times. You learned so much that you can now recalculate it with a higher-level study. You've already stored enough energy. Let's see what happens when you recalculate your algorithm." Higher-level studies cost 12 algorithms from the previous tier, but produce way more energy through a better algorithm. You may lose some Data (XP) along the way, though.`,
  );

  const mlOnline = getNarrative("ml-online");
  assert.equal(mlOnline.pages.length, 2);
  assert.equal(
    stripHtml(mlOnline.pages[0](base)),
    `A new panel previously showing "Low Power" flickers beside the main screen. It finally lights up. "Machine Learning systems online." The voice echoes again. "Finally. Your studies produce data. You can call it experience, if you will. With enough data, you can perform a Machine Learning and improve your computer level. That will reset all your studies, but will also make them stronger."`,
  );
  assert.equal(
    stripHtml(mlOnline.pages[1](base)),
    `"Just be careful. Higher-level studies produce way more energy, but provide less data than the 12 studies they consume. In other words, when you convert studies into higher ones, you gain energy, but lose data." For example, 12 Algorithm Improvements provide 12 Data. Converting them into an Algorithm Upgrade increases energy production, but leaves you with only 9 Data.`,
  );

  const firstMl = getNarrative("first-ml");
  assert.equal(
    stripHtml(firstMl.pages[0](base)),
    `A new progress bar appears on the screen. "Total Stored Energy Required." Required for... what? Looks like you'll have to find out. "Your algorithms are stronger now. And it seems you finally have enough resources to start improving your equipment. Take a look at your Devices."`,
  );

  const firstDevices = getNarrative("first-devices");
  assert.equal(
    stripHtml(firstDevices.pages[0](base)),
    `"Now things should start getting interesting. You can spend energy on devices to accelerate your studies, improve energy production and even automate some of your tasks. What you choose to improve first is entirely up to you." Use the "?" buttons or the Mechanics Guide to learn more.`,
  );

  const firstBoard = getNarrative("first-transistor-board");
  const firstBoardHtml = firstBoard.pages[0](base);
  assert.ok(!firstBoardHtml.includes("I've installed a transistor for you."));
  assert.equal(
    stripHtml(firstBoardHtml),
    `"Your Transistor Board comes with a transistor already installed. It should make your Algorithm Improvements a little faster. You can install more of them and redistribute them between your studies. Try different arrangements. You might be surprised by what a little optimization can do." Install Transistors in the Energy tab. Use Reassign on your Transistor Board to move them between Studies.`,
  );

  const ml3 = getNarrative("ml3-reveal");
  assert.equal(ml3.pages.length, 2);
  assert.equal(
    stripHtml(ml3.pages[0](base)),
    `You feel observed. You look around, but there are no cameras in sight. The soft voice echoes again. "You might be wondering what we're simulating here, aren't you?" "But perhaps you should be asking yourself a different question..." "What happens when a computer learns enough to optimize itself?"`,
  );
  assert.equal(
    stripHtml(ml3.pages[1](base)),
    `"By now, you've probably realized that reaching the required amount of stored energy won't be an easy task. You'll need to improve your system and choose your strategies carefully. Fortunately, your computer is now capable of performing Setup Optimizations. Your first one will require Facility Level 6. Let's see how far you can go." A Setup Optimization resets your Studies and Devices while preserving your Facility Level and permanently improving Device efficiency within this run. Each subsequent optimization requires three additional levels.`,
  );

  const so1 = getNarrative("so1");
  const so1Text = stripHtml(so1.pages[0](base));
  assert.ok(so1Text.startsWith("The soft voice echoes again."));
  assert.ok(!so1Text.includes("Out of nowhere"));
});

test("§OCP.2: PT-BR narratives and updated tutorial articles render cleanly", () => {
  const st = createInitialState(config);
  st.discovery.tutorialsUnlocked.gettingStarted = true;
  st.discovery.tutorialsUnlocked.energyOrData = true;
  st.discovery.tutorialsUnlocked.infrastructure = true;

  setLanguage("en");
  try {
    const gsEn = stripHtml(renderMechanicsArticleHtml("tutorial-getting-started", st, config));
    assert.ok(!gsEn.includes("1e-15"));
    assert.ok(!gsEn.includes("0.000000000000001"));
    assert.ok(gsEn.includes("Your first objective: improve the algorithm."));
    assert.ok(gsEn.includes('Use the "?" buttons or the Mechanics Guide to learn more.'));

    const edEn = stripHtml(renderMechanicsArticleHtml("tutorial-energy-or-data", st, config));
    assert.ok(edEn.includes("consumes 12 algorithms from the previous tier"));
    assert.ok(edEn.includes("However, converting algorithms also reduces your available Data."));

    // When s3 makes AUpg yield >= 12 * AImp data, conditional wording must stay accurate
    st.science.activePerks = ["s3"];
    st.science.activePerks = ["s10", "q3"];
    st.science.quarks = big("1e20");
    const edMod = stripHtml(renderMechanicsArticleHtml("tutorial-energy-or-data", st, config));
    assert.ok(edMod.includes("consumes 8 algorithms"));
    assert.ok(edMod.includes("no longer reduces your available Data"));

    setLanguage("pt-BR");
    const firstAimpPt = stripHtml(getNarrative("first-aimp").pages[0](st));
    assert.ok(firstAimpPt.includes("0,000000000000001"));
    const so1Pt = stripHtml(getNarrative("so1").pages[0](st));
    assert.ok(so1Pt.startsWith("A voz suave ecoa novamente."));
    const mlOnlinePt = stripHtml(getNarrative("ml-online").pages[1](st));
    assert.ok(mlOnlinePt.includes("apenas 9 Dados"));
    const gsPt = stripHtml(renderMechanicsArticleHtml("tutorial-getting-started", st, config));
    assert.ok(!gsPt.includes("0,000000000000001"));
    assert.ok(gsPt.includes("Guia de Mecânicas"));
  } finally {
    setLanguage("en");
  }
});

test("§OCP.3: Pointer hold matches keyboard hold speed, isolates sources, and counts 5 completed manual Studies for hotkey hint", () => {
  // Equal simulated duration: pointer hold vs keyboard hold produce identical count
  const ePointer = new GameEngine({ config, persistSaves: false });
  ePointer.save = () => ({ ok: true });
  ePointer.startContinuousStudy("AImp", "pointer");
  ePointer.tick(5);
  ePointer.stopContinuousStudy("AImp", "pointer");

  const eKey = new GameEngine({ config, persistSaves: false });
  eKey.save = () => ({ ok: true });
  eKey.setHotkeyState("A", true, "keyboard");
  eKey.tick(5);
  eKey.setHotkeyState("A", false, "keyboard");

  assert.equal(ePointer.state.algorithms.AImp.produced, eKey.state.algorithms.AImp.produced);
  assert.equal(ePointer.state.discovery.holdToStudyUsed, false, "Pointer hold MUST NOT mark keyboard hotkey as used");
  assert.equal(ePointer.state.discovery.hotkeyHintShown, true, "5+ completions during one pointer hold trigger hotkey hint");
  assert.equal(ePointer.pendingHotkeyHintTarget, "AImp");
  assert.equal(eKey.state.discovery.holdToStudyUsed, true, "Keyboard hotkey MUST mark holdToStudyUsed");
  assert.equal(eKey.state.discovery.hotkeyHintShown, false, "Actual keyboard hotkey suppresses beginner hint");

  // Mixed 3 clicks + 2 pointer hold completions trigger hint on the 5th completion
  const eMix = new GameEngine({ config, persistSaves: false });
  eMix.save = () => ({ ok: true });
  for (let i = 0; i < 3; i += 1) {
    eMix.startManualStudy("AImp", 1, { source: "button" });
    eMix.tick(0.5);
  }
  assert.equal(eMix.state.discovery.manualStudyClicks, 3);
  assert.equal(eMix.state.discovery.hotkeyHintShown, false);

  eMix.startContinuousStudy("AImp", "pointer");
  eMix.tick(0.5);
  assert.equal(eMix.state.discovery.manualStudyClicks, 4);
  assert.equal(eMix.state.discovery.hotkeyHintShown, false);
  eMix.tick(0.5);
  assert.equal(eMix.state.discovery.manualStudyClicks, 5);
  assert.equal(eMix.state.discovery.hotkeyHintShown, true);
  assert.equal(eMix.pendingHotkeyHintTarget, "AImp");

  // AutoCalculator completions do NOT count toward the hint
  const eAuto = new GameEngine({ config, persistSaves: false });
  eAuto.save = () => ({ ok: true });
  eAuto.state.devices.chips.owned = 1;
  eAuto.state.devices.chips.allocations.AImp = 1;
  eAuto.tick(10);
  assert.equal(eAuto.state.discovery.manualStudyClicks, 0);
  assert.equal(eAuto.state.discovery.hotkeyHintShown, false);

  // Releasing pointer does NOT cancel an independently held keyboard key for the same Study
  const eOverlap = new GameEngine({ config, persistSaves: false });
  eOverlap.save = () => ({ ok: true });
  eOverlap.startContinuousStudy("AImp", "pointer");
  eOverlap.setHotkeyState("A", true, "keyboard");
  eOverlap.stopContinuousStudy("AImp", "pointer");
  assert.equal(eOverlap.continuousStudyTargets.has("AImp"), true);
  const before = eOverlap.state.algorithms.AImp.produced;
  eOverlap.tick(1);
  assert.ok(eOverlap.state.algorithms.AImp.produced > before);
});

test("§OCP.4: Discovery order, ML gating, ARec AutoCalculator in SO1+, and migration idempotency", () => {
  const engine = new GameEngine({ config, persistSaves: false });
  engine.save = () => ({ ok: true });
  assert.equal(engine.state.unlocks.AUpg, false);
  assert.equal(engine.state.unlocks.ARec, false);
  assert.equal(isMachineLearningRevealed(engine.state), false);
  assert.equal(isEnergyObjectiveRevealed(engine.state), false);

  // First AImp records rate & completion
  engine.startManualStudy("AImp", 1, { source: "button" });
  engine.tick(0.5);
  assert.equal(engine.state.discovery.firstImprovementCompleted, true);
  assert.equal(engine.state.narrative.firstAImpRate, 1e-15);

  // Energy reached BEFORE ARec -> still hidden
  engine.state.energy = big("5e-12");
  engine.state.stats.highestStoredEnergy = big("5e-12");
  engine.tick(0.05);
  assert.equal(isMachineLearningRevealed(engine.state), false);
  assert.equal(engine.runMachineLearning(), false);

  // ARec AutoCalculator purchase in SO1+ still sets arecAutoPurchased
  engine.state.facilityOptimizations = 1;
  engine.state.computerLevel = 2;
  engine.state.unlocks.devices = true;
  engine.state.unlocks.ARec = true;
  engine.state.energy = big("1e-6");
  assert.equal(engine.purchaseElement("autoCalculator_ARec", 1), true);
  assert.equal(engine.state.discovery.arecAutoPurchased, true);

  // Legacy migration is idempotent and does not interrupt existing players
  const rawLegacy = {
    saveVersion: 7,
    computerLevel: 6,
    facilityOptimizations: 1,
    energy: "1e-5",
    stats: { gameTime: 3600, highestComputerLevel: 6, totalMachineLearnings: 5, totalFacilityOptimizations: 1 },
    devices: { transistorBoard: { owned: true }, transistorsPurchased: 4, transistorAllocations: { AImp: 4, AUpg: 0, ARec: 0, ARed: 0 } },
    science: { unlocked: true, totalSp: 2, activePerks: ["played-time"], synthesisCount: 1, automationV7Migrated: true },
  };
  const m1 = normalizeState(rawLegacy, config);
  const m2 = normalizeState(JSON.parse(JSON.stringify(m1)), config);
  assert.deepEqual(m1.narrative, m2.narrative);
  assert.equal(m1.narrative.firstAImpCompleted, true);
  assert.equal(m1.narrative.aUpgDiscoveryCompleted, true);
  assert.equal(m1.narrative.aRecDiscoveryCompleted, true);
  assert.equal(m1.narrative.mlOnlineCompleted, true);
  assert.equal(m1.narrative.firstMlCompleted, true);
  assert.equal(m1.narrative.firstDevicesCompleted, true);
  assert.equal(m1.narrative.firstTransistorBoardCompleted, true);
  assert.equal(m1.narrative.ml2AutomationCompleted, true);
  assert.equal(m1.narrative.ml3NarrativeCompleted, true);
  assert.equal(m1.narrative.so1Completed, true);
  assert.ok(m1.narrative.storyHistory.includes("ml-online"));
  assert.ok(m1.narrative.storyHistory.includes("first-transistor-board"));

  // Preserved balance constants & played-time perk
  assert.equal(config.dataXP.machineLearning.baseRequirement, 281);
  assert.equal(config.dataXP.machineLearning.earlyPressureCoeff, 0.55);
  assert.equal(config.studyImprove.speedCoefficient, 1.0);
  assert.deepEqual(config.studyImprove.initialMilestones, [21, 36, 99]);
  assert.equal(config.studyImprove.milestoneGrowthFactor, 1.8);
  assert.equal(config.energyEraProgress.targetStoredEnergy, 1e11);
  assert.equal(calculatePlayedTimeStudyMultiplier(m1), 1 + 8 * Math.log1p(1));
});

test("§OCP.5: New telemetry milestones are allowlisted and deduplicated", () => {
  const mem = new Map();
  const storage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  const engine = new GameEngine({ config, persistSaves: false });
  const tel = createTelemetryClient(engine, config, { storage, fetchImpl: async () => ({ ok: true, status: 201, json: async () => ({}) }) });
  tel.accept();
  for (const key of [
    "first_aimp",
    "aupg_discovered",
    "arec_discovered",
    "ml_discovered",
    "first_ml",
    "first_pointer_continuous_study",
    "fifth_manual_study",
  ]) {
    assert.equal(tel.recordMilestone(key, {}), true, `${key} should be accepted`);
    assert.equal(tel.recordMilestone(key, {}), false, `${key} should deduplicate`);
  }
});
