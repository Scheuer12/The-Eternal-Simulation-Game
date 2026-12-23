import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createTelemetryClient } from "../../js/telemetry.js";
import { createInitialState } from "../../js/state.js";
import { GameEngine } from "../../js/engine.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(__dirname, "../..");
const config = JSON.parse(fs.readFileSync(path.join(repoRoot, "config/game-config.json"), "utf8"));

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    _map: map,
  };
}

test("§TEL.1: Config includes Supabase URL & publishable key (never service_role secret)", () => {
  assert.equal(config.telemetry?.enabled, true);
  assert.match(config.telemetry?.supabaseUrl, /^https:\/\/.+\.supabase\.co$/);
  assert.match(config.telemetry?.supabasePublishableKey, /^sb_publishable_/);
  assert.equal(String(config.telemetry?.supabasePublishableKey).includes("secret"), false);
});

test("§TEL.2: Strictly opt-in — zero IDs, zero queued events, zero network calls before Accept", async () => {
  const storage = createMemoryStorage();
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, status: 201 };
  };
  const engine = new GameEngine({ config, state: createInitialState(config), enableAutosave: false });
  const tel = createTelemetryClient(engine, config, { storage, fetchImpl });

  assert.equal(tel.getConsentStatus(), "undecided");
  assert.equal(tel.isEnabled(), false);
  assert.equal(tel.getPlayerId(), null);
  assert.equal(tel.track("tab_switch", { tab: "devices" }), false);
  assert.equal(tel.getQueueLength(), 0);
  await tel.flush();
  assert.equal(calls.length, 0);
});

test("§TEL.3: Accept creates anonymous UUID, sends session+events with apikey header, and wipes local queue on 2xx", async () => {
  const storage = createMemoryStorage();
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts, body: JSON.parse(opts.body) });
    return { ok: true, status: 201 };
  };
  const engine = new GameEngine({ config, state: createInitialState(config), enableAutosave: false });
  const tel = createTelemetryClient(engine, config, { storage, fetchImpl });

  tel.accept();
  // Allow async flush spawned by accept() to finish
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(tel.isEnabled(), true);
  assert.match(tel.getPlayerId(), /^[0-9a-f-]{36}$/i);
  assert.ok(calls.length >= 2, `Expected session + events POST, got ${calls.length}`);
  assert.equal(calls[0].opts.headers.apikey, config.telemetry.supabasePublishableKey);
  assert.ok(calls[0].url.endsWith("/rest/v1/tes_sessions"));
  assert.ok(calls[1].url.endsWith("/rest/v1/tes_events"));
  assert.equal(tel.getQueueLength(), 0, "Confirmed sent events MUST be wiped from memory");
  assert.equal(storage.getItem("tes.telemetry.queue"), null, "Confirmed sent events MUST be wiped from localStorage");

  // Heartbeat calls RPC
  const hbOk = await tel.sendHeartbeat({ ended: false });
  assert.equal(hbOk, true);
  assert.ok(calls.some((c) => c.url.endsWith("/rest/v1/rpc/tes_heartbeat")));
});

test("§TEL.4: Failed upload retains bounded queue (<= maxQueueSize) and Revoke clears ID & queue", async () => {
  const storage = createMemoryStorage();
  const fetchImpl = async () => ({ ok: false, status: 500 });
  const engine = new GameEngine({ config, state: createInitialState(config), enableAutosave: false });
  const tel = createTelemetryClient(engine, config, { storage, fetchImpl });

  tel.accept();
  for (let i = 0; i < 150; i += 1) {
    tel.track("tab_switch", { i });
  }
  await new Promise((r) => setTimeout(r, 15));

  assert.ok(tel.getQueueLength() <= config.telemetry.maxQueueSize, `Queue exceeded cap: ${tel.getQueueLength()}`);
  assert.ok(tel.getQueueLength() > 0, "Failed uploads keep items pending");

  // Revoke stops tracking & clears local ID + queue
  tel.revoke();
  assert.equal(tel.getConsentStatus(), "declined");
  assert.equal(tel.isEnabled(), false);
  assert.equal(tel.getPlayerId(), null);
  assert.equal(tel.getQueueLength(), 0);
  assert.equal(storage.getItem("tes.telemetry.playerId"), null);
  assert.equal(storage.getItem("tes.telemetry.queue"), null);
});

