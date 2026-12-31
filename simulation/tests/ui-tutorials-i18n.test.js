import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createInitialState, normalizeState } from "../../js/state.js";
import { GameEngine } from "../../js/engine.js";
import { big, getEnergyEquivalenceText } from "../../js/numeric.js";
import {
  MECHANICS_CATEGORIES,
  getDiscoveredMechanicsArticles,
  renderMechanicsArticleHtml,
  getMechanicsArticleTitle,
  getMechanicsCategoryLabel,
} from "../../js/mechanics-info.js";
import { getTooltipContent } from "../../js/ui-tooltip-content.js";
import { getLanguage, setLanguage, t, translateCopy, translateMessage, SUPPORTED_LANGUAGES } from "../../js/i18n.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const config = JSON.parse(await readFile(path.join(root, "config/game-config.json"), "utf8"));

test("Saved language wins over the browser preference and translated messages retain their values", () => {
  const originalLanguage = getLanguage();
  try {
    assert.equal(normalizeState(null, config).settings.language, "en");
    assert.equal(normalizeState(null, config, { fallbackLanguage: "pt-BR" }).settings.language, "pt-BR");
    assert.equal(normalizeState({ settings: { language: "en" } }, config, { fallbackLanguage: "pt-BR" }).settings.language, "en");
    assert.equal(normalizeState({ settings: { language: "pt-BR" } }, config).settings.language, "pt-BR");

    setLanguage("pt-BR");
    assert.equal(translateCopy`Buy Max (${7})`, "Comprar o máximo (7)");
    assert.match(translateMessage("Reached ML8 with 5/15 Transistors purchased."), /ML8.*5\/15.*Transistores/);
    assert.equal(getEnergyEquivalenceText(0), "A pulga está na linha de largada.");

    setLanguage("en");
    assert.equal(translateMessage("Reached ML8 with 5/15 Transistors purchased."), "Reached ML8 with 5/15 Transistors purchased.");
    assert.equal(getEnergyEquivalenceText(0), "The flea is on the starting line.");
  } finally {
    setLanguage(originalLanguage);
  }
});

test("§UI.1: Mechanics Guide button, borderless '?' icons, and Study Level placement", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  const cssSrc = await readFile(path.join(root, "css/game.css"), "utf8");

  assert.ok(uiSrc.includes("Mechanics Guide"), "Button & modal heading must be renamed to Mechanics Guide");
  assert.ok(!uiSrc.includes('<h3 class="tes-modal-title">Mechanics Info</h3>'), "Old Mechanics Info heading must be removed");
  assert.ok(cssSrc.includes(".btn-study-improve--first-discovery"), "First Study Level discovery pulse class must exist");
  assert.ok(cssSrc.includes("background: transparent;") && cssSrc.includes("border: none;"), "Help '?' button must be borderless");

  // Verify Study Level button appears left of duration, which appears left of progress circle in each study card
  for (const field of ["aimp", "aupg", "arec", "ared"]) {
    const impIdx = uiSrc.indexOf(`data-field="${field}-improve-btn"`);
    const durIdx = uiSrc.indexOf(`data-field="${field}-dur"`);
    const ringIdx = uiSrc.indexOf(`data-field="${field}-progress-ring"`);
    assert.ok(impIdx > 0 && durIdx > 0 && ringIdx > 0, `${field} improve, duration & ring controls must exist`);
    assert.ok(impIdx < durIdx && durIdx < ringIdx, `${field} order must be: Study Level -> duration -> progress ring`);
  }
});

test("§UI.2: ML2 automation narrative triggers only upon purchasing ARec AutoCalculator", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  const blockMatch = uiSrc.match(/if \(\s*!state\.narrative\.ml2AutomationCompleted[\s\S]*?showNarrativeModal\("ml2-automation"\)/);
  assert.ok(blockMatch, "ml2-automation trigger block must exist");
  const block = blockMatch[0];
  assert.ok(block.includes("arecAutoPurchased"), "Trigger must require legitimate ARec AutoCalculator purchase flag");
  assert.ok(!block.includes("0.4"), "Old 40% Data gate must be removed");
  assert.ok(!block.includes("chips?.owned"), "Earlier AutoCalculators must not trigger ml2-automation");
  assert.ok(!block.includes("facilityOptimizations"), "Legacy SO0 gate must not block later ARec AutoCalculator purchase");

  // Migration: returning player owning ARec AutoCalculator must not get retroactive modal
  const migrated = normalizeState({
    saveVersion: 7,
    computerLevel: 2,
    devices: { chips: { owned: 1, allocations: { AImp: 0, AUpg: 0, ARec: 1, ARed: 0 } } },
    stats: { gameTime: 100, totalPurchases: 1 },
  }, config);
  assert.equal(migrated.narrative.ml2AutomationCompleted, true);
});

