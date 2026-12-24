/**
 * mechanics-info.js
 * Discovery-based Mechanics Info encyclopedia for The Eternal Simulation.
 *
 * Uses actual engine configuration, state, and formula functions as the single
 * source of truth. Never exposes undiscovered mechanics, secret rewards, hidden
 * technologies, or future narrative content.
 *
 * Discovery IDs are persisted in state.mechanicsDiscovered independently from
 * current ownership so previously discovered mechanics remain readable after resets.
 */

import { formatEnergy, formatRate, formatInteger, formatNumber, formatDuration, big } from "./numeric.js";
import { t, isPtBr } from "./i18n.js";
import { SCIENCE_NODES, SCIENCE_NODE_MAP, hasSciencePerk, computeBuildCost } from "./science-tree.js";
import {
  calculateQuantumBonuses,
  calculateEffectiveConversionFactor,
  calculatePowerCellCapacity,
  calculatePowerCellCost,
  calculateSynthesisPreview,
} from "./science-economy.js";
import { ENERGY_CHALLENGES, getChallengeGoalText, getChallengeConfig, isChallengeCompleted } from "./challenges.js";
import { getAutomationIntervalSeconds, isAnyAutomationPerkOwned } from "./automation-controller.js";
import { isDevicesUnlocked } from "./state.js";
import {
  calculateAlgorithmStrengths,
  calculateCapacitorMultiplier,
  calculateCrcMultiplier,
  calculateBackpropagatorDetails,
  calculateBackpropagatorARedCost,
  calculateEnergyProduction,
  calculateEnergyEraPercent,
  calculateAvailableData,
  calculateRequiredDataForNextComputerLevel,
  calculateRamAImpBonus,
  calculateRamBonusCap,
  calculateRamMaxUsefulUnits,
  calculateFacilityOptimizationRequirement,
  calculateFacilityDeviceMultiplier,
  calculateProcessorDeviceMultiplier,
  calculateStudySpeedDeviceMultiplier,
  calculateTotalDeviceMultiplier,
  calculateEffectiveMicroBase,
  calculateMicroprocessorStudyMultiplier,
  calculateOverclockDuration,
  calculateOverclockBonusMultiplier,
  calculateOverclockPreview,
  calculateStudyImproveMilestone,
  calculateStudyImproveMultiplier,
  calculateEffectiveStudySpeed,
  calculateEffectiveStudyDuration,
  calculateDeviceCost,
  calculateAutoCalculatorFixedCost,
} from "./formulas.js";

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtDur(seconds) {
  const s = Number(seconds) || 0;
  if (s < 0.01) return `${(s * 1000).toFixed(2)} ms`;
  if (s < 1) return `${s.toFixed(3)}s`;
  return `${s.toFixed(2)}s`;
}

function discSet(state) {
  return new Set(Array.isArray(state?.mechanicsDiscovered) ? state.mechanicsDiscovered : []);
}

function hasDisc(state, id) {
  return discSet(state).has(id);
}

function section(title, bodyHtml) {
  return `
    <div class="tes-mech-section">
      <h4>${title}</h4>
      ${bodyHtml}
    </div>
  `;
}

function formulaBlock(lines) {
  const arr = Array.isArray(lines) ? lines : [lines];
  return `<div class="tes-mech-formula">${arr.map((l) => `<div><code>${l}</code></div>`).join("")}</div>`;
}

function kvGrid(rows) {
  return `
    <div class="tes-mech-kv-grid">
      ${rows.map(([k, v]) => `
        <div class="tes-mech-kv">
          <span class="tes-mech-kv-label">${k}</span>
          <span class="tes-mech-kv-val tabular">${v}</span>
        </div>
      `).join("")}
    </div>
  `;
}

function linkTo(id, label) {
  return `<button type="button" class="tes-mech-inline-link" data-mech-action="select" data-article="${esc(id)}">${esc(label)}</button>`;
}

export const MECHANICS_CATEGORIES = Object.freeze([
  { id: "tutorials", label: "Tutorials" },
  { id: "core", label: "Core Systems" },
  { id: "studies", label: "Algorithms & Studies" },
  { id: "devices", label: "Devices & Hardware" },
  { id: "prestige", label: "Prestige Layers" },
  { id: "science", label: "Science Era" },
  { id: "reference", label: "Reference & Controls" },
]);

export function getMechanicsCategoryLabel(cat) {
  return t(`mech.cat.${cat.id}`, null, cat.label);
}

export function getMechanicsArticleTitle(article) {
  return t(`mech.title.${article.id}`, null, article.title);
}

function renderTutorialFooter(state) {
  const checked = state?.settings?.autoOpenTutorials === false ? " checked" : "";
  return `
    <div class="tes-mech-tutorial-footer">
      <label class="tes-mech-tutorial-checkbox">
        <input type="checkbox" data-mech-action="toggle-auto-open-tutorials"${checked} />
        <span>${esc(t("mech.dontAutoOpenTutorials", null, "Don't automatically open new tutorials"))}</span>
      </label>
      <button type="button" class="btn-primary" data-mech-action="got-it">${esc(t("common.gotIt", null, "Got it"))}</button>
    </div>
  `;
}

