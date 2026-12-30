/**
 * challenges.js
 * Energy Challenges (EC01–EC09) declarative catalog, state normalization,
 * pure restriction evaluator, progress formatters, and terminal transition checks.
 *
 * All UI copy is in US English.
 */

export const CHALLENGE_TIERS = Object.freeze([
  { tier: 1, label: "Tier I", roman: "I", defaultUnlockSp: 1 },
  { tier: 2, label: "Tier II", roman: "II", defaultUnlockSp: 4 },
  { tier: 3, label: "Tier III", roman: "III", defaultUnlockSp: 8 },
]);

export const ENERGY_CHALLENGES = Object.freeze([
  {
    id: "ec01",
    code: "EC01",
    era: "energy",
    tier: 1,
    name: "Make It Count",
    goal: "Reach ML4 without reassigning Transistors, or install your first two Transistors on different Studies.",
    goalPure: "Reach ML4 without reassigning Transistors.",
    restrictions: "No moving, returning, swapping, rebalancing, Auto-Relocation, or preset redistribution of existing Transistors. Installing new Transistors directly and changing the preferred Overclock Study remain allowed.",
    rewardText: "5 Device Presets (persistent, accessible in Devices even without a1).",
    rewardType: "feature",
    rewardTarget: "devicePresets",
    perkLink: null,
    isTimed: false,
  },
  {
    id: "ec02",
    code: "EC02",
    era: "energy",
    tier: 1,
    name: "Static Electricity",
    goal: "Reach SO1 without buying Capacitors.",
    restrictions: "Capacitors are disabled for the entire attempt.",
    rewardText: "Persistent AImp AutoCalculator (free after Synthesis, SO, and Challenge resets once unlocked).",
    rewardType: "autoCalculator",
    rewardTarget: "AImp",
    perkLink: null,
    isTimed: false,
  },
  {
    id: "ec03",
    code: "EC03",
    era: "energy",
    tier: 1,
    name: "Tunnel Vision",
    goal: "Reach ML3 without assigning Transistors to Algorithm Improvements.",
    restrictions: "Installing or allocating Transistors onto AImp is disabled (including presets and automation). Selecting the preferred Overclock Study remains allowed.",
    rewardText: "Persistent AUpg AutoCalculator (free after Synthesis, SO, and Challenge resets once unlocked).",
    rewardType: "autoCalculator",
    rewardTarget: "AUpg",
    perkLink: null,
    isTimed: false,
  },
  {
    id: "ec04",
    code: "EC04",
    era: "energy",
    tier: 2,
    name: "A Little Goes a Long Way",
    goal: "Reach ML8 with at most 15 Transistors purchased across the entire challenge.",
    restrictions: "Cumulative Transistor purchases are capped at 15. Overclock consumption and Setup Optimization do not refund this allowance.",
    rewardText: "Persistent ARec AutoCalculator (free after Synthesis, SO, and Challenge resets once unlocked).",
    rewardType: "autoCalculator",
    rewardTarget: "ARec",
    perkLink: null,
    isTimed: false,
  },
  {
    id: "ec05",
    code: "EC05",
    era: "energy",
    tier: 2,
    name: "Less Is More",
    goal: "Reach ML9 with fewer than 200 Algorithm Recalculations produced since SO1.",
    restrictions: "Every ARec produced from SO1 onward counts (manual and automated, never current balance). Persists across ML and conversions. Producing the 200th ARec fails the challenge.",
    rewardText: "Persistent ARed AutoCalculator (free after Synthesis, SO, and Challenge resets once unlocked).",
    rewardType: "autoCalculator",
    rewardTarget: "ARed",
    perkLink: null,
    isTimed: false,
  },
  {
    id: "ec06",
    code: "EC06",
    era: "energy",
    tier: 2,
    name: "Academic Dropout",
    goal: "Reach ML9 with at most 5 Study Level purchases across all Studies and resets.",
    restrictions: "Shared allowance of 5 total Study Level upgrades across all Studies and ML resets. Basic Studies remain allowed.",
    rewardText: "Automatic Study Levels (global toggle; instantly claims eligible Study Levels on state changes, including offline).",
    rewardType: "feature",
    rewardTarget: "autoStudyLevels",
    perkLink: null,
    isTimed: false,
  },
  {
    id: "ec07",
    code: "EC07",
    era: "energy",
    tier: 3,
    name: "Reverse Engineering",
    goal: "Reach Backpropagator Level 3 before reaching ML12.",
    restrictions: "ML12 remains allowed with a warning. Entering ML12 before reaching Backpropagator Level 3 fails the challenge.",
    rewardText: "Unlocks purchasing Auto Backpropagation (a8) in the Science Tree.",
    rewardType: "perkUnlock",
    rewardTarget: "a8",
    perkLink: "a8",
    isTimed: false,
  },
  {
    id: "ec08",
    code: "EC08",
    era: "energy",
    tier: 3,
    name: "Unsupervised Learning",
    goal: "Reach ML6 without purchasing a Microprocessor.",
    restrictions: "Microprocessor is disabled for the entire attempt.",
    rewardText: "Unlocks purchasing Machine Learning Autobuyer (a12) in the Science Tree.",
    rewardType: "perkUnlock",
    rewardTarget: "a12",
    perkLink: "a12",
    isTimed: false,
  },
  {
    id: "ec09",
    code: "EC09",
    era: "energy",
    tier: 3,
    name: "Déjà Vu",
    goal: "Reach SO3 in under 60 minutes.",
    restrictions: "Effective simulation time counts continuously from Start (including offline progress). Reach SO3 strictly before 60:00.",
    rewardText: "Unlocks purchasing Setup Optimization Autobuyer (a13) in the Science Tree.",
    rewardType: "perkUnlock",
    rewardTarget: "a13",
    perkLink: "a13",
    isTimed: true,
  },
]);