test("§UI.3: WeakMap-based DOM write caches avoid overwriting browser-translated text", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  assert.ok(uiSrc.includes("const lastWrittenText = new WeakMap();"), "lastWrittenText WeakMap must exist");
  assert.ok(uiSrc.includes("const lastWrittenHtml = new WeakMap();"), "lastWrittenHtml WeakMap must exist");
  assert.ok(uiSrc.includes("const lastWrittenTitle = new WeakMap();"), "lastWrittenTitle WeakMap must exist");
  assert.ok(uiSrc.includes("function setElHtml("), "setElHtml helper must exist");
  assert.ok(uiSrc.includes("function setElTitle("), "setElTitle helper must exist");
});

test("§UI.4: Tutorials category at top of Guide, hidden until unlocked, dynamic conversion, migration", () => {
  assert.equal(MECHANICS_CATEGORIES[0].id, "tutorials", "Tutorials category must be at the top of the sidebar");

  const fresh = createInitialState(config);
  assert.equal(fresh.settings.autoOpenTutorials, true);
  assert.equal(fresh.discovery.tutorialsUnlocked.gettingStarted, false);
  assert.equal(fresh.discovery.tutorialsUnlocked.energyOrData, false);
  assert.equal(fresh.discovery.tutorialsUnlocked.infrastructure, false);

  const freshIds = new Set(getDiscoveredMechanicsArticles(fresh, config).map((a) => a.id));
  assert.ok(!freshIds.has("tutorial-getting-started"), "Locked Tutorial 1 must be hidden");
  assert.ok(!freshIds.has("tutorial-energy-or-data"), "Locked Tutorial 2 must be hidden");
  assert.ok(!freshIds.has("tutorial-infrastructure"), "Locked Tutorial 3 must be hidden");

  // Unlock all 3 and check rendering & controls
  fresh.discovery.tutorialsUnlocked.gettingStarted = true;
  fresh.discovery.tutorialsUnlocked.energyOrData = true;
  fresh.discovery.tutorialsUnlocked.infrastructure = true;

  for (const id of ["tutorial-getting-started", "tutorial-energy-or-data", "tutorial-infrastructure"]) {
    const html = renderMechanicsArticleHtml(id, fresh, config);
    assert.ok(html.includes("tes-mech-tutorial-pill"), `${id} must display TUTORIAL pill`);
    assert.ok(html.includes('data-mech-action="got-it"'), `${id} must have Got it button`);
    assert.ok(html.includes('data-mech-action="toggle-auto-open-tutorials"'), `${id} must have auto-open checkbox`);
  }

  // Tutorial 2 must reflect conversion factor dynamically
  const tut2Html = renderMechanicsArticleHtml("tutorial-energy-or-data", fresh, config);
  assert.ok(tut2Html.includes("12"), "Tutorial 2 must show current conversion factor");
  assert.ok(!tut2Html.includes("Each each"), "Typo 'Each each' must not appear");

  // Existing advanced player gets tutorials unlocked & autoOpened without retroactive popup
  const legacy = normalizeState({
    saveVersion: 7,
    computerLevel: 4,
    facilityOptimizations: 1,
    devices: { crcGadget: { owned: 1 } },
    stats: { gameTime: 900, highestComputerLevel: 5, totalPurchases: 8 },
  }, config);
  assert.equal(legacy.discovery.tutorialsUnlocked.gettingStarted, true);
  assert.equal(legacy.discovery.tutorialsAutoOpened.gettingStarted, true);
  assert.equal(legacy.discovery.tutorialsUnlocked.energyOrData, true);
  assert.equal(legacy.discovery.tutorialsAutoOpened.energyOrData, true);
  assert.equal(legacy.discovery.tutorialsUnlocked.infrastructure, true);
  assert.equal(legacy.discovery.tutorialsAutoOpened.infrastructure, true);
});

