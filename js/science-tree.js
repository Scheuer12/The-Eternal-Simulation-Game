/**
 * science-tree.js
 * Canonical declarative 46-node Science Tree definition and pure DAG helpers.
 * Position/layout metadata never determines unlock or dependency logic.
 */

export const SCIENCE_BRANCHES = Object.freeze([
  { id: "central", label: "Central", accent: "neutral", expectedNodes: 3, expectedSp: 11 },
  { id: "automation", label: "Life Quality", accent: "automation", expectedNodes: 14, expectedSp: 25 },
  { id: "studies", label: "Computation", accent: "studies", expectedNodes: 12, expectedSp: 25 },
  { id: "energy", label: "Power House", accent: "energy", expectedNodes: 12, expectedSp: 26 },
  { id: "quantum", label: "Quantum", accent: "quantum", expectedNodes: 5, expectedSp: 11 },
]);

export const SCIENCE_NODES = Object.freeze([
  // Central (3 nodes, 11 SP)
  {
    id: "played-time",
    name: "Accumulated Experience",
    branch: "central",
    cost: 1,
    requires: [],
    requiresMode: "AND",
    row: -1,
    col: 5.5,
    effectSummary: "Increases the speed of every Study based on total time played, including previous runs.",
    formulaText: "1 + 8 × ln(1 + totalPlayedHours)",
    target: "All Studies",
    revealCondition: "Available at first synthesis",
  },
  {
    id: "root",
    name: "Redundancy Elimination",
    branch: "central",
    cost: 1,
    requires: ["played-time"],
    requiresMode: "AND",
    row: 0,
    col: 5.5,
    effectSummary: "Microprocessor base rises from 1.12 to 1.21 (also applies to Overclocker).",
    formulaText: "MicroBase = 1.21 (was 1.12)",
    target: "Microprocessor / Overclocker",
    revealCondition: "Available at first synthesis",
  },
  {
    id: "gen",
    name: "Particle Generator",
    branch: "central",
    cost: 9,
    requires: ["q1", "q2"],
    requiresMode: "AND",
    requiresMilestone: "energy1e62",
    row: 5,
    col: 13,
    effectSummary: "Unlocks the Particles Era after reaching 100e60 J (1e62 J). Quantum Tunneling is optional.",
    formulaText: "Unlock Particles Era (requires 1e62 J milestone + q1 AND q2)",
    target: "Particles Era",
    revealCondition: "Reach 100e60 J (1e62 J) Stored Energy",
  },

  // Automation (14 nodes, 25 SP) — 3 tracks: Buying, Allocation, Clock
  {
    id: "a1",
    name: "Auto Buyer",
    branch: "automation",
    track: "buying",
    cost: 1,
    requires: ["root"],
    requiresMode: "AND",
    row: 1,
    col: 0.55,
    effectSummary: "Buys 1 unit per enabled Device type each cycle in priority order (includes RAM up to useful cap). Excludes Transistors, Backpropagator, Power Cells, and resets.",
    formulaText: "1 unit/enabled type per 5 s base cycle",
    target: "Automation Controller",
  },
  {
    id: "a2",
    name: "Bulk Orders",
    branch: "automation",
    track: "buying",
    cost: 1,
    requires: ["a1"],
    requiresMode: "AND",
    row: 2,
    col: -1.0,
    effectSummary: "Unlocks Buy 1, Buy 10, and Buy Max modes per Device, respecting balance, reserves, limits, and Challenge rules.",
    formulaText: "Per-device mode: 1 | 10 | Max",
    target: "Auto Buyer",
  },
  {
    id: "a3",
    name: "Auto-Allocation",
    branch: "automation",
    track: "allocation",
    cost: 1,
    requires: ["a1"],
    requiresMode: "AND",
    row: 2,
    col: 0.55,
    effectSummary: "Buys and allocates Transistors using the active preset (or a single Study before EC01). Separate buy/alloc toggles, cap, and bulk mode.",
    formulaText: "Separate Transistor buy & allocate per cycle",
    target: "Transistor Board",
  },
  {
    id: "a4",
    name: "Clock Divider",
    branch: "automation",
    track: "clock",
    cost: 1,
    requires: ["a1"],
    requiresMode: "AND",
    requiresPeakEnergy: 1e14,
    row: 2,
    col: 2.1,
    effectSummary: "Reduces the shared automation cycle interval from 5 s to 2 s.",
    formulaText: "Cycle interval: 5 s -> 2 s (peak 1e14 J)",
    target: "Automation Clock",
  },
  {
    id: "a5",
    name: "Smart Procurement",
    branch: "automation",
    track: "buying",
    cost: 2,
    requires: ["a2"],
    requiresMode: "AND",
    row: 3,
    col: -1.0,
    effectSummary: "Adds start/stop conditions per Device and Energy Reserve protection for your priority purchase.",
    formulaText: "Per-device rules & priority reserve",
    target: "Auto Buyer",
  },
  {
    id: "a6",
    name: "Auto-Relocation",
    branch: "automation",
    track: "allocation",
    cost: 2,
    requires: ["a3"],
    requiresMode: "AND",
    requiresChallenge: "ec01",
    row: 3,
    col: 0.05,
    effectSummary: "Automatically switches between your 5 Device Presets using trigger rules (fires once per selected scope).",
    formulaText: "Trigger -> Device Preset swap (requires EC01)",
    target: "Device Presets",
  },
  {
    id: "a7",
    name: "Servo Motors",
    branch: "automation",
    track: "clock",
    cost: 2,
    requires: ["a4"],
    requiresMode: "AND",
    requiresPeakEnergy: 1e23,
    row: 3,
    col: 2.1,
    effectSummary: "Reduces the shared automation cycle interval from 2 s to 500 ms.",
    formulaText: "Cycle interval: 2 s -> 500 ms (peak 1e23 J)",
    target: "Automation Clock",
  },
  {
    id: "a8",
    name: "Auto Backpropagation",
    branch: "automation",
    track: "buying",
    cost: 2,
    requires: ["a5"],
    requiresMode: "AND",
    requiresChallenge: "ec07",
    row: 4,
    col: -1.0,
    effectSummary: "Buys up to 1 Backpropagator level per cycle in ARed with cap and Immediate, Safe (default), or Reserved mode.",
    formulaText: "Safe simulates post-buy mult >= current (requires EC07)",
    target: "Backpropagator",
  },
  {
    id: "a9",
    name: "Auto-Targeting",
    branch: "automation",
    track: "allocation",
    cost: 1,
    requires: ["a3"],
    requiresMode: "AND",
    row: 3,
    col: 1.08,
    effectSummary: "Switches the preferred Overclock Study (and the s12 secondary option) by rule, independently of Transistor allocation.",
    formulaText: "Explicit target overrides preset target",
    target: "Overclocker",
  },
  {
    id: "a10",
    name: "Photonics",
    branch: "automation",
    track: "clock",
    cost: 2,
    requires: ["a7"],
    requiresMode: "AND",
    requiresPeakEnergy: 1e38,
    row: 4,
    col: 2.1,
    effectSummary: "Reduces the shared automation cycle interval from 500 ms to 100 ms.",
    formulaText: "Cycle interval: 500 ms -> 100 ms (peak 1e38 J)",
    target: "Automation Clock",
  },
  {
    id: "a11",
    name: "Automation Presets",
    branch: "automation",
    track: "allocation",
    cost: 2,
    requires: ["a6", "a9"],
    requiresMode: "AND",
    row: 4,
    col: 0.55,
    effectSummary: "Saves 5 complete Automation Profiles (rules, buy order, limits, reserves, active preset, targets, toggles, BP, ML, SO).",
    formulaText: "5 switchable full automation profiles",
    target: "Automation Controller",
  },
  {
    id: "a12",
    name: "Machine Learning Autobuyer",
    branch: "automation",
    track: "buying",
    cost: 2,
    requires: ["a5", "a11"],
    requiresMode: "OR",
    requiresChallenge: "ec08",
    row: 5,
    col: -0.25,
    effectSummary: "Runs Machine Learning automatically with max ML per SO stage and minimum interval between resets.",
    formulaText: "Auto ML (requires (a5 OR a11) AND EC08)",
    target: "Machine Learning",
  },
  {
    id: "a13",
    name: "Setup Optimization Autobuyer",
    branch: "automation",
    track: "buying",
    cost: 3,
    requires: ["a12"],
    requiresMode: "AND",
    requiresChallenge: "ec09",
    row: 6,
    col: -0.25,
    effectSummary: "Runs Setup Optimization automatically with max SO, min ML, minimum interval, and energy stop threshold.",
    formulaText: "Auto SO (requires a12 AND EC09)",
    target: "Setup Optimization",
  },
  {
    id: "a14",
    name: "Singularity",
    branch: "automation",
    track: "clock",
    cost: 3,
    requires: ["a10", "a13"],
    requiresMode: "AND",
    requiresPeakEnergy: 1e53,
    row: 7,
    col: 0.9,
    effectSummary: "Reduces the shared automation cycle interval from 100 ms to 10 ms (up to 100 cycles/s).",
    formulaText: "Cycle interval: 100 ms -> 10 ms (peak 1e53 J)",
    target: "Automation Clock",
  },

  // Studies (12 nodes, 25 SP)
  {
    id: "s1",
    name: "Efficient Computing",
    branch: "studies",
    cost: 1,
    requires: ["root"],
    requiresMode: "AND",
    row: 1,
    col: 5,
    effectSummary: "Reduces base Study duration from 0.5 s to 0.4 s.",
    formulaText: "BaseDuration = 0.4 s (was 0.5 s)",
    target: "All Studies",
  },
  {
    id: "s2",
    name: "Microarchitecture",
    branch: "studies",
    cost: 1,
    requires: ["s1"],
    requiresMode: "AND",
    row: 2,
    col: 4,
    effectSummary: "Increases individual Transistor speed bonus by +20%.",
    formulaText: "TransistorRate × 1.20",
    target: "Transistors",
  },
  {
    id: "s3",
    name: "Data Compression",
    branch: "studies",
    cost: 1,
    requires: ["s1"],
    requiresMode: "AND",
    row: 2,
    col: 6,
    effectSummary: "Multiplies Available Data contributed by Algorithms by 1.5x.",
    formulaText: "DataFromAlgorithms × 1.5",
    target: "Algorithm Data (XP)",
  },
  {
    id: "s4",
    name: "Multithread",
    branch: "studies",
    cost: 2,
    requires: ["s2"],
    requiresMode: "AND",
    row: 3,
    col: 3.5,
    effectSummary: "Transfers 15% of Microprocessor's bonus (M − 1) to the next Study tier (no recursion).",
    formulaText: "NextTierMult = 1 + 0.15 × (DirectMicroMult − 1)",
    target: "Microprocessor",
  },
  {
    id: "s5",
    name: "Deep Learning",
    branch: "studies",
    cost: 2,
    requires: ["s3"],
    requiresMode: "AND",
    row: 3,
    col: 5.5,
    effectSummary: "Reduces Machine Learning Data (XP) requirement by 25%.",
    formulaText: "RequiredData × 0.75",
    target: "Machine Learning",
  },
  {
    id: "s6",
    name: "Overdrive",
    branch: "studies",
    cost: 2,
    requires: ["s2"],
    requiresMode: "AND",
    row: 3,
    col: 4.5,
    effectSummary: "Doubles Overclocker duration and multiplies its additional bonus by 1.5x.",
    formulaText: "D × 2, OC_Bonus = 1 + (T0 / div) × 1.5",
    target: "Overclocker",
  },
  {
    id: "s7",
    name: "Data Mining",
    branch: "studies",
    cost: 1,
    requires: ["s3"],
    requiresMode: "AND",
    row: 3,
    col: 6.5,
    effectSummary: "Raises the RAM AImp Data bonus cap from +300% (×4) to +500% (×6).",
    formulaText: "RAM bonus cap: 3.0 -> 5.0 (+500%, ×6 total)",
    target: "RAM",
  },
  {
    id: "s8",
    name: "Neural Processor",
    branch: "studies",
    cost: 3,
    requires: ["s4", "s6"],
    requiresMode: "OR",
    row: 4,
    col: 4,
    effectSummary: "Every 10 allocated Transistors on the target add +0.012 to Microprocessor's base (playtest; control +0.005).",
    formulaText: "EffectiveBase += floor(T_target / 10) × s8Coeff",
    target: "Microprocessor / Overclocker",
  },
  {
    id: "s9",
    name: "Reinforcement",
    branch: "studies",
    cost: 3,
    requires: ["s5", "s7"],
    requiresMode: "OR",
    row: 4,
    col: 6,
    effectSummary: "Multiplies the ML pressure exponent max(early, late) by 0.8 (applied once).",
    formulaText: "99^(max(early, late) × 0.8)",
    target: "Machine Learning",
  },
  {
    id: "s10",
    name: "Algorithm Fusion",
    branch: "studies",
    cost: 2,
    requires: ["s8", "s9"],
    requiresMode: "OR",
    row: 5,
    col: 5,
    effectSummary: "Reduces Study conversion cost from 12 to 10 units without reducing output strength.",
    formulaText: "ConversionCost -= 2 (output strength stays at base 12)",
    target: "Study Conversions",
  },
  {
    id: "s11",
    name: "Recursive AI",
    branch: "studies",
    cost: 3,
    requires: ["s10"],
    requiresMode: "AND",
    row: 6,
    col: 5,
    effectSummary: "Each Computer Level above 1 multiplies Study speed by 1.15x.",
    formulaText: "StudySpeed × 1.15^(L − 1)",
    target: "All Studies",
  },
  {
    id: "s12",
    name: "Artificial Intelligence",
    branch: "studies",
    cost: 4,
    requires: ["s11"],
    requiresMode: "AND",
    row: 7,
    col: 5,
    effectSummary: "Keeps a second distinct Overclock Study available as a preset and automation target.",
    formulaText: "2 configurable Overclock targets",
    target: "Overclocker",
  },

  // Energy (12 nodes, 26 SP)
  {
    id: "e1",
    name: "Energy Conservation",
    branch: "energy",
    cost: 1,
    requires: ["root"],
    requiresMode: "AND",
    row: 1,
    col: 9.5,
    effectSummary: "Doubles gross Energy production.",
    formulaText: "GrossProduction × 2",
    target: "CRC Production",
  },
  {
    id: "e2",
    name: "Flyback",
    branch: "energy",
    cost: 2,
    requires: ["e1"],
    requiresMode: "AND",
    row: 2,
    col: 8.5,
    effectSummary: "Capacitors scale exponentially instead of additively, with much faster price growth.",
    formulaText: "M = 1 + D(S) × (b^n − 1), b = 1.25",
    target: "Capacitors",
  },
  {
    id: "e3",
    name: "CRC Resonance",
    branch: "energy",
    cost: 1,
    requires: ["e1"],
    requiresMode: "AND",
    row: 2,
    col: 10.5,
    effectSummary: "Doubles the base multiplier of the CRC Gadget.",
    formulaText: "CRCGadgetBaseMult × 2",
    target: "CRC Gadget",
  },
  {
    id: "e4",
    name: "Dielectric",
    branch: "energy",
    cost: 1,
    requires: ["e2"],
    requiresMode: "AND",
    row: 3,
    col: 8,
    effectSummary: "Reduces Capacitor base price by 30%.",
    formulaText: "CapacitorCost × 0.70",
    target: "Capacitors",
  },
  {
    id: "e5",
    name: "Amplification",
    branch: "energy",
    cost: 2,
    requires: ["e3"],
    requiresMode: "AND",
    row: 3,
    col: 10,
    effectSummary: "Applies the Processor multiplier once to CRC Energy production.",
    formulaText: "GrossProduction × ProcessorMultiplier",
    target: "CRC Production",
  },
  {
    id: "e6",
    name: "Induction",
    branch: "energy",
    cost: 2,
    requires: ["e2"],
    requiresMode: "AND",
    row: 3,
    col: 9,
    effectSummary: "Each Processor multiplies the bonus portion (M − 1) of Capacitors by 1.05x.",
    formulaText: "M = 1 + (M − 1) × 1.05^Processors",
    target: "Capacitors",
  },
  {
    id: "e7",
    name: "Feedback",
    branch: "energy",
    cost: 2,
    requires: ["e3"],
    requiresMode: "AND",
    row: 3,
    col: 11,
    effectSummary: "Raises the Backpropagator resonance base from 3.39 to 3.75.",
    formulaText: "BackpropBase = 3.75 (was 3.39)",
    target: "Backpropagator",
  },
  {
    id: "e8",
    name: "Supercapacitors",
    branch: "energy",
    cost: 3,
    requires: ["e4", "e6"],
    requiresMode: "OR",
    row: 4,
    col: 8.5,
    effectSummary: "Raises the Flyback exponential base from 1.25 to 1.32.",
    formulaText: "FlybackBase = 1.32 (was 1.25)",
    target: "Capacitors (Flyback)",
  },
  {
    id: "e9",
    name: "Positive Feedback",
    branch: "energy",
    cost: 3,
    requires: ["e5", "e7"],
    requiresMode: "OR",
    row: 4,
    col: 10.5,
    effectSummary: "Moves Backpropagator softcap start from 63 to 120 ARed (scale 100 -> 150).",
    formulaText: "softcapStart = 120, softcapScale = 150 [tunable]",
    target: "Backpropagator",
  },
  {
    id: "e10",
    name: "Energy Recursion",
    branch: "energy",
    cost: 2,
    requires: ["e8", "e9"],
    requiresMode: "OR",
    row: 5,
    col: 9.5,
    effectSummary: "Each historical Science Point multiplies production by 1.12x.",
    formulaText: "GrossProduction × 1.12^S_total",
    target: "CRC Production",
  },
  {
    id: "e11",
    name: "Vacuum Energy",
    branch: "energy",
    cost: 3,
    requires: ["e10"],
    requiresMode: "AND",
    row: 6,
    col: 9.5,
    effectSummary: "Each Setup Optimization in the current run multiplies production by 10x.",
    formulaText: "GrossProduction × 10^SO_run",
    target: "CRC Production",
  },
  {
    id: "e12",
    name: "Zero Point Energy",
    branch: "energy",
    cost: 4,
    requires: ["e11"],
    requiresMode: "AND",
    row: 7,
    col: 9.5,
    effectSummary: "Raises gross production above 1 J/s to the power of 1.15 (applied once).",
    formulaText: "if P > 1 J/s: P_final = (P / 1)^1.15 J/s",
    target: "CRC Production (Final)",
  },

  // Quantum (5 nodes, 11 SP) — minQuarks is a balance requirement, NOT a cost!
  {
    id: "q1",
    name: "Quantum Calculation",
    branch: "quantum",
    cost: 1,
    minQuarks: 1e5,
    requires: ["root"],
    requiresMode: "AND",
    revealSp: 5,
    row: 1,
    col: 12.5,
    effectSummary: "+3% Study speed per order of magnitude of current Quarks (continuous). Requires 100e3 Q.",
    formulaText: "Speed × (1 + 0.03 × log10(max(1, Q)))",
    target: "All Studies",
    revealCondition: "Reach 5 historical Science Points",
  },
  {
    id: "q2",
    name: "Quantum Superposition",
    branch: "quantum",
    cost: 1,
    minQuarks: 1e5,
    requires: ["root"],
    requiresMode: "AND",
    revealSp: 5,
    row: 1,
    col: 13.5,
    effectSummary: "+5% Energy production per order of magnitude of current Quarks (continuous). Requires 100e3 Q.",
    formulaText: "Prod × (1 + 0.05 × log10(max(1, Q)))",
    target: "CRC Production",
    revealCondition: "Reach 5 historical Science Points",
  },
  {
    id: "q3",
    name: "Quantum Annealing",
    branch: "quantum",
    cost: 2,
    minQuarks: 1e14,
    requires: ["q1"],
    requiresMode: "AND",
    revealSp: 5,
    row: 2,
    col: 12.5,
    effectSummary: "Every 8 orders of magnitude of current Quarks reduces conversion cost by 1 (max 2, floor 8). Requires 100e12 Q.",
    formulaText: "Discount = min(2, floor(log10(max(1, Q)) / 8))",
    target: "Study Conversions",
    revealCondition: "Reach 5 historical Science Points",
  },
  {
    id: "q4",
    name: "Entanglement",
    branch: "quantum",
    cost: 3,
    minQuarks: 1e11,
    requires: ["q2"],
    requiresMode: "AND",
    revealSp: 5,
    row: 2,
    col: 13.5,
    effectSummary: "Multiplies Study speed by Backpropagator multiplier raised to 0.15. Requires 100e9 Q.",
    formulaText: "Speed × BackpropagatorMult^0.15",
    target: "All Studies",
    revealCondition: "Reach 5 historical Science Points",
  },
  {
    id: "q5",
    name: "Quantum Tunneling",
    branch: "quantum",
    cost: 4,
    minQuarks: 1e23,
    requires: ["q3", "q4"],
    requiresMode: "AND",
    revealSp: 5,
    row: 3,
    col: 13,
    effectSummary: "Reduces Device prices by 0.5% compounded per order of magnitude of current Quarks. Requires 100e21 Q.",
    formulaText: "DeviceCost × 0.995^log10(max(1, Q))",
    target: "All Device Prices",
    revealCondition: "Reach 5 historical Science Points",
  },
]);

