/**
 * telemetry.js
 * Opt-in anonymous playtest telemetry backed by Supabase (REST + RPC).
 *
 * Privacy guarantees:
 *  - Strictly opt-in: zero IDs generated, zero events queued, zero network calls until accepted.
 *  - Zero PII: no name, email, login, cookies, user-agent string, hardware fingerprint, or IP stored in payloads.
 *  - Write-only RLS: uses Supabase publishable key with anon INSERT / heartbeat RPC only.
 *  - Lightweight & self-cleaning: bounded queue (max 100 events / 32 KB); confirmed HTTP 2xx batches
 *    are immediately deleted from memory & localStorage without ever touching the game save.
 *  - Revocable anytime in Settings -> Privacy & Playtest Logs.
 */

import { translateCopy } from "./i18n.js";

const TELEMETRY_CONSENT_KEY = "tes.telemetry.consent";
const TELEMETRY_PLAYER_ID_KEY = "tes.telemetry.playerId";
const TELEMETRY_QUEUE_KEY = "tes.telemetry.queue";
const TELEMETRY_MAX_QUEUE_BYTES = 32768;
const TELEMETRY_MAX_EVENT_BYTES = 1536;
const TELEMETRY_MAX_STRING_LEN = 120;
const TELEMETRY_MAX_EVENTS_PER_MIN = 90;
const TELEMETRY_MAX_EVENTS_PER_SESSION = 800;
const TELEMETRY_ERROR_DEDUP_MS = 60000;
const TELEMETRY_RLS_COOLDOWN_MS = 60000;
const TELEMETRY_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_EVENT_TYPES = new Set([
  "session_start",
  "session_end",
  "tab_switch",
  "drawer_open",
  "ml_reached",
  "so_reached",
  "synthesis_completed",
  "perk_allocated",
  "power_cell_buy",
  "challenge_event",
  "milestone",
  "js_error",
]);

const ALLOWED_MILESTONES = new Set([
  "first_manual_study",
  "first_aimp",
  "achievement_unlock",
  "aupg_discovered",
  "first_aupg",
  "arec_discovered",
  "first_study_level",
  "first_pointer_continuous_study",
  "first_continuous_study",
  "fifth_manual_study",
  "hotkey_hint_shown",
  "ml_discovered",
  "first_ml",
  "devices_unlocked",
  "first_devices_visit",
  "first_autocalc_purchase",
  "first_arec_study",
  "arec_autocalc_purchase",
  "first_transistor_board",
  "first_transistor",
  "ml2_narrative_shown",
  "ml2_reached",
  "ml3_reached",
  "ml6_reached",
  "first_mechanics_visit",
]);

function isSafeKey(key) {
  return key !== "__proto__" && key !== "constructor" && key !== "prototype";
}

