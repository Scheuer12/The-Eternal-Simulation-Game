/**
 * save-system.js
 * Robust persistence and snapshot facilities for The Eternal Simulation.
 * Supports primary saves, automatic backups, pre-migration backups, recovery,
 * and strictly single-depth Quicksave / Quick Restore.
 */

import { normalizeState, serializeState, serializeSnapshot, SAVE_VERSION } from "./state.js";
import { isValidBig } from "./numeric.js";

const NORMAL_SAVE_PREFIX = "the-eternal-simulation.save";
const DEVELOPMENT_SAVE_PREFIX = "the-eternal-simulation.development";
const QUICKSAVE_KEY = "the-eternal-simulation.quicksave";

const SAVE_MODES = [
  { id: "normal", label: "Normal", developmentMode: false },
  { id: "development", label: "Development", developmentMode: true },
];

let lastSaveError = null;

const memoryStorage = new Map();
const fallbackStorage = {
  getItem: (key) => memoryStorage.get(key) ?? null,
  setItem: (key, val) => memoryStorage.set(key, String(val)),
  removeItem: (key) => memoryStorage.delete(key),
  clear: () => memoryStorage.clear(),
  key: (index) => Array.from(memoryStorage.keys())[index] ?? null,
  get length() {
    return memoryStorage.size;
  },
};
export function getStorage() {
  if (typeof localStorage !== "undefined") return localStorage;
  return fallbackStorage;
}

function getSavePrefix(developmentMode) {
  return developmentMode ? DEVELOPMENT_SAVE_PREFIX : NORMAL_SAVE_PREFIX;
}

export function getSaveKey(developmentMode) {
  return `${getSavePrefix(developmentMode)}.v${SAVE_VERSION}`;
}

export function getSaveBackupKey(developmentMode) {
  return `${getSaveKey(developmentMode)}.backup`;
}

export function getPreMigrationBackupKey(developmentMode, legacyVersion) {
  return `${getSavePrefix(developmentMode)}.pre-migration.v${legacyVersion}`;
}

export function getExplicitResetKey(developmentMode) {
  return `${getSavePrefix(developmentMode)}.explicit-reset`;
}

export function markExplicitReset(developmentMode = false) {
  try {
    getStorage().setItem(getExplicitResetKey(developmentMode), String(Date.now()));
  } catch {
    // ignore storage quota errors on marker flag
  }
}

export function clearExplicitReset(developmentMode = false) {
  try {
    getStorage().removeItem(getExplicitResetKey(developmentMode));
  } catch {
    // ignore
  }
}

function wasExplicitlyReset(developmentMode = false) {
  try {
    return Boolean(getStorage().getItem(getExplicitResetKey(developmentMode)));
  } catch {
    return false;
  }
}

function hasMeaningfulProgress(raw) {
  if (!raw || typeof raw !== "object") return false;
  if ((Number(raw.computerLevel) || 1) > 1) return true;
  if ((Number(raw.facilityOptimizations) || 0) > 0) return true;
  if (raw.science?.unlocked) return true;
  if ((Number(raw.science?.totalSp) || 0) > 0) return true;
  if ((Number(raw.science?.synthesisCount) || 0) > 0) return true;
  if ((Number(raw.stats?.totalPurchases) || 0) > 0) return true;
  if ((Number(raw.stats?.gameTime) || 0) > 60) return true;
  return false;
}

export function getLastSaveError() {
  return lastSaveError;
}

function getSaveKeysForMode(developmentMode) {
  const prefix = `${getSavePrefix(developmentMode)}.v`;
  const keys = [];
  const storage = getStorage();

  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(prefix)) keys.push(key);
  }

  return keys;
}

function tryParseJson(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getPreMigrationSaveRaw(developmentMode = false) {
  const storage = getStorage();
  const prefix = `${getSavePrefix(developmentMode)}.pre-migration.v`;
  let latestKey = null;
  let latestVer = -1;
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key || !key.startsWith(prefix)) continue;
    const ver = Number(key.slice(prefix.length));
    if (Number.isFinite(ver) && ver > latestVer) {
      latestVer = ver;
      latestKey = key;
    }
  }
  return latestKey ? storage.getItem(latestKey) : null;
}