export const SCIENCE_NODE_MAP = new Map(SCIENCE_NODES.map((n) => [n.id, n]));

export const SCIENCE_DEPENDENTS_MAP = (() => {
  const map = new Map();
  for (const node of SCIENCE_NODES) map.set(node.id, []);
  for (const node of SCIENCE_NODES) {
    for (const reqId of node.requires) {
      if (map.has(reqId)) map.get(reqId).push(node.id);
    }
  }
  return map;
})();

export function hasSciencePerk(perksOrState, id) {
  if (!perksOrState) return false;
  if (perksOrState instanceof Set) return perksOrState.has(id);
  if (Array.isArray(perksOrState)) return perksOrState.includes(id);
  if (perksOrState.science?.activePerks) {
    const ap = perksOrState.science.activePerks;
    return Array.isArray(ap) ? ap.includes(id) : Boolean(ap[id]);
  }
  return Boolean(perksOrState[id]);
}

export function getActivePerkSet(stateOrPerks) {
  if (!stateOrPerks) return new Set();
  if (stateOrPerks instanceof Set) return stateOrPerks;
  if (Array.isArray(stateOrPerks)) return new Set(stateOrPerks);
  const ap = stateOrPerks.science?.activePerks;
  if (Array.isArray(ap)) return new Set(ap.filter((id) => SCIENCE_NODE_MAP.has(id)));
  if (ap && typeof ap === "object") {
    return new Set(Object.keys(ap).filter((k) => ap[k] && SCIENCE_NODE_MAP.has(k)));
  }
  return new Set();
}

