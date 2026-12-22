/**
 * science-tree.js
 * Canonical declarative 45-node Science Tree definition and pure DAG helpers.
 * Position/layout metadata never determines unlock or dependency logic.
 */

export const SCIENCE_BRANCHES = Object.freeze([
  { id: "central", label: "Central", accent: "neutral", expectedNodes: 2, expectedSp: 10 },
  { id: "automation", label: "Life Quality", accent: "automation", expectedNodes: 14, expectedSp: 25 },
  { id: "studies", label: "Computation", accent: "studies", expectedNodes: 12, expectedSp: 25 },
  { id: "energy", label: "Power House", accent: "energy", expectedNodes: 12, expectedSp: 26 },
  { id: "quantum", label: "Quantum", accent: "quantum", expectedNodes: 5, expectedSp: 11 },
]);

export const SCIENCE_NODES = Object.freeze([
  // Central (2 nodes, 10 SP)
  {
    id: "root",
    name: "Redundancy Elimination",
    branch: "central",
    cost: 1,
    requires: [],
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

  // Automation (14 nodes, 25 SP)
  {
    id: "a1",
    name: "Auto Buyer",
    branch: "automation",
    cost: 1,
    requires: ["root"],
    requiresMode: "AND",
    row: 1,
    col: 1,
    effectSummary: "Buys 1 unit of the first eligible Device in priority order each cycle (2 s base).",
    formulaText: "1 eligible device purchase / 2 s cycle",
    target: "Automation Controller",
  },
  {
    id: "a2",
    name: "Bulk Orders",
    branch: "automation",
    cost: 1,
    requires: ["a1"],
    requiresMode: "AND",
    row: 2,
    col: 0.5,
    effectSummary: "Buys up to 10 units of the selected Device per cycle, respecting limits.",
    formulaText: "Bulk mode: up to 10 units / cycle",
    target: "Auto Buyer",
  },
  {
    id: "a3",
    name: "Transistor Presets",
    branch: "automation",
    cost: 1,
    requires: ["a1"],
    requiresMode: "AND",
    row: 2,
    col: 2,
    effectSummary: "Saves 3 weighted Transistor presets for AImp, AUpg, ARec, and ARed (1-click apply).",
    formulaText: "3 configurable weight presets",
    target: "Transistor Board",
  },
  {
    id: "a4",
    name: "Buy Max",
    branch: "automation",
    cost: 2,
    requires: ["a2"],
    requiresMode: "AND",
    row: 3,
    col: 0,
    effectSummary: "Buys the maximum affordable units of the chosen Device per cycle, up to its limit.",
    formulaText: "Max affordable units / cycle (capped by limit)",
    target: "Auto Buyer",
  },
  {
    id: "a5",
    name: "Auto Allocation",
    branch: "automation",
    cost: 1,
    requires: ["a3"],
    requiresMode: "AND",
    row: 3,
    col: 2,
    effectSummary: "Distributes free Transistors and reallocates non-reserved ones by active preset each cycle.",
    formulaText: "Apply active preset each cycle (respects Overclock lock)",
    target: "Transistor Board",
  },
  {
    id: "a6",
    name: "Energy Reserve",
    branch: "automation",
    cost: 1,
    requires: ["a2"],
    requiresMode: "AND",
    row: 3,
    col: 1,
    effectSummary: "Reserves Stored Energy for the priority Device; other auto-buys cannot spend it.",
    formulaText: "Protected balance = cost(priorityDevice)",
    target: "Auto Buyer",
  },
  {
    id: "a7",
    name: "Auto Routing",
    branch: "automation",
    cost: 2,
    requires: ["a5"],
    requiresMode: "AND",
    row: 4,
    col: 2,
    effectSummary: "Automatically switches preset and Microprocessor target when SO stage changes.",
    formulaText: "SO stage -> (Preset, Microprocessor target)",
    target: "Automation Controller",
  },
  {
    id: "a8",
    name: "Auto ML",
    branch: "automation",
    cost: 2,
    requires: ["a4", "a6"],
    requiresMode: "OR",
    row: 5,
    col: 0.5,
    effectSummary: "Runs Machine Learning when eligible, up to the configured Computer Level (max 1/cycle).",
    formulaText: "Auto ML while ComputerLevel < targetML",
    target: "Machine Learning",
  },
  {
    id: "a9",
    name: "Auto SO",
    branch: "automation",
    cost: 2,
    requires: ["a7"],
    requiresMode: "AND",
    row: 5,
    col: 2,
    effectSummary: "Runs Setup Optimization when eligible, up to the configured SO stage (max 1/cycle).",
    formulaText: "Auto SO while SO < targetSO",
    target: "Setup Optimization",
  },
  {
    id: "a10",
    name: "Clock Divider",
    branch: "automation",
    cost: 1,
    requires: ["a8", "a9"],
    requiresMode: "OR",
    row: 6,
    col: 1.25,
    effectSummary: "Reduces the shared automation cycle interval from 2 s to 1 s.",
    formulaText: "Cycle interval: 2000 ms -> 1000 ms",
    target: "Automation Clock",
  },
  {
    id: "a11",
    name: "Servo Motors",
    branch: "automation",
    cost: 2,
    requires: ["a10"],
    requiresMode: "AND",
    row: 7,
    col: 0.5,
    effectSummary: "Reduces the shared automation cycle interval from 1 s to 500 ms.",
    formulaText: "Cycle interval: 1000 ms -> 500 ms",
    target: "Automation Clock",
  },
  {
    id: "a12",
    name: "Parallel Orders",
    branch: "automation",
    cost: 2,
    requires: ["a10"],
    requiresMode: "AND",
    row: 7,
    col: 2,
    effectSummary: "Processes up to 4 distinct Device types per cycle in priority order.",
    formulaText: "Up to 4 distinct device orders / cycle",
    target: "Auto Buyer",
  },
  {
    id: "a13",
    name: "Photonics",
    branch: "automation",
    cost: 3,
    requires: ["a11"],
    requiresMode: "AND",
    row: 8,
    col: 0.5,
    effectSummary: "Reduces the shared automation cycle interval from 500 ms to 100 ms.",
    formulaText: "Cycle interval: 500 ms -> 100 ms",
    target: "Automation Clock",
  },
  {
    id: "a14",
    name: "Singularity",
    branch: "automation",
    cost: 4,
    requires: ["a13", "a12"],
    requiresMode: "AND",
    row: 9,
    col: 1.25,
    effectSummary: "Reduces automation cycle interval to 10 ms (up to 100 cycles/s).",
    formulaText: "Cycle interval: 100 ms -> 10 ms (sub-tick chronologic execution)",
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
    effectSummary: "Applies Microprocessor fully to a second distinct Study using its own Transistor allocation.",
    formulaText: "2 distinct Microprocessor targets (direct overrides s4)",
    target: "Microprocessor",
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
    effectSummary: "Capacitors scale exponentially: 1 + D(S) × (1.25^n − 1). Cost scales superexponentially.",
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
    minQuarks: 100,
    requires: ["root"],
    requiresMode: "AND",
    revealSp: 5,
    row: 1,
    col: 12.5,
    effectSummary: "+3% Study speed per order of magnitude of current Quarks (continuous). Requires 100 Q held (not spent).",
    formulaText: "Speed × (1 + 0.03 × log10(max(1, Q)))",
    target: "All Studies",
    revealCondition: "Reach 5 historical Science Points",
  },
  {
    id: "q2",
    name: "Quantum Superposition",
    branch: "quantum",
    cost: 1,
    minQuarks: 100,
    requires: ["root"],
    requiresMode: "AND",
    revealSp: 5,
    row: 1,
    col: 13.5,
    effectSummary: "+5% Energy production per order of magnitude of current Quarks (continuous). Requires 100 Q held (not spent).",
    formulaText: "Prod × (1 + 0.05 × log10(max(1, Q)))",
    target: "CRC Production",
    revealCondition: "Reach 5 historical Science Points",
  },
  {
    id: "q3",
    name: "Quantum Annealing",
    branch: "quantum",
    cost: 2,
    minQuarks: 1e8,
    requires: ["q1"],
    requiresMode: "AND",
    revealSp: 5,
    row: 2,
    col: 12.5,
    effectSummary: "Every 8 orders of magnitude of current Quarks reduces conversion cost by 1 (max 2, floor 8). Requires 1e8 Q held (not spent).",
    formulaText: "Discount = min(2, floor(log10(max(1, Q)) / 8))",
    target: "Study Conversions",
    revealCondition: "Reach 5 historical Science Points",
  },
  {
    id: "q4",
    name: "Entanglement",
    branch: "quantum",
    cost: 3,
    minQuarks: 1e6,
    requires: ["q2"],
    requiresMode: "AND",
    revealSp: 5,
    row: 2,
    col: 13.5,
    effectSummary: "Multiplies Study speed by Backpropagator multiplier raised to 0.15. Requires 1e6 Q held (not spent).",
    formulaText: "Speed × BackpropagatorMult^0.15",
    target: "All Studies",
    revealCondition: "Reach 5 historical Science Points",
  },
  {
    id: "q5",
    name: "Quantum Tunneling",
    branch: "quantum",
    cost: 4,
    minQuarks: 1e18,
    requires: ["q3", "q4"],
    requiresMode: "AND",
    revealSp: 5,
    row: 3,
    col: 13,
    effectSummary: "Reduces Device prices by 2% compounded per order of magnitude of current Quarks. Requires 1e18 Q held (not spent).",
    formulaText: "DeviceCost × 0.98^log10(max(1, Q))",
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
  { milestone1e62 = false, config = {}, currentQuarks = null, retainedPerks = null } = {},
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

  const minQ = getNodeMinQuarks(node, config);
  const isRetained = retainedPerks
    ? (retainedPerks instanceof Set ? retainedPerks.has(nodeId) : Boolean(retainedPerks.includes?.(nodeId)))
    : false;
  const quarksMet = isRetained || isQuarksRequirementMet(currentQuarks, minQ);

  const used = computeBuildCost(draftSet);
  const free = totalBudgetSp - used;
  const spMet = free >= node.cost;

  if (!quarksMet && !spMet) {
    return {
      ok: false,
      reason: `Needs ${node.cost} SP (${free} free) & ${minQ.toExponential(0)} Q held`,
      blockType: "sp_and_quarks",
      missingSp: true,
      missingQuarks: true,
      minQuarks: minQ,
    };
  }
  if (!quarksMet) {
    return {
      ok: false,
      reason: `Requires ${minQ >= 1e6 ? minQ.toExponential(0).replace("+", "") : minQ} Q held (not spent)`,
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
  if (nodeId === "root") {
    const removed = Array.from(draftSet);
    return { removed, refund: computeBuildCost(removed), nextSet: new Set() };
  }
  const nextSet = new Set(draftSet);
  nextSet.delete(nodeId);
  const removed = [nodeId];

  let changed = true;
  while (changed) {
    changed = false;
    for (const candidateId of Array.from(nextSet)) {
      const node = SCIENCE_NODE_MAP.get(candidateId);
      if (node && !areNodePrerequisitesMet(node, nextSet)) {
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
  { milestone1e62 = false, requireRoot = true, config = {}, currentQuarks = null, retainedPerks = null } = {},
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

  if (requireRoot && !set.has("root")) {
    errors.push("Redundancy Elimination (root) is required.");
  }

  for (const id of set) {
    const node = SCIENCE_NODE_MAP.get(id);
    if (!isNodeRevealed(node, { totalSp: totalBudgetSp, milestone1e62, config })) {
      errors.push(`${node.name} is not yet unlocked.`);
    }
    if (!areNodePrerequisitesMet(node, set)) {
      errors.push(`Missing prerequisites for ${node.name}.`);
    }
    const minQ = getNodeMinQuarks(node, config);
    if (minQ > 0 && currentQuarks !== null && currentQuarks !== undefined && !retainedSet.has(id)) {
      if (!isQuarksRequirementMet(currentQuarks, minQ)) {
        errors.push(`${node.name} requires holding at least ${minQ >= 1e6 ? minQ.toExponential(0).replace("+", "") : minQ} Quarks (not spent).`);
      }
    }
  }

  // Ensure reachability from root (guards against theoretical cycles)
  if (set.has("root")) {
    const reachable = new Set(["root"]);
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
