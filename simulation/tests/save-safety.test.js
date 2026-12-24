import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GameEngine } from "../../js/engine.js";
import { createInitialState, serializeState, SAVE_VERSION } from "../../js/state.js";
import { big } from "../../js/numeric.js";
import {
  getStorage,
  getSaveKey,
  getSaveBackupKey,
  loadState,
  saveState,
  importSaveJson,
  exportSaveCode,
  importSaveCode,
  deleteAllStates,
  clearExplicitReset,
} from "../../js/save-system.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, "../../config/game-config.json"), "utf8"));

function resetStorage() {
  const s = getStorage();
  s.clear();
  clearExplicitReset(false);
  clearExplicitReset(true);
}

test("§SAFE.1: Accidental empty v7 primary recovers meaningful progress from v7.backup", () => {
  resetStorage();
  const storage = getStorage();

  const good = createInitialState(config);
  good.computerLevel = 9;
  good.facilityOptimizations = 2;
  good.energy = big("5e9");
  good.science.unlocked = true;
  good.science.totalSp = 9;
  good.science.quarks = big("5000");
  good.science.activePerks = ["root", "e1", "s1"];
  good.stats.gameTime = 3600;
  storage.setItem(getSaveBackupKey(false), serializeState(good));

  // Simulate accidental empty v7 primary (no explicit reset marker)
  const empty = createInitialState(config);
  storage.setItem(getSaveKey(false), serializeState(empty));

  const loaded = loadState(config, false);
  assert.equal(loaded.science.totalSp, 9);
  assert.equal(loaded.science.quarks.toString(), "5000");
  assert.deepEqual(loaded.science.activePerks, ["root", "e1", "s1"]);
  assert.equal(loaded.computerLevel, 9);
  assert.equal(loaded.facilityOptimizations, 2);
});

test("§SAFE.2: Accidental empty v7 primary falls back to legacy v6 save with progress when no backup exists", () => {
  resetStorage();
  const storage = getStorage();

  const legacyV6 = {
    saveVersion: 6,
    energy: "8e10",
    computerLevel: 12,
    facilityOptimizations: 2,
    science: {
      unlocked: true,
      decayActive: true,
      totalSp: 9,
      activePerks: ["root", "e1", "e2", "s1"],
      synthesisCount: 3,
      quarks: "5000",
    },
    stats: { gameTime: 7200 },
  };
  storage.setItem("the-eternal-simulation.save.v6", JSON.stringify(legacyV6));
  storage.setItem(getSaveKey(false), serializeState(createInitialState(config)));

  const loaded = loadState(config, false);
  assert.equal(loaded.science.totalSp, 9);
  assert.equal(loaded.science.unlocked, true);
  assert.equal(loaded.computerLevel, 12);
});

test("§SAFE.3: Explicit resetAllProgress stays reset and does NOT resurrect old backup", () => {
  resetStorage();
  const engine = new GameEngine({ config, enableAutosave: false });
  engine.state.computerLevel = 8;
  engine.state.science.unlocked = true;
  engine.state.science.totalSp = 5;
  engine.state.achievements = { smart_computers: "2026-01-01T00:00:00.000Z" };
  engine.quicksave();
  engine.save();
  engine.save(); // rotate into backup

  engine.resetAllProgress();
  const loaded = loadState(config, false);
  assert.equal(loaded.computerLevel, 1);
  assert.equal(loaded.science.unlocked, false);
  assert.equal(loaded.science.totalSp, 0);
  assert.deepEqual(loaded.achievements, {});
  assert.equal(engine.hasQuicksave(), false);
});

test("§SAFE.4: saveState rejects invalid/NaN energy and preserves valid primary & backup", () => {
  resetStorage();
  const good = createInitialState(config);
  good.computerLevel = 7;
  good.science.totalSp = 4;
  good.science.unlocked = true;
  assert.equal(saveState(good, false).ok, true);

  const bad = createInitialState(config);
  bad.energy = NaN;
  const res = saveState(bad, false);
  assert.equal(res.ok, false);

  const loaded = loadState(config, false);
  assert.equal(loaded.computerLevel, 7);
  assert.equal(loaded.science.totalSp, 4);
});

test("§SAFE.5: importSaveJson rejects malformed JSON cleanly and preserves Science Era fields on valid import", () => {
  resetStorage();
  const existing = createInitialState(config);
  existing.computerLevel = 5;
  saveState(existing, false);

  assert.equal(importSaveJson("{not json", config, false).ok, false);
  assert.equal(loadState(config, false).computerLevel, 5);

  const sciV7 = createInitialState(config);
  sciV7.saveVersion = SAVE_VERSION;
  sciV7.computerLevel = 11;
  sciV7.facilityOptimizations = 2;
  sciV7.science.unlocked = true;
  sciV7.science.totalSp = 9;
  sciV7.science.quarks = big("5000");
  sciV7.science.activePerks = ["root", "s1", "e1"];
  const imp = importSaveJson(serializeState(sciV7), config, false);
  assert.equal(imp.ok, true);

  // Double reload keeps everything identical
  const r1 = loadState(config, false);
  const r2 = loadState(config, false);
  assert.equal(r1.science.totalSp, 9);
  assert.equal(r2.science.totalSp, 9);
  assert.equal(r2.science.quarks.toString(), "5000");
  assert.deepEqual(r2.science.activePerks, ["root", "s1", "e1"]);
});

test("§SAFE.6: exportSaveCode/importSaveCode round-trip, checksum integrity, and autosave interval setting", () => {
  resetStorage();
  const engine = new GameEngine({ config, enableAutosave: true });
  engine.state.computerLevel = 8;
  engine.state.science.unlocked = true;
  engine.state.science.totalSp = 6;
  engine.state.science.quarks = big("12345");
  engine.state.science.activePerks = ["root", "e1"];
  assert.equal(engine.setAutosaveInterval(30), true);
  assert.equal(engine.getAutosaveInterval(), 30);
  assert.equal(engine.setAutosaveInterval(0), true);
  assert.equal(engine.getAutosaveInterval(), 0);
  assert.equal(engine.setAutosaveInterval(10), true);

  const code = exportSaveCode(engine.state);
  assert.ok(code.startsWith("TES1:"), "Save code must use TES1: prefix");

  // Tampered checksum rejected without overwriting save
  const tampered = code.slice(0, -2) + (code.endsWith("AA") ? "BB" : "AA");
  assert.equal(importSaveCode(tampered, config, false).ok, false);
  assert.equal(importSaveCode("NOTACODE", config, false).ok, false);

  // Valid round-trip preserves Science & settings
  const res = importSaveCode(code, config, false);
  assert.equal(res.ok, true);
  assert.equal(res.state.computerLevel, 8);
  assert.equal(res.state.science.totalSp, 6);
  assert.equal(res.state.science.quarks.toString(), "12345");
  assert.equal(res.state.settings.autosaveIntervalSeconds, 10);
});