export function isNodeRevealed(nodeOrId, { totalSp = 0, milestone1e62 = false, config = {} } = {}) {
  const node = typeof nodeOrId === "string" ? SCIENCE_NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return false;
  const quantumRevealSp = config.science?.quantumRevealSp ?? 5;
  if (node.branch === "quantum" && totalSp < quantumRevealSp) return false;
  if (node.requiresMilestone === "energy1e62" && !milestone1e62) return false;
  return true;
}

export function areNodePrerequisitesMet(nodeOrId, activeSet) {
  const node = typeof nodeOrId === "string" ? SCIENCE_NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return false;
  if (node.requires.length === 0) return true;
  if (node.requiresMode === "OR") {
    return node.requires.some((reqId) => activeSet.has(reqId));
  }
  return node.requires.every((reqId) => activeSet.has(reqId));
}

export function computeBuildCost(perkIds) {
  const set = perkIds instanceof Set ? perkIds : new Set(perkIds || []);
  let total = 0;
  for (const id of set) {
    const node = SCIENCE_NODE_MAP.get(id);
    if (node) total += node.cost;
  }
  return total;
}

export function computeBranchCosts(perkIds) {
  const set = perkIds instanceof Set ? perkIds : new Set(perkIds || []);
  const result = { central: 0, automation: 0, studies: 0, energy: 0, quantum: 0 };
  for (const id of set) {
    const node = SCIENCE_NODE_MAP.get(id);
    if (node) result[node.branch] = (result[node.branch] ?? 0) + node.cost;
  }
  return result;
}