export const CHALLENGE_MAP = new Map(ENERGY_CHALLENGES.map((c) => [c.id, c]));

export const CHALLENGE_START_WARNING =
  "Starting this challenge will reset your current run. You won’t earn Science Points or Quarks for this reset. Your permanent progress and loadout will be kept.";

export const CHALLENGE_VERSION = 1;

export function getChallengeConfig(config = {}) {
  const ch = config.science?.challenges ?? {};
  return {
    tierUnlockSp: {
      1: Number(ch.tierUnlockSp?.["1"] ?? 1),
      2: Number(ch.tierUnlockSp?.["2"] ?? 4),
      3: Number(ch.tierUnlockSp?.["3"] ?? 8),
    },
    ec01AllowShortRoute: ch.ec01AllowShortRoute !== false,
    ec04MaxTransistors: Math.max(1, Math.floor(Number(ch.ec04MaxTransistors ?? 15) || 15)),
    ec05MaxARecProduced: Math.max(1, Math.floor(Number(ch.ec05MaxARecProduced ?? 200) || 200)),
    ec06MaxStudyLevelPurchases: Math.max(0, Math.floor(Number(ch.ec06MaxStudyLevelPurchases ?? 5))),
    ec07TargetBackpropLevel: Math.max(1, Math.floor(Number(ch.ec07TargetBackpropLevel ?? 3) || 3)),
    ec07FailComputerLevel: Math.max(2, Math.floor(Number(ch.ec07FailComputerLevel ?? 12) || 12)),
    ec08TargetComputerLevel: Math.max(2, Math.floor(Number(ch.ec08TargetComputerLevel ?? 6) || 6)),
    ec09TargetSo: Math.max(1, Math.floor(Number(ch.ec09TargetSo ?? 3) || 3)),
    ec09LimitSeconds: Math.max(1, Number(ch.ec09LimitSeconds ?? 3600) || 3600),
  };
}

