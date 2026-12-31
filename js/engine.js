/**
 * engine.js
 * GameEngine / CommandEngine for The Eternal Simulation (Energy Era + Science Era v1).
 * Features:
 *  - No Power Cells or Energy Overflow Decay (unbounded Stored Energy accumulation)
 *  - Overclocker gradual reservation & cumulative consumption with exact event splitting
 *  - Particle Synthesizer preview/confirm atomic transaction (reentrancy-guarded)
 *  - Science Tree perks (45 nodes), Quarks (current balance Q), milestone 1e62 J
 *  - Deterministic sub-tick Science Automation cycles & Transistor Presets
 *  - Strict I Am Speed achievement (< 1.0 s real simulated time in a single Energy Era)
 */

import { big, bigMax, bigMin, toFiniteNumber, setGlobalNotation } from "./numeric.js";
import { evaluateAchievements } from "./achievements.js";
import { createInitialState, normalizeState, serializeState, serializeSnapshot, isDevicesUnlocked, hasAnyOwnedDevice, createInitialDiscoveryState, syncOpeningDiscoveries, OPENING_ML_ENERGY } from "./state.js";
import { getElement, evaluateElement } from "./component-registry.js";
import { defaultStatResolver } from "./stat-resolver.js";
import { defaultEffectRegistry } from "./effect-registry.js";
import { registerStandardEffects } from "./effect-system.js";
import { recordPurchaseAudit, exportAuditLogsAsJSON, exportAuditLogsAsCSV } from "./audit-logger.js";
import { quicksaveState, loadQuicksaveState, hasQuicksaveState, saveState, getPreMigrationSaveRaw, deleteState } from "./save-system.js";
import { recordStoryDiscovery } from "./narratives.js";
import { HOTKEY_ACTIONS, isHotkeyLetter } from "./hotkeys.js";
import { OFFLINE_ACCURACIES } from "./offline-settings.js";
import {
  calculateEnergyProduction,
  calculateEffectiveStudyDuration,
  calculateEffectiveStudySpeed,
  calculateAvailableData,
  calculateDataFromAlgorithms,
  calculateRequiredDataForNextComputerLevel,
  calculateFacilityOptimizationRequirement,
  calculateEffectiveMicroBase,
  calculateOverclockDuration,
  calculateOverclockBonusMultiplier,
  calculateOverclockPreview,
  calculateStudyImproveMilestone,
  calculateStudyImproveMultiplier,
  calculateBulkDeviceCost,
  calculateEffectiveConversionFactor,
  getBackpropagatorGate,
} from "./formulas.js";
import {
  SCIENCE_NODE_MAP,
  hasSciencePerk,
  getActivePerkSet,
  canAddNode,
  computeBuildCost,
  validateScienceBuild,
} from "./science-tree.js";
import {
  calculateSynthesisPreview,
  calculateSpGainFromEnergy,
  calculateQuarksGain,
  calculatePowerCellCapacity,
  calculatePowerCellCost,
  calculateBulkPowerCellCost,
  calculateMaxAffordablePowerCells,
  advanceEnergyWithDecay,
} from "./science-economy.js";
import {
  AUTOMATION_DEVICE_ORDER,
  STUDY_TIE_BREAK,
  getAutomationIntervalSeconds,
  isAnyAutomationPerkOwned,
  computePresetAllocation,
  executeAutomationCycle,
  normalizeWeightsTo100,
  createDefaultAutomationProfileSnapshot,
} from "./automation-controller.js";
import {
  CHALLENGE_MAP,
  getChallengeConfig,
  getChallengeGoalText,
  isChallengeUnlocked,
  getActiveChallenge,
  createChallengeAttempt,
  checkChallengeActionAllowed,
  evaluateChallengeTerminal,
  createInitialChallengesState,
} from "./challenges.js";

const DEV_MODE_PASSWORD_HASH = "8565d54e0d9f4309a2a6c76cd53e6460fa7d9a77cb044896cdb5c5c8d5e025af";
const DEV_SESSION_KEY = "the-eternal-simulation.dev-unlocked";
const DEV_CONFIG_OVERRIDES_KEY = "the-eternal-simulation.dev-config-overrides";

// Compact synchronous SHA-256 (works on http://, https://, file://, and Node)
function tesSha256Hex(ascii) {
  function rrot(v, n) { return (v >>> n) | (v << (32 - n)); }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = "";
  const words = [];
  const asciiBitLength = ascii.length * 8;
  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate += 1) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      primeCounter += 1;
    }
  }
  let s = ascii + "\x80";
  while ((s.length % 64) - 56) s += "\x00";
  for (let i = 0; i < s.length; i += 1) {
    const j = s.charCodeAt(i);
    if (j >> 8) return "";
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i += 1) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 = hash[7]
        + (rrot(e, 6) ^ rrot(e, 11) ^ rrot(e, 25))
        + ((e & hash[5]) ^ (~e & hash[6]))
        + k[i]
        + (w[i] = i < 16 ? w[i] : (
          w[i - 16]
          + (rrot(w15, 7) ^ rrot(w15, 18) ^ (w15 >>> 3))
          + w[i - 7]
          + (rrot(w2, 17) ^ rrot(w2, 19) ^ (w2 >>> 10))
        ) | 0);
      const temp2 = (rrot(a, 2) ^ rrot(a, 13) ^ rrot(a, 22))
        + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.length = 8;
    }
    for (let i = 0; i < 8; i += 1) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (let i = 0; i < 8; i += 1) {
    for (let j = 3; j + 1; j -= 1) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

function deepCloneConfig(obj) {
  try {
    return JSON.parse(JSON.stringify(obj ?? {}));
  } catch {
    return { ...(obj ?? {}) };
  }
}

function setConfigPath(targetObj, pathStr, val) {
  const parts = String(pathStr).split(".");
  let cur = targetObj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const k = parts[i];
    if (!cur[k] || typeof cur[k] !== "object") cur[k] = {};
    cur = cur[k];
  }
  cur[parts[parts.length - 1]] = val;
}

function getConfigPath(targetObj, pathStr, fallback = undefined) {
  const parts = String(pathStr).split(".");
  let cur = targetObj;
  for (const k of parts) {
    if (cur == null || typeof cur !== "object" || !(k in cur)) return fallback;
    cur = cur[k];
  }
  return cur;
}