export function getNodeMinQuarks(nodeOrId, config = {}) {
  const node = typeof nodeOrId === "string" ? SCIENCE_NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return 0;
  const cfgMin = config.science?.quantumMinQuarks?.[node.id];
  if (cfgMin !== undefined && Number.isFinite(Number(cfgMin))) {
    return Math.max(0, Number(cfgMin));
  }
  return Math.max(0, Number(node.minQuarks ?? 0));
}

export function getNodePeakEnergyReq(nodeOrId, config = {}) {
  const node = typeof nodeOrId === "string" ? SCIENCE_NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return 0;
  const cfgGate = config.science?.automation?.peakEnergyGates?.[node.id];
  if (cfgGate !== undefined && Number.isFinite(Number(cfgGate))) {
    return Math.max(0, Number(cfgGate));
  }
  return Math.max(0, Number(node.requiresPeakEnergy ?? 0));
}

export function getNodeChallengeReq(nodeOrId) {
  const node = typeof nodeOrId === "string" ? SCIENCE_NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return null;
  return node.requiresChallenge || null;
}

function isPeakEnergyMet(peakEnergy, reqEnergy) {
  if (!reqEnergy || reqEnergy <= 0) return true;
  if (peakEnergy === null || peakEnergy === undefined) return false;
  if (typeof peakEnergy === "object" && typeof peakEnergy.gte === "function") {
    return peakEnergy.gte(reqEnergy);
  }
  const n = Number(peakEnergy);
  if (Number.isFinite(n)) return n >= reqEnergy;
  const parsed = Number(String(peakEnergy));
  return Number.isFinite(parsed) ? parsed >= reqEnergy : false;
}