export function loadState(config, developmentMode, { fallbackLanguage = "en" } = {}) {
  const storage = getStorage();
  const saveKey = getSaveKey(developmentMode);
  lastSaveError = null;
  try {
    const primaryRaw = storage.getItem(saveKey);
    const backupRaw = storage.getItem(getSaveBackupKey(developmentMode));
    const primaryCandidate = tryParseJson(primaryRaw);
    const backupCandidate = tryParseJson(backupRaw);
    const explicitReset = wasExplicitlyReset(developmentMode);

    const primaryNeedsRecovery =
      primaryCandidate?.saveVersion === SAVE_VERSION &&
      !isValidBig(primaryCandidate.energy);

    // Protect against accidental empty primary (e.g. written after a previous failed load/migration)
    const primaryAccidentallyEmpty =
      !explicitReset &&
      primaryCandidate?.saveVersion === SAVE_VERSION &&
      !hasMeaningfulProgress(primaryCandidate);

    const preferBackupOverEmpty =
      primaryAccidentallyEmpty &&
      backupCandidate?.saveVersion === SAVE_VERSION &&
      hasMeaningfulProgress(backupCandidate);

    const candidates = (primaryNeedsRecovery || preferBackupOverEmpty)
      ? [
          [backupRaw, true],
          [primaryRaw, false],
        ]
      : [
          [primaryRaw, false],
          [backupRaw, true],
        ];

    // Before accepting an empty primary (without explicit reset), check if a legacy version holds real progress!
    let emptyPrimaryFallback = null;
    for (const [raw, isBackup] of candidates) {
      if (!raw) continue;

      try {
        const candidate = JSON.parse(raw);
        if (candidate?.saveVersion === SAVE_VERSION) {
          const state = normalizeState(candidate, config, { fallbackLanguage });
          if (primaryAccidentallyEmpty && !hasMeaningfulProgress(candidate) && !isBackup) {
            emptyPrimaryFallback = state;
            continue;
          }
          if (isBackup) {
            const writeRes = saveState(state, developmentMode);
            if (!writeRes.ok) {
              lastSaveError = writeRes.error;
            }
          }
          return state;
        }
      } catch (error) {
        lastSaveError = error?.message || String(error);
        console.warn(
          isBackup
            ? "The backup save could not be loaded."
            : "The save could not be loaded; trying its backup.",
          error,
        );
      }
    }

    // Check for previous save versions (including pre-migration backups) and migrate once safely.
    // NEVER discard a successfully migrated state just because storage.setItem hits QuotaExceededError!
    for (let v = SAVE_VERSION - 1; v >= 1; v -= 1) {
      const legacyKey = `${getSavePrefix(developmentMode)}.v${v}`;
      const legacyBackupKey = `${legacyKey}.backup`;
      const preMigFallbackKey = getPreMigrationBackupKey(developmentMode, v);
      for (const key of [legacyKey, legacyBackupKey, preMigFallbackKey]) {
        const raw = storage.getItem(key);
        if (!raw) continue;
        let candidate;
        let state;
        try {
          candidate = JSON.parse(raw);
          if (!candidate?.saveVersion || candidate.saveVersion >= SAVE_VERSION) continue;
          state = normalizeState(candidate, config, { isLegacyMigration: true, fallbackLanguage });
        } catch (error) {
          lastSaveError = error?.message || String(error);
          console.warn(`Legacy save ${key} could not be parsed.`, error);
          continue;
        }

        // Best-effort pre-migration backup (compact if full)
        const preMigKey = getPreMigrationBackupKey(developmentMode, candidate.saveVersion);
        if (key !== preMigKey && !storage.getItem(preMigKey)) {
          try {
            storage.setItem(preMigKey, raw);
          } catch (backupErr) {
            const msg = `Pre-migration backup warning: ${backupErr?.message || backupErr}`;
            lastSaveError = msg;
            console.warn(msg);
          }
        }

        // Persist migrated save; if quota is exceeded, trim auditLogs & retry, and ALWAYS return `state`!
        let serialized = serializeState(state);
        try {
          JSON.parse(serialized);
          storage.setItem(saveKey, serialized);
          lastSaveError = null;
        } catch (writeErr) {
          try {
            reclaimLegacyStorageSpace(developmentMode, { aggressive: false });
            const compact = { ...state, auditLogs: Array.isArray(state.auditLogs) ? state.auditLogs.slice(-20) : [] };
            serialized = serializeState(compact);
            JSON.parse(serialized);
            storage.setItem(saveKey, serialized);
            state.auditLogs = compact.auditLogs;
            lastSaveError = null;
          } catch (retryErr) {
            try {
              reclaimLegacyStorageSpace(developmentMode, { aggressive: true });
              const minimal = { ...state, auditLogs: [], quicksaveSnapshot: null };
              serialized = serializeState(minimal);
              storage.setItem(saveKey, serialized);
              state.auditLogs = [];
              state.quicksaveSnapshot = null;
              lastSaveError = null;
            } catch (finalErr) {
              // Still return the valid migrated in-memory state instead of wiping to Level 1!
              lastSaveError = `Migration save warning: ${finalErr?.message || retryErr?.message || writeErr?.message || finalErr}`;
              console.warn(lastSaveError);
            }
          }
        }
        return state;
      }
    }

    if (emptyPrimaryFallback) {
      return emptyPrimaryFallback;
    }

    return normalizeState(null, config, { fallbackLanguage });
  } catch (error) {
    lastSaveError = error?.message || String(error);
    console.warn("The save could not be accessed.", error);
    return normalizeState(null, config, { fallbackLanguage });
  }
}