export function getChallengeGoalText(challengeOrId, config = {}) {
  const ch = typeof challengeOrId === "string" ? CHALLENGE_MAP.get(challengeOrId) : challengeOrId;
  if (!ch) return "";
  const cfg = getChallengeConfig(config);
  if (ch.id === "ec01") return cfg.ec01AllowShortRoute ? ch.goal : ch.goalPure;
  if (ch.id === "ec04") return `Reach ML8 with at most ${cfg.ec04MaxTransistors} Transistors purchased across the entire challenge.`;
  if (ch.id === "ec05") return `Reach ML9 with fewer than ${cfg.ec05MaxARecProduced} Algorithm Recalculations produced since SO1.`;
  if (ch.id === "ec06") return `Reach ML9 with at most ${cfg.ec06MaxStudyLevelPurchases} Study Level purchases across all Studies and resets.`;
  if (ch.id === "ec07") return `Reach Backpropagator Level ${cfg.ec07TargetBackpropLevel} before reaching ML${cfg.ec07FailComputerLevel}.`;
  if (ch.id === "ec08") return `Reach ML${cfg.ec08TargetComputerLevel} without purchasing a Microprocessor.`;
  if (ch.id === "ec09") {
    const mins = Math.round((cfg.ec09LimitSeconds / 60) * 100) / 100;
    return `Reach SO${cfg.ec09TargetSo} in under ${mins} minutes.`;
  }
  return ch.goal;
}

export function createDefaultChallengeStats() {
  const map = {};
  for (const ch of ENERGY_CHALLENGES) {
    map[ch.id] = {
      attempts: 0,
      wins: 0,
      fails: 0,
      abandons: 0,
      bestTime: null,
      lastResult: null, // 'completed' | 'failed' | 'abandoned' | null
      lastCause: null,
      lastAtGameTime: null,
    };
  }
  return map;
}

export function createInitialChallengesState() {
  return {
    version: CHALLENGE_VERSION,
    discovered: false,
    active: null, // Active attempt object or null
    completed: {}, // { ec01: { completedAtGameTime, completionTime, completedAt } }
    stats: createDefaultChallengeStats(),
    pendingModals: [], // Queue of { type: 'completed'|'failed', challengeId, name, rewardText, cause, observed, target, time }
    autoStudyLevelsEnabled: false,
  };
}

export function normalizeChallengesState(raw = null, scienceUnlocked = false) {
  const base = createInitialChallengesState();
  if (!raw || typeof raw !== "object") {
    base.discovered = Boolean(scienceUnlocked);
    return base;
  }

  const completed = {};
  if (raw.completed && typeof raw.completed === "object") {
    for (const [id, entry] of Object.entries(raw.completed)) {
      if (!CHALLENGE_MAP.has(id) || !entry) continue;
      completed[id] = {
        completedAtGameTime: Number(entry.completedAtGameTime ?? 0),
        completionTime: entry.completionTime != null ? Number(entry.completionTime) : null,
        completedAt: Number(entry.completedAt ?? Date.now()),
      };
    }
  }

  const stats = createDefaultChallengeStats();
  if (raw.stats && typeof raw.stats === "object") {
    for (const ch of ENERGY_CHALLENGES) {
      const s = raw.stats[ch.id];
      if (!s || typeof s !== "object") continue;
      stats[ch.id] = {
        attempts: Math.max(0, Math.floor(Number(s.attempts ?? 0) || 0)),
        wins: Math.max(0, Math.floor(Number(s.wins ?? 0) || 0)),
        fails: Math.max(0, Math.floor(Number(s.fails ?? 0) || 0)),
        abandons: Math.max(0, Math.floor(Number(s.abandons ?? 0) || 0)),
        bestTime: s.bestTime != null && Number.isFinite(Number(s.bestTime)) ? Number(s.bestTime) : null,
        lastResult: ["completed", "failed", "abandoned"].includes(s.lastResult) ? s.lastResult : null,
        lastCause: typeof s.lastCause === "string" ? s.lastCause : null,
        lastAtGameTime: s.lastAtGameTime != null ? Number(s.lastAtGameTime) : null,
      };
    }
  }

  let active = null;
  if (raw.active && typeof raw.active === "object" && CHALLENGE_MAP.has(raw.active.id)) {
    const a = raw.active;
    active = {
      id: a.id,
      version: Number(a.version ?? CHALLENGE_VERSION),
      startedAt: Number(a.startedAt ?? Date.now()),
      startedAtGameTime: Number(a.startedAtGameTime ?? 0),
      elapsedSeconds: Math.max(0, Number(a.elapsedSeconds ?? 0)),
      transistorsPurchasedTotal: Math.max(0, Math.floor(Number(a.transistorsPurchasedTotal ?? 0) || 0)),
      firstTwoInstallDestinations: Array.isArray(a.firstTwoInstallDestinations)
        ? a.firstTwoInstallDestinations.filter((d) => ["AImp", "AUpg", "ARec", "ARed"].includes(d)).slice(0, 2)
        : [],
      aRecProducedSinceSo1: Math.max(0, Math.floor(Number(a.aRecProducedSinceSo1 ?? 0) || 0)),
      so1Reached: Boolean(a.so1Reached),
      studyLevelPurchasesTotal: Math.max(0, Math.floor(Number(a.studyLevelPurchasesTotal ?? 0) || 0)),
      terminalHandled: Boolean(a.terminalHandled),
    };
  }

  const pendingModals = Array.isArray(raw.pendingModals)
    ? raw.pendingModals.filter((m) => m && typeof m === "object" && CHALLENGE_MAP.has(m.challengeId)).slice(0, 10)
    : [];

  return {
    version: CHALLENGE_VERSION,
    discovered: Boolean(raw.discovered || scienceUnlocked || Object.keys(completed).length > 0 || active),
    active,
    completed,
    stats,
    pendingModals,
    autoStudyLevelsEnabled: Boolean(raw.autoStudyLevelsEnabled),
  };
}