test("§UI.5: PT-BR localization switches cleanly with English fallback & persists across resets", () => {
  assert.ok(SUPPORTED_LANGUAGES.some((l) => l.code === "en"));
  assert.ok(SUPPORTED_LANGUAGES.some((l) => l.code === "pt-BR"));

  setLanguage("en");
  assert.equal(getLanguage(), "en");
  assert.equal(t("nav.mechanicsGuide", null, "Mechanics Guide"), "Mechanics Guide");
  assert.equal(t("missing.key.fallback", null, "Fallback EN"), "Fallback EN");

  setLanguage("pt-BR");
  assert.equal(getLanguage(), "pt-BR");
  assert.equal(t("nav.mechanicsGuide", null, "Mechanics Guide"), "Guia de Mecânicas");
  assert.equal(t("common.gotIt", null, "Got it"), "Entendi");
  assert.equal(t("missing.key.fallback", null, "Fallback EN"), "Fallback EN");
  assert.equal(getMechanicsCategoryLabel(MECHANICS_CATEGORIES[0]), "Tutoriais");
  assert.equal(translateCopy("Gross:"), "Bruta:");
  assert.equal(translateCopy("Capacitor"), "Capacitor");
  assert.equal(translateCopy`Upgrade (${1024} A.Red)`, "Melhorar (1024 A.Red)");
  assert.equal(
    translateMessage("Offline simulation: 4m recovered, +80 J net energy."),
    "Simulação offline: 4m de progresso recuperado, +80 J de Energia líquida.",
  );
  assert.equal(
    getMechanicsArticleTitle({ id: "tutorial-energy-or-data", title: "Energy or Data?" }),
    "Energia ou Dados?",
  );

  // Tooltips translate dynamically while keeping abbreviations
  const state = createInitialState(config);
  const energyTip = getTooltipContent("energy-summary", { state, config });
  assert.equal(energyTip.title, "Energia");
  assert.ok(energyTip.body.includes("Ver mecânicas completas"));

  // Language setting persists across game resets
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.settings.language = "pt-BR";
  engine.state.settings.autoOpenTutorials = false;
  engine.resetCurrentRun();
  assert.equal(engine.state.settings.language, "pt-BR");
  assert.equal(engine.state.settings.autoOpenTutorials, false);

  // Restore EN for subsequent tests
  setLanguage("en");
});