function sanitizeErrorMessage(raw) {
  let msg = String(raw || "Script error");
  // Strip emails, URLs (incl. query tokens), local user paths, and UUIDs before leaving device
  msg = msg.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[email]");
  msg = msg.replace(/https?:\/\/[^\s"'<>]+/gi, "[url]");
  msg = msg.replace(/file:\/\/[^\s"'<>]+/gi, "[file]");
  msg = msg.replace(/[A-Za-z]:\\Users\\[^\\\s"'<>]+/gi, "[user-path]");
  msg = msg.replace(/\/(Users|home)\/[^/\s"'<>]+/gi, "[user-path]");
  msg = msg.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[id]");
  return msg.slice(0, TELEMETRY_MAX_STRING_LEN);
}

function sanitizeValue(value, depth = 0) {
  if (depth > 2) return null;
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") return value.slice(0, TELEMETRY_MAX_STRING_LEN);
  if (Array.isArray(value)) {
    return value.slice(0, 64).map((v) => sanitizeValue(v, depth + 1));
  }
  if (typeof value === "object") {
    const out = {};
    let count = 0;
    for (const key of Object.keys(value)) {
      if (!isSafeKey(key) || count >= 24) continue;
      out[key.slice(0, 40)] = sanitizeValue(value[key], depth + 1);
      count += 1;
    }
    return out;
  }
  return null;
}

function sanitizePayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return {};
  const clean = sanitizeValue(payload, 0);
  if (!clean || typeof clean !== "object") return {};
  try {
    if (JSON.stringify(clean).length <= TELEMETRY_MAX_EVENT_BYTES) return clean;
  } catch {
    return {};
  }
  return { truncated: true };
}

function isValidQueuedEvent(ev) {
  if (!ev || typeof ev !== "object") return false;
  if (!TELEMETRY_UUID_RE.test(String(ev.session_id || ""))) return false;
  if (!TELEMETRY_UUID_RE.test(String(ev.player_id || ""))) return false;
  if (!ALLOWED_EVENT_TYPES.has(ev.event_type)) return false;
  if (!ev.payload || typeof ev.payload !== "object" || Array.isArray(ev.payload)) return false;
  return true;
}

function generateUuid() {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getSafeStorage(storageOverride = null) {
  if (storageOverride) return storageOverride;
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    return null;
  }
  return null;
}

function detectDeviceType() {
  if (typeof window === "undefined") return "desktop";
  return (window.innerWidth || 1280) <= 900 ? "mobile" : "desktop";
}

function detectIsDev(engine) {
  if (engine?.state?.devMode || engine?.devUnlocked) return true;
  if (typeof location === "undefined") return false;
  const host = String(location.hostname || "").toLowerCase();
  const proto = String(location.protocol || "").toLowerCase();
  return proto === "file:" || host === "localhost" || host === "127.0.0.1" || host === "";
}

export function createTelemetryClient(engine, config = {}, options = {}) {
  const cfg = config.telemetry ?? {};
  const enabledByConfig = Boolean(cfg.enabled && cfg.supabaseUrl && cfg.supabasePublishableKey);
  const supabaseUrl = String(cfg.supabaseUrl || "").replace(/\/+$/, "");
  const apiKey = String(cfg.supabasePublishableKey || "");
  const consentVersion = Number(cfg.consentVersion ?? 1) || 1;
  const gameVersion = String(cfg.gameVersion || "beta-v0");
  const rulesetVersion = String(config.science?.rulesetVersion || "v1");
  const heartbeatMs = Math.max(15, Number(cfg.heartbeatSeconds ?? 60) || 60) * 1000;
  const flushIntervalMs = Math.max(10, Number(cfg.flushIntervalSeconds ?? 30) || 30) * 1000;
  const maxBatchSize = Math.max(1, Number(cfg.maxBatchSize ?? 25) || 25);
  const maxQueueSize = Math.max(10, Number(cfg.maxQueueSize ?? 100) || 100);
  const storage = getSafeStorage(options.storage);
  const fetchImpl = options.fetchImpl || (typeof fetch === "function" ? fetch.bind(globalThis) : null);

  let consent = loadConsent();
  let playerId = consent?.status === "accepted" ? loadOrCreatePlayerId() : null;
  let sessionId = null;
  let sessionStarted = false;
  let sessionEnded = false;
  let sessionStartPromise = null;
  let sessionEventCount = 0;
  let recentEventTimestamps = [];
  const recentErrorMap = new Map();
  const emittedMilestones = new Set();
  let queue = [];
  // Immediately discard any orphaned previous-session queue left over from a prior reload/crash
  if (consent?.status === "accepted") {
    try { storage?.removeItem?.(TELEMETRY_QUEUE_KEY); } catch {}
  }
  let flushing = false;
  let backoffMs = 0;
  let nextAllowedFlushAt = 0;
  let heartbeatTimer = null;
  let flushTimer = null;
  let errorListenersBound = false;
  let modalOpen = false;
  let modalStep = "dev-message";
  let modalIsPreview = false;
  let modalRootEl = null;

  // Lightweight milestone snapshot to emit clean transitions without spamming every frame
  let lastSnapshot = null;

  function loadConsent() {
    if (!storage) return null;
    try {
      const raw = storage.getItem(TELEMETRY_CONSENT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      if (parsed.status !== "accepted" && parsed.status !== "declined") return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function saveConsent(next) {
    consent = next;
    if (!storage) return;
    try {
      if (next) storage.setItem(TELEMETRY_CONSENT_KEY, JSON.stringify(next));
      else storage.removeItem(TELEMETRY_CONSENT_KEY);
    } catch {
      // ignore storage quota errors — never impact game save
    }
  }

  function loadOrCreatePlayerId() {
    if (!storage) return generateUuid();
    try {
      const existing = storage.getItem(TELEMETRY_PLAYER_ID_KEY);
      if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
      const created = generateUuid();
      storage.setItem(TELEMETRY_PLAYER_ID_KEY, created);
      return created;
    } catch {
      return generateUuid();
    }
  }

  function clearPlayerId() {
    playerId = null;
    if (!storage) return;
    try {
      storage.removeItem(TELEMETRY_PLAYER_ID_KEY);
    } catch {
      // ignore
    }
  }

  function loadQueue() {
    if (!storage) return [];
    try {
      const raw = storage.getItem(TELEMETRY_QUEUE_KEY);
      if (!raw || raw.length > TELEMETRY_MAX_QUEUE_BYTES * 2) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr
        .filter(isValidQueuedEvent)
        .map((ev) => ({
          session_id: String(ev.session_id),
          player_id: String(ev.player_id),
          ts: typeof ev.ts === "string" ? ev.ts.slice(0, 40) : new Date().toISOString(),
          event_type: ev.event_type,
          payload: sanitizePayload(ev.payload),
        }))
        .slice(-maxQueueSize);
    } catch {
      return [];
    }
  }

  function persistQueue() {
    if (!storage) return;
    try {
      if (queue.length === 0) {
        storage.removeItem(TELEMETRY_QUEUE_KEY);
        return;
      }
      let trimmed = queue.slice(-maxQueueSize);
      let serialized = JSON.stringify(trimmed);
      while (serialized.length > TELEMETRY_MAX_QUEUE_BYTES && trimmed.length > 1) {
        trimmed = trimmed.slice(Math.ceil(trimmed.length * 0.25));
        serialized = JSON.stringify(trimmed);
      }
      queue = trimmed;
      storage.setItem(TELEMETRY_QUEUE_KEY, serialized);
    } catch {
      // ignore quota errors — never impact game save
    }
  }

  function getConsentStatus() {
    if (!enabledByConfig) return "unavailable";
    if (!consent || consent.version !== consentVersion) return "undecided";
    return consent.status;
  }

  function isEnabled() {
    return enabledByConfig && getConsentStatus() === "accepted" && Boolean(playerId);
  }

  function captureSnapshot(state) {
    if (!state) return null;
    return {
      ml: Math.max(1, Math.floor(state.computerLevel ?? 1)),
      so: Math.max(0, Math.floor(state.facilityOptimizations ?? 0)),
      synths: Math.max(0, Math.floor(state.science?.synthesisCount ?? 0)),
      totalSp: Math.max(0, Math.floor(state.science?.totalSp ?? 0)),
      perks: new Set(Array.isArray(state.science?.activePerks) ? state.science.activePerks : []),
      chActive: state.challenges?.active?.id ?? null,
      chCompleted: new Set(Object.keys(state.challenges?.completed ?? {}).filter((k) => state.challenges?.completed?.[k])),
      powerCells: Math.max(0, Math.floor(state.science?.powerCells ?? 0)),
      tab: state.ui?.activeTab ?? "energy",
    };
  }

  function getHeaders(extra = {}) {
    return {
      apikey: apiKey,
      "Content-Type": "application/json",
      ...extra,
    };
  }

  async function startSession({ keepalive = false } = {}) {
    if (!isEnabled() || !fetchImpl) return false;
    if (sessionStarted) return true;
    if (sessionStartPromise) return sessionStartPromise;

    if (!sessionId) sessionId = generateUuid();
    const st = engine?.state;
    const body = {
      session_id: sessionId,
      player_id: playerId,
      is_dev: detectIsDev(engine),
      device_type: detectDeviceType(),
      game_version: gameVersion,
      ruleset_version: rulesetVersion,
      ml_max: Math.max(1, Math.floor(st?.computerLevel ?? 1)),
      so_max: Math.max(0, Math.floor(st?.facilityOptimizations ?? 0)),
      total_sp: Math.max(0, Math.floor(st?.science?.totalSp ?? 0)),
      syntheses: Math.max(0, Math.floor(st?.science?.synthesisCount ?? 0)),
    };

    sessionStartPromise = fetchImpl(`${supabaseUrl}/rest/v1/tes_sessions`, {
      method: "POST",
      headers: getHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify(body),
      credentials: "omit",
      mode: "cors",
      referrerPolicy: "no-referrer",
      keepalive,
    })
      .then((res) => {
        if (res && (res.ok || res.status === 409)) {
          // 409 = duplicate session_id already created
          sessionStarted = true;
          return true;
        }
        return false;
      })
      .catch(() => false)
      .finally(() => {
        sessionStartPromise = null;
      });

    return sessionStartPromise;
  }

  function checkClientRateLimit(eventType, sanitizedPayload) {
    if (sessionEventCount >= TELEMETRY_MAX_EVENTS_PER_SESSION) return false;
    const now = Date.now();
    // Sliding 60s window keeps client safely below Supabase's 120/min/session RLS limit
    recentEventTimestamps = recentEventTimestamps.filter((ts) => now - ts < 60000);
    if (recentEventTimestamps.length >= TELEMETRY_MAX_EVENTS_PER_MIN) return false;
    if (eventType === "js_error") {
      const key = `${sanitizedPayload?.kind || "err"}:${sanitizedPayload?.message || ""}`;
      const lastTs = recentErrorMap.get(key) ?? 0;
      if (now - lastTs < TELEMETRY_ERROR_DEDUP_MS) return false;
      recentErrorMap.set(key, now);
      if (recentErrorMap.size > 50) {
        for (const [k, t] of recentErrorMap) {
          if (now - t >= TELEMETRY_ERROR_DEDUP_MS) recentErrorMap.delete(k);
        }
      }
    }
    recentEventTimestamps.push(now);
    sessionEventCount += 1;
    return true;
  }

  async function isRlsViolationResponse(res) {
    const status = res?.status ?? 0;
    if (status !== 401 && status !== 403) return false;
    try {
      if (typeof res?.clone === "function") {
        const body = await res.clone().json().catch(() => null);
        if (body?.code === "42501") return true;
        if (typeof body?.message === "string" && /row-level security/i.test(body.message)) return true;
      } else if (typeof res?.json === "function") {
        const body = await res.json().catch(() => null);
        if (body?.code === "42501") return true;
        if (typeof body?.message === "string" && /row-level security/i.test(body.message)) return true;
      }
    } catch {
      // ignore unparseable error body
    }
    return false;
  }

  function track(eventType, payload = {}) {
    if (!isEnabled() || sessionEnded) return false;
    const type = String(eventType || "");
    if (!ALLOWED_EVENT_TYPES.has(type)) return false;
    const sanitized = sanitizePayload(payload);
    if (!checkClientRateLimit(type, sanitized)) return false;
    if (!sessionId) sessionId = generateUuid();
    const ev = {
      session_id: sessionId,
      player_id: playerId,
      ts: new Date().toISOString(),
      event_type: type,
      payload: sanitized,
    };
    queue.push(ev);
    if (queue.length > maxQueueSize) {
      queue = queue.slice(-maxQueueSize);
    }
    persistQueue();
    if (queue.length >= maxBatchSize && Date.now() >= nextAllowedFlushAt) {
      flush();
    }
    return true;
  }

  async function flush({ keepalive = false } = {}) {
    if (!isEnabled() || !fetchImpl || flushing) return { ok: false, sent: 0 };
    if (queue.length === 0) return { ok: true, sent: 0 };
    if (!keepalive && Date.now() < nextAllowedFlushAt) {
      return { ok: false, sent: 0, deferred: true };
    }

    flushing = true;
    try {
      const okSession = await startSession({ keepalive });
      if (!okSession) {
        backoffMs = backoffMs > 0 ? Math.min(300000, backoffMs * 2) : 15000;
        nextAllowedFlushAt = Date.now() + backoffMs;
        return { ok: false, sent: 0 };
      }

      // Strictly isolate current open session & player so an orphaned row can NEVER poison a batch (RLS 42501)
      const validQueue = queue.filter(
        (ev) => ev && ev.session_id === sessionId && ev.player_id === playerId && isValidQueuedEvent(ev),
      );
      if (validQueue.length !== queue.length) {
        queue = validQueue;
        persistQueue();
      }
      if (queue.length === 0) return { ok: true, sent: 0 };

      const batch = queue.slice(0, maxBatchSize);
      const res = await fetchImpl(`${supabaseUrl}/rest/v1/tes_events`, {
        method: "POST",
        headers: getHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify(batch),
        credentials: "omit",
        mode: "cors",
        referrerPolicy: "no-referrer",
        keepalive,
      });
      if (res && res.ok) {
        // Delete ONLY confirmed sent items so browser storage stays clean (save is untouched)
        queue = queue.slice(batch.length);
        persistQueue();
        backoffMs = 0;
        nextAllowedFlushAt = 0;
        return { ok: true, sent: batch.length };
      }
      const status = res?.status ?? 0;
      const isRls = await isRlsViolationResponse(res);
      if (status === 400 || status === 413 || status === 422) {
        // Drop malformed poison batch instead of retrying forever
        queue = queue.slice(batch.length);
        persistQueue();
      } else if (isRls) {
        // Drop RLS-rejected batch (closed session / rate-limit 42501) + cool down so it NEVER loops forever or spams session quota
        queue = queue.slice(batch.length);
        persistQueue();
        backoffMs = Math.max(backoffMs, TELEMETRY_RLS_COOLDOWN_MS);
        nextAllowedFlushAt = Date.now() + backoffMs;
      } else {
        backoffMs = backoffMs > 0 ? Math.min(300000, backoffMs * 2) : 15000;
        nextAllowedFlushAt = Date.now() + backoffMs;
      }
      return { ok: false, sent: 0, status, rlsViolation: isRls };
    } catch {
      backoffMs = backoffMs > 0 ? Math.min(300000, backoffMs * 2) : 15000;
      nextAllowedFlushAt = Date.now() + backoffMs;
      return { ok: false, sent: 0 };
    } finally {
      flushing = false;
    }
  }

  async function sendHeartbeat({ ended = false, keepalive = false } = {}) {
    if (!isEnabled() || !fetchImpl) return false;
    if (!sessionStarted) {
      const ok = await startSession({ keepalive });
      if (!ok) return false;
    }
    const st = engine?.state;
    try {
      const res = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/tes_heartbeat`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          p_session_id: sessionId,
          p_player_id: playerId,
          p_ml: Math.max(1, Math.min(10000, Math.floor(st?.computerLevel ?? 1))),
          p_so: Math.max(0, Math.min(10000, Math.floor(st?.facilityOptimizations ?? 0))),
          p_total_sp: Math.max(0, Math.min(100000, Math.floor(st?.science?.totalSp ?? 0))),
          p_syntheses: Math.max(0, Math.min(1000000, Math.floor(st?.science?.synthesisCount ?? 0))),
          p_ended: Boolean(ended),
        }),
        credentials: "omit",
        mode: "cors",
        referrerPolicy: "no-referrer",
        keepalive,
      });
      return Boolean(res && res.ok);
    } catch {
      return false;
    }
  }

  function startTimers() {
    stopTimers();
    if (!isEnabled() || typeof setInterval !== "function") return;
    heartbeatTimer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      sendHeartbeat({ ended: false });
    }, heartbeatMs);
    if (typeof heartbeatTimer.unref === "function") heartbeatTimer.unref();
    flushTimer = setInterval(() => {
      if (queue.length > 0) flush();
    }, flushIntervalMs);
    if (typeof flushTimer.unref === "function") flushTimer.unref();
  }

  function stopTimers() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (flushTimer) {
      clearInterval(flushTimer);
      flushTimer = null;
    }
  }

  function bindGlobalErrorListeners() {
    if (errorListenersBound || typeof window === "undefined") return;
    errorListenersBound = true;
    window.addEventListener("error", (ev) => {
      if (!isEnabled()) return;
      track("js_error", { message: sanitizeErrorMessage(ev?.message) });
    });
    window.addEventListener("unhandledrejection", (ev) => {
      if (!isEnabled()) return;
      track("js_error", { message: sanitizeErrorMessage(ev?.reason?.message || ev?.reason), kind: "promise" });
    });
  }

  function activateTracking({ freshAccept = false } = {}) {
    if (!enabledByConfig) return false;
    if (!playerId) playerId = loadOrCreatePlayerId();
    // Fresh session on every activation: clear any leftover events from prior closed sessions
    sessionId = generateUuid();
    sessionStarted = false;
    sessionEnded = false;
    sessionEventCount = 0;
    recentEventTimestamps = [];
    recentErrorMap.clear();
    queue = [];
    persistQueue();
    lastSnapshot = captureSnapshot(engine?.state);
    bindGlobalErrorListeners();
    startTimers();
    track("session_start", {
      fresh_accept: Boolean(freshAccept),
      device_type: detectDeviceType(),
      ml: lastSnapshot?.ml ?? 1,
      so: lastSnapshot?.so ?? 0,
      total_sp: lastSnapshot?.totalSp ?? 0,
      syntheses: lastSnapshot?.synths ?? 0,
    });
    flush();
    return true;
  }

  function accept() {
    saveConsent({
      version: consentVersion,
      status: "accepted",
      decidedAt: new Date().toISOString(),
    });
    activateTracking({ freshAccept: true });
    return true;
  }

  function decline() {
    saveConsent({
      version: consentVersion,
      status: "declined",
      decidedAt: new Date().toISOString(),
    });
    stopTimers();
    queue = [];
    persistQueue();
    clearPlayerId();
    sessionId = null;
    sessionStarted = false;
    sessionEnded = false;
    sessionEventCount = 0;
    recentEventTimestamps = [];
    recentErrorMap.clear();
    emittedMilestones.clear();
    backoffMs = 0;
    nextAllowedFlushAt = 0;
    return true;
  }

  function revoke() {
    return decline();
  }

  function endSession() {
    if (!isEnabled() || !sessionStarted || sessionEnded) return;
    sessionEnded = true;
    const endedSid = sessionId;
    const endedPid = playerId;
    const endPayload = sanitizePayload({
      ml: Math.max(1, Math.floor(engine?.state?.computerLevel ?? 1)),
      so: Math.max(0, Math.floor(engine?.state?.facilityOptimizations ?? 0)),
      total_sp: Math.max(0, Math.floor(engine?.state?.science?.totalSp ?? 0)),
    });

    // Clear persisted queue before unload so a failed/raced event can NEVER poison the next page load
    const flushPromise = flush({ keepalive: true });
    let endEventPromise = Promise.resolve();
    if (fetchImpl && endedSid && endedPid) {
      endEventPromise = Promise.resolve(
        fetchImpl(`${supabaseUrl}/rest/v1/tes_events`, {
          method: "POST",
          headers: getHeaders({ Prefer: "return=minimal" }),
          body: JSON.stringify([{
            session_id: endedSid,
            player_id: endedPid,
            ts: new Date().toISOString(),
            event_type: "session_end",
            payload: endPayload,
          }]),
          credentials: "omit",
          mode: "cors",
          referrerPolicy: "no-referrer",
          keepalive: true,
        }),
      ).catch(() => null);
    }

    // Wait for flush + session_end dispatch before closing ended_at so tes_session_is_open stays true during INSERT
    Promise.allSettled([flushPromise, endEventPromise]).finally(() => {
      sendHeartbeat({ ended: true, keepalive: true });
    });
  }

  function recordMilestone(milestoneKey, payload = {}) {
    if (!isEnabled() || sessionEnded) return false;
    const key = String(milestoneKey || "");
    if (!ALLOWED_MILESTONES.has(key)) return false;
    if (emittedMilestones.has(key)) return false;
    emittedMilestones.add(key);
    const st = engine?.state;
    return track("milestone", {
      milestone: key,
      game_time: Math.round(Number(payload.game_time ?? st?.stats?.gameTime ?? 0) * 10) / 10,
      ml: Math.max(1, Math.floor(payload.ml ?? st?.computerLevel ?? 1)),
      so: Math.max(0, Math.floor(payload.so ?? st?.facilityOptimizations ?? 0)),
      ...payload,
    });
  }

  function trackStateChanges(state = engine?.state) {
    if (!isEnabled() || !state) return;
    const next = captureSnapshot(state);
    if (!lastSnapshot) {
      lastSnapshot = next;
      return;
    }

    if (next.tab !== lastSnapshot.tab) {
      track("tab_switch", { tab: next.tab });
    }
    if (next.ml > lastSnapshot.ml) {
      track("ml_reached", { level: next.ml, so: next.so });
    }
    if (next.so > lastSnapshot.so) {
      track("so_reached", { so: next.so, ml_prev: lastSnapshot.ml });
    }
    if (next.synths > lastSnapshot.synths) {
      const latest = state.science?.history?.[0];
      track("synthesis_completed", {
        count: next.synths,
        total_sp: next.totalSp,
        sp_gain: latest?.spGained ?? Math.max(0, next.totalSp - lastSnapshot.totalSp),
        quarks_gain: String(latest?.quarksGained ?? "0"),
        duration_sec: Math.round(Number(latest?.duration ?? 0)),
        build: Array.from(next.perks),
      });
    }
    if (next.powerCells > lastSnapshot.powerCells) {
      track("power_cell_buy", { owned: next.powerCells, delta: next.powerCells - lastSnapshot.powerCells });
    }
    for (const pId of next.perks) {
      if (!lastSnapshot.perks.has(pId)) {
        track("perk_allocated", { perk_id: pId, total_sp: next.totalSp });
      }
    }
    if (next.chActive !== lastSnapshot.chActive) {
      if (next.chActive) {
        track("challenge_event", { action: "start", challenge_id: next.chActive });
      } else if (lastSnapshot.chActive) {
        const wonNow = next.chCompleted.has(lastSnapshot.chActive) && !lastSnapshot.chCompleted.has(lastSnapshot.chActive);
        if (!wonNow) {
          track("challenge_event", { action: "end", challenge_id: lastSnapshot.chActive });
        }
      }
    }
    for (const chId of next.chCompleted) {
      if (!lastSnapshot.chCompleted.has(chId)) {
        track("challenge_event", { action: "complete", challenge_id: chId });
      }
    }

    lastSnapshot = next;
  }

  // ---- Two-Step Consent Modal (Message from Dev -> Formal Privacy Notice) ----

  function ensureModalRoot() {
    if (typeof document === "undefined") return null;
    if (modalRootEl && document.body.contains(modalRootEl)) return modalRootEl;
    modalRootEl = document.createElement("div");
    modalRootEl.id = "tes-telemetry-overlay";
    modalRootEl.className = "tes-narrative-overlay tes-telemetry-overlay";
    modalRootEl.setAttribute("role", "dialog");
    modalRootEl.setAttribute("aria-modal", "true");
    modalRootEl.setAttribute("aria-hidden", "true");
    modalRootEl.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tel-action]");
      if (!btn) return;
      const action = btn.dataset.telAction;
      if (action === "next-step") {
        modalStep = "formal-consent";
        renderConsentModal();
      } else if (action === "back-step") {
        modalStep = "dev-message";
        renderConsentModal();
      } else if (action === "accept") {
        if (!modalIsPreview) accept();
        closeConsentModal();
        window.__TES_RENDERER__?.refreshDrawer?.();
      } else if (action === "decline") {
        if (!modalIsPreview) decline();
        closeConsentModal();
        window.__TES_RENDERER__?.refreshDrawer?.();
      } else if (action === "close-preview") {
        closeConsentModal();
      }
    });
    document.body.appendChild(modalRootEl);
    return modalRootEl;
  }

  function renderConsentModal() {
    const overlay = ensureModalRoot();
    if (!overlay) return;

    if (modalStep === "dev-message") {
      overlay.innerHTML = `
        <div class="tes-narrative-modal tes-telemetry-modal">
          <h3 class="tes-narrative-title">${translateCopy("Message from the Dev")}</h3>
          <div class="tes-narrative-body">
            <p>${translateCopy("Hey! Thank you very much for testing")} <strong>The Eternal Simulation</strong>.</p>
            <p>${translateCopy("For game improvement, it would mean the world to me if you'd allow me to learn from your gaming. Email me at")} <a class="tes-tel-link" href="mailto:carlos@epyatis.com.br">carlos@epyatis.com.br</a> ${translateCopy("or reach out on social media (")}<strong>@cescheuer</strong> ${translateCopy("on Instagram and Threads) and let me know what could be better!")} <strong>${translateCopy("Scheuer12")}</strong> ${translateCopy("on GitHub.")}</p>
            <p>${translateCopy("Also, I could learn from your clicks and gaming experience directly. I don't need any personal or identification data: if you allow me to save records of your clicks, your gaming time, the strategies you try, and so on, that would help a lot. All you have to do is click")} <strong>${translateCopy("\"Accept\"")}</strong> ${translateCopy("in the next window. But if you'd rather not share anything except your comments, I'll understand and that's totally okay.")}</p>
            <p>${translateCopy("I hope you have fun while playing The Eternal Simulation! :D")}</p>
          </div>
          <div class="tes-narrative-actions">
            <button type="button" class="btn-secondary" data-tel-action="${modalIsPreview ? "close-preview" : "decline"}">${translateCopy("Not Now")}</button>
            <button type="button" class="btn-primary tes-pulse-btn" data-tel-action="next-step">${translateCopy("Continue")}</button>
          </div>
        </div>
      `;
    } else {
      overlay.innerHTML = `
        <div class="tes-narrative-modal tes-telemetry-modal">
          <h3 class="tes-narrative-title">${translateCopy("Anonymous Playtest Logs")}</h3>
          <div class="tes-narrative-body">
            <p>${translateCopy("Participation is")} <strong>${translateCopy("100% optional")}</strong> ${translateCopy("and declining has no effect on the game. With your explicit consent, the game sends strictly")} <strong>${translateCopy("anonymous, de-identified gameplay logs")}</strong> ${translateCopy("to help balance progression and fix bugs.")}</p>
            <p>${translateCopy("No personal information, names, emails, accounts, cookies, advertising trackers, or device fingerprints are collected. Unsent logs are automatically deleted from your browser as soon as delivery is confirmed.")}</p>

            <details class="tes-tel-details">
              <summary>${translateCopy("Full details: what is tracked, why, and how")}</summary>
              <div class="tes-tel-details-body">
                <h4>${translateCopy("What IS recorded")}</h4>
                <ul>
                  <li><strong>${translateCopy("Session activity:")}</strong> ${translateCopy("anonymous session start, periodic active heartbeat (every 60 s while visible), and session end to measure play time.")}</li>
                  <li><strong>${translateCopy("Interface navigation:")}</strong> ${translateCopy("which tabs (Energy, Devices, Science, Challenges) and drawers/modals you open.")}</li>
                  <li><strong>${translateCopy("Gameplay progression:")}</strong> ${translateCopy("Machine Learning levels, Setup Optimizations, Particle Syntheses (duration, SP/Quarks gained, perk build), perks allocated, Power Cell purchases, and challenge starts/completions/failures.")}</li>
                  <li><strong>${translateCopy("Technical health:")}</strong> ${translateCopy("generic device category (")}<em>desktop</em> or <em>mobile</em> ${translateCopy("only), game/ruleset version, and short JavaScript error messages if a bug occurs.")}</li>
                </ul>

                <h4>${translateCopy("What is NOT recorded")}</h4>
                <ul>
                  <li>${translateCopy("No name, email address, login, or personal identifier.")}</li>
                  <li>${translateCopy("No IP address stored in event records, no location data, and no cookies or cross-site tracking.")}</li>
                  <li>${translateCopy("No browser user-agent string, hardware specs, or equipment fingerprint — the data cannot identify you or your device.")}</li>
                </ul>

                <h4>${translateCopy("Why &amp; how data is stored")}</h4>
                <ul>
                  <li><strong>${translateCopy("Purpose:")}</strong> ${translateCopy("strictly for balancing game pacing, identifying confusing UI, and fixing bugs in")} <em>The Eternal Simulation</em>.</li>
                  <li><strong>${translateCopy("Storage:")}</strong> ${translateCopy("after you click Accept, a random anonymous UUID is generated locally. Events are sent directly to the developer's private Supabase database protected by write-only Row-Level Security (other players cannot read any data).")}</li>
                  <li><strong>${translateCopy("Automatic cleanup:")}</strong> ${translateCopy("the local event queue is capped in size and")} <strong>${translateCopy("immediately erased from your browser")}</strong> ${translateCopy("once confirmed received — your save file is never bloated or altered.")}</li>
                </ul>

                <h4>${translateCopy("Legal basis &amp; your rights")}</h4>
                <ul>
                  <li><strong>${translateCopy("Legal basis:")}</strong> ${translateCopy("voluntary, informed opt-in consent (LGPD / GDPR aligned).")}</li>
                  <li><strong>${translateCopy("Withdrawal:")}</strong> ${translateCopy("you can disable logging and delete your local anonymous ID at any time under")} <strong>${translateCopy("Settings → Privacy &amp; Playtest Logs")}</strong>.</li>
                  <li><strong>${translateCopy("Contact:")}</strong> ${translateCopy("for questions or deletion requests, email")} <a class="tes-tel-link" href="mailto:carlos@epyatis.com.br">carlos@epyatis.com.br</a>.</li>
                </ul>
              </div>
            </details>
          </div>
          <div class="tes-narrative-actions">
            <button type="button" class="btn-secondary" data-tel-action="back-step">${translateCopy("Back")}</button>
            <button type="button" class="btn-secondary" data-tel-action="${modalIsPreview ? "close-preview" : "decline"}">${translateCopy("Decline")}</button>
            <button type="button" class="btn-primary" data-tel-action="accept">${modalIsPreview ? translateCopy("Accept (Preview)") : translateCopy("Accept")}</button>
          </div>
        </div>
      `;
    }

    overlay.classList.add("tes-narrative-overlay--active");
    overlay.setAttribute("aria-hidden", "false");
    const primary = overlay.querySelector(".btn-primary");
    if (primary) primary.focus();
  }

  function openConsentModal({ isPreview = false, startStep = "dev-message" } = {}) {
    if (!enabledByConfig && !isPreview) return false;
    modalOpen = true;
    modalIsPreview = Boolean(isPreview);
    modalStep = startStep;
    renderConsentModal();
    return true;
  }

  function closeConsentModal() {
    modalOpen = false;
    modalIsPreview = false;
    if (modalRootEl) {
      modalRootEl.classList.remove("tes-narrative-overlay--active");
      modalRootEl.setAttribute("aria-hidden", "true");
    }
  }

  function init() {
    if (isEnabled()) {
      activateTracking({ freshAccept: false });
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (!isEnabled()) return;
        if (document.hidden) {
          flush({ keepalive: true });
          sendHeartbeat({ ended: false, keepalive: true });
        } else {
          sendHeartbeat({ ended: false });
        }
      });
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", () => {
        if (!isEnabled()) return;
        endSession();
      });
    }
  }

  return {
    init,
    track,
    recordMilestone,
    trackStateChanges,
    flush,
    sendHeartbeat,
    startSession,
    endSession,
    accept,
    decline,
    revoke,
    openConsentModal,
    closeConsentModal,
    refreshConsentModal: () => { if (modalOpen) renderConsentModal(); },
    isEnabled,
    isModalOpen: () => modalOpen,
    getConsentStatus,
    getQueueLength: () => queue.length,
    getPlayerId: () => playerId,
    getSessionId: () => sessionId,
  };
}