function isChallengeReqMet(completedChallenges, reqChallenge) {
  if (!reqChallenge) return true;
  if (!completedChallenges) return false;
  if (completedChallenges instanceof Set) return completedChallenges.has(reqChallenge);
  if (Array.isArray(completedChallenges)) return completedChallenges.includes(reqChallenge);
  if (typeof completedChallenges === "object") return Boolean(completedChallenges[reqChallenge]);
  return false;
}

function formatCompactSci(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return String(val);
  if (n >= 1e3) {
    const exp = Math.floor(Math.log10(n) / 3) * 3;
    const mant = n / Math.pow(10, exp);
    const mantStr = Number.isInteger(mant) ? String(mant) : mant.toFixed(2).replace(/\.?0+$/, "");
    return `${mantStr}e${exp}`;
  }
  return String(n);
}

export function getNodeDisplayInfo(nodeOrId, config = {}) {
  const node = typeof nodeOrId === "string" ? SCIENCE_NODE_MAP.get(nodeOrId) : nodeOrId;
  if (!node) return { effectSummary: "", formulaText: "" };
  if (node.id === "s8") {
    const coeff = config.science?.perks?.s8NeuralBasePer10Transistors ?? 0.012;
    return {
      effectSummary: `Every 10 allocated Transistors on the target add +${coeff} to Microprocessor's base (applies to target allocation only).`,
      formulaText: `EffectiveBase += floor(T_target / 10) × ${coeff}`,
    };
  }
  if (node.id === "s7") {
    const cap = config.science?.perks?.s7RamBonusCap ?? config.devices?.ram?.s7BonusCap ?? 5.0;
    const pct = Math.round(cap * 100);
    const totalMult = Math.round((1 + cap) * 10) / 10;
    return {
      effectSummary: `Raises the RAM AImp Data bonus cap from +300% (×4) to +${pct}% (×${totalMult}).`,
      formulaText: `RAM bonus cap: 3.0 -> ${cap} (+${pct}%, ×${totalMult} total)`,
    };
  }
  return { effectSummary: node.effectSummary, formulaText: node.formulaText };
}