function createArticleDefinitions() {
  return [
    // ========================================================================
    // TUTORIALS (Progressive Onboarding — hidden until unlocked)
    // ========================================================================
    {
      id: "tutorial-getting-started",
      tutorialKey: "gettingStarted",
      isTutorial: true,
      category: "tutorials",
      title: "Getting Started",
      keywords: "tutorial getting started energy data xp machine learning first objective",
      isDiscovered: (state) => Boolean(state?.discovery?.tutorialsUnlocked?.gettingStarted),
      render: (state) => `
        <div class="tes-mech-tutorial-body">
          <p>${t("tut.gettingStarted.p1", null, "Your facility generates Energy through algorithms. Performing Studies improves these algorithms, increasing Energy production.")}</p>
          <p>${t("tut.gettingStarted.p2", null, "Studies also provide <strong>Data (XP)</strong>, which allows you to level up through Machine Learning.")}</p>
          <p>${t("tut.gettingStarted.p3", null, "<strong>Your first objective: perform Machine Learning.</strong>")}</p>
          <p>${t("tut.gettingStarted.p4", null, "Use \"?\" icons to learn more.")}</p>
        </div>
        ${renderTutorialFooter(state)}
      `,
    },
    {
      id: "tutorial-energy-or-data",
      tutorialKey: "energyOrData",
      isTutorial: true,
      category: "tutorials",
      title: "Energy or Data?",
      keywords: "tutorial energy data conversion machine learning study level",
      isDiscovered: (state) => Boolean(state?.discovery?.tutorialsUnlocked?.energyOrData),
      render: (state, config) => {
        const conv = formatInteger(calculateEffectiveConversionFactor(state, config));
        const convNum = calculateEffectiveConversionFactor(state, config);
        const s3Mult = hasSciencePerk(state, "s3") ? (config.science?.perks?.s3ConversionDataMult ?? 1.5) : 1;
        const ramBonus = calculateRamAImpBonus(state, config);
        const aImpData = (config.dataXP?.aImpData ?? 1) * (1 + ramBonus) * s3Mult;
        const aUpgData = (config.dataXP?.aUpgData ?? 9) * s3Mult;
        const dataNoteEn = aUpgData > convNum * aImpData + 1e-6
          ? "With your current modifiers, converting algorithms can actually <strong>increase</strong> your available Data."
          : "However, converting algorithms also reduces your available Data.";
        return `
          <div class="tes-mech-tutorial-body">
            <p>${t("tut.energyOrData.p1", null, "Machine Learning resets your Studies but makes your algorithms more powerful.")}</p>
            <p>${t("tut.energyOrData.p2", { conv }, `Each ${conv} studies of one type can be converted into a higher tier study (or in other words, each higher-tier Study <em>costs</em> ${conv} algorithms from the previous tier). A higher tier study is way better for energy production. How much better, depends on your facility level (MLs).`)}</p>
            <p>${t("tut.energyOrData.p3", null, `${dataNoteEn} <strong>More Energy means better Devices. More Data means faster leveling.</strong> Finding the right balance at each moment is up to you.`)}</p>
            <p>${t("tut.energyOrData.p4", null, "A last tip: when you accumulate a certain study, you can level it up, making its next studies quicker.")}</p>
            <p>${t("tut.energyOrData.p5", null, "Use \"?\" icons to learn more.")}</p>
          </div>
          ${renderTutorialFooter(state)}
        `;
      },
    },
    {
      id: "tutorial-infrastructure",
      tutorialKey: "infrastructure",
      isTutorial: true,
      category: "tutorials",
      title: "Building Your Infrastructure",
      keywords: "tutorial devices infrastructure autocalculators transistor board microprocessors capacitors",
      isDiscovered: (state) => Boolean(state?.discovery?.tutorialsUnlocked?.infrastructure),
      render: (state) => `
        <div class="tes-mech-tutorial-body">
          <p>${t("tut.infrastructure.p1", null, "Spend Energy on Devices to accelerate research, increase production and automate tasks.")}</p>
          <p>${t("tut.infrastructure.p2", null, "<strong>AutoCalculators</strong> — Perform Studies automatically, even while you're away.")}</p>
          <p>${t("tut.infrastructure.p3", null, "<strong>Transistor Board</strong> — Allows you to install Transistors to accelerate specific Studies.")}</p>
          <p>${t("tut.infrastructure.p4", null, "<strong>Microprocessors</strong> — Amplify the effects of Transistors.")}</p>
          <p>${t("tut.infrastructure.p5", null, "<strong>Capacitors</strong> — Increase Energy production throughout the algorithm chain.")}</p>
          <p>${t("tut.infrastructure.p6", null, "Experiment with different setups and use the <strong>?</strong> icons to learn more.")}</p>
        </div>
        ${renderTutorialFooter(state)}
      `,
    },
    // ========================================================================
    // CORE SYSTEMS
    // ========================================================================
    {
      id: "energy",
      category: "core",
      title: "Energy & Production",
      keywords: "energy stored joules gross net production era bar target decay",
      isDiscovered: () => true,
      render: (state, config, resolver) => {
        const gross = calculateEnergyProduction(state, config, resolver);
        const eraTarget = big(config.energyEraProgress?.targetStoredEnergy ?? 1e11);
        const eraPct = calculateEnergyEraPercent(state.energy ?? 0, config);
        const decayActive = Boolean(state.science?.decayActive);
        const cap = decayActive ? calculatePowerCellCapacity(state.science?.powerCells ?? 0, config) : null;
        const decayRate = Number(config.science?.powerCells?.decayRate ?? 0.01);
        const excess = decayActive && cap ? big(state.energy ?? 0).sub(cap) : big(0);
        const decayPerSec = decayActive && excess.gt(0) ? excess.mul(decayRate) : big(0);
        const net = gross.sub(decayPerSec);
        const related = [linkTo("crc", "Cosmic Radiation Condenser"), linkTo("aimp", "Algorithm Improvement")];
        if (hasDisc(state, "autocalculators")) related.push(linkTo("autocalculators", "AutoCalculators"));
        if (hasDisc(state, "machine-learning")) related.push(linkTo("machine-learning", "Machine Learning"));
        if (decayActive) related.push(linkTo("overflow-decay", "Overflow Decay"));
        return [
          section("Purpose", `<p>Energy is the primary currency of the Energy Era. Studies generate Energy through the Cosmic Radiation Condenser, and you spend Energy on Devices to automate research and accelerate progression toward the Required Energy milestone.</p>`),
          section("How It Works", `<p>Every simulation tick adds net Energy per second to your Stored Energy balance. During the first Energy Era, Stored Energy accumulates without decay. Once you reach the Required Energy target (<code>${formatEnergy(eraTarget)}</code>), the next major simulation layer opens.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Stored Energy", formatEnergy(state.energy ?? 0)],
            ["Gross Production", formatRate(gross)],
            ["Net Production", `${net.gte(0) ? (formatRate(net).startsWith("+") ? "" : "+") : ""}${formatRate(net)}`],
            ["Energy Era Target", `${formatEnergy(eraTarget)} (${eraPct.toFixed(1)}%)`],
            ...(decayActive ? [["Protected Capacity", formatEnergy(cap)], ["Overflow Decay", `-${formatRate(decayPerSec)}`]] : [["Overflow Decay", "Inactive in 1st Energy Era"]]),
          ])),
          section("Exact Formulas", formulaBlock([
            `Gross = AP${hasDisc(state, "crc-gadget") ? " × CRC_Mult" : ""}${hasDisc(state, "backpropagator") ? " × Backprop_Mult" : ""}${hasDisc(state, "science-tree") ? " × Science_Mults" : ""}`,
            "Net = Gross − OverflowDecay",
            "Progress = ln(1 + E / 1e-12) / ln(1 + Target / 1e-12)",
            ...(decayActive ? ["OverflowDecay = max(0, E − Capacity) × " + decayRate] : []),
          ])),
          section("Related Systems", `<p>${related.join(" · ")}</p>`),
          section("Strategy", `<p>Focus on building a steady algorithm base early, then convert excess Energy into automation and speed upgrades as soon as Devices unlock. Don't sit on unspent Energy once a meaningful multiplier becomes affordable.</p>`),
          section("Reset & Persistence", `<p>Stored Energy is preserved across Machine Learning, but resets to 0 on Setup Optimization${hasDisc(state, "particle-synthesis") ? " and Particle Synthesis" : ""}.</p>`),
        ].join("");
      },
    },
    {
      id: "crc",
      category: "core",
      title: "Cosmic Radiation Condenser (CRC)",
      keywords: "crc cosmic radiation condenser ap algorithm performance production",
      isDiscovered: () => true,
      render: (state, config, resolver) => {
        const compLevel = state.computerLevel ?? 1;
        const devMult = resolver ? resolver.resolve("devices.globalMultiplier", { state, config }) : calculateTotalDeviceMultiplier(state, config);
        const crcMult = calculateCrcMultiplier(state, config, devMult);
        const capMult = calculateCapacitorMultiplier(state.devices?.capacitors ?? 0, config, devMult, state);
        const strengths = calculateAlgorithmStrengths(compLevel, config, capMult);
        const ap = big(strengths.AImp).mul(state.algorithms?.AImp?.owned ?? 0)
          .add(big(strengths.AUpg).mul(state.algorithms?.AUpg?.owned ?? 0))
          .add(big(strengths.ARec).mul(state.algorithms?.ARec?.owned ?? 0))
          .add(big(strengths.ARed ?? 0).mul(state.algorithms?.ARed?.owned ?? 0));
        const gross = calculateEnergyProduction(state, config, resolver);
        const hasGadget = (state.devices?.crcGadget?.owned ?? 0) > 0;
        const related = [linkTo("energy", "Energy & Production"), linkTo("aimp", "Algorithm Improvement")];
        if (hasDisc(state, "crc-gadget")) related.push(linkTo("crc-gadget", "CRC Gadget"));
        if (hasDisc(state, "capacitor")) related.push(linkTo("capacitor", "Capacitor"));
        return [
          section("Purpose", `<p>The Cosmic Radiation Condenser turns your total Algorithm Performance (AP) directly into Energy production every second.</p>`),
          section("How It Works", `<p>Each owned algorithm contributes its current unit strength to AP. The CRC sums all algorithm tiers together and applies production multipliers such as the CRC Gadget${hasDisc(state, "backpropagator") ? ", Backpropagation," : ""}${hasDisc(state, "science-tree") ? " and Science perks" : ""}.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Facility Level", `Level ${compLevel}`],
            ["Algorithm Performance (AP)", formatRate(ap)],
            ["CRC Gadget Multiplier", `${formatNumber(crcMult, 2)}x (${hasGadget ? "Active" : "Not Installed"})`],
            ["Final Gross Rate", formatRate(gross)],
          ])),
          section("Exact Formulas", formulaBlock([
            "AP = Σ (Owned[tier] × UnitStrength[tier])",
            "CRC_Mult = 1 + (BaseMult − 1) × DeviceMultiplier",
            "Gross = AP × CRC_Mult (before higher-order multipliers)",
          ])),
          section("Related Systems", `<p>${related.join(" · ")}</p>`),
          section("Reset & Persistence", `<p>The CRC itself is permanently active. Its input AP resets whenever algorithms reset (Machine Learning and Setup Optimization).</p>`),
        ].join("");
      },
    },
    {
      id: "data-xp",
      category: "core",
      title: "Data (XP) & Facility Levels",
      keywords: "data xp facility level computer level machine learning requirement curve",
      isDiscovered: () => true,
      render: (state, config) => {
        const compLevel = Math.max(1, Math.floor(state.computerLevel ?? 1));
        const rawData = calculateAvailableData(state, config);
        const reqData = calculateRequiredDataForNextComputerLevel(compLevel, config, state);
        const mlCfg = config.dataXP?.machineLearning ?? {};
        const ramBonus = calculateRamAImpBonus(state, config);
        const s3Mult = hasSciencePerk(state, "s3") ? (config.science?.perks?.s3ConversionDataMult ?? 1.5) : 1;
        const hasS5 = hasSciencePerk(state, "s5");
        const hasS9 = hasSciencePerk(state, "s9");
        const dImp = (config.dataXP?.aImpData ?? 1) * (1 + ramBonus) * s3Mult;
        const dUpg = (config.dataXP?.aUpgData ?? 9) * s3Mult;
        const dRec = (config.dataXP?.aRecData ?? 81) * s3Mult;
        const dRed = (config.dataXP?.aRedData ?? 729) * s3Mult;

        const hasRam = hasDisc(state, "ram") || Boolean(state.unlocks?.ram) || (state.facilityOptimizations ?? 0) >= 1;
        const tiers = [
          ["Algorithm Improvement", formatNumber(dImp, dImp % 1 === 0 ? 0 : 2), formatInteger(state.algorithms?.AImp?.owned ?? 0)],
          ["Algorithm Upgrade", formatNumber(dUpg, dUpg % 1 === 0 ? 0 : 2), formatInteger(state.algorithms?.AUpg?.owned ?? 0)],
        ];
        if (hasDisc(state, "arec") || state.unlocks?.ARec) tiers.push(["Algorithm Recalculation", formatNumber(dRec, dRec % 1 === 0 ? 0 : 2), formatInteger(state.algorithms?.ARec?.owned ?? 0)]);
        if (hasDisc(state, "ared") || state.unlocks?.ARed) tiers.push(["Algorithm Redesign", formatNumber(dRed, dRed % 1 === 0 ? 0 : 2), formatInteger(state.algorithms?.ARed?.owned ?? 0)]);

        const nextRows = [];
        for (let lv = compLevel; lv < compLevel + 4; lv += 1) {
          nextRows.push([`ML${lv} → ML${lv + 1}`, `${formatInteger(calculateRequiredDataForNextComputerLevel(lv, config, state))} Data`]);
        }

        return [
          section("Purpose", `<p>Data (XP) represents the computational knowledge stored in your currently owned algorithms. Accumulating enough Data lets you perform Machine Learning to advance your Facility Level.</p>`),
          section("How It Works", `<p>Data is derived directly from your current algorithm inventory—not spent separately when converting. Lower-tier algorithms normally convert into higher total Energy output at the cost of lower total Data unless unlocked modifiers compensate.</p>`),
          section("Current Data Contribution Table", `
            <table class="tes-mech-table">
              <thead><tr><th>Algorithm</th><th>Data / Unit</th><th>Owned</th></tr></thead>
              <tbody>
                ${tiers.map(([n, d, o]) => `<tr><td>${n}</td><td class="tabular">${d}</td><td class="tabular">${o}</td></tr>`).join("")}
              </tbody>
            </table>
          `),
          section("Upcoming Level Requirements", kvGrid([
            ["Current Data", `${formatNumber(rawData, rawData % 1 === 0 ? 0 : 1)} Data`],
            ["Next Requirement", `${formatInteger(reqData)} Data`],
            ...nextRows,
          ])),
          section("Exact Formulas", formulaBlock([
            `Data = (AImp×1${hasRam ? "×(1+RAM)" : ""} + AUpg×9${hasDisc(state, "arec") || state.unlocks?.ARec ? " + ARec×81" : ""}${hasDisc(state, "ared") || state.unlocks?.ARed ? " + ARed×729" : ""})${s3Mult !== 1 ? ` × ${s3Mult}` : ""}`,
            `Poly(L) = ceil(${mlCfg.baseRequirement ?? 100} + ${mlCfg.scaleMultiplier ?? 2304} × (L − 1)^${mlCfg.powerExponent ?? 1.6643485138})`,
            `Exp(L) for L > ${mlCfg.xpExponentialStartLevel ?? 6}: ceil(Poly(${mlCfg.xpExponentialStartLevel ?? 6}) × ${mlCfg.xpGrowthFactor ?? 2.1}^(L − ${mlCfg.xpExponentialStartLevel ?? 6}))`,
            ...(compLevel >= 7 || hasS9 || hasS5 ? [
              `Pressure(L) = max(${mlCfg.earlyPressureCoeff ?? 0.88}×√max(0, L−${mlCfg.earlyPressureStartLevel ?? 7}), x×min(1, x/${mlCfg.latePressureRampLevels ?? 3})) where x = max(0, L−${mlCfg.latePressureStartLevel ?? 9})`,
              `Req(L) = ceil(Base(L) × ${mlCfg.latePressureFactor ?? 99}^(Pressure(L)${hasS9 ? ` × ${config.science?.perks?.s9LateXpExponentMult ?? 0.8}` : ""}))${hasS5 ? ` × ${config.science?.perks?.s5MlRequirementMult ?? 0.75}` : ""}`,
            ] : []),
          ])),
          section("Strategy", `<p>When pushing Energy for devices, convert upward into higher-tier algorithms. When preparing to Machine Learn, pause upward conversions near the target so your available Data fills efficiently.</p>`),
          section("Reset & Persistence", `<p>Current Data resets to 0 whenever your algorithms reset. Your Facility Level persists across Machine Learning and Setup Optimization.</p>`),
        ].join("");
      },
    },
    {
      id: "offline-progression",
      category: "core",
      title: "Offline Progression",
      keywords: "offline away recovery simulation cap time",
      isDiscovered: () => true,
      render: (_state, config) => {
        const op = config.offlineProgress ?? {};
        const maxHrs = Math.round(((op.maxOfflineSeconds ?? 86400) / 3600) * 10) / 10;
        return [
          section("Purpose", `<p>Your facility continues operating deterministically while the game tab is closed, awarding Energy and automated study completions when you return.</p>`),
          section("How It Works", `<p>On reload, the simulator compares the current clock to your save's <code>lastSavedAt</code> timestamp and advances the game engine using adaptive step sizes up to the configured cap.</p>`),
          section("Current Parameters", kvGrid([
            ["Maximum Offline Window", `${maxHrs} hours`],
            ["Base Step Size", `${op.stepSeconds ?? 0.25}s`],
            ["Max Simulation Steps", formatInteger(op.maxSteps ?? 345600)],
          ])),
          section("Exact Formulas", formulaBlock([
            "SimulatedTime = min(max(0, (now − lastSavedAt) / 1000), maxOfflineSeconds)",
          ])),
          section("Reset & Persistence", `<p>Offline simulation preserves AutoCalculator phase timers, active Overclock duration, and active challenge timers accurately.</p>`),
        ].join("");
      },
    },
    {
      id: "controls-settings",
      category: "reference",
      title: "Controls, Notation & Saves",
      keywords: "controls hotkeys keyboard mobile notation theme autosave export import save code",
      isDiscovered: () => true,
      render: (state) => {
        const notation = state.settings?.notation ?? "engineering_num";
        const theme = state.settings?.theme ?? "default";
        const autosave = state.settings?.autosaveIntervalSeconds ?? 5;
        return [
          section("Purpose", `<p>Reference for keyboard/mobile hotkeys, number formatting, visual themes, autosaving, and save portability.</p>`),
          section("Controls", kvGrid([
            ["Hold A", "Continuously study Algorithm Improvement"],
            ["Hold U", "Continuously study Algorithm Upgrade"],
            ...(hasDisc(state, "arec") || state.unlocks?.ARec ? [["Hold R", "Continuously study Algorithm Recalculation"]] : []),
            ...(hasDisc(state, "ared") || state.unlocks?.ARed ? [["Hold G", "Continuously study Algorithm Redesign"]] : []),
            ...(hasDisc(state, "transistor-board") ? [["Press / Hold T", "Install Transistor into A.Imp"]] : []),
            ["Press M", "Run Machine Learning when ready"],
          ])),
          section("Current Settings", kvGrid([
            ["Notation", notation],
            ["Theme", theme],
            ["Autosave Interval", autosave > 0 ? `${autosave}s` : "Off"],
            ["Mobile Hotkey Bar", state.settings?.showMobileHotkeys !== false ? "Visible" : "Hidden"],
          ])),
          section("Save Management", `<p>Your save is stored locally in the browser with an automatic rotating backup. You can export/import <code>.json</code> files or <code>TES1:...</code> checksummed save codes anytime from Settings.</p>`),
        ].join("");
      },
    },

    // ========================================================================
    // ALGORITHMS & STUDIES
    // ========================================================================
    {
      id: "aimp",
      category: "studies",
      title: "Algorithm Improvement (A.Imp)",
      keywords: "aimp algorithm improvement base study tier 1 data energy",
      isDiscovered: () => true,
      render: (state, config, resolver) => {
        const compLevel = state.computerLevel ?? 1;
        const devMult = resolver ? resolver.resolve("devices.globalMultiplier", { state, config }) : calculateTotalDeviceMultiplier(state, config);
        const capMult = calculateCapacitorMultiplier(state.devices?.capacitors ?? 0, config, devMult, state);
        const s = calculateAlgorithmStrengths(compLevel, config, capMult);
        const dur = calculateEffectiveStudyDuration("AImp", state, config, resolver);
        const spd = calculateEffectiveStudySpeed("AImp", state, config, resolver);
        const ramBonus = calculateRamAImpBonus(state, config);
        const s3Mult = hasSciencePerk(state, "s3") ? (config.science?.perks?.s3ConversionDataMult ?? 1.5) : 1;
        const unitData = (config.dataXP?.aImpData ?? 1) * (1 + ramBonus) * s3Mult;
        const owned = state.algorithms?.AImp?.owned ?? 0;
        const baseStr = config.economy?.algorithmBaseStrength ?? 1e-15;
        const hasRam = hasDisc(state, "ram") || Boolean(state.unlocks?.ram) || (state.facilityOptimizations ?? 0) >= 1;
        const hasCap = hasDisc(state, "capacitor") || Boolean(state.unlocks?.capacitor) || (state.computerLevel ?? 1) >= 2;
        return [
          section("Purpose", `<p>The foundation of your computational system. Each Improvement generates Energy and contributes base Data, and serves as the input for Algorithm Upgrades.</p>`),
          section("How It Works", `<p>A.Imp requires no input resources to study. Click Study (or hold <code>A</code>) to queue research. Higher Facility Levels multiply A.Imp output strength directly.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Owned", formatInteger(owned)],
            ["Unit Energy Strength", `${formatEnergy(s.AImp)}/s`],
            ["Total Contribution", `${formatEnergy(big(s.AImp).mul(owned))}/s`],
            ["Data per Unit", `${formatNumber(unitData, unitData % 1 === 0 ? 0 : 2)} Data`],
            ["Study Duration / Speed", `${fmtDur(dur)} (${spd.toFixed(2)}x)`],
          ])),
          section("Exact Formulas", formulaBlock([
            `Strength_AImp = ${formatEnergy(baseStr)} × L${hasCap ? " × CapacitorMult" : ""}`,
            `Data_AImp = ${config.dataXP?.aImpData ?? 1}${hasRam ? " × (1 + RAM_Bonus)" : ""}${s3Mult !== 1 ? ` × ${s3Mult}` : ""}`,
          ])),
          section("Reset & Persistence", `<p>Owned A.Imp and Study Levels reset on Machine Learning, Setup Optimization${hasDisc(state, "particle-synthesis") ? ", and Particle Synthesis" : ""}.</p>`),
        ].join("");
      },
    },
    {
      id: "aupg",
      category: "studies",
      title: "Algorithm Upgrade (A.Upg)",
      keywords: "aupg algorithm upgrade conversion tier 2 data energy",
      isDiscovered: () => true,
      render: (state, config, resolver) => {
        const compLevel = state.computerLevel ?? 1;
        const conv = calculateEffectiveConversionFactor(state, config);
        const refConv = config.economy?.algorithmConversionFactor ?? 12;
        const devMult = resolver ? resolver.resolve("devices.globalMultiplier", { state, config }) : calculateTotalDeviceMultiplier(state, config);
        const capMult = calculateCapacitorMultiplier(state.devices?.capacitors ?? 0, config, devMult, state);
        const s = calculateAlgorithmStrengths(compLevel, config, capMult);
        const dur = calculateEffectiveStudyDuration("AUpg", state, config, resolver);
        const ramBonus = calculateRamAImpBonus(state, config);
        const s3Mult = hasSciencePerk(state, "s3") ? (config.science?.perks?.s3ConversionDataMult ?? 1.5) : 1;
        const inData = conv * (config.dataXP?.aImpData ?? 1) * (1 + ramBonus) * s3Mult;
        const outData = (config.dataXP?.aUpgData ?? 9) * s3Mult;
        const owned = state.algorithms?.AUpg?.owned ?? 0;
        return [
          section("Purpose", `<p>Converts Algorithm Improvements into a significantly stronger algorithm tier that accelerates Energy production.</p>`),
          section("How It Works", `<p>Each completed study consumes <strong>${conv} A.Imp</strong> and produces <strong>1 A.Upg</strong>. Note that unit output strength always uses the reference factor (${refConv}), so conversion discounts never reduce unit power.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Owned", formatInteger(owned)],
            ["Conversion Cost", `${conv} A.Imp`],
            ["Unit Energy Strength", `${formatEnergy(s.AUpg)}/s`],
            ["Energy Gain vs Inputs", `${((big(s.AUpg).div(big(s.AImp).mul(conv))).toNumber()).toFixed(2)}x`],
            ["Data Change per Conversion", `${formatNumber(inData, inData % 1 === 0 ? 0 : 1)} → ${formatNumber(outData, outData % 1 === 0 ? 0 : 1)} Data`],
            ["Study Duration", fmtDur(dur)],
          ])),
          section("Exact Formulas", formulaBlock([
            `Strength_AUpg = Strength_AImp × ${refConv} × (L + 1)`,
            `InputCost = ${conv} A.Imp`,
            `NetData = OutData − InData = ${formatNumber(outData - inData, 2)} Data`,
          ])),
          section("Strategy", `<p>Converting boosts Energy production dramatically at higher Facility Levels. If converting currently decreases your Data, pause upgrades briefly right before a Machine Learning threshold.</p>`),
          section("Reset & Persistence", `<p>Owned A.Upg and Study Levels reset on Machine Learning and higher resets.</p>`),
        ].join("");
      },
    },
    {
      id: "arec",
      category: "studies",
      title: "Algorithm Recalculation (A.Rec)",
      keywords: "arec algorithm recalculation ml2 tier 3 conversion",
      isDiscovered: (state) => Boolean(state.unlocks?.ARec || (state.computerLevel ?? 1) >= 2 || (state.facilityOptimizations ?? 0) >= 1 || (state.algorithms?.ARec?.produced ?? 0) > 0),
      render: (state, config, resolver) => {
        const compLevel = state.computerLevel ?? 1;
        const conv = calculateEffectiveConversionFactor(state, config);
        const refConv = config.economy?.algorithmConversionFactor ?? 12;
        const devMult = resolver ? resolver.resolve("devices.globalMultiplier", { state, config }) : calculateTotalDeviceMultiplier(state, config);
        const capMult = calculateCapacitorMultiplier(state.devices?.capacitors ?? 0, config, devMult, state);
        const s = calculateAlgorithmStrengths(compLevel, config, capMult);
        const dur = calculateEffectiveStudyDuration("ARec", state, config, resolver);
        const s3Mult = hasSciencePerk(state, "s3") ? (config.science?.perks?.s3ConversionDataMult ?? 1.5) : 1;
        const inData = conv * (config.dataXP?.aUpgData ?? 9) * s3Mult;
        const outData = (config.dataXP?.aRecData ?? 81) * s3Mult;
        const owned = state.algorithms?.ARec?.owned ?? 0;
        return [
          section("Purpose", `<p>Third-tier algorithm unlocking immediately upon reaching Facility Level 2 (your first Machine Learning). Converts Algorithm Upgrades into a much stronger computation tier.</p>`),
          section("How It Works", `<p>Each study consumes <strong>${conv} A.Upg</strong> and produces <strong>1 A.Rec</strong>. Unit Energy strength cascades upward from A.Upg using the reference factor (${refConv}) × (L + 1).</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Owned", formatInteger(owned)],
            ["Conversion Cost", `${conv} A.Upg`],
            ["Unit Energy Strength", `${formatEnergy(s.ARec)}/s`],
            ["Data Change per Conversion", `${formatNumber(inData, inData % 1 === 0 ? 0 : 1)} → ${formatNumber(outData, outData % 1 === 0 ? 0 : 1)} Data`],
            ["Study Duration", fmtDur(dur)],
          ])),
          section("Exact Formulas", formulaBlock([
            `Strength_ARec = Strength_AUpg × ${refConv} × (L + 1)`,
            `InputCost = ${conv} A.Upg`,
            `NetData = ${formatNumber(outData - inData, 2)} Data`,
          ])),
          section("Reset & Persistence", `<p>A.Rec stays unlocked across subsequent Machine Learning and Setup Optimization resets. Higher-order resets (Particle Synthesis and Challenges) re-lock A.Rec until Facility Level 2.</p>`),
        ].join("");
      },
    },
    {
      id: "ared",
      category: "studies",
      title: "Algorithm Redesign (A.Red)",
      keywords: "ared algorithm redesign so2 tier 4 conversion",
      isDiscovered: (state) => Boolean(state.unlocks?.ARed || (state.facilityOptimizations ?? 0) >= 2 || (state.algorithms?.ARed?.produced ?? 0) > 0),
      render: (state, config, resolver) => {
        const compLevel = state.computerLevel ?? 1;
        const conv = calculateEffectiveConversionFactor(state, config);
        const refConv = config.economy?.algorithmConversionFactor ?? 12;
        const devMult = resolver ? resolver.resolve("devices.globalMultiplier", { state, config }) : calculateTotalDeviceMultiplier(state, config);
        const capMult = calculateCapacitorMultiplier(state.devices?.capacitors ?? 0, config, devMult, state);
        const s = calculateAlgorithmStrengths(compLevel, config, capMult);
        const dur = calculateEffectiveStudyDuration("ARed", state, config, resolver);
        const s3Mult = hasSciencePerk(state, "s3") ? (config.science?.perks?.s3ConversionDataMult ?? 1.5) : 1;
        const inData = conv * (config.dataXP?.aRecData ?? 81) * s3Mult;
        const outData = (config.dataXP?.aRedData ?? 729) * s3Mult;
        const owned = state.algorithms?.ARed?.owned ?? 0;
        return [
          section("Purpose", `<p>Fourth-tier algorithm unlocked at Setup Optimization 2 (SO2). Converts Algorithm Recalculations into high-efficiency Redesign units.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Owned", formatInteger(owned)],
            ["Conversion Cost", `${conv} A.Rec`],
            ["Unit Energy Strength", `${formatEnergy(s.ARed)}/s`],
            ["Data Change per Conversion", `${formatNumber(inData, inData % 1 === 0 ? 0 : 1)} → ${formatNumber(outData, outData % 1 === 0 ? 0 : 1)} Data`],
            ["Study Duration", fmtDur(dur)],
          ])),
          section("Exact Formulas", formulaBlock([
            `Strength_ARed = Strength_ARec × ${refConv} × (L + 1)`,
            `InputCost = ${conv} A.Rec`,
          ])),
          section("Reset & Persistence", `<p>Unlock persists across Machine Learning and Setup Optimization once SO2 is reached.</p>`),
        ].join("");
      },
    },
    {
      id: "study-levels",
      category: "studies",
      title: "Study Levels (Study Improve)",
      keywords: "study level improve milestone speed multiplier free claim",
      isDiscovered: () => true,
      render: (state, config) => {
        const siCfg = config.studyImprove ?? {};
        const coeff = siCfg.speedCoefficient ?? 0.69;
        const init = siCfg.initialMilestones ?? [21, 36, 99];
        const growth = siCfg.milestoneGrowthFactor ?? 1.8;
        const rows = ["AImp", "AUpg", "ARec", "ARed"]
          .filter((id) => id === "AImp" || id === "AUpg" || state.unlocks?.[id] || hasDisc(state, id.toLowerCase()))
          .map((id) => {
            const k = state.studyImproves?.[id]?.claimed ?? 0;
            const owned = state.algorithms?.[id]?.owned ?? 0;
            const next = calculateStudyImproveMilestone(k, config);
            return [id, `Lv. ${k} (${calculateStudyImproveMultiplier(k, config).toFixed(3)}x) · ${formatInteger(owned)}/${formatInteger(next)}`];
          });
        return [
          section("Purpose", `<p>Accumulating enough algorithms of the same type lets you raise that study's Study Level for free, permanently accelerating its research speed for the current Machine Learning cycle.</p>`),
          section("How It Works", `<p>Claiming a Study Level does <strong>not</strong> consume your algorithms. It only checks your currently owned count against the milestone threshold.</p>`),
          section("Current Values", kvGrid(rows)),
          section("Exact Formulas", formulaBlock([
            `Initial milestones: [${init.join(", ")}]`,
            `Later milestones (level > ${init.length}): ceil(${init[init.length - 1]} × ${growth}^(level − ${init.length}))`,
            `SpeedMult(k) = 1 + ${coeff} × log2(k + 1)`,
          ])),
          section("Reset & Persistence", `<p>Study Levels reset after Machine Learning and Setup Optimization.</p>`),
        ].join("");
      },
    },
    {
      id: "backpropagator",
      category: "studies",
      title: "Backpropagator",
      keywords: "backpropagator backprop ared resonance cap softcap hardcap",
      isDiscovered: (state) => Boolean(state.unlocks?.backpropagator || (state.devices?.backpropagator?.owned ?? 0) > 0),
      render: (state, config, resolver) => {
        const bp = calculateBackpropagatorDetails(state, config, resolver);
        const bpCfg = config.devices?.backpropagator ?? {};
        const nextCost = calculateBackpropagatorARedCost(bp.level, config);
        return [
          section("Purpose", `<p>A high-tier computational study revealed at ${formatInteger(bpCfg.revealARedThreshold ?? 3000)} A.Red. Spent directly in A.Red to raise the resonance multiplier cap on your Energy production.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Level", `Lv. ${bp.level} / ${bpCfg.maxLevel ?? 12}`],
            ["Next Level Cost", `${formatInteger(nextCost)} A.Red`],
            ["Active Multiplier", `${formatNumber(bp.activeMult, 2)}x${bp.isCapped ? " (CAPPED)" : ""}`],
            ["Uncapped Potential", `${formatNumber(bp.uncappedMult, 2)}x`],
            ["Current Cap", `${formatNumber(bp.capMult, 0)}x`],
            ["R_eff / Raw R", `${bp.effectiveR.toFixed(1)} / ${formatInteger(bp.rawR)}`],
          ])),
          section("Exact Formulas", formulaBlock([
            `R = max(0, A.Red − ${bp.offset}), R_bounded = min(R, ${bp.hardcapStart})`,
            `R_eff = R_bounded > ${bp.softcapStart} ? ${bp.softcapStart} + ${bp.softcapScale} × ln(1 + (R_bounded − ${bp.softcapStart}) / ${bp.softcapScale}) : R_bounded`,
            `Uncapped = ${bp.resonanceBase}^√R_eff, Cap = ${bp.capBase}^N, Active = min(Uncapped, Cap)`,
          ])),
          section("Reset & Persistence", `<p>Resets on Setup Optimization and higher resets. Level is capped at ${bpCfg.maxLevel ?? 12}.</p>`),
        ].join("");
      },
    },

    // ========================================================================
    // DEVICES & HARDWARE
    // ========================================================================
    {
      id: "autocalculators",
      category: "devices",
      title: "AutoCalculators",
      keywords: "autocalculator chip automation aimp aupg arec ared price",
      isDiscovered: (state) => isDevicesUnlocked(state),
      render: (state, config) => {
        const prices = [
          ["A.Imp AutoCalculator", formatEnergy(calculateAutoCalculatorFixedCost("AImp", config, state)), (state.devices?.chips?.allocations?.AImp ?? 0) > 0 ? "Installed" : "Available"],
          ["A.Upg AutoCalculator", formatEnergy(calculateAutoCalculatorFixedCost("AUpg", config, state)), (state.devices?.chips?.allocations?.AUpg ?? 0) > 0 ? "Installed" : "Available"],
        ];
        if (hasDisc(state, "arec") || state.unlocks?.ARec) {
          prices.push(["A.Rec AutoCalculator", formatEnergy(calculateAutoCalculatorFixedCost("ARec", config, state)), (state.devices?.chips?.allocations?.ARec ?? 0) > 0 ? "Installed" : "Available"]);
        }
        if (hasDisc(state, "ared") || state.unlocks?.ARed) {
          prices.push(["A.Red AutoCalculator", formatEnergy(calculateAutoCalculatorFixedCost("ARed", config, state)), (state.devices?.chips?.allocations?.ARed ?? 0) > 0 ? "Installed" : "Available"]);
        }
        return [
          section("Purpose", `<p>Dedicated parallel workers that continuously perform studies for their assigned algorithm tier, freeing you from holding hotkeys.</p>`),
          section("How It Works", `<p>A.Imp, A.Upg, and A.Rec AutoCalculators become purchasable as soon as Devices unlock at Facility Level 2. Each AutoCalculator has a fixed price (affected by global device discounts when unlocked) and can be toggled ON/OFF from either the study card or Devices tab.</p>`),
          section("Current Prices & Status", kvGrid(prices.map(([n, p, s]) => [n, `${p} · ${s}`]))),
          section("Reset & Persistence", `<p>Purchased AutoCalculators persist across Machine Learning and reset on Setup Optimization (unless granted as persistent rewards).</p>`),
        ].join("");
      },
    },
    {
      id: "transistor-board",
      category: "devices",
      title: "Transistor Board & Transistors",
      keywords: "transistor board transistors allocate speed bonus cost late pressure",
      isDiscovered: (state) => Boolean(state.unlocks?.transistorBoard || state.devices?.transistorBoard?.owned || (state.devices?.chips?.owned ?? 0) > 0),
      render: (state, config, resolver) => {
        const tCfg = config.devices?.transistor ?? {};
        const owned = state.devices?.transistorsPurchased ?? 0;
        const speedMult = resolver ? resolver.resolve("devices.studySpeedMultiplier", { state, config }) : calculateStudySpeedDeviceMultiplier(state, config);
        const s2Mult = hasSciencePerk(state, "s2") ? (config.science?.perks?.s2TransistorEfficiencyMult ?? 1.2) : 1;
        const effRate = (tCfg.speedBonusPerUnit ?? 0.069) * s2Mult * speedMult * 100;
        return [
          section("Purpose", `<p>The Transistor Board lets you purchase and allocate Transistors onto individual Studies to accelerate their research speed.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Board Cost", formatEnergy(calculateDeviceCost("transistorBoard", 0, config, state))],
            ["Board Status", state.devices?.transistorBoard?.owned ? "Installed" : "Available"],
            ["Transistors Purchased", formatInteger(owned)],
            ["Next Transistor Cost", formatEnergy(calculateDeviceCost("transistor", owned, config, state))],
            ["Speed Bonus / Transistor", `+${effRate.toFixed(2)}%`],
          ])),
          section("Exact Formulas", formulaBlock([
            `TransistorSpeed(T) = 1 + ${(tCfg.speedBonusPerUnit ?? 0.069)}${s2Mult !== 1 ? ` × ${s2Mult}` : ""} × T × StudySpeedDeviceMult`,
            `BaseCost(N) = ${formatEnergy(tCfg.initialCost ?? 2.5e-10)} × ${tCfg.costMultiplier ?? 1.6}^N`,
            `Late scaling (N > ${tCfg.latePressureStart ?? 24}): extra multiplier via kappa=${tCfg.latePressureKappa ?? 0.18}`,
          ])),
          section("Reset & Persistence", `<p>Transistor Board and Transistors persist across Machine Learning and reset on Setup Optimization.</p>`),
        ].join("");
      },
    },
    {
      id: "microprocessor",
      category: "devices",
      title: "Microprocessor",
      keywords: "microprocessor unique target exponential speed multiplier",
      isDiscovered: (state) => Boolean(state.unlocks?.microprocessor || state.devices?.transistorBoard?.owned || (state.devices?.microprocessor?.owned ?? 0) > 0),
      render: (state, config, resolver) => {
        const target = state.devices?.microprocessor?.target ?? "AImp";
        const allocT = state.devices?.transistorAllocations?.[target] ?? 0;
        const microOwned = state.devices?.microprocessor?.owned ?? 0;
        const devMult = resolver ? resolver.resolve("devices.studySpeedMultiplier", { state, config }) : calculateStudySpeedDeviceMultiplier(state, config);
        const base = calculateEffectiveMicroBase(allocT, state, config);
        const mult = calculateMicroprocessorStudyMultiplier(allocT, config, devMult, microOwned, state);
        return [
          section("Purpose", `<p>A unique hardware upgrade that turns the Transistors on its selected target study into an <strong>exponential</strong> study speed multiplier.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Status", microOwned > 0 ? "Installed" : `Uninstalled (${formatEnergy(calculateDeviceCost("microprocessor", 0, config, state))})`],
            ["Target Study", `${target} (${formatInteger(allocT)} T)`],
            ["Effective Base", base.toFixed(3)],
            ["Active Microprocessor Mult", `${mult.toFixed(2)}x`],
          ])),
          section("Exact Formulas", formulaBlock([
            "MicroMult(T) = 1 + (base^T − 1) × M × StudySpeedDeviceMult",
          ])),
          section("Reset & Persistence", `<p>Persists across Machine Learning; resets on Setup Optimization.</p>`),
        ].join("");
      },
    },
    {
      id: "overclocker",
      category: "devices",
      title: "Overclocker",
      keywords: "overclocker overclock burst duration consume transistors",
      isDiscovered: (state) => Boolean(state.unlocks?.overclocker || (state.devices?.microprocessor?.owned ?? 0) > 0 || (state.devices?.overclocker?.owned ?? 0) > 0),
      render: (state, config) => {
        const target = state.devices?.microprocessor?.target ?? "AImp";
        const prev = calculateOverclockPreview(target, state, config);
        const ocCfg = config.devices?.overclocker ?? {};
        return [
          section("Purpose", `<p>Temporarily supercharges your Microprocessor target's speed bonus by reserving and gradually consuming its allocated Transistors (T0).</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Cost", formatEnergy(calculateDeviceCost("overclocker", 0, config, state))],
            ["Status", state.devices?.overclocker?.active ? `Active on ${state.devices.overclocker.target}` : (state.devices?.overclocker?.owned ?? 0) > 0 ? "Installed (Ready)" : "Uninstalled"],
            ["Target T0", `${formatInteger(prev.T0)} T (min ${prev.minT})`],
            ["Preview Bonus / Duration", `${prev.bonusMult.toFixed(2)}x for ${prev.duration.toFixed(2)}s`],
          ])),
          section("Exact Formulas", formulaBlock([
            `Duration(T0) = ln(T0) / ln(${ocCfg.durationBase ?? 1.5})${hasSciencePerk(state, "s6") ? ` × ${config.science?.perks?.s6OverdriveDurationMult ?? 2.0}` : ""}`,
            `Bonus(T0) = 1 + (T0 / ${ocCfg.bonusDivisor ?? 3})${hasSciencePerk(state, "s6") ? ` × ${config.science?.perks?.s6OverdriveBonusMult ?? 1.5}` : ""}`,
          ])),
          section("Reset & Persistence", `<p>Active Overclock reservation persists safely across Machine Learning and clears cleanly on Setup Optimization.</p>`),
        ].join("");
      },
    },
    {
      id: "crc-gadget",
      category: "devices",
      title: "CRC Gadget",
      keywords: "crc gadget unique production multiplier double energy",
      isDiscovered: (state) => isDevicesUnlocked(state),
      render: (state, config, resolver) => {
        const devMult = resolver ? resolver.resolve("devices.globalMultiplier", { state, config }) : calculateTotalDeviceMultiplier(state, config);
        const crcMult = calculateCrcMultiplier(state, config, devMult);
        const base = config.devices?.crcGadget?.productionMultiplier ?? 2;
        return [
          section("Purpose", `<p>Unique device that permanently amplifies your Cosmic Radiation Condenser's Energy output for the current Setup Optimization cycle.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Status", (state.devices?.crcGadget?.owned ?? 0) > 0 ? "Installed" : `Available (${formatEnergy(calculateDeviceCost("crcGadget", 0, config, state))})`],
            ["Base Multiplier", `${base.toFixed(2)}x`],
            ["Effective Multiplier", `${crcMult.toFixed(2)}x`],
          ])),
          section("Exact Formulas", formulaBlock([
            `CRC_Mult = 1 + (BaseMult − 1) × DeviceMultiplier`,
          ])),
        ].join("");
      },
    },
    {
      id: "capacitor",
      category: "devices",
      title: "Capacitor",
      keywords: "capacitor cascade energy multiplier flyback",
      isDiscovered: (state) => Boolean(state.unlocks?.capacitor || (state.computerLevel ?? 1) >= 2 || (state.devices?.capacitors ?? 0) > 0),
      render: (state, config, resolver) => {
        const owned = state.devices?.capacitors ?? 0;
        const devMult = resolver ? resolver.resolve("devices.globalMultiplier", { state, config }) : calculateTotalDeviceMultiplier(state, config);
        const mult = calculateCapacitorMultiplier(owned, config, devMult, state);
        const cCfg = config.devices?.capacitor ?? {};
        const hasFlyback = hasSciencePerk(state, "e2");
        return [
          section("Purpose", `<p>Amplifies Algorithm Improvement unit Energy strength, cascading that multiplier up to every higher algorithm tier.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Owned", formatInteger(owned)],
            ["Next Cost", formatEnergy(calculateDeviceCost("capacitor", owned, config, state))],
            ["Effective Multiplier", `${formatNumber(mult, 2)}x`],
            ["Scaling Mode", hasFlyback ? "Exponential Flyback (Science)" : `Linear (+${((cCfg.bonusPerUnit ?? 0.5) * 100).toFixed(0)}%/unit base)`],
          ])),
          section("Exact Formulas", formulaBlock([
            hasFlyback
              ? "Flyback exponential scaling applied via e2 (and e6/e8 when owned)"
              : `CapMult = 1 + ${cCfg.bonusPerUnit ?? 0.5} × Owned × DeviceMultiplier`,
          ])),
        ].join("");
      },
    },
    {
      id: "processor",
      category: "devices",
      title: "Processor",
      keywords: "processor study speed device multiplier 1 uJ",
      isDiscovered: (state) => Boolean(state.unlocks?.processor || (state.devices?.processors ?? 0) > 0 || big(state.peakEnergy ?? 0).gte(1e-6)),
      render: (state, config) => {
        const owned = state.devices?.processors ?? 0;
        const mult = calculateProcessorDeviceMultiplier(owned, config);
        const pCfg = config.devices?.processor ?? {};
        return [
          section("Purpose", `<p>Revealed at 1 µJ stored Energy. Each Processor boosts the effectiveness of all study speed-efficiency devices (Transistors, Microprocessor, and Overclocker).</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Owned", formatInteger(owned)],
            ["Next Cost", formatEnergy(calculateDeviceCost("processor", owned, config, state))],
            ["Processor Multiplier", `${mult.toFixed(2)}x (+${((pCfg.bonusPerUnit ?? 0.05) * 100).toFixed(1)}%/ea)`],
          ])),
          section("Exact Formulas", formulaBlock([
            `ProcessorMult = 1 + ${pCfg.bonusPerUnit ?? 0.05} × Owned`,
            "StudySpeedDeviceMult = SetupOptMult × ProcessorMult",
          ])),
        ].join("");
      },
    },
    {
      id: "ram",
      category: "devices",
      title: "RAM",
      keywords: "ram data aimp multiplier cap so1 setup optimization",
      isDiscovered: (state) => Boolean(state.unlocks?.ram || (state.facilityOptimizations ?? 0) >= 1 || (state.devices?.ram?.owned ?? 0) > 0),
      render: (state, config) => {
        const owned = state.devices?.ram?.owned ?? 0;
        const maxUseful = calculateRamMaxUsefulUnits(state, config);
        const bonus = calculateRamAImpBonus(state, config);
        const cap = calculateRamBonusCap(state, config);
        const rCfg = config.devices?.ram ?? {};
        return [
          section("Purpose", `<p>Unlocked at Setup Optimization 1 (SO1). Passively multiplies Algorithm Improvement Data contribution with zero Energy drain, helping accelerate Machine Learning.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            ["Owned / Max Useful", `${formatInteger(owned)} / ${formatInteger(maxUseful)}`],
            ["Current Bonus", `+${(bonus * 100).toFixed(1)}% (cap +${Math.round(cap * 100)}%)`],
            ["Next Cost", owned >= maxUseful && maxUseful > 0 ? "MAXED" : formatEnergy(calculateDeviceCost("ram", owned, config, state))],
          ])),
          section("Exact Formulas", formulaBlock([
            `Bonus = min(${cap}, ${rCfg.bonusPerUnit ?? 0.09} × Owned × SetupOptMult)`,
          ])),
          section("Reset & Persistence", `<p>RAM persists across Machine Learning and resets on Setup Optimization.</p>`),
        ].join("");
      },
    },
    {
      id: "statistics-display",
      category: "devices",
      title: "Statistics Display",
      keywords: "statistics display stats records permanent unlock",
      isDiscovered: (state) => isDevicesUnlocked(state),
      render: (state, config) => {
        const owned = ((state.devices?.statisticsDisplay?.owned ?? state.devices?.statisticsDisplay) ?? 0) >= 1;
        return [
          section("Purpose", `<p>Permanent unique upgrade unlocking the Facility Instrumentation & Records panel (Stats button).</p>`),
          section("Status", kvGrid([
            ["Status", owned ? "Installed (Permanent)" : `Available (${formatEnergy(calculateDeviceCost("statisticsDisplay", 0, config, state))})`],
          ])),
          section("Reset & Persistence", `<p>Once purchased, Statistics Display persists permanently across Machine Learning, Setup Optimization, Particle Synthesis, and Challenges.</p>`),
        ].join("");
      },
    },

    // ========================================================================
    // PRESTIGE LAYERS
    // ========================================================================
    {
      id: "machine-learning",
      category: "prestige",
      title: "Machine Learning (ML)",
      keywords: "machine learning soft reset ml facility level data",
      isDiscovered: () => true,
      render: (state, config) => {
        const lv = state.computerLevel ?? 1;
        const rawData = calculateAvailableData(state, config);
        const reqData = calculateRequiredDataForNextComputerLevel(lv, config, state);
        return [
          section("Purpose", `<p>Machine Learning is the first prestige layer. Each Facility Level makes every algorithm dramatically stronger and improves conversion yields across every tier.</p>`),
          section("How It Works", `<p>Accumulate enough Data (XP) from your current algorithms, then run Machine Learning to advance from Level ${lv} to Level ${lv + 1}. Your first Machine Learning (reaching Level 2) unlocks Devices, AutoCalculators, Capacitor, and Algorithm Recalculation.</p>`),
          section("Current Values", kvGrid([
            ["Current Facility Level", `Level ${lv}`],
            ["Available Data", `${formatNumber(rawData, rawData % 1 === 0 ? 0 : 1)} / ${formatInteger(reqData)}`],
            ["Conversion Efficiency", `${lv + 1}x → ${lv + 2}x per tier`],
            ["Total MLs Performed", formatInteger(state.stats?.totalMachineLearnings ?? 0)],
          ])),
          section("Reset & Persistence", `<p><strong>Resets:</strong> Owned algorithms, Study Levels, active study queues.<br><strong>Preserves:</strong> Stored Energy, Devices, Facility Level, and permanent unlocks.</p>`),
        ].join("");
      },
    },
    {
      id: "setup-optimization",
      category: "prestige",
      title: "Setup Optimization (SO)",
      keywords: "setup optimization facility optimization so hard reset device multiplier ram ared",
      isDiscovered: (state) => Boolean((state.computerLevel ?? 1) >= 3 || (state.stats?.highestComputerLevel ?? 1) >= 3 || (state.facilityOptimizations ?? 0) >= 1),
      render: (state, config) => {
        const so = state.facilityOptimizations ?? 0;
        const reqLv = calculateFacilityOptimizationRequirement(so, config);
        const curMult = calculateFacilityDeviceMultiplier(so, config);
        const nextMult = calculateFacilityDeviceMultiplier(so + 1, config);
        const foCfg = config.facilityOptimization ?? {};
        return [
          section("Purpose", `<p>Setup Optimization restructures your facility for permanently stronger devices and milestone unlocks while preserving your Facility Level.</p>`),
          section("Milestone Unlocks", `<p><strong>SO1:</strong> Unlocks RAM and increases your device effectiveness multiplier.<br><strong>SO2:</strong> Unlocks Algorithm Redesign (A.Red).${hasDisc(state, "backpropagator") ? `<br><strong>3,000 A.Red:</strong> Reveals Backpropagator.` : ""}</p>`),
          section("Current Values", kvGrid([
            ["Completed SOs", formatInteger(so)],
            ["Next Required Level", `Level ${reqLv} (Current: Level ${state.computerLevel ?? 1})`],
            ["Device Multiplier", `${curMult.toFixed(2)}x → ${nextMult.toFixed(2)}x`],
          ])),
          section("Exact Formulas", formulaBlock([
            `ReqLevel(S) = ${foCfg.initialLevelRequired ?? 6} + ${foCfg.levelIncrement ?? 3} × S`,
            `DeviceMult(S) = 1 + ${foCfg.deviceEffectCoefficient ?? 1.35} × ln(1 + S)`,
          ])),
          section("Reset & Persistence", `<p><strong>Resets:</strong> Stored Energy, algorithms, Study Levels, purchased hardware, RAM.<br><strong>Preserves:</strong> Facility Level, permanent SO multiplier, A.Rec unlock, Statistics Display${hasDisc(state, "particle-synthesis") ? ", Science, Quarks, and Power Cells" : ""}.</p>`),
        ].join("");
      },
    },
    {
      id: "particle-synthesis",
      category: "prestige",
      title: "Particle Synthesis",
      keywords: "particle synthesis sp quarks reset science era",
      isDiscovered: (state) => Boolean(state.science?.unlocked || (state.science?.synthesisCount ?? 0) > 0 || state.narrative?.synthTeaserUnlocked),
      render: (state, config) => {
        const preview = calculateSynthesisPreview(state, config);
        return [
          section("Purpose", `<p>Major prestige transition into the Science Era, converting your Stored Energy into permanent Science Points (SP) and Quarks (Q).</p>`),
          section("Current Preview", kvGrid([
            ["Syntheses Completed", formatInteger(state.science?.synthesisCount ?? 0)],
            ["Energy Threshold", formatEnergy(preview.threshold)],
            ["Pending SP Gain", `+${formatInteger(preview.spGain)} SP`],
            ["Pending Quarks Gain", `+${formatNumber(preview.quarksGain, 2)} Q`],
          ])),
          section("Reset & Persistence", `<p>Resets the Energy Era (including Facility Level, SO count, and standard hardware) and unlocks/retains Science Points, Quarks, Science Perks, Power Cells, Statistics Display, and completed Challenges.</p>`),
        ].join("");
      },
    },

    // ========================================================================
    // SCIENCE ERA (Strictly gated behind Science unlock)
    // ========================================================================
    {
      id: "science-points",
      category: "science",
      title: "Science Points (SP)",
      keywords: "science points sp perks allocation synthesis",
      isDiscovered: (state) => Boolean(state.science?.unlocked),
      render: (state) => {
        const total = state.science?.totalSp ?? 0;
        const used = computeBuildCost(state.science?.activePerks ?? []);
        return [
          section("Purpose", `<p>Permanent progression currency earned from Particle Synthesis and invested in the Science Tree.</p>`),
          section("Current Values", kvGrid([
            ["Historical Total SP", formatInteger(total)],
            ["Invested SP", formatInteger(used)],
            ["Available SP", formatInteger(Math.max(0, total - used))],
          ])),
        ].join("");
      },
    },
    {
      id: "science-tree",
      category: "science",
      title: "Science Tree & Active Perks",
      keywords: "science tree perks energy studies automation quantum",
      isDiscovered: (state) => Boolean(state.science?.unlocked),
      render: (state) => {
        const active = (state.science?.activePerks ?? [])
          .map((id) => SCIENCE_NODE_MAP.get(id))
          .filter(Boolean);
        return [
          section("Purpose", `<p>Allocate Science Points into permanent perks across specialized branches.</p>`),
          section(`Active Perks (${active.length})`, active.length > 0
            ? `<ul class="tes-mech-list">${active.map((n) => `<li><strong>${esc(n.name)}</strong> (${n.cost} SP): ${esc(n.description || n.summary || "")}</li>`).join("")}</ul>`
            : `<p class="muted">No perks allocated yet.</p>`),
        ].join("");
      },
    },
    {
      id: "quarks-quantum",
      category: "science",
      title: "Quarks & Quantum Effects",
      keywords: "quarks quantum branch q1 q2 q3 q4 q5",
      isDiscovered: (state) => Boolean(state.science?.unlocked && ((state.science?.totalSp ?? 0) >= 5 || big(state.science?.quarks ?? 0).gt(0))),
      render: (state, config) => {
        const qb = calculateQuantumBonuses(state.science?.quarks ?? 0, state, config);
        return [
          section("Purpose", `<p>Quarks are generated on Particle Synthesis at <code>floor(StoredEnergy / 100 GJ)</code> and empower Quantum perks based on your <strong>current</strong> spendable balance.</p>`),
          section("Current Values", kvGrid([
            ["Current Quarks (Q)", formatNumber(state.science?.quarks ?? 0, 2)],
            ["Lifetime Quarks", formatNumber(state.science?.lifetimeQuarks ?? 0, 2)],
            ["q1 Study Speed Mult", `${qb.q1StudyMult.toFixed(3)}x`],
            ["q2 Production Mult", `${qb.q2ProdMult.toFixed(3)}x`],
            ["q5 Device Cost Mult", `${qb.q5CostMult.toFixed(4)}x`],
          ])),
        ].join("");
      },
    },
    {
      id: "power-cells",
      category: "science",
      title: "Power Cells",
      keywords: "power cells capacity quark cost overflow decay",
      isDiscovered: (state) => Boolean(state.science?.unlocked && state.science?.decayActive),
      render: (state, config) => {
        const owned = state.science?.powerCells ?? 0;
        const maxCells = config.science?.powerCells?.maxCells ?? 48;
        const cap = calculatePowerCellCapacity(owned, config);
        const nextCost = owned < maxCells ? calculatePowerCellCost(owned, config) : null;
        return [
          section("Purpose", `<p>Permanent Quark-purchased upgrades that expand your protected Stored Energy capacity during the Science Era, preventing Overflow Decay up to that limit.</p>`),
          section("Current Values", kvGrid([
            ["Power Cells Owned", `${owned} / ${maxCells}`],
            ["Protected Capacity", formatEnergy(cap)],
            ["Next Power Cell Cost", nextCost ? `${formatNumber(nextCost, 0)} Q` : "MAXED"],
          ])),
        ].join("");
      },
    },
    {
      id: "overflow-decay",
      category: "science",
      title: "Overflow Decay",
      keywords: "overflow decay science era 1% capacity",
      isDiscovered: (state) => Boolean(state.science?.decayActive),
      render: (state, config) => {
        const rate = Number(config.science?.powerCells?.decayRate ?? 0.01);
        const cap = calculatePowerCellCapacity(state.science?.powerCells ?? 0, config);
        const excess = big(state.energy ?? 0).sub(cap);
        const loss = excess.gt(0) ? excess.mul(rate) : big(0);
        return [
          section("Purpose", `<p>Active only after your first Particle Synthesis. Stored Energy above your protected Power Cell capacity decays exponentially at ${(rate * 100).toFixed(2)}%/s.</p>`),
          section("Current Values", kvGrid([
            ["Protected Capacity", formatEnergy(cap)],
            ["Current Decay Loss", `-${formatRate(loss)}`],
            ["Era Decay Loss Total", formatEnergy(state.stats?.decayLossEra ?? 0)],
          ])),
          section("Exact Formulas", formulaBlock([
            `DecayRate = max(0, E − Capacity) × ${rate}`,
          ])),
        ].join("");
      },
    },
    {
      id: "automation-systems",
      category: "science",
      title: "Science Automation",
      keywords: "science automation interval autobuyer rules profiles",
      isDiscovered: (state) => Boolean(state.science?.unlocked && isAnyAutomationPerkOwned(state)),
      render: (state, config) => {
        const interval = getAutomationIntervalSeconds(state, config);
        return [
          section("Purpose", `<p>Rule-driven automation for purchases, transistor allocation, Machine Learning, Setup Optimization, and Backpropagation unlocked through the Science Tree.</p>`),
          section("Current Values", kvGrid([
            ["Master Toggle", state.scienceAutomation?.masterEnabled ? "Enabled" : "Disabled"],
            ["Cycle Interval", fmtDur(interval)],
            ["Cycles Executed", formatInteger(state.stats?.automation?.cyclesExecuted ?? 0)],
          ])),
        ].join("");
      },
    },
    {
      id: "presets",
      category: "science",
      title: "Device & Transistor Presets",
      keywords: "presets ec01 weights allocation slots",
      isDiscovered: (state) => Boolean(state.science?.unlocked && (isChallengeCompleted(state, "ec01") || isAnyAutomationPerkOwned(state))),
      render: (state) => {
        const slots = Array.isArray(state.devicePresets) ? state.devicePresets : [];
        return [
          section("Purpose", `<p>Reusable Transistor distribution templates using largest-remainder integer allocation, respecting Overclocker locks.</p>`),
          section("Configured Slots", kvGrid(slots.map((p, i) => [`Slot ${i + 1}: ${esc(p.name)}`, `${p.weights?.AImp ?? 0}/${p.weights?.AUpg ?? 0}/${p.weights?.ARec ?? 0}/${p.weights?.ARed ?? 0}`]))),
        ].join("");
      },
    },
    {
      id: "challenges",
      category: "science",
      title: "Energy Challenges (EC01–EC09)",
      keywords: "challenges ec01 ec02 ec03 ec04 ec05 ec06 ec07 ec08 ec09 rewards",
      isDiscovered: (state) => Boolean(state.challenges?.discovered || state.science?.unlocked),
      render: (state, config) => {
        const totalSp = Math.max(0, Math.floor(state.science?.totalSp ?? 0));
        const cfg = getChallengeConfig(config);
        const visible = ENERGY_CHALLENGES.filter((ch) => totalSp >= (cfg.tierUnlockSp[ch.tier] ?? 1) || isChallengeCompleted(state, ch.id));
        return [
          section("Purpose", `<p>Optional restriction runs that grant permanent rewards such as Device Presets, persistent AutoCalculators, Automatic Study Levels, and advanced Automation unlocks.</p>`),
          section("Discovered Challenges", visible.length > 0
            ? `<ul class="tes-mech-list">${visible.map((ch) => `<li><strong>${ch.code}: ${esc(ch.name)}</strong>${isChallengeCompleted(state, ch.id) ? " ✓" : ""} — ${esc(getChallengeGoalText(ch, config))}</li>`).join("")}</ul>`
            : `<p class="muted">Earn more Science Points to unlock challenge tiers.</p>`),
        ].join("");
      },
    },
    {
      id: "statistics",
      category: "reference",
      title: "Statistics & Telemetry",
      keywords: "statistics records metrics measurement playtime",
      isDiscovered: (state) => Boolean(((state.devices?.statisticsDisplay?.owned ?? state.devices?.statisticsDisplay) ?? 0) >= 1),
      render: (state) => {
        return [
          section("Purpose", `<p>Tracks lifetime and era-local metrics including playtime, ML/SO histories, peak Energy, and production breakdowns.</p>`),
          section("Current Snapshot", kvGrid([
            ["Total Playtime", formatDuration(state.stats?.gameTime ?? 0)],
            ["Highest Facility Level", `Level ${state.stats?.highestComputerLevel ?? state.computerLevel ?? 1}`],
            ["Total Energy Produced", formatEnergy(state.stats?.totalEnergyProduced ?? 0)],
            ["Total Purchases", formatInteger(state.stats?.totalPurchases ?? 0)],
          ])),
        ].join("");
      },
    },
  ];
}