export function isChallengeCompleted(state, challengeId) {
  return Boolean(state?.challenges?.completed?.[challengeId]);
}

export function getChallengeUnlockRequirementSp(challengeOrId, config = {}) {
  const ch = typeof challengeOrId === "string" ? CHALLENGE_MAP.get(challengeOrId) : challengeOrId;
  if (!ch) return Infinity;
  const cfg = getChallengeConfig(config);
  return cfg.tierUnlockSp[ch.tier] ?? 1;
}

export function isChallengeUnlocked(state, challengeOrId, config = {}) {
  if (!state?.science?.unlocked && !state?.challenges?.discovered) return false;
  const reqSp = getChallengeUnlockRequirementSp(challengeOrId, config);
  const totalSp = Math.max(0, Math.floor(Number(state?.science?.totalSp ?? 0) || 0));
  return totalSp >= reqSp;
}

export function getChallengeStatus(state, challengeOrId, config = {}) {
  const ch = typeof challengeOrId === "string" ? CHALLENGE_MAP.get(challengeOrId) : challengeOrId;
  if (!ch) return "locked";
  if (state?.challenges?.active?.id === ch.id) return "active";
  if (isChallengeCompleted(state, ch.id)) return "completed";
  if (isChallengeUnlocked(state, ch, config)) return "available";
  return "locked";
}

export function getActiveChallenge(state) {
  const active = state?.challenges?.active;
  if (!active || active.terminalHandled) return null;
  const def = CHALLENGE_MAP.get(active.id);
  if (!def) return null;
  return { ...def, attempt: active };
}

export function createChallengeAttempt(challengeId, gameTime = 0, now = Date.now()) {
  return {
    id: challengeId,
    version: CHALLENGE_VERSION,
    startedAt: now,
    startedAtGameTime: Number(gameTime ?? 0),
    elapsedSeconds: 0,
    transistorsPurchasedTotal: 0,
    firstTwoInstallDestinations: [],
    aRecProducedSinceSo1: 0,
    so1Reached: false,
    studyLevelPurchasesTotal: 0,
    terminalHandled: false,
  };
}

/**
 * Shared command/UI/automation restriction gate.
 * action types:
 *  - 'buyDevice' { elementId }
 *  - 'buyTransistor' { target, count }
 *  - 'reassignTransistor' { fromTarget, toTarget }
 *  - 'rebalanceTransistors'
 *  - 'applyPreset' { weights, targetAllocations? }
 *  - 'claimStudyImprove' { target }
 *  - 'synthesize'
 *
 * Returns { allowed, reason, maxAllowed? }
 */