test("§UI.6: First Transistor Board grants 1 free AImp Transistor once, unlocks Tutorial 4, no dup on reload/migration", () => {
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.computerLevel = 2;
  engine.state.unlocks.devices = true;
  engine.state.unlocks.transistorBoard = true;
  engine.state.devices.chips.owned = 1;
  engine.state.devices.chips.allocations.AImp = 1;
  engine.state.energy = big("1e-6");

  assert.equal(engine.state.devices.transistorsPurchased, 0);
  assert.equal(engine.state.devices.transistorAllocations.AImp, 0);
  assert.equal(engine.state.discovery.firstTransistorBoardGranted, false);

  const bought = engine.purchaseElement("transistorBoard");
  assert.equal(bought, true);
  assert.equal(engine.state.devices.transistorBoard.owned, true);
  assert.equal(engine.state.devices.transistorsPurchased, 1, "First Board purchase must grant 1 complimentary Transistor");
  assert.equal(engine.state.devices.transistorAllocations.AImp, 1, "Complimentary Transistor must be installed on AImp");
  assert.equal(engine.state.discovery.firstTransistorBoardGranted, true);
  assert.equal(engine.state.discovery.tutorialsUnlocked.transistors, true);

  // Repeated purchase attempt cannot duplicate
  engine.purchaseElement("transistorBoard");
  assert.equal(engine.state.devices.transistorsPurchased, 1);

  // Reload/normalize cannot duplicate
  const reloaded = normalizeState(JSON.parse(JSON.stringify({
    ...engine.state,
    energy: engine.state.energy.toString(),
    peakEnergy: engine.state.peakEnergy.toString(),
    stats: { ...engine.state.stats, totalEnergyProduced: "0", totalEnergyProducedEra: "0", totalDecayLoss: "0", decayLossEra: "0", highestStoredEnergy: "0", highestGrossEnergyRate: "0" },
    science: { ...engine.state.science, quarks: "0", lifetimeQuarks: "0", totalQuarksSpentOnCells: "0", peakEnergySinceSynthesis: "0" },
  })), config);
  assert.equal(reloaded.devices.transistorsPurchased, 1);
  assert.equal(reloaded.discovery.firstTransistorBoardGranted, true);

  // Resetting run preserves firstTransistorBoardGranted so second Board purchase does NOT duplicate
  engine.resetCurrentRun();
  assert.equal(engine.state.discovery.firstTransistorBoardGranted, true);
  engine.state.energy = big("1e-6");
  engine.state.unlocks.transistorBoard = true;
  engine.state.devices.chips.owned = 1;
  engine.state.devices.chips.allocations.AImp = 1;
  assert.equal(engine.purchaseElement("transistorBoard"), true);
  assert.equal(engine.state.devices.transistorsPurchased, 0, "Subsequent Board purchase after reset must NOT duplicate free Transistor");

  // Legacy beta save with existing Board gets flag set & Tutorial 4 unlocked without popup
  const legacy = normalizeState({
    saveVersion: 7,
    computerLevel: 3,
    devices: { transistorBoard: { owned: true }, transistorsPurchased: 5, transistorAllocations: { AImp: 5, AUpg: 0, ARec: 0, ARed: 0 } },
    stats: { gameTime: 500, totalPurchases: 6 },
  }, config);
  assert.equal(legacy.devices.transistorsPurchased, 5);
  assert.equal(legacy.discovery.firstTransistorBoardGranted, true);
  assert.equal(legacy.discovery.tutorialsUnlocked.transistors, true);
  assert.equal(legacy.discovery.tutorialsAutoOpened.transistors, true);
});

test("§UI.7: Mechanics Guide bodies translate fully in PT-BR & Measure/Stats sit left of Settings in nav bar", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  const navMatch = uiSrc.match(/<nav class="tes-nav-bar"[\s\S]*?<\/nav>/);
  assert.ok(navMatch, "nav bar must exist");
  const navHtml = navMatch[0];
  const measureIdx = navHtml.indexOf('data-drawer="measure"');
  const statsIdx = navHtml.indexOf('data-drawer="stats"');
  const settingsIdx = navHtml.indexOf('id="nav-btn-settings"');
  assert.ok(measureIdx > 0 && statsIdx > 0 && settingsIdx > 0, "Measure, Stats, and Settings must all be in nav bar");
  assert.ok(measureIdx < statsIdx && statsIdx < settingsIdx, "Measure and Stats must sit immediately left of Settings");

  const utilMatch = uiSrc.match(/<div class="tes-utilities">[\s\S]*?<\/div>/);
  assert.ok(utilMatch && !utilMatch[0].includes('data-drawer="measure"') && !utilMatch[0].includes('data-drawer="stats"'), "Measure and Stats must be removed from top utilities bar");

  // Check PT-BR Mechanics Guide body translations
  const state = createInitialState(config);
  state.discovery.tutorialsUnlocked.transistors = true;
  state.unlocks.transistorBoard = true;
  setLanguage("pt-BR");
  try {
    const energyHtml = renderMechanicsArticleHtml("energy", state, config);
    assert.ok(energyHtml.includes("Objetivo") && energyHtml.includes("Como Funciona") && energyHtml.includes("Estratégia"), "Energy article headings must be translated in PT-BR");
    assert.ok(energyHtml.includes("O CRC usa seus algoritmos"), "Energy article body must be translated in PT-BR");

    state.discovery.machineLearningRevealed = true;
    const mlHtml = renderMechanicsArticleHtml("machine-learning", state, config);
    assert.ok(mlHtml.includes("primeira camada de prestígio"), "ML article body must be translated in PT-BR");

    const tut4Html = renderMechanicsArticleHtml("tutorial-transistors", state, config);
    assert.ok(tut4Html.includes("Sua Placa de Transistores vem com um"), "Tutorial 4 must be translated in PT-BR");
  } finally {
    setLanguage("en");
  }
});