export const MECHANICS_ARTICLES = Object.freeze(createArticleDefinitions());
export const MECHANICS_ARTICLE_MAP = new Map(MECHANICS_ARTICLES.map((a) => [a.id, a]));

export function reconstructDiscoveredMechanics(state, config = {}) {
  const discovered = new Set(Array.isArray(state?.mechanicsDiscovered) ? state.mechanicsDiscovered : []);
  for (const article of MECHANICS_ARTICLES) {
    if (article.isDiscovered(state, config)) {
      discovered.add(article.id);
    }
  }
  return Array.from(discovered);
}

export function syncDiscoveredMechanics(state, config = {}) {
  if (!state) return [];
  const next = reconstructDiscoveredMechanics(state, config);
  state.mechanicsDiscovered = next;
  return next;
}

export function getDiscoveredMechanicsArticles(state, config = {}) {
  const d = new Set(reconstructDiscoveredMechanics(state, config));
  return MECHANICS_ARTICLES.filter((a) => d.has(a.id));
}

export function renderMechanicsArticleHtml(articleId, state, config, resolver = null) {
  const article = MECHANICS_ARTICLE_MAP.get(articleId);
  if (!article) return `<p class="muted">${isPtBr() ? "Selecione uma mecânica na lista para ver os detalhes." : "Select a mechanic from the list to view details."}</p>`;
  const allowed = new Set(reconstructDiscoveredMechanics(state, config));
  if (!allowed.has(article.id)) {
    return `<p class="muted">${isPtBr() ? "Esta mecânica ainda não foi descoberta." : "This mechanic has not been discovered yet."}</p>`;
  }
  const tutPill = article.isTutorial
    ? `<span class="tes-mech-tutorial-pill">${esc(t("common.tutorial", null, "TUTORIAL"))}</span>`
    : "";
  return `
    <div class="tes-mech-article-head">
      <h3>${tutPill}${esc(getMechanicsArticleTitle(article))}</h3>
    </div>
    ${article.render(state, config, resolver)}
  `;
}