export function checkChallengeActionAllowed(state, action, payload = {}, config = {}) {
  const active = getActiveChallenge(state);
  if (!active) return { allowed: true, reason: "", maxAllowed: Infinity };
  const cfg = getChallengeConfig(config);
  const disabledMsg = `Disabled by ${active.name}`;

  if (action === "synthesize") {
    return {
      allowed: false,
      reason: `Particle Synthesis is disabled during ${active.name}. Abandon the challenge first.`,
    };
  }

  switch (active.id) {
    case "ec01":
      if (action === "reassignTransistor" || action === "rebalanceTransistors" || action === "applyPreset") {
        return { allowed: false, reason: disabledMsg };
      }
      break;
    case "ec02":
      if (action === "buyDevice" && payload.elementId === "capacitor") {
        return { allowed: false, reason: disabledMsg };
      }
      break;
    case "ec03":
      if (action === "buyTransistor" && payload.target === "AImp") {
        return { allowed: false, reason: disabledMsg };
      }
      if (action === "reassignTransistor" && payload.toTarget === "AImp") {
        return { allowed: false, reason: disabledMsg };
      }
      if (action === "applyPreset" && payload.targetAllocations && (payload.targetAllocations.AImp ?? 0) > 0) {
        return { allowed: false, reason: disabledMsg };
      }
      break;
    case "ec04":
      if (action === "buyTransistor" || (action === "buyDevice" && payload.elementId === "transistor")) {
        const bought = active.attempt.transistorsPurchasedTotal ?? 0;
        const remaining = Math.max(0, cfg.ec04MaxTransistors - bought);
        if (remaining <= 0) {
          return { allowed: false, reason: `${disabledMsg} (${cfg.ec04MaxTransistors}/${cfg.ec04MaxTransistors} used)`, maxAllowed: 0 };
        }
        return { allowed: true, reason: "", maxAllowed: remaining };
      }
      break;
    case "ec06":
      if (action === "claimStudyImprove") {
        const used = active.attempt.studyLevelPurchasesTotal ?? 0;
        if (used >= cfg.ec06MaxStudyLevelPurchases) {
          return {
            allowed: false,
            reason: `${disabledMsg} (${used}/${cfg.ec06MaxStudyLevelPurchases} Study Levels used)`,
            maxAllowed: 0,
          };
        }
        return { allowed: true, reason: "", maxAllowed: cfg.ec06MaxStudyLevelPurchases - used };
      }
      break;
    case "ec08":
      if (action === "buyDevice" && payload.elementId === "microprocessor") {
        return { allowed: false, reason: disabledMsg };
      }
      break;
    default:
      break;
  }

  return { allowed: true, reason: "", maxAllowed: Infinity };
}

/**
 * Pure victory/failure evaluator.
 * Checks chronological priority carefully (e.g., victory vs fail inside same tick).
 * Returns null OR { outcome: 'completed'|'failed', cause, observed, target }.
 */