export function saveState(state, developmentMode) {
  const storage = getStorage();
  try {
    if (!state) {
      const errMsg = "Cannot save empty state.";
      lastSaveError = errMsg;
      return { ok: false, error: errMsg, bytes: 0 };
    }
    if (!isValidBig(state.energy)) {
      const errMsg = "Cannot save invalid or NaN energy value (existing save preserved).";
      lastSaveError = errMsg;
      return { ok: false, error: errMsg, bytes: 0 };
    }
    if (!state.stats) state.stats = {};
    const prevSavedAt = state.lastSavedAt;
    state.lastSavedAt = Date.now();
    const saveKey = getSaveKey(developmentMode);
    const backupKey = getSaveBackupKey(developmentMode);

    // Clear explicit-reset marker once real progress is being saved
    if (hasMeaningfulProgress(state)) {
      clearExplicitReset(developmentMode);
    }

    // Serialize first and validate non-empty JSON before touching storage
    const serialized = serializeState(state);
    if (typeof serialized !== "string" || serialized.length === 0) {
      state.lastSavedAt = prevSavedAt;
      const errMsg = "Serialized save payload is empty.";
      lastSaveError = errMsg;
      return { ok: false, error: errMsg, bytes: 0 };
    }

    const previousPrimary = storage.getItem(saveKey);
    const previousObj = tryParseJson(previousPrimary);
    const existingBackupObj = tryParseJson(storage.getItem(backupKey));
    const previousValid = Boolean(previousObj?.saveVersion === SAVE_VERSION && isValidBig(previousObj.energy));
    // Never overwrite a meaningful backup with an empty primary snapshot!
    const safeToRotateBackup = previousValid && !(hasMeaningfulProgress(existingBackupObj) && !hasMeaningfulProgress(previousObj));

    // Write new primary first so the existing backup stays untouched if quota fails.
    // On QuotaExceededError, compact auditLogs (never game progress) and retry once.
    try {
      storage.setItem(saveKey, serialized);
    } catch (writeError) {
      try {
        reclaimLegacyStorageSpace(developmentMode, { aggressive: false });
        const compactState = {
          ...state,
          auditLogs: Array.isArray(state.auditLogs) ? state.auditLogs.slice(-20) : [],
        };
        const compactSerialized = serializeState(compactState);
        storage.setItem(saveKey, compactSerialized);
        state.auditLogs = compactState.auditLogs;
        lastSaveError = null;
        return { ok: true, bytes: compactSerialized.length, compacted: true };
      } catch (retryError) {
        state.lastSavedAt = prevSavedAt;
        const errMsg = retryError?.message || writeError?.message || String(writeError);
        lastSaveError = errMsg;
        console.error("Save write failed (backup preserved):", retryError);
        return { ok: false, error: errMsg, bytes: serialized.length };
      }
    }

    // Only rotate the previous valid primary into backup AFTER new primary write succeeded
    if (safeToRotateBackup) {
      try {
        storage.setItem(backupKey, previousPrimary);
      } catch (backupError) {
        const errMsg = backupError?.message || String(backupError);
        console.warn("The previous save could not be rotated into backup:", backupError);
        // Primary IS persisted; surface warning via lastSaveError without rolling back primary
        lastSaveError = `Backup rotation warning: ${errMsg}`;
        return { ok: true, warning: lastSaveError, bytes: serialized.length };
      }
    }

    lastSaveError = null;
    return { ok: true, bytes: serialized.length };
  } catch (error) {
    const errMsg = error?.message || String(error);
    lastSaveError = errMsg;
    console.error("The save could not be written.", error);
    return { ok: false, error: errMsg, bytes: 0 };
  }
}