function isQuarksRequirementMet(currentQuarks, minQuarks) {
  if (!minQuarks || minQuarks <= 0) return true;
  if (currentQuarks === null || currentQuarks === undefined) return true; // Back-compat when caller omits Q
  if (typeof currentQuarks === "object" && typeof currentQuarks.gte === "function") {
    return currentQuarks.gte(minQuarks);
  }
  const qNum = Number(currentQuarks);
  if (Number.isFinite(qNum)) return qNum >= minQuarks;
  const parsed = Number(String(currentQuarks));
  return Number.isFinite(parsed) ? parsed >= minQuarks : false;
}

export function canAddNode(
  nodeId,
  draftSet,
  totalBudgetSp,
  {
    milestone1e62 = false,
    config = {},
    currentQuarks = null,
    retainedPerks = null,
    peakEnergy = null,
    completedChallenges = null,
  } = {},
) {
  const node = SCIENCE_NODE_MAP.get(nodeId);
  if (!node) return { ok: false, reason: "Unknown technology", blockType: "unknown" };
  if (draftSet.has(nodeId)) return { ok: false, reason: "Already selected", blockType: "owned" };
  if (!isNodeRevealed(node, { totalSp: totalBudgetSp, milestone1e62, config })) {
    return {
      ok: false,
      reason: node.revealCondition || "Locked",
      blockType: node.requiresMilestone === "energy1e62" ? "milestone" : "hidden",
    };
  }
  if (!areNodePrerequisitesMet(node, draftSet)) {
    const reqNames = node.requires.map((r) => SCIENCE_NODE_MAP.get(r)?.name ?? r);
    const sep = node.requiresMode === "OR" ? " OR " : " AND ";
    return { ok: false, reason: `Requires ${reqNames.join(sep)}`, blockType: "prereq" };
  }

  const isRetained = retainedPerks
    ? (retainedPerks instanceof Set ? retainedPerks.has(nodeId) : Boolean(retainedPerks.includes?.(nodeId)))
    : false;

  const reqChallenge = getNodeChallengeReq(node);
  if (reqChallenge && completedChallenges !== null && !isChallengeReqMet(completedChallenges, reqChallenge)) {
    return {
      ok: false,
      reason: `Requires completing ${reqChallenge.toUpperCase()}`,
      blockType: "challenge",
      requiredChallenge: reqChallenge,
    };
  }

  const reqPeak = getNodePeakEnergyReq(node, config);
  if (reqPeak > 0 && peakEnergy !== null && !isRetained && !isPeakEnergyMet(peakEnergy, reqPeak)) {
    return {
      ok: false,
      reason: `Requires ${formatCompactSci(reqPeak)} J peak Energy since Synthesis`,
      blockType: "peak_energy",
      requiredPeakEnergy: reqPeak,
    };
  }

  const minQ = getNodeMinQuarks(node, config);
  const quarksMet = isRetained || isQuarksRequirementMet(currentQuarks, minQ);

  const used = computeBuildCost(draftSet);
  const free = totalBudgetSp - used;
  const spMet = free >= node.cost;

  if (!quarksMet && !spMet) {
    return {
      ok: false,
      reason: `Needs ${node.cost} SP (${free} free) & ${formatCompactSci(minQ)} Q`,
      blockType: "sp_and_quarks",
      missingSp: true,
      missingQuarks: true,
      minQuarks: minQ,
    };
  }
  if (!quarksMet) {
    return {
      ok: false,
      reason: `Requires ${formatCompactSci(minQ)} Q`,
      blockType: "quarks",
      missingSp: false,
      missingQuarks: true,
      minQuarks: minQ,
    };
  }
  if (!spMet) {
    return {
      ok: false,
      reason: `Needs ${node.cost} SP (${free} available)`,
      blockType: "sp",
      missingSp: true,
      missingQuarks: false,
      minQuarks: minQ,
    };
  }
  return { ok: true, reason: "", blockType: "", missingSp: false, missingQuarks: false, minQuarks: minQ };
}

