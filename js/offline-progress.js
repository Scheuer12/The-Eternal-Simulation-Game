/**
 * offline-progress.js
 * Deterministic offline simulation preserving phase residuals, Overclocker events,
 * automation cycles, and analytical steady-state production with Overflow Decay.
 */

import { GameEngine } from "./engine.js";
import { formatDuration, formatEnergy, big } from "./numeric.js";
import { isAnyAutomationPerkOwned } from "./automation-controller.js";
import { getActiveChallenge, getChallengeConfig } from "./challenges.js";
import { OFFLINE_ACCURACIES, OFFLINE_FINE_WINDOW_MS, getOfflineMaxSeconds, normalizeOfflineAccuracy } from "./offline-settings.js";
import { serializeState } from "./state.js";

const OFFLINE_BATCH_BUDGET_MS = 8;

function* offlineSteps(
  state,
  config,
  { developmentMode = false, now = Date.now(), since = state.lastSavedAt } = {},
) {
  const savedAt = Number(since);
  const offlineMs = Number.isFinite(savedAt) ? Math.max(0, now - savedAt) : 0;
  const offlineSeconds = offlineMs / 1000;
  const eligibleMs = Math.min(offlineMs, getOfflineMaxSeconds(config) * 1000);
  const capped = offlineMs > eligibleMs;

  const startEnergy = big(state.energy ?? 0);
  const startAImp = state.algorithms?.AImp?.owned ?? 0;
  const startAUpg = state.algorithms?.AUpg?.owned ?? 0;
  const startARec = state.algorithms?.ARec?.owned ?? 0;
  const startARed = state.algorithms?.ARed?.owned ?? 0;
  const startTotalEnergy = big(state.stats?.totalEnergyProduced ?? 0);

  if (eligibleMs < 1000) {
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
    state: JSON.parse(serializeState(state)),
    config,
    developmentMode,
    enableAutosave: false,
    persistSaves: false,
  });

  const accuracy = OFFLINE_ACCURACIES[normalizeOfflineAccuracy(state.settings?.offlineAccuracy)];
  const challengeLimit = getChallengeConfig(engine.config).ec09LimitSeconds;
  let elapsedMs = 0;
  while (elapsedMs < eligibleMs) {
    const st = engine.state;
    const dynamic = st.devices.overclocker.active || st.devices.chips.owned > 0 ||
      Object.values(st.devices.chips.allocations).some((count) => count > 0) ||
      st.manualStudy.active || Object.values(st.manualStudies).some((study) => study.active) ||
      (st.scienceAutomation.masterEnabled && isAnyAutomationPerkOwned(st));
    const remainingMs = eligibleMs - elapsedMs;
    const untilTransitionMs = OFFLINE_FINE_WINDOW_MS - elapsedMs;
    const configuredStepMs = untilTransitionMs > 0
      ? Math.min(accuracy.firstDayMs, untilTransitionMs)
      : accuracy.laterMs;

    let stepMs = Math.min(remainingMs, configuredStepMs);
    if (!dynamic) {
      // Constant production and decay are integrated analytically by the engine.
      // Re-evaluate the shortcut after the timed challenge ends.
      const challenge = getActiveChallenge(st);
      if (challenge?.id === "ec09") {
        const untilDeadlineMs = (challengeLimit - challenge.attempt.elapsedSeconds) * 1000 / st.gameSpeed;
        if (untilDeadlineMs > 1e-6) stepMs = Math.min(remainingMs, untilDeadlineMs);
      } else {
        stepMs = remainingMs;
      }
    }

    engine.tick(stepMs / 1000);
    elapsedMs += stepMs;
    yield elapsedMs / eligibleMs;
  }

  const actualSimulated = eligibleMs / 1000;
  const netEnergy = big(engine.state.energy ?? 0).sub(startEnergy);
  const totalEnergyProduced = big(engine.state.stats?.totalEnergyProduced ?? 0).sub(startTotalEnergy);
  const diffAImp = Math.max(0, (engine.state.algorithms?.AImp?.owned ?? 0) - startAImp);
  const diffAUpg = Math.max(0, (engine.state.algorithms?.AUpg?.owned ?? 0) - startAUpg);
  const diffARec = Math.max(0, (engine.state.algorithms?.ARec?.owned ?? 0) - startARec);
  const diffARed = Math.max(0, (engine.state.algorithms?.ARed?.owned ?? 0) - startARed);

  engine.syncChipTimers();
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

export function simulateOfflineProgress(state, config, options) {
  const steps = offlineSteps(state, config, options);
  let result = steps.next();
  while (!result.done) result = steps.next();
  return result.value;
}

export async function simulateOfflineProgressAsync(state, config, { onProgress, ...options } = {}) {
  const steps = offlineSteps(state, config, options);
  let batchStarted = performance.now();
  for (let result = steps.next(); ; result = steps.next()) {
    if (result.done) return result.value;
    if (performance.now() - batchStarted >= OFFLINE_BATCH_BUDGET_MS) {
      onProgress?.(result.value);
      // A timer gives the browser a chance to paint and run other tasks between batches.
      await new Promise((resolve) => setTimeout(resolve, 0));
      batchStarted = performance.now();
    }
  }
}