export function mapTooltipTopicToArticleId(topic = "") {
  const t = String(topic || "").toLowerCase();
  if (t.includes("energy-summary") || t.includes("stored_energy")) return "energy";
  if (t === "crc" || t === "crc_production") return "crc";
  if (t.includes("aimp") || t.includes("algorithmimprovement")) {
    if (t.includes("study-improve")) return "study-levels";
    if (t.includes("chip")) return "autocalculators";
    if (t.includes("transistor")) return "transistor-board";
    return "aimp";
  }
  if (t.includes("aupg") || t.includes("algorithmupgrade")) {
    if (t.includes("study-improve")) return "study-levels";
    if (t.includes("chip")) return "autocalculators";
    if (t.includes("transistor")) return "transistor-board";
    return "aupg";
  }
  if (t.includes("arec") || t.includes("algorithmrecalculation")) {
    if (t.includes("study-improve")) return "study-levels";
    if (t.includes("chip")) return "autocalculators";
    if (t.includes("transistor")) return "transistor-board";
    return "arec";
  }
  if (t.includes("ared") || t.includes("algorithmredesign")) {
    if (t.includes("study-improve")) return "study-levels";
    if (t.includes("chip")) return "autocalculators";
    if (t.includes("transistor")) return "transistor-board";
    return "ared";
  }
  if (t.includes("study-improve") || t.includes("study-level")) return "study-levels";
  if (t.includes("data") || t.includes("xp")) return "data-xp";
  if (t === "ml" || t.includes("machinelearning") || t.includes("machine_learning")) return "machine-learning";
  if (t === "fo" || t.includes("facilityoptimization") || t.includes("setupoptimization")) return "setup-optimization";
  if (t.includes("chip") || t.includes("autocalculator")) return "autocalculators";
  if (t.includes("board") || t.includes("transistor")) return "transistor-board";
  if (t.includes("micro")) return "microprocessor";
  if (t.includes("overclock")) return "overclocker";
  if (t.includes("crc-gadget") || t.includes("crcgadget") || t.includes("crc_gadget")) return "crc-gadget";
  if (t.includes("capacitor")) return "capacitor";
  if (t.includes("processor")) return "processor";
  if (t.includes("ram") || t.includes("harddisk")) return "ram";
  if (t.includes("backprop")) return "backpropagator";
  if (t.includes("statistics")) return "statistics-display";
  if (t.includes("science-sp")) return "science-points";
  if (t.includes("science-quark")) return "quarks-quantum";
  if (t.includes("devices-locked")) return "machine-learning";
  return "energy";
}