/**
 * Computes transitive closure of nodes that become invalid if `nodeId` is removed.
 * Preserves nodes that still satisfy an OR prerequisite via another remaining node.
 */
export function computeCascadeRemoval(nodeId, draftSet) {
  if (!draftSet.has(nodeId)) return { removed: [], refund: 0, nextSet: new Set(draftSet) };
  const legacyRoot = draftSet.has("root") && !draftSet.has("played-time");
  const nextSet = new Set(draftSet);
  nextSet.delete(nodeId);
  const removed = [nodeId];

  let changed = true;
  while (changed) {
    changed = false;
    for (const candidateId of Array.from(nextSet)) {
      const node = SCIENCE_NODE_MAP.get(candidateId);
      if (node && !(legacyRoot && candidateId === "root") && !areNodePrerequisitesMet(node, nextSet)) {
        nextSet.delete(candidateId);
        removed.push(candidateId);
        changed = true;
      }
    }
  }

  return { removed, refund: computeBuildCost(removed), nextSet };
}

export function validateScienceBuild(
  perkIds,
  totalBudgetSp,
  {
    milestone1e62 = false,
    requireRoot = true,
    config = {},
    currentQuarks = null,
    retainedPerks = null,
    peakEnergy = null,
    completedChallenges = null,
  } = {},
) {
  const errors = [];
  const rawList = Array.isArray(perkIds) ? perkIds : Array.from(perkIds || []);
  const set = new Set();
  const retainedSet = retainedPerks
    ? (retainedPerks instanceof Set ? retainedPerks : new Set(retainedPerks))
    : new Set();

  for (const id of rawList) {
    if (!SCIENCE_NODE_MAP.has(id)) {
      errors.push(`Unknown perk id: ${id}`);
      continue;
    }
    set.add(id);
  }

  // A build bought under the previous tree may keep its paid root without buying the new perk.
  const retainedLegacyRoot = retainedSet.has("root") && !retainedSet.has("played-time");
  const legacyEntry = retainedLegacyRoot && set.has("root");
  if (requireRoot && !set.has("played-time") && !legacyEntry) {
    errors.push("Accumulated Experience is required.");
  }

  for (const id of set) {
    const node = SCIENCE_NODE_MAP.get(id);
    if (!isNodeRevealed(node, { totalSp: totalBudgetSp, milestone1e62, config })) {
      errors.push(`${node.name} is not yet unlocked.`);
    }
    if (!(id === "root" && legacyEntry) && !areNodePrerequisitesMet(node, set)) {
      errors.push(`Missing prerequisites for ${node.name}.`);
    }
    const reqChallenge = getNodeChallengeReq(node);
    if (reqChallenge && completedChallenges !== null && !isChallengeReqMet(completedChallenges, reqChallenge)) {
      errors.push(`${node.name} requires completing ${reqChallenge.toUpperCase()}.`);
    }
    const reqPeak = getNodePeakEnergyReq(node, config);
    if (reqPeak > 0 && peakEnergy !== null && !retainedSet.has(id) && !isPeakEnergyMet(peakEnergy, reqPeak)) {
      errors.push(`${node.name} requires reaching ${formatCompactSci(reqPeak)} J peak Energy since Synthesis.`);
    }
    const minQ = getNodeMinQuarks(node, config);
    if (minQ > 0 && currentQuarks !== null && currentQuarks !== undefined && !retainedSet.has(id)) {
      if (!isQuarksRequirementMet(currentQuarks, minQ)) {
        errors.push(`${node.name} requires ${formatCompactSci(minQ)} Quarks.`);
      }
    }
  }

  // Ensure reachability from root (guards against theoretical cycles)
  if (set.has("played-time") || legacyEntry) {
    const reachable = new Set(legacyEntry ? ["root"] : ["played-time"]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const id of set) {
        if (reachable.has(id)) continue;
        const node = SCIENCE_NODE_MAP.get(id);
        if (areNodePrerequisitesMet(node, reachable)) {
          reachable.add(id);
          grew = true;
        }
      }
    }
    for (const id of set) {
      if (!reachable.has(id)) {
        errors.push(`Node ${id} is not reachable from root.`);
      }
    }
  }

  const cost = computeBuildCost(set);
  if (cost > totalBudgetSp) {
    errors.push(`Build cost (${cost} SP) exceeds available budget (${totalBudgetSp} SP).`);
  }

  return {
    valid: errors.length === 0,
    errors,
    cost,
    free: totalBudgetSp - cost,
    perks: Array.from(set),
  };
}

export function getAncestorClosure(nodeId) {
  const visited = new Set();
  const stack = [nodeId];
  while (stack.length > 0) {
    const current = stack.pop();
    const node = SCIENCE_NODE_MAP.get(current);
    if (!node) continue;
    for (const reqId of node.requires) {
      if (!visited.has(reqId)) {
        visited.add(reqId);
        stack.push(reqId);
      }
    }
  }
  return visited;
}