test("§TEL.5: trackStateChanges emits ML, SO, Synthesis, Perk, and Challenge transitions cleanly", async () => {
  const storage = createMemoryStorage();
  const eventsSent = [];
  const fetchImpl = async (url, opts) => {
    if (url.endsWith("/rest/v1/tes_events")) {
      eventsSent.push(...JSON.parse(opts.body));
    }
    return { ok: true, status: 201 };
  };
  const state = createInitialState(config);
  const engine = new GameEngine({ config, state, enableAutosave: false });
  const tel = createTelemetryClient(engine, config, { storage, fetchImpl });

  tel.accept();
  await new Promise((r) => setTimeout(r, 10));

  state.ui.activeTab = "devices";
  state.computerLevel = 2;
  state.facilityOptimizations = 1;
  state.science.synthesisCount = 1;
  state.science.totalSp = 2;
  state.science.activePerks = ["root"];
  state.challenges.completed.ec02 = true;
  tel.trackStateChanges(state);
  await tel.flush();

  const types = new Set(eventsSent.map((e) => e.event_type));
  assert.ok(types.has("tab_switch"));
  assert.ok(types.has("ml_reached"));
  assert.ok(types.has("so_reached"));
  assert.ok(types.has("synthesis_completed"));
  assert.ok(types.has("perk_allocated"));
  assert.ok(types.has("challenge_event"));
});

test("§TEL.6: Security hardening — allowlist, prototype pollution, PII scrub, poison queue, fetch privacy flags", async () => {
  const storage = createMemoryStorage();
  // Seed corrupted/poisoned localStorage queue BEFORE creating client
  storage.setItem(
    "tes.telemetry.consent",
    JSON.stringify({ version: 1, status: "accepted", decidedAt: new Date().toISOString() }),
  );
  storage.setItem("tes.telemetry.playerId", "11111111-1111-4111-8111-111111111111");
  storage.setItem(
    "tes.telemetry.queue",
    JSON.stringify([
      { session_id: "bad", player_id: "bad", event_type: "tab_switch", payload: {} },
      { session_id: "22222222-2222-4222-8222-222222222222", player_id: "11111111-1111-4111-8111-111111111111", event_type: "evil_event", payload: {} },
    ]),
  );

  const reqs = [];
  const fetchImpl = async (url, opts) => {
    reqs.push({ url, opts, body: JSON.parse(opts.body) });
    return { ok: true, status: 201 };
  };
  const engine = new GameEngine({ config, state: createInitialState(config), enableAutosave: false });
  const tel = createTelemetryClient(engine, config, { storage, fetchImpl });

  // Poisoned entries stripped on load
  assert.equal(tel.getQueueLength(), 0);
  // Disallowed event types rejected
  assert.equal(tel.track("arbitrary_event", { x: 1 }), false);
  // Prototype pollution keys stripped & oversized strings truncated
  const evil = JSON.parse('{"__proto__":{"polluted":true},"ok":"' + "a".repeat(500) + '"}');
  assert.equal(tel.track("tab_switch", evil), true);
  await tel.flush();

  const evReq = reqs.find((r) => r.url.endsWith("/rest/v1/tes_events"));
  assert.ok(evReq, "Events request should be sent");
  assert.equal(evReq.opts.credentials, "omit");
  assert.equal(evReq.opts.referrerPolicy, "no-referrer");
  assert.equal(Object.prototype.hasOwnProperty.call(evReq.body[0].payload, "__proto__"), false);
  assert.equal(evReq.body[0].payload.ok.length, 120);
  assert.equal(({}).polluted, undefined);

  // Poison 400 batch dropped instead of infinite retry loop
  const badTelStorage = createMemoryStorage();
  const badFetch = async (url) => {
    if (url.endsWith("/rest/v1/tes_sessions")) return { ok: true, status: 201 };
    return { ok: false, status: 400 };
  };
  const badTel = createTelemetryClient(engine, config, { storage: badTelStorage, fetchImpl: badFetch });
  badTel.accept();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(badTel.getQueueLength(), 0, "400 poison batch must be dropped instead of looping forever");
});