export function deleteState(developmentMode) {
  const storage = getStorage();
  try {
    const prefix = `${getSavePrefix(developmentMode)}.pre-migration.`;
    const keys = getSaveKeysForMode(developmentMode);
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    for (const key of keys) {
      storage.removeItem(key);
    }
    storage.removeItem(getSaveBackupKey(developmentMode));
    storage.removeItem(QUICKSAVE_KEY);
    markExplicitReset(developmentMode);
    return { ok: true };
  } catch (error) {
    lastSaveError = error?.message || String(error);
    console.warn("The save could not be deleted.", error);
    return { ok: false, error: lastSaveError };
  }
}

export function deleteAllStates() {
  for (const mode of SAVE_MODES) {
    deleteState(mode.developmentMode);
  }
}

export function listSaveSlots() {
  const storage = getStorage();
  return SAVE_MODES.map((mode) => {
    const key = getSaveKey(mode.developmentMode);
    const raw = storage.getItem(key);
    const parsed = tryParseJson(raw);

    return {
      ...mode,
      key,
      exists: Boolean(raw),
      lastSavedAt: parsed?.lastSavedAt ?? null,
      totalPlayTime: parsed?.stats?.gameTime ?? null,
      energy: parsed?.energy ?? null,
    };
  });
}

// ----------------------------------------------------------------------------
// Quicksave & Quick Restore (strictly single-depth snapshots)
// ----------------------------------------------------------------------------

export function quicksaveState(state) {
  if (!state) return false;
  const storage = getStorage();
  try {
    const serialized = serializeSnapshot(state);
    storage.setItem(QUICKSAVE_KEY, serialized);
    lastSaveError = null;
    return true;
  } catch (err) {
    lastSaveError = err?.message || String(err);
    console.error("Quicksave failed:", err);
    return false;
  }
}

export function loadQuicksaveState(config) {
  const storage = getStorage();
  try {
    const raw = storage.getItem(QUICKSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return normalizeState(parsed, config);
  } catch (err) {
    lastSaveError = err?.message || String(err);
    console.error("Quick Restore failed:", err);
    return null;
  }
}

export function hasQuicksaveState() {
  const storage = getStorage();
  return Boolean(storage.getItem(QUICKSAVE_KEY));
}

function reclaimLegacyStorageSpace(developmentMode, { aggressive = false } = {}) {
  const storage = getStorage();
  const prefix = getSavePrefix(developmentMode);
  let freedBytes = 0;

  const keys = [];
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (k) keys.push(k);
  }

  // Pass 1: remove obsolete superseded backup keys (v1..SAVE_VERSION-1 .backup) and quicksave if needed
  for (const key of keys) {
    if (
      key.startsWith(`${prefix}.v`) &&
      key.endsWith(".backup") &&
      key !== getSaveBackupKey(developmentMode)
    ) {
      freedBytes += (storage.getItem(key) || "").length;
      storage.removeItem(key);
    }
  }

  // Pass 2: compact any large legacy primary / pre-migration keys (strip bloated auditLogs/quicksaveSnapshot)
  for (const key of keys) {
    if (!key.startsWith("the-eternal-simulation.")) continue;
    if (key === getSaveKey(developmentMode) || key === getSaveBackupKey(developmentMode)) continue;
    const raw = storage.getItem(key);
    if (!raw || raw.length < 50000) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        parsed.auditLogs = [];
        parsed.quicksaveSnapshot = null;
        const shrunk = JSON.stringify(parsed);
        if (shrunk.length < raw.length) {
          storage.setItem(key, shrunk);
          freedBytes += raw.length - shrunk.length;
        }
      }
    } catch {
      if (aggressive) {
        freedBytes += raw.length;
        storage.removeItem(key);
      }
    }
  }

  // Pass 3 (only if still stuck): remove superseded legacy versions (< SAVE_VERSION) and bloated quicksave
  if (aggressive) {
    for (const key of keys) {
      if (key === QUICKSAVE_KEY) {
        freedBytes += (storage.getItem(key) || "").length;
        storage.removeItem(key);
      } else if (
        (key.startsWith(`${NORMAL_SAVE_PREFIX}.v`) || key.startsWith(`${DEVELOPMENT_SAVE_PREFIX}.v`)) &&
        key !== getSaveKey(developmentMode) &&
        key !== getSaveBackupKey(developmentMode)
      ) {
        freedBytes += (storage.getItem(key) || "").length;
        storage.removeItem(key);
      } else if (
        key.startsWith(`${NORMAL_SAVE_PREFIX}.pre-migration.`) ||
        key.startsWith(`${DEVELOPMENT_SAVE_PREFIX}.pre-migration.`)
      ) {
        freedBytes += (storage.getItem(key) || "").length;
        storage.removeItem(key);
      }
    }
  }

  return freedBytes;
}