function loadSavedDevConfigOverrides() {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(DEV_CONFIG_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export class GameEngine {
  constructor({
    state = null,
    config = {},
    statResolver = defaultStatResolver,
    effectRegistry = defaultEffectRegistry,
    developmentMode = false,
    enableAutosave = true,
    persistSaves = true,
  } = {}) {
    this.baseConfig = deepCloneConfig(config);
    this.config = deepCloneConfig(config);
    this.devConfigOverrides = loadSavedDevConfigOverrides();
    for (const [pathStr, val] of Object.entries(this.devConfigOverrides)) {
      if (typeof val === "number" && Number.isFinite(val)) {
        setConfigPath(this.config, pathStr, val);
      } else if (typeof val === "boolean") {
        setConfigPath(this.config, pathStr, val);
      }
    }
    this.statResolver = statResolver;
    this.effectRegistry = effectRegistry;
    this.developmentMode = developmentMode;
    this.enableAutosave = Boolean(enableAutosave);
    this.persistSaves = persistSaves;
    this.devUnlocked = false;
    try {
      if (typeof sessionStorage !== "undefined" && sessionStorage.getItem(DEV_SESSION_KEY) === "1") {
        this.devUnlocked = true;
      }
    } catch {
      this.devUnlocked = false;
    }

    registerStandardEffects(this.effectRegistry, this.config);

    this.state = state ? normalizeState(state, this.config) : createInitialState(this.config);
    this.achievementNotifications = evaluateAchievements(this.state);
    if (!this.devUnlocked) {
      this.state.devMode = false;
    } else if (developmentMode && state === null) {
      this.state.devMode = true;
    } else if (developmentMode !== undefined && state === null) {
      this.state.devMode = Boolean(developmentMode);
    }
    setGlobalNotation(this.state.settings?.notation ?? "engineering_num");
    this.statResolver.invalidateCache();
    this.listeners = new Set();
    this.autoSaveTimer = 0;
    this.heldHotkeys = new Set();
    this.continuousStudyTargets = new Set();
    this.continuousStudySources = {
      AImp: new Set(),
      AUpg: new Set(),
      ARec: new Set(),
      ARed: new Set(),
    };
    this.studyButtonQueues = {
      AImp: 0,
      AUpg: 0,
      ARec: 0,
      ARed: 0,
    };
    this.pendingHotkeyHintTarget = null;
    this._synthesizing = false;
    this._synthesisSnapshot = null;
    this.chipTimers = {
      AImp: Number(this.state.devices?.chips?.timers?.AImp ?? 0),
      AUpg: Number(this.state.devices?.chips?.timers?.AUpg ?? 0),
      ARec: Number(this.state.devices?.chips?.timers?.ARec ?? 0),
      ARed: Number(this.state.devices?.chips?.timers?.ARed ?? 0),
    };
  }

  get continuousStudyTarget() {
    if (!this.continuousStudyTargets || this.continuousStudyTargets.size === 0) return null;
    return Array.from(this.continuousStudyTargets)[0];
  }

  set continuousStudyTarget(val) {
    if (!this.continuousStudyTargets) this.continuousStudyTargets = new Set();
    this.continuousStudyTargets.clear();
    if (val) this.continuousStudyTargets.add(val);
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    this.statResolver.invalidateCache();
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch (err) {
        console.error("Error in GameEngine listener:", err);
      }
    }
  }

  // ==========================================================================
  // TICK / SIMULATION RUNNER (with exact sub-tick event splitting)
  // ==========================================================================

  tick(deltaSeconds = 0.05) {
    const rawDelta = Math.max(0, Number(deltaSeconds) || 0);
    const totalDelta = rawDelta * (this.state.gameSpeed ?? 1.0);
    if (!Number.isFinite(totalDelta) || totalDelta <= 0) return;

    let remaining = totalDelta;

    while (remaining > 1e-12) {
      let dtStep = remaining;

      const oc = this.state.devices?.overclocker;
      if (oc?.active && oc.remainingDuration > 0) {
        dtStep = Math.min(dtStep, oc.remainingDuration);
      }

      // Split exactly at EC09 timer deadline so large ticks never miss 3600.0 s boundary
      const activeCh = getActiveChallenge(this.state);
      if (activeCh && activeCh.id === "ec09") {
        const limitSec = getChallengeConfig(this.config).ec09LimitSeconds;
        const left = limitSec - (activeCh.attempt.elapsedSeconds ?? 0);
        if (left > 1e-12) {
          dtStep = Math.min(dtStep, left);
        }
      }

      const autoState = this.state.scienceAutomation;
      const curInterval = (autoState?.masterEnabled && isAnyAutomationPerkOwned(this.state))
        ? getAutomationIntervalSeconds(this.state, this.config)
        : Infinity;
      if (Number.isFinite(curInterval) && curInterval > 0) {
        const untilCycle = Math.max(0, curInterval - (autoState.cycleAccumulator ?? 0));
        if (untilCycle > 0) {
          dtStep = Math.min(dtStep, untilCycle);
        }
      }

      if (dtStep <= 0) break;

      this._advanceContinuousStep(dtStep);
      remaining -= dtStep;

      if (Number.isFinite(curInterval) && curInterval > 0 && autoState?.masterEnabled && isAnyAutomationPerkOwned(this.state)) {
        autoState.cycleAccumulator = (autoState.cycleAccumulator ?? 0) + dtStep;
        if (autoState.cycleAccumulator >= curInterval - 1e-11) {
          autoState.cycleAccumulator = Math.max(0, autoState.cycleAccumulator - curInterval);
          executeAutomationCycle(this);
        }
      }
    }

    // 7. Configurable Auto-save (0 = Off)
    if (this.enableAutosave) {
      const intervalSec = Number(this.state.settings?.autosaveIntervalSeconds ?? 5);
      if (intervalSec > 0) {
        this.autoSaveTimer += rawDelta;
        if (this.autoSaveTimer >= intervalSec) {
          this.autoSaveTimer = 0;
          this.save();
        }
      }
    }
  }

  _advanceContinuousStep(delta) {
    if (delta <= 0) return;

    const eraTimeBefore = this.state.stats?.timeInCurrentEra ?? 0;
    const energyBefore = big(this.state.energy ?? 0);

    // 1. Energy Production + exact analytical Overflow Decay (active ONLY after 1st Particle Synthesis)
    const production = calculateEnergyProduction(this.state, this.config, this.statResolver);
    const decayActive = Boolean(this.state.science?.decayActive);
    const capacity = calculatePowerCellCapacity(this.state.science?.powerCells ?? 0, this.config);
    const stepRes = advanceEnergyWithDecay(energyBefore, production, capacity, delta, decayActive, this.config);
    const gained = stepRes.grossGained;
    const decayLoss = stepRes.decayLoss;
    const energyAfter = stepRes.energyAfter;
    this.state.energy = energyAfter;

    if (gained.gt(0)) {
      this.state.stats.totalEnergyProduced = big(this.state.stats.totalEnergyProduced ?? 0).add(gained);
      this.state.stats.totalEnergyProducedEra = big(this.state.stats.totalEnergyProducedEra ?? 0).add(gained);
    }
    if (decayLoss.gt(0)) {
      this.state.stats.totalDecayLoss = big(this.state.stats.totalDecayLoss ?? 0).add(decayLoss);
      this.state.stats.decayLossEra = big(this.state.stats.decayLossEra ?? 0).add(decayLoss);
    }

    // Net balance after decay drives peaks, milestones, purchases, and syntheses
    if (energyAfter.gt(this.state.peakEnergy ?? 0)) {
      this.state.peakEnergy = energyAfter;
    }
    // peakEnergySinceSynthesis is preserved across ML and SO (only cleared on Synthesis confirmation or Challenge start)
    if (this.state.science && energyAfter.gt(this.state.science.peakEnergySinceSynthesis ?? 0)) {
      this.state.science.peakEnergySinceSynthesis = energyAfter;
    }

    // Track active Challenge elapsed simulation time (strictly effective sim time, including offline)
    const activeCh = getActiveChallenge(this.state);
    if (activeCh) {
      activeCh.attempt.elapsedSeconds = (activeCh.attempt.elapsedSeconds ?? 0) + delta;
    }

    // Advance clocks ONCE per simulated step
    if (this.state.stats) {
      this.state.stats.gameTime = (this.state.stats.gameTime ?? 0) + delta;
      this.state.stats.timeInCurrentEra = eraTimeBefore + delta;
      this.state.stats.timeSinceLastSO = (this.state.stats.timeSinceLastSO ?? 0) + delta;
      this.state.stats.timeSinceLastML = (this.state.stats.timeSinceLastML ?? 0) + delta;

      const compLevel = this.state.computerLevel ?? 1;
      if (compLevel > (this.state.stats.highestComputerLevel ?? 1)) {
        this.state.stats.highestComputerLevel = compLevel;
      }
      if (energyAfter.gt(this.state.stats.highestStoredEnergy ?? 0)) {
        this.state.stats.highestStoredEnergy = energyAfter;
        if ((!this.state.achievements?.powerhouse && energyAfter.gte("1e-12")) ||
            (!this.state.achievements?.flea_jump && energyAfter.gte("3e-6"))) {
          this.achievementNotifications.push(...evaluateAchievements(this.state));
        }
      }
      if (production.gt(this.state.stats.highestGrossEnergyRate ?? 0)) {
        this.state.stats.highestGrossEnergyRate = production;
      }

      // First crossing of 100e9 J in this Energy Era (interpolated / bisected accurately inside step)
      const synthThresh = big(this.config.science?.synthesisEnergyThreshold ?? 1e11);
      if (this.state.stats.run100e9Time == null && energyAfter.gte(synthThresh)) {
        let crossTime = this.state.stats.timeInCurrentEra;
        if (energyBefore.lt(synthThresh) && gained.gt(0)) {
          if (!decayActive || decayLoss.lte(0)) {
            const frac = synthThresh.sub(energyBefore).div(gained).toNumber();
            if (Number.isFinite(frac) && frac >= 0 && frac <= 1) {
              crossTime = eraTimeBefore + delta * frac;
            }
          } else {
            let lo = 0;
            let hi = delta;
            for (let iter = 0; iter < 40; iter += 1) {
              const mid = (lo + hi) * 0.5;
              const probe = advanceEnergyWithDecay(energyBefore, production, capacity, mid, true, this.config);
              if (probe.energyAfter.gte(synthThresh)) hi = mid;
              else lo = mid;
            }
            crossTime = eraTimeBefore + hi;
          }
        }
        this.state.stats.run100e9Time = crossTime;
        if (this.state.stats.fastest100e9Time == null || crossTime < this.state.stats.fastest100e9Time) {
          this.state.stats.fastest100e9Time = crossTime;
        }
        // Strict I Am Speed check: t < 1.0 s, not dev-tainted, not disqualified
        const speedLimit = this.config.science?.iAmSpeedSeconds ?? 1.0;
        const recs = this.state.science?.records;
        if (
          recs &&
          !recs.iAmSpeedUnlocked &&
          !recs.devTaintedRun &&
          !recs.iAmSpeedDisqualified &&
          crossTime < speedLimit
        ) {
          recs.iAmSpeedUnlocked = true;
          recs.iAmSpeedTime = crossTime;
          recs.iAmSpeedUnlockedAt = Date.now();
        }
      }

      // Permanent 100e60 J (1e62 J) milestone tracking
      const genThresh = big(this.config.science?.generatorEnergyThreshold ?? 1e62);
      if (this.state.science && !this.state.science.milestone1e62Reached && energyAfter.gte(genThresh)) {
        this.state.science.milestone1e62Reached = true;
        this.state.science.milestone1e62Time = this.state.stats.gameTime;
      }
    }

    // 3. Hotkeys Continuous Execution
    this._tickHotkeys(delta);

    // 4. Study Workers: Manual Study & AutoCalculator Chips (run while Overclock snapshot is still active)
    this._tickManualStudy(delta);
    this._tickAutoChips(delta);

    // 5. Overclocker gradual reservation & cumulative consumption
    this._tickOverclocker(delta);

    // 6. Check Technological Unlock Milestones & Persistent Challenge Rewards
    this._evaluateUnlocks();
    this._grantPersistentChallengeAutoCalculators();

    // 7. EC06 reward: Automatic Study Levels (global toggle, independent of automation cycle)
    this._runAutoStudyLevelsIfEnabled();

    // 8. Evaluate terminal Challenge conditions (win/fail atomically)
    this._checkChallengeTerminal();
  }

  _tickOverclocker(delta) {
    const oc = this.state.devices?.overclocker;
    if (!oc || !oc.active) return;

    const D = Number(oc.duration || 0);
    const T0 = Math.max(0, Math.floor(oc.initialTransistors || oc.consumedTransistors || 0));
    const target = oc.target;

    oc.activeSeconds = (oc.activeSeconds ?? 0) + delta;
    const t = oc.activeSeconds;
    const clampedT = D > 0 ? Math.min(1, Math.max(0, t / D)) : 1;
    const ended = D <= 0 || t >= D - 1e-12;

    if (this.state.stats?.overclocker) {
      this.state.stats.overclocker.totalActiveSeconds =
        (this.state.stats.overclocker.totalActiveSeconds ?? 0) + delta;
    }

    const desiredConsumed = ended ? T0 : Math.floor(T0 * clampedT);
    const alreadyConsumed = Math.max(0, Math.floor(oc.consumedTransistors ?? 0));
    const toDebit = Math.max(0, desiredConsumed - alreadyConsumed);

    if (toDebit > 0) {
      if (!oc.legacyPreDebited) {
        const currentReserved = Math.max(0, Math.floor(oc.reservedTransistors ?? 0));
        const actualDebit = Math.min(toDebit, currentReserved);
        oc.reservedTransistors = Math.max(0, currentReserved - actualDebit);
        this.state.devices.transistorsPurchased = Math.max(
          0,
          (this.state.devices.transistorsPurchased ?? 0) - actualDebit,
        );
        if (target && this.state.devices.transistorAllocations) {
          this.state.devices.transistorAllocations[target] = Math.max(
            0,
            (this.state.devices.transistorAllocations[target] ?? 0) - actualDebit,
          );
        }
        if (this.state.stats?.overclocker) {
          this.state.stats.overclocker.totalTransistorsConsumed =
            (this.state.stats.overclocker.totalTransistorsConsumed ?? 0) + actualDebit;
        }
      }
      oc.consumedTransistors = alreadyConsumed + toDebit;
    }

    if (ended) {
      oc.active = false;
      oc.remainingDuration = 0;
      oc.activeSeconds = D;
      oc.target = null;
      oc.reservedTransistors = 0;
      oc.legacyPreDebited = false;
      this.statResolver.invalidateCache();
    } else {
      oc.remainingDuration = Math.max(0, D - t);
    }
  }

  _tickManualStudy(delta) {
    if (!this.state.manualStudies) {
      this.state.manualStudies = {
        AImp: { active: false, elapsed: 0 },
        AUpg: { active: false, elapsed: 0 },
        ARec: { active: false, elapsed: 0 },
        ARed: { active: false, elapsed: 0 },
      };
      if (this.state.manualStudy?.target && this.state.manualStudy.active) {
        this.state.manualStudies[this.state.manualStudy.target].active = true;
        this.state.manualStudies[this.state.manualStudy.target].elapsed = this.state.manualStudy.elapsed;
      }
    }

    const targets = ["AImp", "AUpg", "ARec", "ARed"];
    for (const target of targets) {
      const study = this.state.manualStudies[target];
      if (!study || !study.active) continue;

      if (target === "AUpg" && !this.state.unlocks?.AUpg) {
        study.active = false;
        continue;
      }
      if (target === "ARec" && !this.state.unlocks?.ARec) {
        study.active = false;
        continue;
      }
      if (target === "ARed" && !this.state.unlocks?.ARed) {
        study.active = false;
        continue;
      }

      study.elapsed += delta;
      const effectiveDur = calculateEffectiveStudyDuration(target, this.state, this.config, this.statResolver);
      const isContinuous = this.continuousStudyTargets.has(target);

      if (effectiveDur <= 0) {
        study.elapsed = 0;
        continue;
      }

      let guard = 0;
      while (study.elapsed >= effectiveDur && guard < 10000) {
        guard += 1;
        const fromButtonQueue = (this.studyButtonQueues?.[target] ?? 0) > 0 && (this.state.studyQueues?.[target] ?? 0) > 0;
        const fromPointerHold = Boolean(this.continuousStudySources?.[target]?.has("pointer"));
        const fromManualStudyButton = fromButtonQueue || fromPointerHold;
        const success = this._executeSingleStudyCompletion(target, { fromManualStudyButton });
        if (success) {
          study.elapsed -= effectiveDur;
          if (fromButtonQueue) {
            this.studyButtonQueues[target] = Math.max(0, (this.studyButtonQueues[target] ?? 0) - 1);
          }
          if (this.state.studyQueues[target] > 0) {
            this.state.studyQueues[target] -= 1;
          }
          if (!isContinuous && (this.state.studyQueues[target] ?? 0) <= 0) {
            study.active = false;
            study.elapsed = 0;
            break;
          }
        } else {
          study.elapsed = effectiveDur;
          break;
        }
      }
    }

    const anyActive = targets.some((t) => this.state.manualStudies[t]?.active);
    this.state.manualStudy.active = anyActive;
    if (anyActive) {
      const activeTarget = targets.find((t) => this.state.manualStudies[t]?.active);
      if (!this.state.manualStudies[this.state.manualStudy?.target]?.active) {
        this.state.manualStudy.target = activeTarget || null;
      }
      if (this.state.manualStudy.target) {
        this.state.manualStudy.elapsed = this.state.manualStudies[this.state.manualStudy.target]?.elapsed ?? 0;
      }
    } else {
      this.state.manualStudy.elapsed = 0;
    }
  }

  _tickAutoChips(delta) {
    const chips = this.state.devices?.chips;
    if (!chips) return;
    const totalAlloc = Object.values(chips.allocations ?? {}).reduce((s, v) => s + (Number(v) || 0), 0);
    if ((chips.owned ?? 0) <= 0 && totalAlloc <= 0) return;

    const factor = calculateEffectiveConversionFactor(this.state, this.config);

    for (const target of ["AImp", "AUpg", "ARec", "ARed"]) {
      if (chips.enabled && chips.enabled[target] === false) continue;
      const workerCount = chips.allocations?.[target] ?? 0;
      if (workerCount <= 0) continue;
      if (target === "AUpg" && !this.state.unlocks.AUpg) continue;
      if (target === "ARec" && !this.state.unlocks.ARec) continue;
      if (target === "ARed" && !this.state.unlocks.ARed) continue;

      const effectiveDur = calculateEffectiveStudyDuration(target, this.state, this.config, this.statResolver);
      if (effectiveDur <= 0) continue;

      this.chipTimers[target] = (this.chipTimers[target] ?? 0) + delta;

      if (this.chipTimers[target] >= effectiveDur) {
        const fullCycles = Math.floor(this.chipTimers[target] / effectiveDur);
        const desiredUnits = fullCycles * workerCount;

        if (target === "AImp") {
          this.state.algorithms.AImp.owned += desiredUnits;
          this.state.algorithms.AImp.produced += desiredUnits;
          if (this.state.stats?.studiesCompleted) {
            this.state.stats.studiesCompleted.AImp = (this.state.stats.studiesCompleted.AImp ?? 0) + desiredUnits;
          }
          if (this.state.studyImproves?.AImp) {
            this.state.studyImproves.AImp.completions += desiredUnits;
          }
          this.chipTimers[target] -= fullCycles * effectiveDur;
          this.statResolver.invalidateCache();
        } else {
          const inputMap = { AUpg: "AImp", ARec: "AUpg", ARed: "ARec" };
          const inputKey = inputMap[target];
          const availableInput = this.state.algorithms[inputKey]?.owned ?? 0;
          const maxAffordable = Math.min(desiredUnits, Math.floor(availableInput / factor));

          if (maxAffordable > 0) {
            if (this.state.studyAffordedThisSo) this.state.studyAffordedThisSo[target] = true;
            this.state.algorithms[inputKey].owned -= maxAffordable * factor;
            this.state.algorithms[target].owned += maxAffordable;
            this.state.algorithms[target].produced += maxAffordable;
            if (target === "ARec") this._recordARecProducedForChallenge(maxAffordable);
            if (this.state.stats?.studiesCompleted) {
              this.state.stats.studiesCompleted[target] =
                (this.state.stats.studiesCompleted[target] ?? 0) + maxAffordable;
            }
            if (this.state.studyImproves?.[target]) {
              this.state.studyImproves[target].completions += maxAffordable;
            }
            const executedCycles = Math.min(fullCycles, Math.ceil(maxAffordable / workerCount));
            this.chipTimers[target] -= executedCycles * effectiveDur;
            this.statResolver.invalidateCache();
          } else {
            this.chipTimers[target] = Math.min(this.chipTimers[target], effectiveDur);
          }
        }
      }
    }
  }

  _recordManualButtonCompletion(target) {
    if (!this.state.discovery) this.state.discovery = createInitialDiscoveryState();
    const d = this.state.discovery;
    if (d.hotkeyHintShown || d.holdToStudyUsed) return;
    d.manualStudyClicks = (d.manualStudyClicks ?? 0) + 1;
    if (d.manualStudyClicks >= 5) {
      d.hotkeyHintShown = true;
      this.pendingHotkeyHintTarget = target;
      this._emitMilestone("fifth_manual_study", { target, count: d.manualStudyClicks });
      this.save?.();
    }
  }

  _executeSingleStudyCompletion(target, { fromManualStudyButton = false } = {}) {
    const factor = calculateEffectiveConversionFactor(this.state, this.config);

    if (target === "AImp") {
      const wasFirstAImp = !this.state.discovery?.firstImprovementCompleted && (this.state.algorithms.AImp.produced ?? 0) === 0;
      if (wasFirstAImp && this.state.narrative && this.state.narrative.firstAImpRate == null) {
        this.state.narrative.firstAImpRate = this.config.economy?.algorithmBaseStrength ?? 1e-15;
      }
      this.state.algorithms.AImp.owned += 1;
      this.state.algorithms.AImp.produced += 1;
      if (this.state.stats?.studiesCompleted) {
        this.state.stats.studiesCompleted.AImp = (this.state.stats.studiesCompleted.AImp ?? 0) + 1;
      }
      if (this.state.studyImproves?.AImp) {
        this.state.studyImproves.AImp.completions += 1;
      }
      this._emitMilestone("first_aimp", { owned: this.state.algorithms.AImp.owned });
      this._emitMilestone("first_manual_study", { target });
      if (fromManualStudyButton) this._recordManualButtonCompletion(target);
      this.statResolver.invalidateCache();
      return true;
    }

    const inputMap = { AUpg: "AImp", ARec: "AUpg", ARed: "ARec" };
    const inputKey = inputMap[target];
    if (!inputKey) return false;

    if ((this.state.algorithms[inputKey]?.owned ?? 0) >= factor) {
      if (this.state.studyAffordedThisSo) this.state.studyAffordedThisSo[target] = true;
      this.state.algorithms[inputKey].owned -= factor;
      this.state.algorithms[target].owned += 1;
      this.state.algorithms[target].produced += 1;
      if (target === "ARec") this._recordARecProducedForChallenge(1);
      if (this.state.stats?.studiesCompleted) {
        this.state.stats.studiesCompleted[target] =
          (this.state.stats.studiesCompleted[target] ?? 0) + 1;
      }
      if (this.state.studyImproves?.[target]) {
        this.state.studyImproves[target].completions += 1;
      }
      this._emitMilestone("first_manual_study", { target });
      if (target === "AUpg") this._emitMilestone("first_aupg", { owned: this.state.algorithms.AUpg.owned });
      if (target === "ARec") this._emitMilestone("first_arec_study", { owned: this.state.algorithms.ARec.owned });
      if (fromManualStudyButton) this._recordManualButtonCompletion(target);
      this.statResolver.invalidateCache();
      return true;
    }
    return false;
  }

  _emitMilestone(key, payload = {}) {
    if (!key) return;
    if (!this.state.telemetryMilestones || typeof this.state.telemetryMilestones !== "object") {
      this.state.telemetryMilestones = {};
    }
    if (this.state.telemetryMilestones[key]) return;
    this.state.telemetryMilestones[key] = true;
    try {
      globalThis.__TES_TELEMETRY__?.recordMilestone?.(key, {
        ...payload,
        game_time: Math.round(Number(this.state.stats?.gameTime ?? 0) * 10) / 10,
        ml: Math.max(1, Math.floor(this.state.computerLevel ?? 1)),
        so: Math.max(0, Math.floor(this.state.facilityOptimizations ?? 0)),
      });
    } catch {
      // Telemetry must never interrupt gameplay
    }
  }

  _evaluateUnlocks() {
    const d = this.state.devices;
    const u = this.state.unlocks;

    if (!u.devices && isDevicesUnlocked(this.state)) {
      u.devices = true;
      if ((this.state.computerLevel ?? 1) >= 2) {
        this._emitMilestone("devices_unlocked", { trigger: "ml2" });
      }
    }
    if (!u.chips && ((this.state.computerLevel ?? 1) >= 2 || (this.state.facilityOptimizations ?? 0) >= 1 || u.devices)) {
      u.chips = true;
    }
    const anyChipAlloc = (d.chips?.allocations?.AImp ?? 0) > 0 || (d.chips?.allocations?.AUpg ?? 0) > 0 || (d.chips?.allocations?.ARec ?? 0) > 0 || (d.chips?.allocations?.ARed ?? 0) > 0;
    if (!u.transistorBoard && ((d.chips?.owned ?? 0) > 0 || anyChipAlloc)) {
      u.transistorBoard = true;
    }
    const reqT = this.config.devices?.microprocessor?.transistorsRequiredToUnlock ?? 0;
    if (!u.microprocessor && d.transistorBoard?.owned && (d.transistorsPurchased ?? 0) >= reqT) {
      u.microprocessor = true;
    }
    const minOverclock = this.config.devices?.overclocker?.minTransistors ?? 2;
    if (!u.overclocker && (d.microprocessor?.owned ?? 0) > 0 &&
        Object.values(d.transistorAllocations ?? {}).some((count) => count >= minOverclock)) {
      u.overclocker = true;
    }
    if (!u.capacitor && (this.state.computerLevel ?? 1) >= 2) {
      u.capacitor = true;
    }
    if (!u.processor && (big(this.state.energy).gte(1e-6) || big(this.state.peakEnergy ?? 0).gte(1e-6))) {
      u.processor = true;
    }
    if (!u.ram && (this.state.facilityOptimizations ?? 0) >= 1) {
      u.ram = true;
    }
    if (!u.AUpg && ((this.state.computerLevel ?? 1) >= 2 || (this.state.facilityOptimizations ?? 0) >= 1)) {
      u.AUpg = true;
    }
    if (!u.ARec && ((this.state.computerLevel ?? 1) >= 2 || (this.state.facilityOptimizations ?? 0) >= 1)) {
      u.ARec = true;
    }
    const firstImprovement = this.state.discovery.firstImprovementCompleted;
    const mlRevealed = this.state.discovery.machineLearningRevealed;
    const aUpgWasUnlocked = Boolean(u.AUpg);
    const aRecWasUnlocked = Boolean(u.ARec);
    syncOpeningDiscoveries(this.state);
    if (!aUpgWasUnlocked && u.AUpg) {
      this._emitMilestone("aupg_discovered", { ownedAImp: this.state.algorithms?.AImp?.owned ?? 0 });
    }
    if (!aRecWasUnlocked && u.ARec) {
      if (this.state.narrative) {
        if (this.state.narrative.aRecVariant == null) {
          const alreadyEnough = big(this.state.energy ?? 0).gte(OPENING_ML_ENERGY) ||
            big(this.state.stats?.highestStoredEnergy ?? 0).gte(OPENING_ML_ENERGY);
          this.state.narrative.aRecVariant = alreadyEnough ? "energy-already-reached" : "default";
        }
        this.state.narrative.aRecDiscoveryCompleted = true;
        recordStoryDiscovery(this.state, "arec-discovery");
      }
      this._emitMilestone("arec_discovered", { ownedAUpg: this.state.algorithms?.AUpg?.owned ?? 0 });
    }
    if (!mlRevealed && this.state.discovery.machineLearningRevealed) {
      this._emitMilestone("ml_discovered", { ownedARec: this.state.algorithms?.ARec?.owned ?? 0 });
    }
    if (firstImprovement !== this.state.discovery.firstImprovementCompleted ||
        aUpgWasUnlocked !== Boolean(u.AUpg) ||
        aRecWasUnlocked !== Boolean(u.ARec) ||
        mlRevealed !== this.state.discovery.machineLearningRevealed) this.save();
    if (!u.ARed && (this.state.facilityOptimizations ?? 0) >= 2) {
      u.ARed = true;
    }
    if (!u.backpropagator) {
      const { curARed, revealARed } = getBackpropagatorGate(this.state, this.config);
      if (curARed >= revealARed) u.backpropagator = true;
    }
    if (u.backpropagator) this._recordBackpropagationDiscovery();
  }

  _recordBackpropagationDiscovery() {
    if (recordStoryDiscovery(this.state, "backpropagation")) {
      this.state.narrative.backpropagationPending = true;
      this.state.discovery.backpropUnlocked = true;
    }
  }

  // ==========================================================================
  // COMMANDS & USER ACTIONS
  // ==========================================================================

  startManualStudy(target, count = 1, { source = null } = {}) {
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(target)) return false;
    if (target === "AUpg" && !this.state.unlocks.AUpg) return false;
    if (target === "ARec" && !this.state.unlocks.ARec) return false;
    if (target === "ARed" && !this.state.unlocks.ARed) return false;

    const k = Math.max(1, Math.floor(count ?? 1));
    if (this.state.stats?.studiesCompleted?.[target] === 0) {
      if (this.studyButtonQueues) this.studyButtonQueues[target] = 0;
    }
    this.state.studyQueues[target] = (this.state.studyQueues[target] ?? 0) + k;
    if (source === "button") {
      if (!this.studyButtonQueues) this.studyButtonQueues = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
      this.studyButtonQueues[target] = Math.min(this.state.studyQueues[target], (this.studyButtonQueues[target] ?? 0) + k);
    }
    if (!this.state.manualStudies) {
      this.state.manualStudies = {
        AImp: { active: false, elapsed: 0 },
        AUpg: { active: false, elapsed: 0 },
        ARec: { active: false, elapsed: 0 },
        ARed: { active: false, elapsed: 0 },
      };
    }
    if (!this.state.manualStudies[target]) {
      this.state.manualStudies[target] = { active: false, elapsed: 0 };
    }
    this.state.manualStudies[target].active = true;
    this.state.manualStudy.target = target;
    this.state.manualStudy.active = true;
    this.notify();
    return true;
  }

  pauseManualStudy(target = null) {
    if (target) {
      if (this.state.manualStudies?.[target]) {
        this.state.manualStudies[target].active = false;
      }
      this.continuousStudySources?.[target]?.clear?.();
      this.continuousStudyTargets.delete(target);
      if (this.studyButtonQueues) this.studyButtonQueues[target] = 0;
      const anyActive = Object.values(this.state.manualStudies ?? {}).some((s) => s.active);
      this.state.manualStudy.active = anyActive;
    } else {
      if (this.state.manualStudies) {
        for (const t of ["AImp", "AUpg", "ARec", "ARed"]) {
          if (this.state.manualStudies[t]) {
            this.state.manualStudies[t].active = false;
          }
          this.continuousStudySources?.[t]?.clear?.();
          if (this.studyButtonQueues) this.studyButtonQueues[t] = 0;
        }
      }
      this.state.manualStudy.active = false;
      this.continuousStudyTargets.clear();
    }
    this.notify();
  }

  startContinuousStudy(target, source = "direct") {
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(target)) return false;
    if (target === "AUpg" && !this.state.unlocks?.AUpg) return false;
    if (target === "ARec" && !this.state.unlocks?.ARec) return false;
    if (target === "ARed" && !this.state.unlocks?.ARed) return false;

    if (!this.continuousStudySources) {
      this.continuousStudySources = { AImp: new Set(), AUpg: new Set(), ARec: new Set(), ARed: new Set() };
    }
    this.continuousStudySources[target] ??= new Set();
    this.continuousStudySources[target].add(source);
    if (source === "pointer") {
      this._emitMilestone("first_pointer_continuous_study", { target });
    }
    this.continuousStudyTargets.add(target);
    if (!this.state.manualStudies) {
      this.state.manualStudies = {
        AImp: { active: false, elapsed: 0 },
        AUpg: { active: false, elapsed: 0 },
        ARec: { active: false, elapsed: 0 },
        ARed: { active: false, elapsed: 0 },
      };
    }
    if (!this.state.manualStudies[target]) {
      this.state.manualStudies[target] = { active: false, elapsed: 0 };
    }
    this.state.manualStudies[target].active = true;
    this.state.manualStudy.target = target;
    this.state.manualStudy.active = true;
    this.notify();
    return true;
  }

  stopContinuousStudy(target = null, source = null) {
    const targets = target ? [target] : Array.from(this.continuousStudyTargets);
    for (const t of targets) {
      const sources = this.continuousStudySources?.[t];
      if (source && sources) {
        sources.delete(source);
        if (sources.size > 0) continue;
      } else if (sources) {
        sources.clear();
      }
      this.continuousStudyTargets.delete(t);
      if ((this.state.studyQueues[t] ?? 0) <= 0) {
        if (this.state.manualStudies?.[t]) {
          this.state.manualStudies[t].active = false;
          this.state.manualStudies[t].elapsed = 0;
        }
      }
    }
    const anyActive = Object.values(this.state.manualStudies ?? {}).some((s) => s.active);
    this.state.manualStudy.active = anyActive;
    if (!anyActive) {
      this.state.manualStudy.elapsed = 0;
    }
  }

  setHotkeyState(key, isHeld, source = "keyboard") {
    const k = String(key).toUpperCase();
    if (isHeld) {
      this.heldHotkeys.add(k);
      this._handleHotkeyPress(k, source);
    } else {
      this.heldHotkeys.delete(k);
      this._handleHotkeyRelease(k, source);
    }
  }

  clearAllHotkeys() {
    this.heldHotkeys.clear();
    if (this.continuousStudySources) {
      for (const s of Object.values(this.continuousStudySources)) s.clear();
    }
    this.stopContinuousStudy();
  }

  _handleHotkeyPress(k, source = "keyboard") {
    if (k === "A") {
      this._markHoldToStudyUsed("AImp", source);
      this.startContinuousStudy("AImp", source);
    } else if (k === "U" && this.state.unlocks?.AUpg) {
      this._markHoldToStudyUsed("AUpg", source);
      this.startContinuousStudy("AUpg", source);
    } else if (k === "R" && this.state.unlocks?.ARec) {
      this._markHoldToStudyUsed("ARec", source);
      this.startContinuousStudy("ARec", source);
    } else if (k === "G" && this.state.unlocks?.ARed) {
      this._markHoldToStudyUsed("ARed", source);
      this.startContinuousStudy("ARed", source);
    } else if (k === "T") this.installTransistor("AImp");
    else if (k === "M") this.runMachineLearning();
  }

  _markHoldToStudyUsed(target, source = "keyboard") {
    if (source === "pointer") return;
    if (!this.state.discovery) this.state.discovery = createInitialDiscoveryState();
    this.state.discovery.holdToStudyUsed = true;
    this._emitMilestone("first_continuous_study", { target, source });
  }

  _handleHotkeyRelease(k, source = "keyboard") {
    if (k === "A") this.stopContinuousStudy("AImp", source);
    else if (k === "U") this.stopContinuousStudy("AUpg", source);
    else if (k === "R") this.stopContinuousStudy("ARec", source);
    else if (k === "G") this.stopContinuousStudy("ARed", source);
  }

  _tickHotkeys() {
    if (this.heldHotkeys.has("T")) this.installTransistor("AImp");
    if (this.heldHotkeys.has("M")) this.runMachineLearning();
    if (this.heldHotkeys.has("A") && !this.continuousStudySources?.AImp?.has("keyboard") && !this.continuousStudySources?.AImp?.has("mobile-hotkey")) this.startContinuousStudy("AImp", "keyboard");
    if (this.heldHotkeys.has("U") && this.state.unlocks?.AUpg && !this.continuousStudySources?.AUpg?.has("keyboard") && !this.continuousStudySources?.AUpg?.has("mobile-hotkey")) this.startContinuousStudy("AUpg", "keyboard");
    if (this.heldHotkeys.has("R") && this.state.unlocks?.ARec && !this.continuousStudySources?.ARec?.has("keyboard") && !this.continuousStudySources?.ARec?.has("mobile-hotkey")) this.startContinuousStudy("ARec", "keyboard");
    if (this.heldHotkeys.has("G") && this.state.unlocks?.ARed && !this.continuousStudySources?.ARed?.has("keyboard") && !this.continuousStudySources?.ARed?.has("mobile-hotkey")) this.startContinuousStudy("ARed", "keyboard");
  }

  toggleAutoStudy(target) {
    if (!this.state.devices?.chips) return false;
    if (!this.state.devices.chips.enabled) {
      this.state.devices.chips.enabled = { AImp: true, AUpg: true, ARec: true, ARed: true };
    }
    const current = this.state.devices.chips.enabled[target] !== false;
    this.state.devices.chips.enabled[target] = !current;
    this.notify();
    return true;
  }

  reassignChip(fromTarget, toTarget, count = 1) {
    const allocations = this.state.devices?.chips?.allocations;
    if (!allocations) return false;
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(fromTarget)) return false;
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(toTarget)) return false;
    if (toTarget === "AUpg" && !this.state.unlocks.AUpg) return false;
    if (toTarget === "ARec" && !this.state.unlocks.ARec) return false;
    if (toTarget === "ARed" && !this.state.unlocks.ARed) return false;

    const available = allocations[fromTarget] ?? 0;
    const moveCount = Math.min(available, Math.max(1, Math.floor(count ?? 1)));
    if (moveCount <= 0) return false;

    allocations[fromTarget] -= moveCount;
    allocations[toTarget] = (allocations[toTarget] ?? 0) + moveCount;
    this.statResolver.invalidateCache();
    this.notify();
    return true;
  }

  setTransistorMoveMode(mode) {
    const valid = mode === "max" || mode === "Max" ? "max" : Number(mode) === 10 ? 10 : 1;
    if (!this.state.ui) this.state.ui = {};
    this.state.ui.transistorMoveMode = valid;
    this.save();
    this.notify();
    return valid;
  }

  toggleGuidanceExpanded() {
    if (!this.state.ui) this.state.ui = {};
    this.state.ui.guidanceExpanded = this.state.ui.guidanceExpanded === false;
    this.save();
    this.notify();
    return this.state.ui.guidanceExpanded;
  }

  toggleMilestonesExpanded() {
    if (!this.state.ui) this.state.ui = {};
    this.state.ui.milestonesExpanded = this.state.ui.milestonesExpanded === false;
    this.save();
    this.notify();
    return this.state.ui.milestonesExpanded;
  }

  reassignTransistors(fromTarget, toTarget, count = 1) {
    const allocations = this.state.devices?.transistorAllocations;
    if (!allocations) return false;
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(fromTarget)) return false;
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(toTarget)) return false;
    if (fromTarget === toTarget) return false;
    if (toTarget === "AUpg" && !this.state.unlocks.AUpg) return false;
    if (toTarget === "ARec" && !this.state.unlocks.ARec) return false;
    if (toTarget === "ARed" && !this.state.unlocks.ARed) return false;

    const chCheck = checkChallengeActionAllowed(this.state, "reassignTransistor", { fromTarget, toTarget }, this.config);
    if (!chCheck.allowed) return false;

    // Exclude Overclocker-reserved transistors from redistribution
    const oc = this.state.devices?.overclocker;
    const reserved = oc?.active && oc.target === fromTarget ? Math.max(0, Math.floor(oc.reservedTransistors ?? 0)) : 0;
    const available = Math.max(0, (allocations[fromTarget] ?? 0) - reserved);
    const isMax = count === "max" || count === "Max" || count === Infinity;
    const requested = isMax ? available : Math.max(1, Math.floor(Number(count) || 1));
    const moveCount = Math.min(available, requested);
    if (moveCount <= 0) return false;

    allocations[fromTarget] -= moveCount;
    allocations[toTarget] = (allocations[toTarget] ?? 0) + moveCount;
    this.statResolver.invalidateCache();
    this.notify();
    return true;
  }

  rebalanceTransistors() {
    const allocations = this.state.devices?.transistorAllocations;
    if (!allocations) return false;

    const chCheck = checkChallengeActionAllowed(this.state, "rebalanceTransistors", {}, this.config);
    if (!chCheck.allowed) return false;

    const oc = this.state.devices?.overclocker;
    const lockedTarget = oc?.active && oc.target ? oc.target : null;
    const lockedHeld = lockedTarget ? Math.max(oc.reservedTransistors ?? 0, allocations[lockedTarget] ?? 0) : 0;

    const targets = ["AImp", "AUpg"];
    if (this.state.unlocks?.ARec) targets.push("ARec");
    if (this.state.unlocks?.ARed) targets.push("ARed");
    const eligible = targets.filter((t) => t !== lockedTarget);
    if (eligible.length === 0) return false;

    const total = this.state.devices.transistorsPurchased ?? 0;
    const distributable = Math.max(0, total - lockedHeld);
    if (total <= 0) return false;

    const countPerTarget = Math.floor(distributable / eligible.length);
    const remainder = distributable % eligible.length;

    for (const t of eligible) {
      allocations[t] = countPerTarget;
    }
    const preferred = this.state.devices?.microprocessor?.target || "AImp";
    if (eligible.includes(preferred)) {
      allocations[preferred] += remainder;
    } else {
      allocations[eligible[0]] += remainder;
    }
    if (lockedTarget) allocations[lockedTarget] = lockedHeld;
    this.statResolver.invalidateCache();
    this.notify();
    return true;
  }

  setMicroprocessorTarget(target, { skipNotify = false } = {}) {
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(target)) return false;
    if (target === "ARec" && !this.state.unlocks.ARec) return false;
    if (target === "ARed" && !this.state.unlocks.ARed) return false;

    // Block switching primary target away from an active Overclocker target
    const oc = this.state.devices?.overclocker;
    if (oc?.active && oc.target && oc.target === this.state.devices.microprocessor.target && target !== oc.target) {
      return false;
    }
    this.state.devices.microprocessor.target = target;
    if (this.state.devices.microprocessor.secondaryTarget === target) {
      this.state.devices.microprocessor.secondaryTarget = null;
    }
    this.statResolver.invalidateCache();
    if (!skipNotify) this.notify();
    return true;
  }

  setMicroprocessorSecondaryTarget(target, { skipNotify = false } = {}) {
    if (!hasSciencePerk(this.state, "s12")) return false;
    if (target === null || target === "") {
      this.state.devices.microprocessor.secondaryTarget = null;
      this.statResolver.invalidateCache();
      if (!skipNotify) this.notify();
      return true;
    }
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(target)) return false;
    if (target === "ARec" && !this.state.unlocks.ARec) return false;
    if (target === "ARed" && !this.state.unlocks.ARed) return false;
    if (target === this.state.devices.microprocessor.target) return false;
    this.state.devices.microprocessor.secondaryTarget = target;
    this.statResolver.invalidateCache();
    if (!skipNotify) this.notify();
    return true;
  }

  activateOverclocker(target = null) {
    const selectedTarget = target || this.state.devices?.microprocessor?.target || "AImp";
    const micro = this.state.devices?.microprocessor;
    const oc = this.state.devices?.overclocker;
    if (!micro || !oc) return false;
    if ((micro.owned ?? 0) <= 0 || (oc.owned ?? 0) <= 0) return false;
    if (oc.active) return false; // Block reactivation during active overclock

    // Validate unlocked study
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(selectedTarget)) return false;
    if (selectedTarget === "ARec" && !this.state.unlocks?.ARec) return false;
    if (selectedTarget === "ARed" && !this.state.unlocks?.ARed) return false;

    const allowedTargets = [micro.target ?? "AImp", hasSciencePerk(this.state, "s12") ? micro.secondaryTarget : null];
    if (!allowedTargets.includes(selectedTarget)) return false;

    const minT = this.config.devices?.overclocker?.minTransistors ?? 2;
    const T0 = Math.max(0, Math.floor(this.state.devices?.transistorAllocations?.[selectedTarget] ?? 0));
    // NEVER create fake transistors, even in Dev Mode
    if (T0 < minT) return false;

    const preview = calculateOverclockPreview(selectedTarget, this.state, this.config);

    // Reserve T0 WITHOUT debiting physical inventory or allocation at t = 0
    oc.active = true;
    oc.target = selectedTarget;
    oc.initialTransistors = T0;
    oc.reservedTransistors = T0;
    oc.consumedTransistors = 0;
    oc.duration = preview.duration;
    oc.activeSeconds = 0;
    oc.remainingDuration = preview.duration;
    oc.frozenMicroBase = preview.microBase;
    oc.frozenOverdrive = preview.hasOverdrive;
    oc.frozenOverclockBonus = preview.bonusMult;
    oc.legacyPreDebited = false;

    if (this.state.stats?.overclocker) {
      this.state.stats.overclocker.totalActivations =
        (this.state.stats.overclocker.totalActivations ?? 0) + 1;
    }

    this.statResolver.invalidateCache();
    this.notify();
    return true;
  }

  // Power Cells (permanent Quark-paid capacity during Science Era)
  purchasePowerCells(count = 1) {
    const sc = this.state.science;
    if (!sc || !sc.unlocked) {
      return { ok: false, reason: "Power Cells unlock after your first Particle Synthesis." };
    }
    const maxCells = Math.max(0, Math.floor(Number(this.config.science?.powerCells?.maxCells ?? 48) || 48));
    const currentOwned = Math.max(0, Math.floor(sc.powerCells ?? 0));
    const remaining = Math.max(0, maxCells - currentOwned);
    if (remaining <= 0) {
      return { ok: false, reason: `Maximum Power Cells reached (${maxCells}/${maxCells}).` };
    }

    const reqCount = Math.min(remaining, Math.max(1, Math.floor(Number(count) || 1)));
    const cost = calculateBulkPowerCellCost(currentOwned, reqCount, this.config);
    const currentQ = big(sc.quarks ?? 0);
    if (currentQ.lt(cost)) {
      return { ok: false, reason: "Insufficient Quarks." };
    }

    // Apply atomically with persistence check
    const prevQ = sc.quarks;
    const prevOwned = sc.powerCells;
    const prevSpent = sc.totalQuarksSpentOnCells;

    sc.quarks = currentQ.sub(cost);
    sc.powerCells = currentOwned + reqCount;
    sc.totalQuarksSpentOnCells = big(sc.totalQuarksSpentOnCells ?? 0).add(cost);
    // Lifetime Quarks NEVER decreases!

    this.statResolver.invalidateCache();
    const saveRes = this.save();
    if (!saveRes.ok) {
      sc.quarks = prevQ;
      sc.powerCells = prevOwned;
      sc.totalQuarksSpentOnCells = prevSpent;
      this.statResolver.invalidateCache();
      return { ok: false, reason: `Persistence failed: ${saveRes.error || "Storage error"}` };
    }

    this.notify();
    return {
      ok: true,
      bought: reqCount,
      cost,
      newOwned: sc.powerCells,
      newQuarks: sc.quarks,
      newCapacity: calculatePowerCellCapacity(sc.powerCells, this.config),
    };
  }

  purchaseMaxPowerCells() {
    const sc = this.state.science;
    if (!sc || !sc.unlocked) {
      return { ok: false, reason: "Power Cells unlock after your first Particle Synthesis." };
    }
    const maxBuy = calculateMaxAffordablePowerCells(sc.powerCells ?? 0, sc.quarks ?? 0, this.config);
    if (maxBuy <= 0) {
      return { ok: false, reason: "Cannot afford another Power Cell." };
    }
    return this.purchasePowerCells(maxBuy);
  }

  evaluateElement(elementId, count = 1) {
    const element = getElement(elementId);
    if (!element) return null;
    const k = Math.max(1, Math.floor(count ?? 1));
    return evaluateElement(element, this.state, this.config, k);
  }

  purchaseElement(elementId, count = 1, isForced = false, options = {}) {
    const element = getElement(elementId);
    if (!element) {
      console.warn(`Element '${elementId}' not found in registry.`);
      return false;
    }

    let k = Math.max(1, Math.floor(count ?? 1));

    // Shared Challenge restriction gate (applies to manual, bulk, hotkeys, automation, and direct calls)
    if (!isForced) {
      if (elementId === "transistor") {
        const chCheck = checkChallengeActionAllowed(this.state, "buyTransistor", { target: options.target ?? "AImp", count: k }, this.config);
        if (!chCheck.allowed) return false;
        if (Number.isFinite(chCheck.maxAllowed)) {
          k = Math.min(k, chCheck.maxAllowed);
          if (k <= 0) return false;
        }
      } else {
        const chCheck = checkChallengeActionAllowed(this.state, "buyDevice", { elementId }, this.config);
        if (!chCheck.allowed) return false;
      }
    }

    const evalResult = evaluateElement(element, this.state, this.config, k);

    if (!isForced) {
      if (!evalResult.canAfford) {
        if (!options.automated) console.warn(`Purchase blocked for '${elementId}': Insufficient currency.`);
        return false;
      }
      if (!evalResult.canClick) {
        if (!options.automated) console.warn(`Purchase blocked for '${elementId}': Requirements not met.`);
        return false;
      }
    }

    const energyBefore = big(this.state.energy);
    const nominalCost = evalResult.cost;

    const forceApply = Boolean(isForced || (this.state.devMode && !evalResult.strictUnlocked && evalResult.canAfford));
    if (forceApply && this.state.science?.records) {
      this.state.science.records.devTaintedRun = true;
    }

    const result = element.applyPurchase(this.state, this.config, {
      count: k,
      isForced: forceApply,
      ...options,
    });

    if (result && result.success === false) {
      if (!options.automated) console.warn(`Purchase failed for '${elementId}'.`);
      return false;
    }

    this.statResolver.invalidateCache();

    const purchasedQty = result?.count !== undefined ? Math.max(0, Number(result.count)) : k;
    const energyAfter = big(this.state.energy);
    const debited = energyBefore.sub(energyAfter);
    this.state.stats.totalPurchases = (this.state.stats.totalPurchases ?? 0) + purchasedQty;

    // Challenge cumulative counters & immediate state-transition checks
    const activeCh = getActiveChallenge(this.state);
    if (activeCh) {
      if (elementId === "transistor" && purchasedQty > 0) {
        activeCh.attempt.transistorsPurchasedTotal = (activeCh.attempt.transistorsPurchasedTotal ?? 0) + purchasedQty;
        const dest = ["AImp", "AUpg", "ARec", "ARed"].includes(options.target) ? options.target : "AImp";
        for (let i = 0; i < purchasedQty && activeCh.attempt.firstTwoInstallDestinations.length < 2; i += 1) {
          activeCh.attempt.firstTwoInstallDestinations.push(dest);
        }
      }
      if (elementId === "facilityOptimization" && (this.state.facilityOptimizations ?? 0) >= 1) {
        activeCh.attempt.so1Reached = true;
      }
    }

    // Re-grant persistent EC02-EC05 AutoCalculators after SO / unlock & auto-level EC06 reward
    this._grantPersistentChallengeAutoCalculators();
    this._runAutoStudyLevelsIfEnabled();
    this._checkChallengeTerminal();

    // First-occurrence telemetry milestones
    if (purchasedQty > 0) {
      if (elementId === "backpropagator") this._recordBackpropagationDiscovery();
      if (elementId === "chip" || elementId.startsWith("autoCalculator_")) {
        this._emitMilestone("first_autocalc_purchase", { device_id: elementId });
      }
      if (elementId === "autoCalculator_ARec") {
        this._emitMilestone("arec_autocalc_purchase", { device_id: elementId });
      }
      if (elementId === "transistorBoard") {
        this._emitMilestone("first_transistor_board", {});
      }
      if (elementId === "transistor") {
        this._emitMilestone("first_transistor", { target: options.target ?? "AImp" });
      }
      if (elementId === "machineLearning") {
        const lvl = this.state.computerLevel ?? 1;
        if (lvl >= 2) {
          this._emitMilestone("first_ml", { level: lvl });
          this._emitMilestone("devices_unlocked", { trigger: "ml2" });
          this._emitMilestone("ml2_reached", { level: lvl });
        }
        if (lvl >= 3) this._emitMilestone("ml3_reached", { level: lvl });
        if (lvl >= 6) this._emitMilestone("ml6_reached", { level: lvl });
      }
    }

    if (!options.automated) {
      recordPurchaseAudit(this.state, this.config, {
        actionType: "PURCHASE",
        itemKey: element.id,
        itemName: element.name,
        requestedQuantity: k,
        purchasedQuantity: purchasedQty,
        nominalCost,
        currencyDebited: debited,
        isForced: forceApply,
        isBypassed: forceApply,
        energyBefore,
        energyAfter,
        metadata: evalResult.meta ?? {},
      });
    }

    this.achievementNotifications.push(...evaluateAchievements(this.state));
    if (!options.skipSave) this.save();
    if (!options.skipNotify) this.notify();
    return true;
  }

  runMachineLearning() {
    return this.purchaseElement("machineLearning", 1);
  }

  performFacilityOptimization() {
    return this.purchaseElement("facilityOptimization", 1);
  }

  claimStudyImprove(target, { skipSave = false, skipNotify = false } = {}) {
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(target)) return false;
    if (target === "AUpg" && !this.state.unlocks?.AUpg) return false;
    if (target === "ARec" && !this.state.unlocks?.ARec) return false;
    if (target === "ARed" && !this.state.unlocks?.ARed) return false;
    if (this.config.studyImprove?.enabled === false) return false;

    const chCheck = checkChallengeActionAllowed(this.state, "claimStudyImprove", { target }, this.config);
    if (!chCheck.allowed) return false;

    if (!this.state.studyImproves) {
      this.state.studyImproves = {
        AImp: { completions: 0, claimed: 0 },
        AUpg: { completions: 0, claimed: 0 },
        ARec: { completions: 0, claimed: 0 },
        ARed: { completions: 0, claimed: 0 },
      };
    }
    if (!this.state.studyImproves[target]) {
      this.state.studyImproves[target] = { completions: 0, claimed: 0 };
    }

    const current = this.state.studyImproves[target];
    const nextMilestone = calculateStudyImproveMilestone(current.claimed, this.config);
    const currentStudies = this.state.studyImproves[target].completions;

    if (currentStudies < nextMilestone) return false;

    current.claimed += 1;
    if (!this.state.telemetryMilestones?.first_study_level) {
      this.firstStudyLevelClaim = { state: this.state, target };
    }
    this._emitMilestone("first_study_level", { target, level: current.claimed });
    const activeCh = getActiveChallenge(this.state);
    if (activeCh && activeCh.id === "ec06") {
      activeCh.attempt.studyLevelPurchasesTotal = (activeCh.attempt.studyLevelPurchasesTotal ?? 0) + 1;
    }
    this.statResolver.invalidateCache();
    if (!skipSave) this.save();
    if (!skipNotify) this.notify();
    return true;
  }

  installTransistor(target) {
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(target)) return false;
    if (target === "AUpg" && !this.state.unlocks?.AUpg) return false;
    if (target === "ARec" && !this.state.unlocks?.ARec) return false;
    if (target === "ARed" && !this.state.unlocks?.ARed) return false;

    const chCheck = checkChallengeActionAllowed(this.state, "buyTransistor", { target, count: 1 }, this.config);
    if (!chCheck.allowed) return false;

    const boardOwned = Boolean(this.state.devices?.transistorBoard?.owned);
    if (!boardOwned && !this.state.devMode) {
      console.warn(`Install Transistor blocked for '${target}': Transistor Board not owned.`);
      return false;
    }

    const cost = calculateBulkDeviceCost("transistor", this.state.devices?.transistorsPurchased ?? 0, 1, this.config, this.state);
    if (!big(this.state.energy).gte(cost)) {
      console.warn(`Install Transistor blocked for '${target}': Insufficient energy.`);
      return false;
    }

    return this.purchaseElement("transistor", 1, false, { target });
  }

  // ==========================================================================
  // PARTICLE SYNTHESIZER & SCIENCE TREE TRANSACTIONS
  // ==========================================================================

  getSynthesisPreview(options = {}) {
    return calculateSynthesisPreview(this.state, this.config, options);
  }

  openSynthesisPlanning() {
    const preview = this.getSynthesisPreview();
    if (!preview.canSynthesize) return { ok: false, reason: "Requires 100e9 J (1e11 J) Stored Energy." };
    this._synthesisSnapshot = preview;
    return { ok: true, preview };
  }

  cancelSynthesisPlanning() {
    this._synthesisSnapshot = null;
    return true;
  }

  setSciencePreference(patch = {}) {
    const sc = this.state.science;
    if (!sc) return false;
    if (patch.singleClickAllocate !== undefined) {
      sc.singleClickAllocate = Boolean(patch.singleClickAllocate);
    }
    if (patch.resetSpOnNextSynthesis !== undefined) {
      sc.resetSpOnNextSynthesis = Boolean(patch.resetSpOnNextSynthesis);
    }
    this.save();
    this.notify();
    return true;
  }

  /**
   * Direct SP allocation on the Science Tree (double-click or single-click toggle).
   * Strictly validates Science unlock, revelation, prerequisites, SP budget, Q held, and 1e62 milestone.
   */
  allocateSciencePerk(perkId) {
    const sc = this.state.science;
    if (!sc?.unlocked) {
      return { ok: false, reason: "Complete your first Particle Synthesis to allocate SP." };
    }
    const activeSet = getActivePerkSet(this.state);
    const totalSp = Math.max(0, Math.floor(sc.totalSp ?? 0));
    const genThresh = big(this.config.science?.generatorEnergyThreshold ?? 1e62);
    const milestone1e62 = Boolean(
      sc.milestone1e62Reached ||
        big(this.state.energy ?? 0).gte(genThresh) ||
        big(this.state.peakEnergy ?? 0).gte(genThresh)
    );
    const check = canAddNode(perkId, activeSet, totalSp, {
      milestone1e62,
      config: this.config,
      currentQuarks: big(sc.quarks ?? 0),
      retainedPerks: activeSet,
      peakEnergy: big(sc.peakEnergySinceSynthesis ?? this.state.peakEnergy ?? 0),
      completedChallenges: this.state.challenges?.completed ?? {},
    });
    if (!check.ok) {
      return { ok: false, reason: check.reason, blockType: check.blockType };
    }
    activeSet.add(perkId);
    sc.activePerks = Array.from(activeSet);
    const unlockedGeneratorNow = perkId === "gen" && !sc.particlesUnlocked;
    if (unlockedGeneratorNow) {
      sc.particlesUnlocked = true;
      sc.generatorUnlockedAt = Date.now();
    }
    if (milestone1e62 && !sc.milestone1e62Reached) {
      sc.milestone1e62Reached = true;
      sc.milestone1e62Time = sc.milestone1e62Time ?? Number(this.state.stats?.gameTime ?? 0);
    }
    this.statResolver.invalidateCache();
    this.save();
    this.notify();
    return {
      ok: true,
      perkId,
      activePerks: sc.activePerks,
      freeSp: Math.max(0, totalSp - computeBuildCost(activeSet)),
      unlockedGeneratorNow,
    };
  }

  /**
   * Atomic Particle Synthesis confirmation transaction.
   * Revalidates energy threshold, planned Cell purchases, Quantum Q-minimums,
   * dependencies, budget, persistence, and reentrancy inside the engine.
   * Uses strictly single-depth pre-synthesis snapshots (never nested!).
   */
  confirmParticleSynthesis(draftPerkIds = null, options = {}) {
    if (this._synthesizing) {
      return { ok: false, reason: "Synthesis already in progress." };
    }
    const chSyn = checkChallengeActionAllowed(this.state, "synthesize", {}, this.config);
    if (!chSyn.allowed) {
      return { ok: false, reason: chSyn.reason };
    }
    this._synthesizing = true;
    try {
      const E = big(this.state.energy ?? 0);
      const threshold = big(this.config.science?.synthesisEnergyThreshold ?? 1e11);
      if (E.lt(threshold)) {
        return { ok: false, reason: "Requires at least 100e9 J (1e11 J) Stored Energy." };
      }

      const oldSc = this.state.science;
      const previousBuild = Array.from(getActivePerkSet(this.state));
      const oldTotalSp = Math.max(0, Math.floor(oldSc.totalSp ?? 0));
      const spGain = calculateSpGainFromEnergy(E, oldTotalSp, this.config);
      const newTotalSp = oldTotalSp + spGain;
      const quarksGain = calculateQuarksGain(E, this.config);

      const oldQuarks = big(oldSc.quarks ?? 0);
      const oldCells = Math.max(0, Math.floor(oldSc.powerCells ?? 0));
      const maxCells = Math.max(0, Math.floor(Number(this.config.science?.powerCells?.maxCells ?? 48) || 48));
      const requestedCells = Math.max(0, Math.floor(Number(options?.plannedCellsToBuy ?? 0) || 0));
      if (oldCells + requestedCells > maxCells) {
        return { ok: false, reason: `Planned Power Cells exceed the cap (${maxCells}).` };
      }

      const plannedCellsCost = requestedCells > 0
        ? calculateBulkPowerCellCost(oldCells, requestedCells, this.config)
        : big(0);
      const projectedQuarksBeforeCells = oldQuarks.add(quarksGain);
      const newQuarks = projectedQuarksBeforeCells.sub(plannedCellsCost);
      if (newQuarks.lt(0)) {
        return { ok: false, reason: "Insufficient Quarks (including synthesis gain) for planned Power Cells." };
      }

      // Update permanent 1e62 J milestone if reached at confirmation
      const genThresh = big(this.config.science?.generatorEnergyThreshold ?? 1e62);
      const milestone1e62 = Boolean(oldSc.milestone1e62Reached || E.gte(genThresh) || big(this.state.peakEnergy ?? 0).gte(genThresh));

      // Direct synthesis (draftPerkIds === null):
      // - If resetSpOnNextSynthesis is toggled ON, wipe activePerks so ALL SP are free to reallocate directly on the tree.
      // - Otherwise preserve the player's current build (empty on Synthesis #1 so they choose perks directly on the tree).
      const explicitDraft = Array.isArray(draftPerkIds);
      const shouldResetSp = !explicitDraft && Boolean(oldSc.resetSpOnNextSynthesis);
      const requestedBuild = explicitDraft
        ? draftPerkIds
        : shouldResetSp
          ? []
          : previousBuild;

      // Enforce SP, parents, milestone, peak energy, challenges, AND Quantum min Q balance (retained perks exempt!)
      const peakForGate = big(oldSc.peakEnergySinceSynthesis ?? this.state.peakEnergy ?? 0);
      const validation = validateScienceBuild(requestedBuild, newTotalSp, {
        milestone1e62,
        requireRoot: explicitDraft,
        config: this.config,
        currentQuarks: newQuarks,
        retainedPerks: previousBuild,
        peakEnergy: peakForGate.gt(E) ? peakForGate : E,
        completedChallenges: this.state.challenges?.completed ?? {},
      });
      if (!validation.valid) {
        return { ok: false, reason: validation.errors.join(" "), errors: validation.errors };
      }

      // Single-depth pre-synthesis snapshot (NEVER embeds previous quicksaveSnapshot!)
      const backupRaw = serializeSnapshot(this.state);
      const prevStateRef = this.state;
      const prevTimers = { ...this.chipTimers };
      const prevContinuous = new Set(this.continuousStudyTargets);
      const prevHotkeys = new Set(this.heldHotkeys);
      const prevSynthSnap = this._synthesisSnapshot;

      // Record completed run BEFORE wiping run counters
      const runDuration = Math.max(0, Number(this.state.stats?.timeInCurrentEra ?? 0));
      const run100e9Time = this.state.stats?.run100e9Time ?? null;
      const runPeak = big(this.state.peakEnergy ?? 0);
      const runMl = this.state.stats?.totalMachineLearningsEra ?? 0;
      const runSo = this.state.facilityOptimizations ?? 0;
      const historyLimit = this.config.science?.historyLimit ?? 20;

      const newCellsOwned = oldCells + requestedCells;
      const newLifetimeQuarks = big(oldSc.lifetimeQuarks ?? 0).add(quarksGain);
      const newSpentOnCells = big(oldSc.totalQuarksSpentOnCells ?? 0).add(plannedCellsCost);

      const historyEntry = {
        id: `syn-${Date.now()}-${oldSc.synthesisCount + 1}`,
        atGameTime: Number(this.state.stats?.gameTime ?? 0),
        duration: runDuration,
        timeTo100e9: run100e9Time,
        finalEnergy: E.toString(),
        peakEnergy: runPeak.toString(),
        mlCount: runMl,
        soCount: runSo,
        spGained: spGain,
        quarksGained: quarksGain.toString(),
        cellsOwned: newCellsOwned,
        quarksSpentOnCells: plannedCellsCost.toString(),
        previousBuild,
        newBuild: validation.perks,
        rulesetVersion: this.config.science?.rulesetVersion ?? "playtest-ram-cells-quarks-v1",
      };

      const durationMinutes = runDuration > 0 ? runDuration / 60 : 0;
      const qPerMin = durationMinutes > 0 ? quarksGain.div(durationMinutes) : big(0);
      const spPerMin = durationMinutes > 0 ? spGain / durationMinutes : 0;

      const unlockedGenNow = validation.perks.includes("gen") && !oldSc.particlesUnlocked;

      // Build fresh Energy Era state with explicit persistence policy
      const fresh = createInitialState(this.config);
      fresh.achievements = { ...this.state.achievements };

      // Persistent Science state (Power Cells & decayActive persist permanently!)
      fresh.science = {
        unlocked: true,
        decayActive: true,
        totalSp: newTotalSp,
        activePerks: validation.perks,
        synthesisCount: (oldSc.synthesisCount ?? 0) + 1,
        quarks: newQuarks,
        lifetimeQuarks: newLifetimeQuarks,
        powerCells: newCellsOwned,
        totalQuarksSpentOnCells: newSpentOnCells,
        peakEnergySinceSynthesis: big(0),
        milestone1e62Reached: milestone1e62,
        milestone1e62Time: oldSc.milestone1e62Time ?? (milestone1e62 ? Number(this.state.stats?.gameTime ?? 0) : null),
        particlesUnlocked: Boolean(oldSc.particlesUnlocked || validation.perks.includes("gen")),
        generatorUnlockedAt: oldSc.generatorUnlockedAt ?? (unlockedGenNow ? Date.now() : null),
        singleClickAllocate: Boolean(oldSc.singleClickAllocate),
        resetSpOnNextSynthesis: false,
        automationV7Migrated: true,
        history: [historyEntry, ...(oldSc.history ?? [])].slice(0, historyLimit),
        records: {
          fastestSynthesisTime:
            oldSc.records.fastestSynthesisTime == null || runDuration < oldSc.records.fastestSynthesisTime
              ? runDuration
              : oldSc.records.fastestSynthesisTime,
          highestSpSingleSynthesis: Math.max(oldSc.records.highestSpSingleSynthesis ?? 0, spGain),
          highestQuarksPerMin: qPerMin.gt(oldSc.records.highestQuarksPerMin ?? 0)
            ? qPerMin
            : big(oldSc.records.highestQuarksPerMin ?? 0),
          highestSpPerMin: Math.max(oldSc.records.highestSpPerMin ?? 0, spPerMin),
          iAmSpeedUnlocked: Boolean(oldSc.records.iAmSpeedUnlocked),
          iAmSpeedTime: oldSc.records.iAmSpeedTime,
          iAmSpeedUnlockedAt: oldSc.records.iAmSpeedUnlockedAt,
          iAmSpeedDisqualified: false,
          devTaintedRun: false,
        },
        rulesetVersion: this.config.science?.rulesetVersion ?? "playtest-ram-cells-quarks-v1",
      };

      // Preserve Automation rules, presets, and profiles (reset cycleAccumulator & scope tokens cleanly)
      fresh.scienceAutomation = {
        ...this.state.scienceAutomation,
        cycleAccumulator: 0,
        lastRoutedSo: null,
        firedRuleKeys: {},
      };
      fresh.devicePresets = Array.isArray(this.state.devicePresets)
        ? this.state.devicePresets.map((p) => ({ ...p, weights: { ...p.weights } }))
        : fresh.devicePresets;
      fresh.challenges = {
        ...(this.state.challenges ?? createInitialChallengesState()),
        discovered: true,
      };

      // Preserve Statistics Display ownership if acquired
      const hasStatsDisplay = (this.state.devices?.statisticsDisplay?.owned ?? 0) >= 1;
      fresh.devices.statisticsDisplay.owned = hasStatsDisplay ? 1 : 0;
      fresh.unlocks.statisticsDisplay = true;

      // Preserve discovery, encyclopedia history, and telemetry dedup across Particle Synthesis
      fresh.discovery = { ...(this.state.discovery ?? createInitialDiscoveryState()) };
      fresh.unlocks.AUpg = Boolean(this.state.unlocks?.AUpg);
      fresh.unlocks.ARec = Boolean(this.state.unlocks?.ARec);
      fresh.mechanicsDiscovered = Array.isArray(this.state.mechanicsDiscovered)
        ? [...this.state.mechanicsDiscovered]
        : [];
      fresh.telemetryMilestones = { ...(this.state.telemetryMilestones ?? {}) };

      // Preserve lifetime stats, records, narrative, settings, UI preferences, logs
      fresh.stats.gameTime = this.state.stats?.gameTime ?? 0;
      fresh.stats.totalEnergyProduced = big(this.state.stats?.totalEnergyProduced ?? 0);
      fresh.stats.totalEnergyProducedEra = big(0);
      fresh.stats.totalDecayLoss = big(this.state.stats?.totalDecayLoss ?? 0);
      fresh.stats.decayLossEra = big(0);
      fresh.stats.timeInCurrentEra = 0;
      fresh.stats.timeSinceLastSO = 0;
      fresh.stats.timeSinceLastML = 0;
      fresh.stats.lastMlDuration = this.state.stats?.lastMlDuration ?? null;
      fresh.stats.lastSoDuration = this.state.stats?.lastSoDuration ?? null;
      fresh.stats.mlTimesHistory = Array.isArray(this.state.stats?.mlTimesHistory) ? this.state.stats.mlTimesHistory.slice(0, 20) : [];
      fresh.stats.soTimesHistory = Array.isArray(this.state.stats?.soTimesHistory) ? this.state.stats.soTimesHistory.slice(0, 20) : [];
      fresh.stats.run100e9Time = null;
      fresh.stats.highestComputerLevel = Math.max(this.state.stats?.highestComputerLevel ?? 1, this.state.computerLevel ?? 1);
      fresh.stats.highestStoredEnergy = big(this.state.stats?.highestStoredEnergy ?? 0).gt(E)
        ? big(this.state.stats.highestStoredEnergy)
        : E;
      fresh.stats.highestGrossEnergyRate = big(this.state.stats?.highestGrossEnergyRate ?? 0);
      fresh.stats.totalPurchases = this.state.stats?.totalPurchases ?? 0;
      fresh.stats.totalMachineLearnings = this.state.stats?.totalMachineLearnings ?? 0;
      fresh.stats.totalMachineLearningsEra = 0;
      fresh.stats.totalFacilityOptimizations = this.state.stats?.totalFacilityOptimizations ?? 0;
      fresh.stats.fastest100e9Time = this.state.stats?.fastest100e9Time ?? null;
      fresh.stats.overclocker = { ...(this.state.stats?.overclocker ?? fresh.stats.overclocker) };
      fresh.stats.automation = { ...(this.state.stats?.automation ?? fresh.stats.automation) };

      fresh.narrative = {
        ...this.state.narrative,
        introCompleted: true,
        energy100e9Completed: true,
        synthTeaserUnlocked: true,
        particleGeneratorCompleted: Boolean(this.state.narrative?.particleGeneratorCompleted),
      };
      fresh.settings = { ...(this.state.settings ?? fresh.settings) };
      fresh.ui = {
        ...this.state.ui,
        activeTab: "science",
      };
      fresh.devMode = Boolean(this.state.devMode);
      fresh.gameSpeed = this.state.gameSpeed ?? 1.0;
      fresh.migrationNotice = this.state.migrationNotice ?? null;
      const cellMsg = requestedCells > 0 ? `, +${requestedCells} Power Cell${requestedCells === 1 ? "" : "s"}` : "";
      fresh.log = [
        {
          id: historyEntry.id,
          message: `Particle Synthesis #${fresh.science.synthesisCount}: +${spGain} SP, +${quarksGain.toString()} Quarks${cellMsg}.`,
          tone: "discovery",
          at: fresh.stats.gameTime,
        },
        ...(this.state.log ?? []),
      ].slice(0, 60);
      fresh.quicksaveSnapshot = backupRaw;

      // Commit state & confirm persistence — roll back in-memory if write fails!
      this.chipTimers = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
      this.continuousStudyTargets.clear();
      this.heldHotkeys.clear();
      this._synthesisSnapshot = null;

      this.state = fresh;
      this._grantPersistentChallengeAutoCalculators();
      if (hasAnyOwnedDevice(this.state)) {
        this.state.unlocks.devices = true;
        this.state.unlocks.chips = true;
      }
      this.statResolver.invalidateCache();
      const saveRes = this.save();
      if (!saveRes.ok) {
        this.state = prevStateRef;
        this.chipTimers = prevTimers;
        this.continuousStudyTargets = prevContinuous;
        this.heldHotkeys = prevHotkeys;
        this._synthesisSnapshot = prevSynthSnap;
        this.statResolver.invalidateCache();
        return {
          ok: false,
          reason: `Synthesis rolled back: could not persist save (${saveRes.error || "Storage quota exceeded"}).`,
        };
      }

      this.notify();

      return {
        ok: true,
        spGain,
        quarksGain,
        cellsBought: requestedCells,
        cellsCost: plannedCellsCost,
        newTotalSp,
        newQuarks,
        newCellsOwned,
        activePerks: validation.perks,
        unlockedGeneratorNow: unlockedGenNow,
        historyEntry,
        saveBytes: saveRes.bytes ?? 0,
      };
    } finally {
      this._synthesizing = false;
    }
  }

  // ==========================================================================
  // ENERGY CHALLENGES (EC01–EC09) & PERSISTENT REWARDS
  // ==========================================================================

  _grantPersistentChallengeAutoCalculators() {
    const completed = this.state.challenges?.completed;
    if (!completed) return;
    const chips = this.state.devices?.chips;
    if (!chips) return;
    if (!chips.allocations) chips.allocations = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
    if (!chips.enabled) chips.enabled = { AImp: true, AUpg: true, ARec: true, ARed: true };
    if (!chips.freePersistent) chips.freePersistent = { AImp: false, AUpg: false, ARec: false, ARed: false };

    const grants = [
      { ch: "ec02", target: "AImp", unlocked: true },
      { ch: "ec03", target: "AUpg", unlocked: Boolean(this.state.unlocks?.AUpg) },
      { ch: "ec04", target: "ARec", unlocked: Boolean(this.state.unlocks?.ARec) },
      { ch: "ec05", target: "ARed", unlocked: Boolean(this.state.unlocks?.ARed) },
    ];
    for (const g of grants) {
      if (completed[g.ch] && g.unlocked && !chips.freePersistent[g.target]) {
        chips.freePersistent[g.target] = true;
        if ((chips.allocations[g.target] ?? 0) <= 0) {
          chips.allocations[g.target] = 1;
        }
        // Preserve player's ON/OFF preference; never charge or increment paid chips.owned!
      }
    }
  }

  _runAutoStudyLevelsIfEnabled() {
    if (!this.state.challenges?.completed?.ec06) return;
    if (!this.state.challenges?.autoStudyLevelsEnabled) return;
    if (this._runningAutoStudyLevels) return;
    this._runningAutoStudyLevels = true;
    try {
      const targets = ["AImp", "AUpg", "ARec", "ARed"];
      let changed = false;
      for (const target of targets) {
        if (target === "AUpg" && !this.state.unlocks?.AUpg) continue;
        if (target === "ARec" && !this.state.unlocks?.ARec) continue;
        if (target === "ARed" && !this.state.unlocks?.ARed) continue;
        let guard = 0;
        while (guard < 200) {
          guard += 1;
          const ok = this.claimStudyImprove(target, { skipSave: true, skipNotify: true });
          if (!ok) break;
          changed = true;
        }
      }
      if (changed) {
        this.statResolver.invalidateCache();
      }
    } finally {
      this._runningAutoStudyLevels = false;
    }
  }

  _recordARecProducedForChallenge(units) {
    if (!units || units <= 0) return;
    const activeCh = getActiveChallenge(this.state);
    if (!activeCh || activeCh.id !== "ec05") return;
    if ((this.state.facilityOptimizations ?? 0) >= 1 || activeCh.attempt.so1Reached) {
      activeCh.attempt.so1Reached = true;
      activeCh.attempt.aRecProducedSinceSo1 = (activeCh.attempt.aRecProducedSinceSo1 ?? 0) + units;
      this._checkChallengeTerminal();
    }
  }

  _checkChallengeTerminal() {
    const activeCh = getActiveChallenge(this.state);
    if (!activeCh) return null;
    const outcome = evaluateChallengeTerminal(this.state, this.config);
    if (!outcome) return null;

    // Atomic single terminal transition (idempotent)
    const chState = this.state.challenges;
    if (!chState || !chState.active || chState.active.terminalHandled) return null;
    chState.active.terminalHandled = true;
    const elapsed = Math.max(0, Number(chState.active.elapsedSeconds ?? 0));
    const def = CHALLENGE_MAP.get(activeCh.id);
    const stat = chState.stats?.[activeCh.id];

    if (outcome.outcome === "completed") {
      if (!chState.completed) chState.completed = {};
      if (!chState.completed[activeCh.id]) {
        chState.completed[activeCh.id] = {
          completedAtGameTime: Number(this.state.stats?.gameTime ?? 0),
          completionTime: elapsed,
          completedAt: Date.now(),
        };
      }
      if (stat) {
        stat.wins = (stat.wins ?? 0) + 1;
        stat.bestTime = stat.bestTime == null || elapsed < stat.bestTime ? elapsed : stat.bestTime;
        stat.lastResult = "completed";
        stat.lastCause = outcome.cause;
        stat.lastAtGameTime = Number(this.state.stats?.gameTime ?? 0);
      }
      chState.active = null;
      this._grantPersistentChallengeAutoCalculators();
      chState.pendingModals = [
        ...(chState.pendingModals ?? []),
        {
          type: "completed",
          challengeId: def.id,
          code: def.code,
          name: def.name,
          rewardText: def.rewardText,
          perkLink: def.perkLink,
          cause: outcome.cause,
          observed: outcome.observed,
          target: outcome.target,
          time: elapsed,
        },
      ].slice(0, 10);
      this.state.log = [
        {
          id: `ch-win-${def.id}-${Date.now()}`,
          message: `Challenge Complete: ${def.name} — ${def.rewardText}`,
          tone: "discovery",
          at: this.state.stats?.gameTime ?? 0,
        },
        ...(this.state.log ?? []),
      ].slice(0, 60);
    } else {
      if (stat) {
        stat.fails = (stat.fails ?? 0) + 1;
        stat.lastResult = "failed";
        stat.lastCause = outcome.cause;
        stat.lastAtGameTime = Number(this.state.stats?.gameTime ?? 0);
      }
      chState.active = null;
      chState.pendingModals = [
        ...(chState.pendingModals ?? []),
        {
          type: "failed",
          challengeId: def.id,
          code: def.code,
          name: def.name,
          rewardText: def.rewardText,
          perkLink: def.perkLink,
          cause: outcome.cause,
          observed: outcome.observed,
          target: outcome.target,
          time: elapsed,
        },
      ].slice(0, 10);
      this.state.log = [
        {
          id: `ch-fail-${def.id}-${Date.now()}`,
          message: `Challenge Failed: ${def.name} (${outcome.cause})`,
          tone: "warning",
          at: this.state.stats?.gameTime ?? 0,
        },
        ...(this.state.log ?? []),
      ].slice(0, 60);
    }

    this.statResolver.invalidateCache();
    this.save();
    this.notify();
    return outcome;
  }

  startChallenge(challengeId) {
    if (this._startingChallenge) return { ok: false, reason: "Challenge transition already in progress." };
    const def = CHALLENGE_MAP.get(challengeId);
    if (!def) return { ok: false, reason: "Unknown challenge." };
    if (getActiveChallenge(this.state)) {
      return { ok: false, reason: "Another challenge is already active. Abandon it first." };
    }
    if (!isChallengeUnlocked(this.state, def, this.config)) {
      return { ok: false, reason: "Challenge is locked." };
    }

    this._startingChallenge = true;
    try {
      const prevStateRef = this.state;
      const prevTimers = { ...this.chipTimers };
      const prevContinuous = new Set(this.continuousStudyTargets);
      const prevHotkeys = new Set(this.heldHotkeys);

      // Build clean Energy Era run reusing same persistence policy as Synthesis,
      // but awarding ZERO SP, Quarks, Synthesis count, or Synthesis records!
      const fresh = createInitialState(this.config);
      fresh.achievements = { ...this.state.achievements };
      fresh.science = {
        ...this.state.science,
        peakEnergySinceSynthesis: big(0),
        records: {
          ...(this.state.science?.records ?? fresh.science.records),
          iAmSpeedDisqualified: true, // Challenge start never awards Synthesis I Am Speed
          devTaintedRun: Boolean(this.state.science?.records?.devTaintedRun),
        },
      };
      fresh.scienceAutomation = {
        ...this.state.scienceAutomation,
        cycleAccumulator: 0,
        lastRoutedSo: null,
        firedRuleKeys: {},
      };
      fresh.devicePresets = Array.isArray(this.state.devicePresets)
        ? this.state.devicePresets.map((p) => ({ ...p, weights: { ...p.weights } }))
        : fresh.devicePresets;

      const prevCh = this.state.challenges ?? createInitialChallengesState();
      const nextStats = { ...(prevCh.stats ?? {}) };
      const curStat = nextStats[challengeId] ?? { attempts: 0, wins: 0, fails: 0, abandons: 0, bestTime: null, lastResult: null, lastCause: null, lastAtGameTime: null };
      nextStats[challengeId] = { ...curStat, attempts: (curStat.attempts ?? 0) + 1 };

      fresh.challenges = {
        ...prevCh,
        discovered: true,
        active: createChallengeAttempt(challengeId, this.state.stats?.gameTime ?? 0, Date.now()),
        stats: nextStats,
        pendingModals: [],
      };

      const hasStatsDisplay = (this.state.devices?.statisticsDisplay?.owned ?? 0) >= 1;
      fresh.devices.statisticsDisplay.owned = hasStatsDisplay ? 1 : 0;
      fresh.unlocks.statisticsDisplay = true;

      // Preserve discovery, encyclopedia history, and telemetry dedup across Challenge entry
      fresh.discovery = { ...(this.state.discovery ?? createInitialDiscoveryState()) };
      fresh.mechanicsDiscovered = Array.isArray(this.state.mechanicsDiscovered)
        ? [...this.state.mechanicsDiscovered]
        : [];
      fresh.telemetryMilestones = { ...(this.state.telemetryMilestones ?? {}) };

      // Preserve lifetime stats, clear run-local metrics
      fresh.stats = {
        ...fresh.stats,
        gameTime: this.state.stats?.gameTime ?? 0,
        totalEnergyProduced: big(this.state.stats?.totalEnergyProduced ?? 0),
        totalDecayLoss: big(this.state.stats?.totalDecayLoss ?? 0),
        highestComputerLevel: Math.max(this.state.stats?.highestComputerLevel ?? 1, this.state.computerLevel ?? 1),
        highestStoredEnergy: big(this.state.stats?.highestStoredEnergy ?? 0),
        highestGrossEnergyRate: big(this.state.stats?.highestGrossEnergyRate ?? 0),
        totalPurchases: this.state.stats?.totalPurchases ?? 0,
        totalMachineLearnings: this.state.stats?.totalMachineLearnings ?? 0,
        totalFacilityOptimizations: this.state.stats?.totalFacilityOptimizations ?? 0,
        fastest100e9Time: this.state.stats?.fastest100e9Time ?? null,
        overclocker: { ...(this.state.stats?.overclocker ?? fresh.stats.overclocker) },
        automation: { ...(this.state.stats?.automation ?? fresh.stats.automation) },
      };
      fresh.narrative = { ...this.state.narrative, introCompleted: true };
      fresh.settings = { ...(this.state.settings ?? fresh.settings) };
      fresh.ui = { ...this.state.ui, activeTab: "energy" };
      fresh.devMode = Boolean(this.state.devMode);
      fresh.gameSpeed = this.state.gameSpeed ?? 1.0;
      fresh.migrationNotice = this.state.migrationNotice ?? null;
      fresh.quicksaveSnapshot = this.state.quicksaveSnapshot ?? null;
      fresh.log = [
        {
          id: `ch-start-${def.id}-${Date.now()}`,
          message: `Started Challenge ${def.code}: ${def.name} — ${getChallengeGoalText(def, this.config)}`,
          tone: "discovery",
          at: fresh.stats.gameTime,
        },
        ...(this.state.log ?? []),
      ].slice(0, 60);

      this.chipTimers = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
      this.continuousStudyTargets.clear();
      this.heldHotkeys.clear();
      this._synthesisSnapshot = null;

      this.state = fresh;
      this._grantPersistentChallengeAutoCalculators();
      if (hasAnyOwnedDevice(this.state)) {
        this.state.unlocks.devices = true;
        this.state.unlocks.chips = true;
      }
      this.statResolver.invalidateCache();
      const saveRes = this.save();
      if (!saveRes.ok) {
        this.state = prevStateRef;
        this.chipTimers = prevTimers;
        this.continuousStudyTargets = prevContinuous;
        this.heldHotkeys = prevHotkeys;
        this.statResolver.invalidateCache();
        return { ok: false, reason: `Could not save Challenge start: ${saveRes.error || "Storage error"}` };
      }

      this.notify();
      return { ok: true, challengeId, challenge: def };
    } finally {
      this._startingChallenge = false;
    }
  }

  abandonChallenge() {
    const activeCh = getActiveChallenge(this.state);
    if (!activeCh) return { ok: false, reason: "No active challenge." };
    const chState = this.state.challenges;
    const stat = chState.stats?.[activeCh.id];
    if (stat) {
      stat.abandons = (stat.abandons ?? 0) + 1;
      stat.lastResult = "abandoned";
      stat.lastCause = "Abandoned by player";
      stat.lastAtGameTime = Number(this.state.stats?.gameTime ?? 0);
    }
    chState.active = null;
    this.state.log = [
      {
        id: `ch-abandon-${activeCh.id}-${Date.now()}`,
        message: `Abandoned Challenge ${activeCh.code}: ${activeCh.name}. Current run preserved.`,
        tone: "warning",
        at: this.state.stats?.gameTime ?? 0,
      },
      ...(this.state.log ?? []),
    ].slice(0, 60);
    this.statResolver.invalidateCache();
    this.save();
    this.notify();
    return { ok: true, challengeId: activeCh.id };
  }

  dismissChallengeModal() {
    const chState = this.state.challenges;
    if (!chState || !Array.isArray(chState.pendingModals) || chState.pendingModals.length === 0) return false;
    chState.pendingModals.shift();
    this.save();
    this.notify();
    return true;
  }

  setAutoStudyLevels(enabled) {
    if (!this.state.challenges?.completed?.ec06) return false;
    this.state.challenges.autoStudyLevelsEnabled = Boolean(enabled);
    if (this.state.challenges.autoStudyLevelsEnabled) {
      this._runAutoStudyLevelsIfEnabled();
    }
    this.save();
    this.notify();
    return true;
  }

  // ==========================================================================
  // 5 DEVICE PRESETS (EC01 reward) & AUTOMATION PROFILES (a11) / RULES
  // ==========================================================================

  saveDevicePreset(index, patch = {}) {
    if (!this.state.challenges?.completed?.ec01 && !hasSciencePerk(this.state, "a3")) {
      return { ok: false, reason: "Complete EC01 (Make It Count) to unlock 5 Device Presets." };
    }
    const idx = Math.floor(Number(index));
    if (!Array.isArray(this.state.devicePresets) || idx < 0 || idx >= 5) {
      return { ok: false, reason: "Invalid preset slot." };
    }
    const cur = this.state.devicePresets[idx];
    const weights = patch.weights ? normalizeWeightsTo100(patch.weights) : cur.weights;
    const microTarget = STUDY_TIE_BREAK.includes(patch.microTarget) ? patch.microTarget : cur.microTarget;
    const secondaryTarget = patch.secondaryTarget === null
      ? null
      : STUDY_TIE_BREAK.includes(patch.secondaryTarget) && patch.secondaryTarget !== microTarget
        ? patch.secondaryTarget
        : cur.secondaryTarget === microTarget ? null : cur.secondaryTarget;
    this.state.devicePresets[idx] = {
      name: typeof patch.name === "string" && patch.name.trim() ? patch.name.trim().slice(0, 32) : cur.name,
      weights,
      microTarget,
      secondaryTarget,
    };
    this.save();
    this.notify();
    return { ok: true, preset: this.state.devicePresets[idx] };
  }

  applyDevicePreset(index = null, { skipNotify = false, preserveMicroTarget = false } = {}) {
    if (!this.state.challenges?.completed?.ec01) {
      return { ok: false, reason: "Complete EC01 (Make It Count) to unlock Device Presets." };
    }
    const auto = this.state.scienceAutomation;
    const idx = index !== null ? Math.floor(Number(index)) : (auto?.activePresetIndex ?? 0);
    const preset = this.state.devicePresets?.[idx];
    if (!preset) return { ok: false, reason: "Preset slot not found." };

    const plan = computePresetAllocation(preset.weights, this.state);
    if (!plan.ok) return plan;

    const chAllow = checkChallengeActionAllowed(this.state, "applyPreset", { weights: preset.weights, targetAllocations: plan.allocations }, this.config);
    if (!chAllow.allowed) return { ok: false, reason: chAllow.reason };

    this.state.devices.transistorAllocations = { ...plan.allocations };
    if (auto) auto.activePresetIndex = idx;
    this.statResolver.invalidateCache();

    // Apply Microprocessor target(s) only when not locked by Overclock and not overridden by explicit a9 rule
    if (!preserveMicroTarget && (this.state.devices?.microprocessor?.owned ?? 0) > 0 && !this.state.devices?.overclocker?.active) {
      const mTarget = preset.microTarget;
      const mUnlocked = mTarget === "AImp" || mTarget === "AUpg" || Boolean(this.state.unlocks?.[mTarget]);
      if (mUnlocked) {
        this.setMicroprocessorTarget(mTarget, { skipNotify: true });
      }
      if (hasSciencePerk(this.state, "s12") && preset.secondaryTarget) {
        const sTarget = preset.secondaryTarget;
        const sUnlocked = sTarget === "AImp" || sTarget === "AUpg" || Boolean(this.state.unlocks?.[sTarget]);
        if (sUnlocked && sTarget !== this.state.devices.microprocessor.target) {
          this.setMicroprocessorSecondaryTarget(sTarget, { skipNotify: true });
        }
      }
    }

    if (!skipNotify) {
      this.save();
      this.notify();
    }
    return { ok: true, allocations: plan.allocations, plan, preset };
  }

  saveTransistorPreset(index, name, weights) {
    if (Array.isArray(this.state.devicePresets) && index >= 0 && index < 5) {
      this.saveDevicePreset(index, { name, weights });
    }
    const auto = this.state.scienceAutomation;
    if (!auto || index < 0 || index > 2) return false;
    auto.presets[index] = {
      name: typeof name === "string" && name.trim() ? name.trim().slice(0, 32) : `Preset ${index + 1}`,
      weights: normalizeWeightsTo100(weights),
    };
    this.save();
    this.notify();
    return true;
  }

  applyTransistorPreset(index = null, { skipNotify = false } = {}) {
    if (this.state.challenges?.completed?.ec01) {
      return this.applyDevicePreset(index, { skipNotify });
    }
    return { ok: false, reason: "Complete EC01 (Make It Count) to unlock Device Presets." };
  }

  saveAutomationProfile(index, name = null) {
    if (!hasSciencePerk(this.state, "a11")) return { ok: false, reason: "Requires Automation Presets (a11)." };
    const auto = this.state.scienceAutomation;
    const idx = Math.floor(Number(index));
    if (!auto || idx < 0 || idx >= 5) return { ok: false, reason: "Invalid profile index." };
    const snapshot = createDefaultAutomationProfileSnapshot(
      typeof name === "string" && name.trim() ? name.trim().slice(0, 32) : (auto.profiles?.[idx]?.name || `Profile ${idx + 1}`),
    );
    snapshot.buyOrder = [...auto.buyOrder];
    snapshot.buyEnabled = { ...auto.buyEnabled };
    snapshot.buyLimits = { ...auto.buyLimits };
    snapshot.buyModes = { ...auto.buyModes };
    snapshot.deviceConditions = JSON.parse(JSON.stringify(auto.deviceConditions ?? {}));
    snapshot.energyReserveEnabled = Boolean(auto.energyReserveEnabled);
    snapshot.energyReserveDeviceId = auto.energyReserveDeviceId;
    snapshot.activePresetIndex = auto.activePresetIndex;
    snapshot.transistorBuyEnabled = Boolean(auto.transistorBuyEnabled);
    snapshot.transistorAllocEnabled = Boolean(auto.transistorAllocEnabled);
    snapshot.transistorBuyMode = auto.transistorBuyMode;
    snapshot.transistorCap = auto.transistorCap;
    snapshot.transistorSingleTarget = auto.transistorSingleTarget;
    snapshot.backpropEnabled = Boolean(auto.backpropEnabled);
    snapshot.backpropMode = auto.backpropMode;
    snapshot.backpropCap = auto.backpropCap;
    snapshot.backpropReserveARed = auto.backpropReserveARed;
    snapshot.autoMlEnabled = Boolean(auto.autoMlEnabled);
    snapshot.autoMlMaxBySo = { ...(auto.autoMlMaxBySo ?? {}) };
    snapshot.autoMlMinInterval = auto.autoMlMinInterval;
    snapshot.autoSoEnabled = Boolean(auto.autoSoEnabled);
    snapshot.autoSoMax = auto.autoSoMax;
    snapshot.autoSoMinMl = auto.autoSoMinMl;
    snapshot.autoSoMinInterval = auto.autoSoMinInterval;
    snapshot.autoSoStopEnergy = auto.autoSoStopEnergy;
    snapshot.cycleOverrideMs = auto.cycleOverrideMs;
    snapshot.rules = JSON.parse(JSON.stringify(auto.rules ?? []));
    auto.profiles[idx] = snapshot;
    auto.activeProfileIndex = idx;
    this.save();
    this.notify();
    return { ok: true, profile: snapshot };
  }

  loadAutomationProfile(index) {
    if (!hasSciencePerk(this.state, "a11")) return { ok: false, reason: "Requires Automation Presets (a11)." };
    const auto = this.state.scienceAutomation;
    const idx = Math.floor(Number(index));
    const p = auto?.profiles?.[idx];
    if (!p) return { ok: false, reason: "Profile not found." };
    auto.buyOrder = [...(p.buyOrder ?? auto.buyOrder)];
    auto.buyEnabled = { ...(p.buyEnabled ?? auto.buyEnabled) };
    auto.buyLimits = { ...(p.buyLimits ?? auto.buyLimits) };
    auto.buyModes = { ...(p.buyModes ?? auto.buyModes) };
    auto.deviceConditions = JSON.parse(JSON.stringify(p.deviceConditions ?? auto.deviceConditions));
    auto.energyReserveEnabled = Boolean(p.energyReserveEnabled);
    auto.energyReserveDeviceId = p.energyReserveDeviceId ?? null;
    auto.activePresetIndex = p.activePresetIndex ?? 0;
    auto.transistorBuyEnabled = Boolean(p.transistorBuyEnabled);
    auto.transistorAllocEnabled = Boolean(p.transistorAllocEnabled);
    auto.transistorBuyMode = p.transistorBuyMode ?? "unit";
    auto.transistorCap = p.transistorCap ?? null;
    auto.transistorSingleTarget = p.transistorSingleTarget ?? "AImp";
    auto.backpropEnabled = Boolean(p.backpropEnabled);
    auto.backpropMode = p.backpropMode ?? "safe";
    auto.backpropCap = p.backpropCap ?? 12;
    auto.backpropReserveARed = p.backpropReserveARed ?? 1500;
    auto.autoMlEnabled = Boolean(p.autoMlEnabled);
    auto.autoMlMaxBySo = { ...(p.autoMlMaxBySo ?? auto.autoMlMaxBySo) };
    auto.autoMlMinInterval = p.autoMlMinInterval ?? 0;
    auto.autoSoEnabled = Boolean(p.autoSoEnabled);
    auto.autoSoMax = p.autoSoMax ?? 3;
    auto.autoSoMinMl = p.autoSoMinMl ?? 6;
    auto.autoSoMinInterval = p.autoSoMinInterval ?? 0;
    auto.autoSoStopEnergy = p.autoSoStopEnergy ?? null;
    auto.cycleOverrideMs = p.cycleOverrideMs ?? null;
    auto.rules = JSON.parse(JSON.stringify(p.rules ?? []));
    auto.activeProfileIndex = idx;
    this.save();
    this.notify();
    return { ok: true };
  }

  upsertAutomationRule(rule) {
    const auto = this.state.scienceAutomation;
    if (!auto) return false;
    if (!Array.isArray(auto.rules)) auto.rules = [];
    const id = rule.id || `rule-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const clean = {
      id,
      enabled: rule.enabled !== false,
      action: ["switchPreset", "switchMicroTarget", "switchSecondaryTarget"].includes(rule.action) ? rule.action : "switchPreset",
      targetValue: rule.targetValue ?? (rule.action === "switchPreset" ? 0 : "AImp"),
      trigger: rule.trigger || "soStage",
      studyTarget: STUDY_TIE_BREAK.includes(rule.studyTarget) ? rule.studyTarget : "AImp",
      op: [">=", "<=", ">", "<", "=="].includes(rule.op) ? rule.op : ">=",
      value: Number.isFinite(Number(rule.value)) ? Number(rule.value) : 0,
      scope: ["ml", "so", "synthesis"].includes(rule.scope) ? rule.scope : "so",
    };
    const idx = auto.rules.findIndex((r) => r.id === id);
    if (idx >= 0) auto.rules[idx] = clean;
    else auto.rules.push(clean);
    this.save();
    this.notify();
    return clean;
  }

  deleteAutomationRule(ruleId) {
    const auto = this.state.scienceAutomation;
    if (!auto || !Array.isArray(auto.rules)) return false;
    auto.rules = auto.rules.filter((r) => r.id !== ruleId);
    if (auto.firedRuleKeys) delete auto.firedRuleKeys[ruleId];
    this.save();
    this.notify();
    return true;
  }

  moveAutomationRule(ruleId, direction) {
    const auto = this.state.scienceAutomation;
    if (!auto || !Array.isArray(auto.rules)) return false;
    const idx = auto.rules.findIndex((r) => r.id === ruleId);
    if (idx < 0) return false;
    const next = idx + (direction < 0 ? -1 : 1);
    if (next < 0 || next >= auto.rules.length) return false;
    const copy = [...auto.rules];
    const [item] = copy.splice(idx, 1);
    copy.splice(next, 0, item);
    auto.rules = copy;
    this.save();
    this.notify();
    return true;
  }

  setAutomationConfig(patch = {}) {
    const auto = this.state.scienceAutomation;
    if (!auto || !patch || typeof patch !== "object") return false;
    Object.assign(auto, patch);
    this.save();
    this.notify();
    return true;
  }

  moveAutomationDevice(deviceId, direction) {
    const auto = this.state.scienceAutomation;
    if (!auto || !Array.isArray(auto.buyOrder)) return false;
    const idx = auto.buyOrder.indexOf(deviceId);
    if (idx === -1) return false;
    const nextIdx = idx + (direction < 0 ? -1 : 1);
    if (nextIdx < 0 || nextIdx >= auto.buyOrder.length) return false;
    const copy = [...auto.buyOrder];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    auto.buyOrder = copy;
    this.save();
    this.notify();
    return true;
  }

  // ==========================================================================
  // DEVELOPER CONTROLS & UTILITIES (Password-Gated)
  // ==========================================================================

  unlockDevMode(password) {
    const candidate = typeof password === "string" ? password : "";
    if (tesSha256Hex(candidate) !== DEV_MODE_PASSWORD_HASH) {
      return { ok: false, reason: "Incorrect password." };
    }
    this.devUnlocked = true;
    try {
      if (typeof sessionStorage !== "undefined") sessionStorage.setItem(DEV_SESSION_KEY, "1");
    } catch {
      // sessionStorage may be blocked in restricted contexts
    }
    this.notify();
    return { ok: true };
  }

  lockDevMode() {
    this.devUnlocked = false;
    this.state.devMode = false;
    try {
      if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(DEV_SESSION_KEY);
    } catch {
      // ignore
    }
    this.notify();
    return true;
  }

  toggleDevMode() {
    if (!this.devUnlocked) return false;
    this.state.devMode = !this.state.devMode;
    this.notify();
    return true;
  }

  applyDevConfigOverrides(patchMap = {}) {
    if (!this.devUnlocked) return { ok: false, reason: "Dev Mode is locked." };
    if (!patchMap || typeof patchMap !== "object") return { ok: false, reason: "Invalid config patch." };
    const nextOverrides = { ...(this.devConfigOverrides ?? {}) };
    for (const [pathStr, rawVal] of Object.entries(patchMap)) {
      if (typeof rawVal === "boolean") {
        setConfigPath(this.config, pathStr, rawVal);
        nextOverrides[pathStr] = rawVal;
      } else {
        const num = Number(rawVal);
        if (!Number.isFinite(num)) continue;
        setConfigPath(this.config, pathStr, num);
        nextOverrides[pathStr] = num;
      }
    }
    this.devConfigOverrides = nextOverrides;
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(DEV_CONFIG_OVERRIDES_KEY, JSON.stringify(nextOverrides));
      }
    } catch {
      // ignore storage quota errors
    }
    this.statResolver.invalidateCache();
    this.notify();
    return { ok: true, count: Object.keys(nextOverrides).length };
  }

  resetDevConfigOverrides() {
    if (!this.devUnlocked) return { ok: false, reason: "Dev Mode is locked." };
    this.config = deepCloneConfig(this.baseConfig);
    this.devConfigOverrides = {};
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.removeItem(DEV_CONFIG_OVERRIDES_KEY);
      }
    } catch {
      // ignore
    }
    this.statResolver.invalidateCache();
    this.notify();
    return { ok: true };
  }

  getDevConfigValue(pathStr, fallback = undefined) {
    return getConfigPath(this.config, pathStr, fallback);
  }

  setGameSpeed(speed = 1.0) {
    if (!this.devUnlocked) return false;
    this.state.gameSpeed = Math.max(0.1, Math.min(100.0, speed));
    this.notify();
    return true;
  }

  addEnergy(amount) {
    if (!this.devUnlocked) return false;
    const val = big(amount);
    this.state.energy = big(this.state.energy).add(val);
    if (this.state.energy.gt(this.state.peakEnergy)) {
      this.state.peakEnergy = this.state.energy;
    }
    if (this.state.science?.records) {
      this.state.science.records.devTaintedRun = true;
    }
    this.statResolver.invalidateCache();
    this.notify();
    return true;
  }

  setEnergy(amount) {
    if (!this.devUnlocked) return false;
    this.state.energy = big(amount);
    if (this.state.energy.gt(this.state.peakEnergy)) {
      this.state.peakEnergy = this.state.energy;
    }
    if (this.state.science?.records) {
      this.state.science.records.devTaintedRun = true;
    }
    this.statResolver.invalidateCache();
    this.notify();
    return true;
  }

  addAFeature(featureId, count = 1) {
    if (!this.devUnlocked) return false;
    if (!["AImp", "AUpg", "ARec", "ARed"].includes(featureId)) return false;
    const k = Math.max(1, Math.floor(count ?? 1));
    this.state.algorithms[featureId].owned += k;
    this.state.algorithms[featureId].produced += k;
    if (this.state.science?.records) {
      this.state.science.records.devTaintedRun = true;
    }
    this.statResolver.invalidateCache();
    this.notify();
    return true;
  }

  addComputerLevel(count = 1) {
    if (!this.devUnlocked) return false;
    this.state.computerLevel = Math.max(1, (this.state.computerLevel ?? 1) + count);
    if (this.state.science?.records) {
      this.state.science.records.devTaintedRun = true;
    }
    this.statResolver.invalidateCache();
    this.notify();
    return true;
  }

  /**
   * Dev Mode helper: moves ONLY Energy Era state close to the Synthesis threshold (100e9 J)
   * without touching Science Points, Quarks, active perks, Power Cells, Challenges, presets,
   * automation, history, or narrative flags. Safe to use at any point in progression.
   */
  moveToNearSynthesis() {
    if (!this.devUnlocked) return false;
    const s = this.state;
    const thresh = big(this.config.science?.synthesisEnergyThreshold ?? 1e11);
    const targetEnergy = thresh.mul(0.995); // 99.5e9 J (crosses 100e9 J within seconds)

    if (big(s.energy ?? 0).lt(targetEnergy)) {
      s.energy = targetEnergy;
    }
    if (big(s.peakEnergy ?? 0).lt(targetEnergy)) {
      s.peakEnergy = targetEnergy;
    }

    s.computerLevel = Math.max(s.computerLevel ?? 1, 11);
    s.facilityOptimizations = Math.max(s.facilityOptimizations ?? 0, 2);

    // Ensure Energy Era unlocks are open without altering Statistics Display or Science
    s.unlocks.AUpg = true;
    s.unlocks.ARec = true;
    s.unlocks.ARed = true;
    s.unlocks.chips = true;
    s.unlocks.transistorBoard = true;
    s.unlocks.microprocessor = true;
    s.unlocks.overclocker = true;
    s.unlocks.capacitor = true;
    s.unlocks.processor = true;
    s.unlocks.ram = true;
    s.unlocks.crcGadget = true;
    s.unlocks.backpropagator = true;

    // Seed Energy Era algorithms & devices (monotonic: never reduces player's current run)
    const ensureAlgo = (key, minOwned) => {
      if (!s.algorithms[key]) s.algorithms[key] = { owned: 0, produced: 0 };
      if ((s.algorithms[key].owned ?? 0) < minOwned) {
        const diff = minOwned - (s.algorithms[key].owned ?? 0);
        s.algorithms[key].owned = minOwned;
        s.algorithms[key].produced = (s.algorithms[key].produced ?? 0) + diff;
      }
    };
    ensureAlgo("AImp", 250000);
    ensureAlgo("AUpg", 25000);
    ensureAlgo("ARec", 4000);
    ensureAlgo("ARed", 4000);

    s.devices.capacitors = Math.max(s.devices.capacitors ?? 0, 32);
    s.devices.processors = Math.max(s.devices.processors ?? 0, 4);
    s.devices.ram = Math.max(s.devices.ram ?? 0, 7);
    s.devices.crcGadget.owned = Math.max(s.devices.crcGadget.owned ?? 0, 1);
    s.devices.transistorBoard.owned = true;
    const minT = 30;
    if ((s.devices.transistorsPurchased ?? 0) < minT) {
      const addT = minT - (s.devices.transistorsPurchased ?? 0);
      s.devices.transistorsPurchased = minT;
      if (!s.devices.transistorAllocations) {
        s.devices.transistorAllocations = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
      }
      s.devices.transistorAllocations.AImp = (s.devices.transistorAllocations.AImp ?? 0) + addT;
    }
    s.devices.microprocessor.owned = Math.max(s.devices.microprocessor.owned ?? 0, 1);
    s.devices.overclocker.owned = Math.max(s.devices.overclocker.owned ?? 0, 1);
    if (!s.devices.backpropagator || typeof s.devices.backpropagator !== "object") {
      s.devices.backpropagator = { owned: Math.max(Number(s.devices.backpropagator) || 0, 3) };
    } else {
      s.devices.backpropagator.owned = Math.max(s.devices.backpropagator.owned ?? 0, 3);
    }

    if (s.stats) {
      s.stats.highestComputerLevel = Math.max(s.stats.highestComputerLevel ?? 1, s.computerLevel);
    }
    if (s.science?.records) {
      s.science.records.devTaintedRun = true;
    }

    this.statResolver.invalidateCache();
    this.save();
    this.notify();
    return true;
  }

  setNotation(notation) {
    if (!["engineering", "engineering_num", "alpha"].includes(notation)) return false;
    if (!this.state.settings) this.state.settings = {};
    this.state.settings.notation = notation;
    if (this.state.ui) this.state.ui.notation = notation;
    setGlobalNotation(notation);
    this.save();
    this.notify();
    return true;
  }

  getNotation() {
    return this.state.settings?.notation ?? "engineering_num";
  }

  setTheme(theme) {
    if (!["default", "obsidian", "matrix"].includes(theme)) return false;
    if (!this.state.settings) this.state.settings = {};
    if (this.state.settings.theme === theme) return false;
    this.state.settings.theme = theme;
    this.save();
    this.notify();
    return true;
  }

  getTheme() {
    const t = this.state.settings?.theme;
    return ["default", "obsidian", "matrix"].includes(t) ? t : "default";
  }

  setShowMobileHotkeys(show) {
    if (!this.state.settings) this.state.settings = {};
    const next = Boolean(show);
    if (this.state.settings.showMobileHotkeys === next) return false;
    this.state.settings.showMobileHotkeys = next;
    this.save();
    this.notify();
    return true;
  }

  getShowMobileHotkeys() {
    return this.state.settings?.showMobileHotkeys !== false;
  }

  setAutosaveInterval(seconds) {
    const raw = Number(seconds);
    if (!Number.isFinite(raw)) return false;
    const clamped = raw <= 0 ? 0 : Math.min(300, Math.max(1, Math.floor(raw)));
    if (!this.state.settings) this.state.settings = {};
    this.state.settings.autosaveIntervalSeconds = clamped;
    this.autoSaveTimer = 0;
    this.save();
    this.notify();
    return true;
  }

  getAutosaveInterval() {
    const v = Number(this.state.settings?.autosaveIntervalSeconds);
    if (!Number.isFinite(v)) return 5;
    return v <= 0 ? 0 : Math.min(300, Math.max(1, Math.floor(v)));
  }

  setHotkeyLayout(layout) {
    if (!["classic", "sequential", "custom"].includes(layout)) return false;
    this.clearAllHotkeys();
    this.state.settings.hotkeys.layout = layout;
    this.save();
    this.notify();
    return true;
  }

  remapHotkey(action, key) {
    if (!Object.hasOwn(HOTKEY_ACTIONS, action) || !isHotkeyLetter(key)) return false;
    const map = this.state.settings.hotkeys.custom;
    if (Object.entries(map).some(([other, current]) => other !== action && current === key)) return false;
    this.clearAllHotkeys();
    map[action] = key;
    this.state.settings.hotkeys.layout = "custom";
    this.save();
    this.notify();
    return true;
  }

  setOfflineAccuracy(accuracy) {
    if (!Object.hasOwn(OFFLINE_ACCURACIES, accuracy) || this.state.settings.offlineAccuracy === accuracy) return false;
    this.state.settings.offlineAccuracy = accuracy;
    this.save();
    this.notify();
    return true;
  }

  quicksave() {
    return quicksaveState(this.state);
  }

  restoreQuicksave() {
    const restored = loadQuicksaveState(this.config);
    if (!restored) return false;
    this.state = restored;
    this.achievementNotifications.push(...evaluateAchievements(this.state));
    this.chipTimers = {
      AImp: Number(this.state.devices?.chips?.timers?.AImp ?? 0),
      AUpg: Number(this.state.devices?.chips?.timers?.AUpg ?? 0),
      ARec: Number(this.state.devices?.chips?.timers?.ARec ?? 0),
      ARed: Number(this.state.devices?.chips?.timers?.ARed ?? 0),
    };
    this.statResolver.invalidateCache();
    this.save();
    this.notify();
    return true;
  }

  hasQuicksave() {
    return hasQuicksaveState();
  }

  resetCurrentRun() {
    const initial = createInitialState(this.config);
    initial.narrative = { ...this.state.narrative };
    initial.achievements = { ...this.state.achievements };
    initial.facilityOptimizations = this.state.facilityOptimizations;
    initial.computerLevel = this.state.computerLevel;
    initial.unlocks = { ...this.state.unlocks };
    initial.science = this.state.science;
    initial.scienceAutomation = this.state.scienceAutomation;
    const prevDisc = this.state.discovery ?? createInitialDiscoveryState();
    initial.discovery = {
      ...prevDisc,
      tutorialsUnlocked: { ...(prevDisc.tutorialsUnlocked ?? {}) },
      tutorialsViewed: { ...(prevDisc.tutorialsViewed ?? {}) },
      tutorialsAutoOpened: { ...(prevDisc.tutorialsAutoOpened ?? {}) },
      firstStudiesPurchased: { ...(prevDisc.firstStudiesPurchased ?? {}) },
    };
    initial.settings = {
      ...initial.settings,
      ...(this.state.settings ?? {}),
    };
    initial.ui = {
      ...initial.ui,
      guidanceExpanded: this.state.ui?.guidanceExpanded !== false,
      milestonesExpanded: this.state.ui?.milestonesExpanded !== false,
    };
    initial.mechanicsDiscovered = Array.isArray(this.state.mechanicsDiscovered)
      ? [...this.state.mechanicsDiscovered]
      : [];
    initial.telemetryMilestones = { ...(this.state.telemetryMilestones ?? {}) };
    this.state = initial;
    this.save();
    this.notify();
  }

  resetAllProgress() {
    const prevLang = this.state?.settings?.language;
    const prevAutoTut = this.state?.settings?.autoOpenTutorials;
    const { offlineAccuracy, hotkeys } = this.state.settings;
    const deletion = deleteState(this.developmentMode);
    if (!deletion.ok) return deletion;
    this.state = createInitialState(this.config);
    this.state.settings.offlineAccuracy = offlineAccuracy;
    this.state.settings.hotkeys = hotkeys;
    this.achievementNotifications = [];
    if (prevLang && ["en", "pt-BR"].includes(prevLang)) {
      this.state.settings.language = prevLang;
    }
    if (typeof prevAutoTut === "boolean") {
      this.state.settings.autoOpenTutorials = prevAutoTut;
    }
    this.chipTimers = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
    this.continuousStudyTargets.clear();
    if (this.continuousStudySources) {
      for (const s of Object.values(this.continuousStudySources)) s.clear();
    }
    this.studyButtonQueues = { AImp: 0, AUpg: 0, ARec: 0, ARed: 0 };
    this.pendingHotkeyHintTarget = null;
    this.heldHotkeys.clear();
    this._synthesisSnapshot = null;
    const result = this.save();
    this.notify();
    return result;
  }

  dismissMigrationNotice() {
    if (this.state.migrationNotice) {
      this.state.migrationNotice.dismissed = true;
      this.save();
      this.notify();
    }
  }

  getPreMigrationBackupRaw() {
    return getPreMigrationSaveRaw(this.developmentMode);
  }

  syncChipTimers() {
    if (this.state.devices?.chips) this.state.devices.chips.timers = { ...this.chipTimers };
  }

  save() {
    if (!this.persistSaves) return { ok: true };
    this.syncChipTimers();
    this.state.lastSavedAt = Date.now();
    return saveState(this.state, this.developmentMode);
  }

  exportAuditLogsJSON() {
    return exportAuditLogsAsJSON(this.state);
  }

  exportAuditLogsCSV() {
    return exportAuditLogsAsCSV(this.state);
  }
}
