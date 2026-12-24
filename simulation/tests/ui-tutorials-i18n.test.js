import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createInitialState, normalizeState } from "../../js/state.js";
import { GameEngine } from "../../js/engine.js";
import {
  MECHANICS_CATEGORIES,
  getDiscoveredMechanicsArticles,
  renderMechanicsArticleHtml,
  getMechanicsArticleTitle,
  getMechanicsCategoryLabel,
} from "../../js/mechanics-info.js";
import { getTooltipContent } from "../../js/ui-tooltip-content.js";
import { getLanguage, setLanguage, t, SUPPORTED_LANGUAGES } from "../../js/i18n.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const config = JSON.parse(await readFile(path.join(root, "config/game-config.json"), "utf8"));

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
  assert.ok(block.includes("allocations?.ARec"), "Trigger must require ARec AutoCalculator purchase");
  assert.ok(!block.includes("0.4"), "Old 40% Data gate must be removed");
  assert.ok(!block.includes("chips?.owned"), "Earlier AutoCalculators must not trigger ml2-automation");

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