export function importSaveJson(rawJson, config, developmentMode = false) {
  try {
    if (!rawJson || typeof rawJson !== "string") {
      return { ok: false, error: "Empty save file." };
    }
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object") {
      return { ok: false, error: "Invalid save JSON object." };
    }
    const isLegacy = Number(parsed.saveVersion ?? 0) < SAVE_VERSION;
    const state = normalizeState(parsed, config, { isLegacyMigration: isLegacy });
    // Trim oversized auditLogs so imported legacy backups always fit comfortably
    if (Array.isArray(state.auditLogs) && state.auditLogs.length > 50) {
      state.auditLogs = state.auditLogs.slice(-50);
    }

    let saveRes = saveState(state, developmentMode);
    if (!saveRes.ok) {
      // Storage is full from bloated legacy versions — reclaim space automatically & retry!
      state.auditLogs = [];
      state.quicksaveSnapshot = null;
      reclaimLegacyStorageSpace(developmentMode, { aggressive: false });
      saveRes = saveState(state, developmentMode);
    }
    if (!saveRes.ok) {
      // Still full: remove superseded legacy v1..v6 / pre-migration / quicksave blobs
      reclaimLegacyStorageSpace(developmentMode, { aggressive: true });
      saveRes = saveState(state, developmentMode);
    }
    if (!saveRes.ok) {
      return { ok: false, error: saveRes.error || "Could not persist imported save." };
    }
    return { ok: true, state, bytes: saveRes.bytes };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}

function fnv1aHex(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function utf8ToBase64(text) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(text, "utf8").toString("base64");
  }
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(b64, "base64").toString("utf8");
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function exportSaveCode(state) {
  const flatJson = serializeState({
    ...state,
    quicksaveSnapshot: null,
    auditLogs: Array.isArray(state?.auditLogs) ? state.auditLogs.slice(-50) : [],
  });
  const encoded = utf8ToBase64(flatJson);
  const checksum = fnv1aHex(encoded);
  return `TES1:${checksum}:${encoded}`;
}

export function importSaveCode(rawCode, config, developmentMode = false) {
  try {
    if (!rawCode || typeof rawCode !== "string") {
      return { ok: false, error: "Empty save code." };
    }
    const cleaned = rawCode.trim().replace(/\s+/g, "");
    if (!cleaned.startsWith("TES1:")) {
      return { ok: false, error: "Invalid save code format (expected TES1:...)." };
    }
    const parts = cleaned.split(":");
    if (parts.length !== 3) {
      return { ok: false, error: "Malformed save code structure." };
    }
    const [, expectedHash, encoded] = parts;
    if (!encoded || expectedHash !== fnv1aHex(encoded)) {
      return { ok: false, error: "Save code checksum mismatch (code may be incomplete or altered)." };
    }
    const jsonStr = base64ToUtf8(encoded);
    return importSaveJson(jsonStr, config, developmentMode);
  } catch (err) {
    return { ok: false, error: `Could not decode save code: ${err?.message || err}` };
  }
}