export function evaluateChallengeTerminal(state, config = {}) {
  const active = getActiveChallenge(state);
  if (!active) return null;
  const att = active.attempt;
  const cfg = getChallengeConfig(config);
  const ml = state.computerLevel ?? 1;
  const so = state.facilityOptimizations ?? 0;
  const bpLevel = Math.max(0, Math.floor(Number(state.devices?.backpropagator?.owned ?? state.devices?.backpropagator ?? 0) || 0));

  switch (active.id) {
    case "ec01": {
      if (cfg.ec01AllowShortRoute && att.firstTwoInstallDestinations.length >= 2) {
        if (att.firstTwoInstallDestinations[0] !== att.firstTwoInstallDestinations[1]) {
          return {
            outcome: "completed",
            cause: "Installed first two Transistors on different Studies.",
            observed: `${att.firstTwoInstallDestinations[0]} & ${att.firstTwoInstallDestinations[1]}`,
            target: "2 different Studies",
          };
        }
      }
      if (ml >= 4) {
        return {
          outcome: "completed",
          cause: "Reached ML4 without reassigning Transistors.",
          observed: `ML${ml}`,
          target: "ML4",
        };
      }
      return null;
    }
    case "ec02": {
      if (so >= 1) {
        return {
          outcome: "completed",
          cause: "Reached SO1 without buying Capacitors.",
          observed: `SO${so}`,
          target: "SO1",
        };
      }
      return null;
    }
    case "ec03": {
      if (ml >= 3) {
        return {
          outcome: "completed",
          cause: "Reached ML3 without assigning Transistors to AImp.",
          observed: `ML${ml}`,
          target: "ML3",
        };
      }
      return null;
    }
    case "ec04": {
      if (ml >= 8 && att.transistorsPurchasedTotal <= cfg.ec04MaxTransistors) {
        return {
          outcome: "completed",
          cause: `Reached ML8 with ${att.transistorsPurchasedTotal}/${cfg.ec04MaxTransistors} Transistors purchased.`,
          observed: `${att.transistorsPurchasedTotal} purchased`,
          target: `<= ${cfg.ec04MaxTransistors}`,
        };
      }
      return null;
    }
    case "ec05": {
      if (att.aRecProducedSinceSo1 >= cfg.ec05MaxARecProduced) {
        return {
          outcome: "failed",
          cause: `Produced ${cfg.ec05MaxARecProduced} or more Algorithm Recalculations since SO1.`,
          observed: `${att.aRecProducedSinceSo1} ARec produced`,
          target: `< ${cfg.ec05MaxARecProduced}`,
        };
      }
      if (ml >= 9) {
        return {
          outcome: "completed",
          cause: `Reached ML9 with ${att.aRecProducedSinceSo1} Algorithm Recalculations produced since SO1.`,
          observed: `${att.aRecProducedSinceSo1} ARec produced`,
          target: `< ${cfg.ec05MaxARecProduced}`,
        };
      }
      return null;
    }
    case "ec06": {
      if (ml >= 9 && att.studyLevelPurchasesTotal <= cfg.ec06MaxStudyLevelPurchases) {
        return {
          outcome: "completed",
          cause: `Reached ML9 with ${att.studyLevelPurchasesTotal}/${cfg.ec06MaxStudyLevelPurchases} Study Level purchases.`,
          observed: `${att.studyLevelPurchasesTotal} bought`,
          target: `<= ${cfg.ec06MaxStudyLevelPurchases}`,
        };
      }
      return null;
    }
    case "ec07": {
      if (bpLevel >= cfg.ec07TargetBackpropLevel) {
        return {
          outcome: "completed",
          cause: `Reached Backpropagator Level ${bpLevel} before ML${cfg.ec07FailComputerLevel}.`,
          observed: `Backpropagator Lv. ${bpLevel}`,
          target: `Lv. ${cfg.ec07TargetBackpropLevel}`,
        };
      }
      if (ml >= cfg.ec07FailComputerLevel) {
        return {
          outcome: "failed",
          cause: `Entered ML${ml} before reaching Backpropagator Level ${cfg.ec07TargetBackpropLevel}.`,
          observed: `ML${ml}, Backpropagator Lv. ${bpLevel}`,
          target: `Lv. ${cfg.ec07TargetBackpropLevel} before ML${cfg.ec07FailComputerLevel}`,
        };
      }
      return null;
    }
    case "ec08": {
      if (ml >= cfg.ec08TargetComputerLevel) {
        return {
          outcome: "completed",
          cause: `Reached ML${ml} without purchasing a Microprocessor.`,
          observed: `ML${ml}`,
          target: `ML${cfg.ec08TargetComputerLevel}`,
        };
      }
      return null;
    }
    case "ec09": {
      // Strictly < limitSeconds wins; >= limitSeconds fails.
      // Check SO3 before time if elapsed < limitSeconds; otherwise fail.
      if (so >= cfg.ec09TargetSo && att.elapsedSeconds < cfg.ec09LimitSeconds) {
        return {
          outcome: "completed",
          cause: `Reached SO${so} in under ${Math.round(cfg.ec09LimitSeconds / 60)} minutes.`,
          observed: `${att.elapsedSeconds.toFixed(2)} s`,
          target: `< ${cfg.ec09LimitSeconds} s`,
        };
      }
      if (att.elapsedSeconds >= cfg.ec09LimitSeconds) {
        return {
          outcome: "failed",
          cause: `Time limit of ${Math.round(cfg.ec09LimitSeconds / 60)} minutes expired before reaching SO${cfg.ec09TargetSo}.`,
          observed: `${att.elapsedSeconds.toFixed(2)} s (SO${so})`,
          target: `SO${cfg.ec09TargetSo} in < ${cfg.ec09LimitSeconds} s`,
        };
      }
      return null;
    }
    default:
      return null;
  }
}

