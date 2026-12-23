/**
 * offline-progress.js
 * Deterministic offline simulation preserving phase residuals, Overclocker events,
 * automation cycles, and exact I Am Speed / 1e62 J milestone checks without overflow decay.
 */

import { GameEngine } from "./engine.js";
import { formatDuration, formatEnergy, big } from "./numeric.js";
import { getAutomationIntervalSeconds, isAnyAutomationPerkOwned } from "./automation-controller.js";

const DEFAULT_MAX_OFFLINE_SECONDS = 8 * 60 * 60;
const DEFAULT_STEP_SECONDS = 0.25;
const DEFAULT_MAX_STEPS = 120000;

export function simulateOfflineProgress(
  state,
  config,
  { developmentMode = false, now = Date.now() } = {}
) {
  const lastSavedAt = Number(state.lastSavedAt);
  const offlineSeconds = Number.isFinite(lastSavedAt)
    ? Math.max(0, (now - lastSavedAt) / 1000)
    : 0;

  const settings = config.offlineProgress ?? {};
  const maxOfflineSeconds = settings.maxOfflineSeconds ?? DEFAULT_MAX_OFFLINE_SECONDS;
  const baseStepSeconds = settings.stepSeconds ?? DEFAULT_STEP_SECONDS;
  const maxSteps = settings.maxSteps ?? DEFAULT_MAX_STEPS;
  const simulatedSeconds = Math.min(offlineSeconds, maxOfflineSeconds);
  const capped = offlineSeconds > simulatedSeconds;

  const startEnergy = big(state.energy ?? 0);
  const startAImp = state.algorithms?.AImp?.owned ?? 0;
  const startAUpg = state.algorithms?.AUpg?.owned ?? 0;
  const startARec = state.algorithms?.ARec?.owned ?? 0;
  const startARed = state.algorithms?.ARed?.owned ?? 0;
  const startTotalEnergy = big(state.stats?.totalEnergyProduced ?? 0);

  if (simulatedSeconds < 1 || baseStepSeconds <= 0 || maxSteps <= 0) {
    state.lastSavedAt = now;
    return {
      offlineSeconds,
      simulatedSeconds: 0,
      capped,
      startEnergy,
      endEnergy: startEnergy,
      netEnergy: big(0),
      totalEnergyProduced: big(0),
      studiesCompleted: { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 },
      algorithmImprovementsCompleted: 0,
      algorithmUpgradesCompleted: 0,
      algorithmRefactoringsCompleted: 0,
      algorithmRedesignsCompleted: 0,
      energyProduced: big(0),
    };
  }

  const engine = new GameEngine({
    state,
    config,
    developmentMode,
    enableAutosave: false,
  });

  // Use smart step sizes:
  // - If automation or overclock is active, advance with fine enough step for accurate event splitting.
  // - If pure steady-state (no chips, no manual study, no HD, no automation, no overclock), jump in one exact step!
  let remaining = simulatedSeconds;
  let steps = 0;

  while (remaining > 1e-9 && steps < maxSteps) {
    const st = engine.state;
    const ocActive = Boolean(st.devices?.overclocker?.active);
    const chipsOwned = st.devices?.chips?.owned ?? 0;
    const manualActive = Boolean(st.manualStudy?.active);
    const autoActive = Boolean(st.scienceAutomation?.masterEnabled && isAnyAutomationPerkOwned(st));

    let step;
    if (st.challenges?.active?.id === "ec09" && !ocActive && !autoActive && !chipsOwned && !manualActive) {
      const limitSec = Number(config.science?.challenges?.ec09LimitSeconds ?? 3600);
      const left = Math.max(0.05, limitSec - (st.challenges.active.elapsedSeconds ?? 0));
      step = Math.min(remaining, left);
    } else if (!ocActive && !chipsOwned && !manualActive && !autoActive) {
      // Pure steady-state production: exact analytical jump (including exact expm1 decay if active)
      step = remaining;
    } else if (autoActive) {
      const interval = getAutomationIntervalSeconds(st, config);
      // Batch offline simulation cleanly for Singularity (10 ms) without dropping time to maxSubsteps
      const maxBatch = Math.min(remaining, Math.max(interval * 1000, 10.0));
      step = Math.min(maxBatch, remaining);
    } else if (ocActive) {
      step = Math.min(remaining, Math.max(0.05, Math.min(baseStepSeconds, st.devices.overclocker.remainingDuration || baseStepSeconds)));
    } else {
      // Pure chip growth without automation: adaptive step capped to preserve smooth compounding
      step = Math.min(remaining, simulatedSeconds > 3600 ? 1.0 : baseStepSeconds);
    }

    engine.tick(step);
    remaining -= step;
    steps += 1;
  }

  const actualSimulated = simulatedSeconds - remaining;
  const netEnergy = big(engine.state.energy ?? 0).sub(startEnergy);
  const totalEnergyProduced = big(engine.state.stats?.totalEnergyProduced ?? 0).sub(startTotalEnergy);
  const diffAImp = Math.max(0, (engine.state.algorithms?.AImp?.owned ?? 0) - startAImp);
  const diffAUpg = Math.max(0, (engine.state.algorithms?.AUpg?.owned ?? 0) - startAUpg);
  const diffARec = Math.max(0, (engine.state.algorithms?.ARec?.owned ?? 0) - startARec);
  const diffARed = Math.max(0, (engine.state.algorithms?.ARed?.owned ?? 0) - startARed);

  if (engine.state.devices?.chips) {
    if (!engine.state.devices.chips.timers) engine.state.devices.chips.timers = {};
    engine.state.devices.chips.timers.AImp = engine.chipTimers.AImp;
    engine.state.devices.chips.timers.AUpg = engine.chipTimers.AUpg;
    engine.state.devices.chips.timers.ARec = engine.chipTimers.ARec;
    engine.state.devices.chips.timers.ARed = engine.chipTimers.ARed;
  }

  Object.assign(state, engine.state);
  state.lastSavedAt = now;

  const summary = {
    offlineSeconds,
    simulatedSeconds: actualSimulated,
    capped,
    startEnergy,
    endEnergy: state.energy,
    netEnergy,
    totalEnergyProduced,
    studiesCompleted: { AImp: diffAImp, AUpg: diffAUpg, ARec: diffARec, ARed: diffARed },
    algorithmImprovementsCompleted: diffAImp,
    algorithmUpgradesCompleted: diffAUpg,
    algorithmRefactoringsCompleted: diffARec,
    algorithmRedesignsCompleted: diffARed,
    energyProduced: totalEnergyProduced,
  };
  state.lastOfflineSummary = summary;

  if (actualSimulated >= 1 && Array.isArray(state.log)) {
    const parts = [];
    if (diffAImp > 0) parts.push(`+${diffAImp} AImp`);
    if (diffAUpg > 0) parts.push(`+${diffAUpg} AUpg`);
    if (diffARec > 0) parts.push(`+${diffARec} ARec`);
    if (diffARed > 0) parts.push(`+${diffARed} ARed`);
    const studiesStr = parts.length > 0 ? ` (${parts.join(", ")})` : "";
    state.log.unshift({
      id: `${now}-offline`,
      message: `Offline simulation: ${formatDuration(actualSimulated)} recovered, +${formatEnergy(netEnergy)} net energy${studiesStr}.`,
      tone: "discovery",
      at: state.stats?.gameTime ?? 0,
    });
    state.log = state.log.slice(0, 60);
  }

  return summary;
}