test("§UI.8: Question mark icon replaces 'i' icon & CRC pop flag persists safely across migrations/resets", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  const cssSrc = await readFile(path.join(root, "css/game.css"), "utf8");
  const svgSrc = await readFile(path.join(root, "icons/icon-question.svg"), "utf8");

  assert.ok(svgSrc.includes("<svg") && svgSrc.includes("#4fd6ff"), "Question mark SVG must exist with cyan fill");
  assert.ok(uiSrc.includes("icon-question.svg"), "tesIconPath must route icon-info to icon-question.svg");
  assert.ok(cssSrc.includes(".tes-crc-production--pop"), "CRC production pop animation class must exist");
  assert.ok(cssSrc.includes("@keyframes tes-crc-rate-pop"), "CRC pop keyframes must exist");

  const fresh = createInitialState(config);
  assert.deepEqual(fresh.discovery.firstStudiesPurchased, {
    AImp: false, AUpg: false, ARec: false, ARed: false,
  });

  // Existing save with AImp & AUpg already produced must NOT retroactively pop on load
  const legacy = normalizeState({
    saveVersion: 7,
    computerLevel: 2,
    algorithms: { AImp: { owned: 10, produced: 50 }, AUpg: { owned: 1, produced: 2 }, ARec: { owned: 0, produced: 0 }, ARed: { owned: 0, produced: 0 } },
  }, config);
  assert.deepEqual(legacy.discovery.firstStudiesPurchased, {
    AImp: true, AUpg: true, ARec: false, ARed: false,
  });

  // Persists across resetCurrentRun
  const engine = new GameEngine({ config, developmentMode: false });
  engine.state.discovery.firstStudiesPurchased.AImp = true;
  engine.state.discovery.firstStudiesPurchased.AUpg = true;
  engine.resetCurrentRun();
  assert.equal(engine.state.discovery.firstStudiesPurchased.AImp, true);
  assert.equal(engine.state.discovery.firstStudiesPurchased.AUpg, true);
  assert.equal(engine.state.discovery.firstStudiesPurchased.ARec, false);
});

test("§UI.9: Dedicated lightweight tutorial modal, compact '?' icon, and SO card description", async () => {
  const uiSrc = await readFile(path.join(root, "js/ui.js"), "utf8");
  const cssSrc = await readFile(path.join(root, "css/game.css"), "utf8");
  const mechSrc = await readFile(path.join(root, "js/mechanics-info.js"), "utf8");

  // Compact ~30% smaller '?' icon (20px desktop, 21px mobile)
  assert.ok(cssSrc.includes("width: 20px;\n  height: 20px;") || cssSrc.includes("width: 20px;\r\n  height: 20px;"), "Desktop '?' icon should be 20x20px");
  assert.ok(cssSrc.includes("width: 21px;\n    height: 21px;") || cssSrc.includes("width: 21px;\r\n    height: 21px;"), "Mobile '?' icon should be 21x21px");

  // Dedicated tutorial modal (separate from Mechanics Guide)
  assert.ok(uiSrc.includes('id="tutorial-modal-overlay"'), "Dedicated tutorial modal overlay must exist");
  assert.ok(uiSrc.includes("showTutorialModal(articleId)"), "Auto-trigger must open dedicated tutorial modal");
  assert.ok(uiSrc.includes("data-tut-action=\"got-it\""), "Tutorial modal must have Got it button");
  assert.ok(uiSrc.includes("data-tut-action=\"close\""), "Tutorial modal must have close button");
  assert.ok(uiSrc.includes("data-tut-action=\"toggle-auto-open-tutorials\""), "Tutorial modal must have auto-show preference checkbox");
  assert.ok(mechSrc.includes("export function renderTutorialContentHtml("), "Shared tutorial content renderer must exist");
  assert.ok(cssSrc.includes(".tes-tutorial-modal") && cssSrc.includes("max-width: 480px;"), "Tutorial modal should be compact ~480px on desktop");

  // Setup Optimization short description
  assert.ok(uiSrc.includes('data-i18n="so.shortDesc"'), "SO card must display short description");
});