export function getChallengeProgressInfo(state, challengeOrId, config = {}) {
  const ch = typeof challengeOrId === "string" ? CHALLENGE_MAP.get(challengeOrId) : challengeOrId;
  if (!ch) return { label: "", warning: null, remainingSeconds: null };
  const cfg = getChallengeConfig(config);
  const att = state?.challenges?.active?.id === ch.id ? state.challenges.active : null;
  const ml = state?.computerLevel ?? 1;
  const so = state?.facilityOptimizations ?? 0;
  const bpLevel = Math.max(0, Math.floor(Number(state?.devices?.backpropagator?.owned ?? state?.devices?.backpropagator ?? 0) || 0));

  switch (ch.id) {
    case "ec01": {
      const dests = att?.firstTwoInstallDestinations ?? [];
      if (cfg.ec01AllowShortRoute) {
        return {
          label: `ML${ml}/4 · First 2 installs: ${dests.length > 0 ? dests.join(", ") : "none"}`,
          warning: dests.length === 1 ? `Next Transistor on a different Study completes EC01.` : null,
          remainingSeconds: null,
        };
      }
      return { label: `ML${ml}/4 · No Transistor reassignment`, warning: null, remainingSeconds: null };
    }
    case "ec02":
      return { label: `SO${so}/1 · Capacitors disabled`, warning: null, remainingSeconds: null };
    case "ec03":
      return { label: `ML${ml}/3 · AImp Transistors disabled`, warning: null, remainingSeconds: null };
    case "ec04": {
      const used = att?.transistorsPurchasedTotal ?? 0;
      const rem = Math.max(0, cfg.ec04MaxTransistors - used);
      return {
        label: `ML${ml}/8 · Transistors: ${used}/${cfg.ec04MaxTransistors} (${rem} left)`,
        warning: rem <= 3 && so < 1 ? `Only ${rem} Transistors left before SO resets hardware.` : null,
        remainingSeconds: null,
      };
    }
    case "ec05": {
      const prod = att?.aRecProducedSinceSo1 ?? 0;
      const rem = Math.max(0, cfg.ec05MaxARecProduced - prod);
      const chipActive = (state?.devices?.chips?.allocations?.ARec ?? 0) > 0 && state?.devices?.chips?.enabled?.ARec !== false;
      let warning = null;
      if (prod >= cfg.ec05MaxARecProduced - 25) {
        warning = `Danger: ${prod}/${cfg.ec05MaxARecProduced} ARec produced (${rem} before failure).`;
      } else if (chipActive && so >= 1) {
        warning = "ARec AutoCalculator is active — watch produced count carefully.";
      }
      return {
        label: `ML${ml}/9 · ARec produced since SO1: ${prod}/${cfg.ec05MaxARecProduced}`,
        warning,
        remainingSeconds: null,
      };
    }
    case "ec06": {
      const used = att?.studyLevelPurchasesTotal ?? 0;
      const rem = Math.max(0, cfg.ec06MaxStudyLevelPurchases - used);
      return {
        label: `ML${ml}/9 · Study Levels: ${used}/${cfg.ec06MaxStudyLevelPurchases}`,
        warning: "Note: Machine Learning resets Study Levels without refunding purchases.",
        remainingSeconds: null,
      };
    }
    case "ec07":
      return {
        label: `Backpropagator Lv. ${bpLevel}/${cfg.ec07TargetBackpropLevel} · ML${ml}/${cfg.ec07FailComputerLevel}`,
        warning: ml >= cfg.ec07FailComputerLevel - 1
          ? `Warning: entering ML${cfg.ec07FailComputerLevel} before Lv. ${cfg.ec07TargetBackpropLevel} fails EC07!`
          : null,
        remainingSeconds: null,
      };
    case "ec08":
      return { label: `ML${ml}/${cfg.ec08TargetComputerLevel} · Microprocessor disabled`, warning: null, remainingSeconds: null };
    case "ec09": {
      const elapsed = att?.elapsedSeconds ?? 0;
      const rem = Math.max(0, cfg.ec09LimitSeconds - elapsed);
      return {
        label: `SO${so}/${cfg.ec09TargetSo}`,
        warning: rem > 0 && rem <= 300 ? `Under ${Math.ceil(rem / 60)} min remaining!` : null,
        remainingSeconds: rem,
      };
    }
    default:
      return { label: "", warning: null, remainingSeconds: null };
  }
}

export function formatChallengeClock(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const tenths = Math.floor((s * 10) % 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}
