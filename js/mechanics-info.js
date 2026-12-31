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
import { t, isPtBr, translateCopy, translateMessage } from "./i18n.js";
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
import { isDevicesUnlocked, isEnergyObjectiveRevealed, isMachineLearningRevealed } from "./state.js";
import { getHotkey } from "./hotkeys.js";
import { OFFLINE_ACCURACIES, DEFAULT_OFFLINE_ACCURACY, getOfflineMaxSeconds } from "./offline-settings.js";
import {
  calculateAlgorithmStrengths,
  calculatePlayedTimeStudyMultiplier,
  getDirectMicroMultiplierForTarget,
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
  const ptTitles = {
    "Purpose": "Objetivo",
    "How It Works": "Como Funciona",
    "Current Values & Active Modifiers": "Valores Atuais e Modificadores Ativos",
    "Current Values": "Valores Atuais",
    "Current Parameters": "Parâmetros Atuais",
    "Current Settings": "Configurações Atuais",
    "Current Preview": "Prévia Atual",
    "Current Snapshot": "Resumo Atual",
    "Current Data Contribution Table": "Tabela de Contribuição de Dados Atual",
    "Current Prices & Status": "Preços e Status Atuais",
    "Upcoming Level Requirements": "Próximos Requisitos de Nível",
    "Exact Formulas": "Fórmulas Exatas",
    "Related Systems": "Sistemas Relacionados",
    "Strategy": "Estratégia",
    "Reset & Persistence": "O que reinicia e o que é mantido",
    "Controls": "Controles",
    "Save Management": "Gerenciamento de Saves",
    "Status": "Status",
    "Milestone Unlocks": "Desbloqueios de Marcos",
    "Configured Slots": "Slots Configurados",
    "Discovered Challenges": "Desafios Descobertos",
  };
  let displayTitle = title;
  if (isPtBr()) {
    displayTitle = ptTitles[title] || (title.startsWith("Active Perks (") ? title.replace("Active Perks (", "Vantagens Ativas (") : title);
  }
  return `
    <div class="tes-mech-section">
      <h4>${displayTitle}</h4>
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
  return `<button type="button" class="tes-mech-inline-link" data-mech-action="select" data-article="${esc(id)}">${esc(translateCopy(label))}</button>`;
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
          <p>${t("tut.gettingStarted.p3", null, "<strong>Your first objective: improve the algorithm.</strong>")}</p>
          <p>${t("tut.gettingStarted.p4", null, "Use the \"?\" buttons or the Mechanics Guide to learn more.")}</p>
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
        const convNum = calculateEffectiveConversionFactor(state, config);
        const conv = formatInteger(convNum);
        const ramBonus = calculateRamAImpBonus(state, config);
        const s3Mult = hasSciencePerk(state, "s3") ? (config.science?.perks?.s3ConversionDataMult ?? 1.5) : 1;
        const inData = convNum * (config.dataXP?.aImpData ?? 1) * (1 + ramBonus) * s3Mult;
        const outData = (config.dataXP?.aUpgData ?? 9) * s3Mult;
        const tradeOffNote = outData >= inData
          ? t("tut.energyOrData.p3Mod", null, "With your current modifiers, converting algorithms no longer reduces your available Data. <strong>More Energy means better Devices. More Data means faster leveling.</strong>")
          : t("tut.energyOrData.p3", null, "However, converting algorithms also reduces your available Data.");
        return `
          <div class="tes-mech-tutorial-body">
            <p>${t("tut.energyOrData.p1", null, "Machine Learning resets your Studies but makes your algorithms more powerful.")}</p>
            <p>${t("tut.energyOrData.p2", { conv }, `Each higher-tier Study consumes ${conv} algorithms from the previous tier but generates significantly more Energy. The higher your Facility Level, the greater this advantage becomes.`)}</p>
            <p>${tradeOffNote}</p>
            ${outData >= inData ? "" : `<p>${t("tut.energyOrData.p4b", null, "<strong>More Energy means better Devices. More Data means faster leveling.</strong>")}</p>`}
            <p>${t("tut.energyOrData.p5", null, "Finding the right balance at each moment is up to you.")}</p>
            <p>${t("tut.energyOrData.p4", null, "Use the \"?\" buttons or the Mechanics Guide to learn more.")}</p>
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
          <p>${t("tut.infrastructure.p6", null, "Experiment with different setups and use the \"?\" buttons or the Mechanics Guide to learn more.")}</p>
        </div>
        ${renderTutorialFooter(state)}
      `,
    },
    {
      id: "tutorial-beyond-ml",
      tutorialKey: "beyondMl",
      isTutorial: true,
      category: "tutorials",
      title: "Beyond Machine Learning",
      keywords: "tutorial setup optimization facility level",
      isDiscovered: (state) => Boolean(state?.discovery?.tutorialsUnlocked?.beyondMl),
      render: (state) => `
        <div class="tes-mech-tutorial-body">
          <p>${t("tut.beyond.p1", null, "By now, you've realized that reaching the stored Energy target won't be an easy task. You need to improve your system and choose good strategies. This is TES: unlike a clicker idle game where you simply follow the script, here you have the power to create the script.")}</p>
          <p>${t("tut.beyond.p2", null, "To help you along the way, you can perform Setup Optimizations (SOs). The first requires level 6, and each subsequent SO will require three additional levels.")}</p>
          <p>${t("tut.beyond.p3", null, "An SO resets all your current progress except your level, but provides a huge boost to your Devices' performance, allowing you to reach much further.")}</p>
          <p>${t("tut.beyond.p4", null, "<strong>Your next objective: Perform an SO.</strong>")}</p>
        </div>
        ${renderTutorialFooter(state)}
      `,
    },
    {
      id: "tutorial-transistors",
      tutorialKey: "transistors",
      isTutorial: true,
      category: "tutorials",
      title: "Transistors",
      keywords: "tutorial transistors board install reassign allocate aimp speed",
      isDiscovered: (state) => Boolean(state?.discovery?.tutorialsUnlocked?.transistors || state?.discovery?.firstTransistorBoardGranted || state?.devices?.transistorBoard?.owned),
      render: (state) => `
        <div class="tes-mech-tutorial-body">
          <p>${t("tut.transistors.p1", null, "Your Transistor Board comes with one <strong>Transistor</strong>, already installed on Algorithm Improvement!")}</p>
          <p>${t("tut.transistors.p2", null, "Transistors accelerate the Studies they're installed on.")}</p>
          <p>${t("tut.transistors.p3", null, "Buy more using <strong>Install Transistor</strong> in the Energy tab and use the Transistor Board's <strong>Reassign</strong> controls to move them between Studies.")}</p>
          <p>${t("tut.transistors.p4", null, "<strong>Experiment with different allocations.</strong> Your best setup depends on what you're trying to achieve.")}</p>
          <p>${t("tut.transistors.p5", null, "Use the <strong>\"?\"</strong> buttons or the <strong>Mechanics Guide</strong> to learn more.")}</p>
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
        const objectiveRevealed = isEnergyObjectiveRevealed(state);
        const decayActive = Boolean(state.science?.decayActive);
        const cap = decayActive ? calculatePowerCellCapacity(state.science?.powerCells ?? 0, config) : null;
        const decayRate = Number(config.science?.powerCells?.decayRate ?? 0.01);
        const excess = decayActive && cap ? big(state.energy ?? 0).sub(cap) : big(0);
        const decayPerSec = decayActive && excess.gt(0) ? excess.mul(decayRate) : big(0);
        const net = gross.sub(decayPerSec);
        const pt = isPtBr();
        const related = [linkTo("crc", "Cosmic Radiation Condenser"), linkTo("aimp", "Algorithm Improvement")];
        if (hasDisc(state, "autocalculators")) related.push(linkTo("autocalculators", "AutoCalculators"));
        if (hasDisc(state, "machine-learning")) related.push(linkTo("machine-learning", "Machine Learning"));
        if (decayActive) related.push(linkTo("overflow-decay", pt ? "Decaimento por Excedente" : "Overflow Decay"));
        return [
          section("Purpose", !objectiveRevealed ? (pt ? "<p>O CRC usa seus algoritmos para produzir Energia.</p>" : "<p>The CRC uses your algorithms to produce Energy.</p>") : pt
            ? `<p>Energia é o recurso principal da Era da Energia. Os Estudos geram Energia através do Cosmic Radiation Condenser, e você gasta Energia em Dispositivos para automatizar pesquisas e acelerar o avanço até a meta de Energia Necessária.</p>`
            : `<p>Energy is the primary currency of the Energy Era. Studies generate Energy through the Cosmic Radiation Condenser, and you spend Energy on Devices to automate research and accelerate progression toward the Required Energy milestone.</p>`),
          section("How It Works", !objectiveRevealed ? (pt ? "<p>A taxa do CRC indica quanta Energia é produzida por segundo. Essa produção se acumula no seu saldo.</p>" : "<p>The CRC rate shows how much Energy you produce per second. That production adds to your balance.</p>") : pt
            ? `<p>A cada tick da simulação, a Energia líquida por segundo é adicionada à sua Energia Armazenada. Durante a primeira Era da Energia, a Energia se acumula sem decaimento. Ao atingir a meta de Energia Necessária (<code>${formatEnergy(eraTarget)}</code>), a próxima camada da simulação é liberada.</p>`
            : `<p>Every simulation tick adds net Energy per second to your Stored Energy balance. During the first Energy Era, Stored Energy accumulates without decay. Once you reach the Required Energy target (<code>${formatEnergy(eraTarget)}</code>), the next major simulation layer opens.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Energia Armazenada" : "Stored Energy", formatEnergy(state.energy ?? 0)],
            [pt ? "Produção Bruta" : "Gross Production", formatRate(gross)],
            [pt ? "Produção Líquida" : "Net Production", `${net.gte(0) ? (formatRate(net).startsWith("+") ? "" : "+") : ""}${formatRate(net)}`],
            ...(objectiveRevealed ? [[pt ? "Meta da Era da Energia" : "Energy Era Target", `${formatEnergy(eraTarget)} (${eraPct.toFixed(1)}%)`]] : []),
            ...(decayActive
              ? [[pt ? "Capacidade Protegida" : "Protected Capacity", formatEnergy(cap)], [pt ? "Decaimento por Excedente" : "Overflow Decay", `-${formatRate(decayPerSec)}`]]
              : [[pt ? "Decaimento por Excedente" : "Overflow Decay", pt ? "Inativo na 1ª Era da Energia" : "Inactive in 1st Energy Era"]]),
          ])),
          section("Exact Formulas", formulaBlock([
            `Gross = AP${hasDisc(state, "crc-gadget") ? " × CRC_Mult" : ""}${hasDisc(state, "backpropagator") ? " × Backprop_Mult" : ""}${hasDisc(state, "science-tree") ? " × Science_Mults" : ""}`,
            "Net = Gross − OverflowDecay",
            ...(objectiveRevealed ? ["Progress = ln(1 + E / 1e-12) / ln(1 + Target / 1e-12)"] : []),
            ...(decayActive ? ["OverflowDecay = max(0, E − Capacity) × " + decayRate] : []),
          ])),
          section("Related Systems", `<p>${related.join(" · ")}</p>`),
          section("Strategy", pt
            ? `<p>Concentre-se em construir uma base sólida de algoritmos no início e, assim que os Dispositivos desbloquearem, converta o excesso de Energia em automação e melhorias de velocidade. Evite acumular Energia parada quando um bom multiplicador já estiver acessível.</p>`
            : `<p>Focus on building a steady algorithm base early, then convert excess Energy into automation and speed upgrades as soon as Devices unlock. Don't sit on unspent Energy once a meaningful multiplier becomes affordable.</p>`),
          section("Reset & Persistence", pt
            ? `<p>A Energia Armazenada é preservada no Machine Learning, mas volta a 0 no Setup Optimization${hasDisc(state, "particle-synthesis") ? " e na Síntese de Partículas" : ""}.</p>`
            : `<p>Stored Energy is preserved across Machine Learning, but resets to 0 on Setup Optimization${hasDisc(state, "particle-synthesis") ? " and Particle Synthesis" : ""}.</p>`),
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
        const pt = isPtBr();
        const related = [linkTo("energy", pt ? "Energia e Produção" : "Energy & Production"), linkTo("aimp", "Algorithm Improvement")];
        if (hasDisc(state, "crc-gadget")) related.push(linkTo("crc-gadget", "CRC Gadget"));
        if (hasDisc(state, "capacitor")) related.push(linkTo("capacitor", "Capacitor"));
        return [
          section("Purpose", pt
            ? `<p>O Cosmic Radiation Condenser transforma diretamente seu Desempenho Algorítmico (AP) total em produção de Energia por segundo.</p>`
            : `<p>The Cosmic Radiation Condenser turns your total Algorithm Performance (AP) directly into Energy production every second.</p>`),
          section("How It Works", pt
            ? `<p>Cada algoritmo que você possui contribui com sua força unitária atual para o AP. O CRC soma todos os níveis de algoritmos e aplica multiplicadores de produção como o CRC Gadget${hasDisc(state, "backpropagator") ? ", Backpropagation" : ""}${hasDisc(state, "science-tree") ? " e vantagens de Ciência" : ""}.</p>`
            : `<p>Each owned algorithm contributes its current unit strength to AP. The CRC sums all algorithm tiers together and applies production multipliers such as the CRC Gadget${hasDisc(state, "backpropagator") ? ", Backpropagation," : ""}${hasDisc(state, "science-tree") ? " and Science perks" : ""}.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Nível da Instalação" : "Facility Level", `${pt ? "Nível" : "Level"} ${compLevel}`],
            [pt ? "Desempenho Algorítmico (AP)" : "Algorithm Performance (AP)", formatRate(ap)],
            [pt ? "Multiplicador do CRC Gadget" : "CRC Gadget Multiplier", `${formatNumber(crcMult, 2)}x (${hasGadget ? (pt ? "Ativo" : "Active") : (pt ? "Não Instalado" : "Not Installed")})`],
            [pt ? "Taxa Bruta Final" : "Final Gross Rate", formatRate(gross)],
          ])),
          section("Exact Formulas", formulaBlock([
            "AP = Σ (Owned[tier] × UnitStrength[tier])",
            "CRC_Mult = 1 + (BaseMult − 1) × DeviceMultiplier",
            "Gross = AP × CRC_Mult (before higher-order multipliers)",
          ])),
          section("Related Systems", `<p>${related.join(" · ")}</p>`),
          section("Reset & Persistence", pt
            ? `<p>O CRC fica sempre ativo. O AP que o alimenta é zerado quando Machine Learning ou Setup Optimization reinicia os algoritmos.</p>`
            : `<p>The CRC itself is permanently active. Its input AP resets whenever algorithms reset (Machine Learning and Setup Optimization).</p>`),
        ].join("");
      },
    },
    {
      id: "data-xp",
      category: "core",
      title: "Data (XP) & Facility Levels",
      keywords: "data xp facility level computer level machine learning requirement curve",
      isDiscovered: isMachineLearningRevealed,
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

        const pt = isPtBr();
        const nextRows = [];
        for (let lv = compLevel; lv < compLevel + 4; lv += 1) {
          nextRows.push([`ML${lv} → ML${lv + 1}`, `${formatInteger(calculateRequiredDataForNextComputerLevel(lv, config, state))} ${pt ? "Dados" : "Data"}`]);
        }

        return [
          section("Purpose", pt
            ? `<p>Dados (XP) representam o conhecimento computacional armazenado nos seus algoritmos atuais. Acumular Dados suficientes permite executar o Machine Learning para avançar seu Nível da Instalação.</p>`
            : `<p>Data (XP) represents the computational knowledge stored in your currently owned algorithms. Accumulating enough Data lets you perform Machine Learning to advance your Facility Level.</p>`),
          section("How It Works", pt
            ? `<p>Os Dados vêm diretamente do seu inventário atual de algoritmos — não são gastos separadamente ao converter. Algoritmos inferiores normalmente são convertidos em maior produção de Energia ao custo de menos Dados totais, salvo quando modificadores desbloqueados compensam isso.</p>`
            : `<p>Data is derived directly from your current algorithm inventory—not spent separately when converting. Lower-tier algorithms normally convert into higher total Energy output at the cost of lower total Data unless unlocked modifiers compensate.</p>`),
          section("Current Data Contribution Table", `
            <table class="tes-mech-table">
              <thead><tr><th>${pt ? "Algoritmo" : "Algorithm"}</th><th>${pt ? "Dados / Unid." : "Data / Unit"}</th><th>${pt ? "Qtd." : "Owned"}</th></tr></thead>
              <tbody>
                ${tiers.map(([n, d, o]) => `<tr><td>${n}</td><td class="tabular">${d}</td><td class="tabular">${o}</td></tr>`).join("")}
              </tbody>
            </table>
          `),
          section("Upcoming Level Requirements", kvGrid([
            [pt ? "Dados Atuais" : "Current Data", `${formatNumber(rawData, rawData % 1 === 0 ? 0 : 1)} ${pt ? "Dados" : "Data"}`],
            [pt ? "Próximo Requisito" : "Next Requirement", `${formatInteger(reqData)} ${pt ? "Dados" : "Data"}`],
            ...nextRows,
          ])),
          section("Exact Formulas", formulaBlock([
            `Data = (AImp×1${hasRam ? "×(1+RAM)" : ""} + AUpg×9${hasDisc(state, "arec") || state.unlocks?.ARec ? " + ARec×81" : ""}${hasDisc(state, "ared") || state.unlocks?.ARed ? " + ARed×729" : ""})${s3Mult !== 1 ? ` × ${s3Mult}` : ""}`,
            `Poly(L) = ceil(${mlCfg.baseRequirement ?? 281} + ${mlCfg.scaleMultiplier ?? 2304} × (L − 1)^${mlCfg.powerExponent ?? 1.6643485138})`,
            `Exp(L) for L > ${mlCfg.xpExponentialStartLevel ?? 6}: ceil(Poly(${mlCfg.xpExponentialStartLevel ?? 6}) × ${mlCfg.xpGrowthFactor ?? 2.1}^(L − ${mlCfg.xpExponentialStartLevel ?? 6}))`,
            ...(compLevel >= 7 || hasS9 || hasS5 ? [
              `Pressure(L) = max(${mlCfg.earlyPressureCoeff ?? 0.55}×√max(0, L−${mlCfg.earlyPressureStartLevel ?? 7}), x×min(1, x/${mlCfg.latePressureRampLevels ?? 3})) where x = max(0, L−${mlCfg.latePressureStartLevel ?? 9})`,
              `Req(L) = ceil(Base(L) × ${mlCfg.latePressureFactor ?? 99}^(Pressure(L)${hasS9 ? ` × ${config.science?.perks?.s9LateXpExponentMult ?? 0.8}` : ""}))${hasS5 ? ` × ${config.science?.perks?.s5MlRequirementMult ?? 0.75}` : ""}`,
            ] : []),
          ])),
          section("Strategy", pt
            ? `<p>Ao buscar Energia para Dispositivos, converta para algoritmos de nível superior. Quando estiver perto de executar o Machine Learning, pause as conversões para que seus Dados disponíveis preencham a barra mais rápido.</p>`
            : `<p>When pushing Energy for devices, convert upward into higher-tier algorithms. When preparing to Machine Learn, pause upward conversions near the target so your available Data fills efficiently.</p>`),
          section("Reset & Persistence", pt
            ? `<p>Os Dados voltam a zero sempre que os algoritmos são reiniciados. Machine Learning e Setup Optimization mantêm o nível da instalação.</p>`
            : `<p>Current Data resets to 0 whenever your algorithms reset. Your Facility Level persists across Machine Learning and Setup Optimization.</p>`),
        ].join("");
      },
    },
    {
      id: "offline-progression",
      category: "core",
      title: "Offline Progression",
      keywords: "offline away recovery simulation cap time accuracy precisão",
      isDiscovered: () => true,
      render: (_state, config) => {
        const maxSeconds = getOfflineMaxSeconds(config);
        const pt = isPtBr();
        const number = new Intl.NumberFormat(pt ? "pt-BR" : "en", { maximumFractionDigits: 2 });
        const seconds = (ms) => `${number.format(ms / 1000)} s`;
        return [
          section("Purpose", pt
            ? `<p>Sua instalação continua operando de forma determinística enquanto a aba está fechada, concedendo Energia e conclusões automáticas de Estudos quando você retorna.</p>`
            : `<p>Your facility continues operating deterministically while the game tab is closed, awarding Energy and automated study completions when you return.</p>`),
          section("How It Works", pt
            ? `<p>Ao voltar ao jogo, a simulação recupera o tempo de ausência com 100% de eficiência, até o limite de 7 dias (168 horas). A precisão pode ser alterada nas Configurações. Intervalos menores podem aumentar o tempo de carregamento. Quando a produção é constante, a simulação pode avançar diretamente para o resultado.</p>`
            : `<p>When you return, offline progression runs at 100% efficiency for up to 7 days (168 hours). You can choose the accuracy in Settings. Smaller intervals may increase loading time. When production is steady, the simulation can calculate the result directly.</p>`),
          section("Current Parameters", kvGrid([
            [pt ? "Janela máxima offline" : "Maximum offline window", `${number.format(maxSeconds / 3600)} h`],
            ...Object.entries(OFFLINE_ACCURACIES).map(([id, profile]) => {
              const label = t(`settings.offlineAccuracy.${id}`, null, profile.label);
              const defaultLabel = id === DEFAULT_OFFLINE_ACCURACY ? (pt ? " (padrão)" : " (default)") : "";
              const interval = profile.firstDayMs === profile.laterMs
                ? `${seconds(profile.firstDayMs)} ${pt ? "durante toda a simulação" : "throughout"}`
                : `${seconds(profile.firstDayMs)} ${pt ? "nas primeiras 24 h" : "for the first 24 h"} · ${seconds(profile.laterMs)} ${pt ? "depois" : "afterward"}`;
              return [label + defaultLabel, interval];
            }),
          ])),
          section("Exact Formulas", formulaBlock([
            "SimulatedTime = min(max(0, (now − lastSavedAt) / 1000), maxOfflineSeconds)",
          ])),
          section("Reset & Persistence", pt
            ? `<p>A opção de precisão é salva entre sessões e mantida ao reiniciar o progresso. A simulação continua processando a automação, os ciclos dos AutoCalculators, o Overclock, os cronômetros dos desafios, os reinícios de progressão e o Decaimento por Excedente.</p>`
            : `<p>Your accuracy setting is saved across sessions and resets. The simulation continues to process automation, AutoCalculator cycles, Overclock, challenge timers, progression resets, and Overflow Decay.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Referência de atalhos de teclado/mobile, formatação numérica, temas visuais, salvamento automático e exportação/importação de saves.</p>`
            : `<p>Reference for keyboard/mobile hotkeys, number formatting, visual themes, autosaving, and save portability.</p>`),
          section("Controls", kvGrid([
            [pt ? `Segure ${getHotkey(state, "A")}` : `Hold ${getHotkey(state, "A")}`, pt ? "Estudar Algorithm Improvement continuamente" : "Continuously study Algorithm Improvement"],
            ...(state.unlocks?.AUpg ? [[pt ? `Segure ${getHotkey(state, "U")}` : `Hold ${getHotkey(state, "U")}`, pt ? "Estudar Algorithm Upgrade continuamente" : "Continuously study Algorithm Upgrade"]] : []),
            ...(hasDisc(state, "arec") || state.unlocks?.ARec ? [[pt ? `Segure ${getHotkey(state, "R")}` : `Hold ${getHotkey(state, "R")}`, pt ? "Estudar Algorithm Recalculation continuamente" : "Continuously study Algorithm Recalculation"]] : []),
            ...(hasDisc(state, "ared") || state.unlocks?.ARed ? [[pt ? `Segure ${getHotkey(state, "G")}` : `Hold ${getHotkey(state, "G")}`, pt ? "Estudar Algorithm Redesign continuamente" : "Continuously study Algorithm Redesign"]] : []),
            ...(hasDisc(state, "transistor-board") ? [[pt ? `Pressione / Segure ${getHotkey(state, "T")}` : `Press / Hold ${getHotkey(state, "T")}`, pt ? "Instalar Transistor em AImp" : "Install Transistor into A.Imp"]] : []),
            ...(isMachineLearningRevealed(state) ? [[pt ? `Pressione ${getHotkey(state, "M")}` : `Press ${getHotkey(state, "M")}`, pt ? "Executar Machine Learning quando pronto" : "Run Machine Learning when ready"]] : []),
          ])),
          section("Current Settings", kvGrid([
            [pt ? "Notação" : "Notation", notation],
            [pt ? "Tema" : "Theme", theme],
            [pt ? "Intervalo de Autosave" : "Autosave Interval", autosave > 0 ? `${autosave}s` : (pt ? "Desligado" : "Off")],
            [pt ? "Barra de Atalhos Móvel" : "Mobile Hotkey Bar", state.settings?.showMobileHotkeys !== false ? (pt ? "Visível" : "Visible") : (pt ? "Oculta" : "Hidden")],
          ])),
          section("Save Management", pt
            ? `<p>Seu save fica armazenado localmente no navegador com backup automático rotativo. Você pode exportar/importar arquivos <code>.json</code> ou códigos de save <code>TES1:...</code> com soma de verificação quando quiser nas Configurações.</p>`
            : `<p>Your save is stored locally in the browser with an automatic rotating backup. You can export/import <code>.json</code> files or <code>TES1:...</code> checksummed save codes anytime from Settings.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>A base do seu sistema computacional. Cada Improvement gera Energia, contribui com Dados base e serve de insumo para Algorithm Upgrades.</p>`
            : `<p>The foundation of your computational system. Each Improvement generates Energy and contributes base Data, and serves as the input for Algorithm Upgrades.</p>`),
          section("How It Works", pt
            ? `<p>AImp não exige recursos de entrada para ser estudado. Clique em Estudar (ou segure <code>${getHotkey(state, "A")}</code>). Níveis da Instalação mais altos multiplicam diretamente a força de produção de AImp.</p>`
            : `<p>A.Imp requires no input resources to study. Click Study (or hold <code>${getHotkey(state, "A")}</code>) to queue research. Higher Facility Levels multiply A.Imp output strength directly.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Quantidade" : "Owned", formatInteger(owned)],
            [pt ? "Energia por Unidade" : "Unit Energy Strength", `${formatEnergy(s.AImp)}/s`],
            [pt ? "Contribuição Total" : "Total Contribution", `${formatEnergy(big(s.AImp).mul(owned))}/s`],
            [pt ? "Dados por Unidade" : "Data per Unit", `${formatNumber(unitData, unitData % 1 === 0 ? 0 : 2)} ${pt ? "Dados" : "Data"}`],
            [pt ? "Duração / Velocidade" : "Study Duration / Speed", `${fmtDur(dur)} (${spd.toFixed(2)}x)`],
          ])),
          section("Exact Formulas", formulaBlock([
            `Strength_AImp = ${formatEnergy(baseStr)} × L${hasCap ? " × CapacitorMult" : ""}`,
            `Data_AImp = ${config.dataXP?.aImpData ?? 1}${hasRam ? " × (1 + RAM_Bonus)" : ""}${s3Mult !== 1 ? ` × ${s3Mult}` : ""}`,
          ])),
          section("Reset & Persistence", pt
            ? `<p>AImp e seu Nível de Estudo voltam a zero após Machine Learning, Setup Optimization${hasDisc(state, "particle-synthesis") ? " e Síntese de Partículas" : ""}.</p>`
            : `<p>Owned A.Imp and Study Levels reset on Machine Learning, Setup Optimization${hasDisc(state, "particle-synthesis") ? ", and Particle Synthesis" : ""}.</p>`),
        ].join("");
      },
    },
    {
      id: "aupg",
      category: "studies",
      title: "Algorithm Upgrade (A.Upg)",
      keywords: "aupg algorithm upgrade conversion tier 2 data energy",
      isDiscovered: (state) => Boolean(state.unlocks?.AUpg),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Converte Algorithm Improvements em um nível de algoritmo muito mais forte que acelera a produção de Energia.</p>`
            : `<p>Converts Algorithm Improvements into a significantly stronger algorithm tier that accelerates Energy production.</p>`),
          section("How It Works", pt
            ? `<p>Cada estudo concluído consome <strong>${conv} AImp</strong> e produz <strong>1 AUpg</strong>. A força unitária sempre usa o fator de referência (${refConv}), portanto descontos de conversão nunca reduzem a potência individual.</p>`
            : `<p>Each completed study consumes <strong>${conv} A.Imp</strong> and produces <strong>1 A.Upg</strong>. Note that unit output strength always uses the reference factor (${refConv}), so conversion discounts never reduce unit power.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Quantidade" : "Owned", formatInteger(owned)],
            [pt ? "Custo de Conversão" : "Conversion Cost", `${conv} AImp`],
            [pt ? "Energia por Unidade" : "Unit Energy Strength", `${formatEnergy(s.AUpg)}/s`],
            [pt ? "Ganho de Energia vs Insumos" : "Energy Gain vs Inputs", `${((big(s.AUpg).div(big(s.AImp).mul(conv))).toNumber()).toFixed(2)}x`],
            [pt ? "Variação de Dados / Conversão" : "Data Change per Conversion", `${formatNumber(inData, inData % 1 === 0 ? 0 : 1)} → ${formatNumber(outData, outData % 1 === 0 ? 0 : 1)} ${pt ? "Dados" : "Data"}`],
            [pt ? "Duração do Estudo" : "Study Duration", fmtDur(dur)],
          ])),
          section("Exact Formulas", formulaBlock([
            `Strength_AUpg = Strength_AImp × ${refConv} × (L + 1)`,
            `InputCost = ${conv} AImp`,
            `NetData = OutData − InData = ${formatNumber(outData - inData, 2)} Data`,
          ])),
          section("Strategy", pt
            ? `<p>Converter aumenta drasticamente a produção de Energia em Níveis da Instalação mais altos. Se a conversão atualmente reduzir seus Dados, pause-a perto de uma meta de Machine Learning.</p>`
            : `<p>Converting boosts Energy production dramatically at higher Facility Levels. If converting currently decreases your Data, pause upgrades briefly right before a Machine Learning threshold.</p>`),
          section("Reset & Persistence", pt
            ? `<p>AUpg e seu Nível de Estudo voltam a zero após Machine Learning e reinícios de camadas superiores.</p>`
            : `<p>Owned A.Upg and Study Levels reset on Machine Learning and higher resets.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>O terceiro tipo de algoritmo é liberado quando você acumula 12 Algorithm Upgrades pela primeira vez em uma partida normal. Converte Upgrades em algoritmos mais fortes.</p>`
            : `<p>The third algorithm tier unlocks the first time you hold 12 Algorithm Upgrades in a normal run. It converts Upgrades into a much stronger computation tier.</p>`),
          section("How It Works", pt
            ? `<p>Cada estudo consome <strong>${conv} AUpg</strong> e produz <strong>1 ARec</strong>. A força unitária de Energia escala a partir de AUpg usando o fator de referência (${refConv}) × (L + 1).</p>`
            : `<p>Each study consumes <strong>${conv} A.Upg</strong> and produces <strong>1 A.Rec</strong>. Unit Energy strength cascades upward from A.Upg using the reference factor (${refConv}) × (L + 1).</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Quantidade" : "Owned", formatInteger(owned)],
            [pt ? "Custo de Conversão" : "Conversion Cost", `${conv} AUpg`],
            [pt ? "Energia por Unidade" : "Unit Energy Strength", `${formatEnergy(s.ARec)}/s`],
            [pt ? "Variação de Dados / Conversão" : "Data Change per Conversion", `${formatNumber(inData, inData % 1 === 0 ? 0 : 1)} → ${formatNumber(outData, outData % 1 === 0 ? 0 : 1)} ${pt ? "Dados" : "Data"}`],
            [pt ? "Duração do Estudo" : "Study Duration", fmtDur(dur)],
          ])),
          section("Exact Formulas", formulaBlock([
            `Strength_ARec = Strength_AUpg × ${refConv} × (L + 1)`,
            `InputCost = ${conv} AUpg`,
            `NetData = ${formatNumber(outData - inData, 2)} Data`,
          ])),
          section("Reset & Persistence", pt
            ? `<p>ARec permanece desbloqueado após Machine Learning, Setup Optimization e Síntese de Partículas. Desafios usam as próprias regras de desbloqueio.</p>`
            : `<p>A.Rec stays unlocked through Machine Learning, Setup Optimization, and Particle Synthesis. Challenge runs follow their own unlock rules.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Algoritmo de quarto nível, desbloqueado no Setup Optimization 2 (SO2). Converte Algorithm Recalculations em unidades Redesign de alta eficiência.</p>`
            : `<p>Fourth-tier algorithm unlocked at Setup Optimization 2 (SO2). Converts Algorithm Recalculations into high-efficiency Redesign units.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Quantidade" : "Owned", formatInteger(owned)],
            [pt ? "Custo de Conversão" : "Conversion Cost", `${conv} ARec`],
            [pt ? "Energia por Unidade" : "Unit Energy Strength", `${formatEnergy(s.ARed)}/s`],
            [pt ? "Variação de Dados / Conversão" : "Data Change per Conversion", `${formatNumber(inData, inData % 1 === 0 ? 0 : 1)} → ${formatNumber(outData, outData % 1 === 0 ? 0 : 1)} ${pt ? "Dados" : "Data"}`],
            [pt ? "Duração do Estudo" : "Study Duration", fmtDur(dur)],
          ])),
          section("Exact Formulas", formulaBlock([
            `Strength_ARed = Strength_ARec × ${refConv} × (L + 1)`,
            `InputCost = ${conv} ARec`,
          ])),
          section("Reset & Persistence", pt
            ? `<p>O desbloqueio persiste após Machine Learning e Setup Optimization assim que SO2 for atingido.</p>`
            : `<p>Unlock persists across Machine Learning and Setup Optimization once SO2 is reached.</p>`),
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
        const coeff = siCfg.speedCoefficient ?? 1.0;
        const init = siCfg.initialMilestones ?? [21, 36, 99];
        const growth = siCfg.milestoneGrowthFactor ?? 1.8;
        const rows = ["AImp", "AUpg", "ARec", "ARed"]
          .filter((id) => id === "AImp" || state.unlocks?.[id] || hasDisc(state, id.toLowerCase()))
          .map((id) => {
            const k = state.studyImproves?.[id]?.claimed ?? 0;
            const completions = state.studyImproves?.[id]?.completions ?? 0;
            const next = calculateStudyImproveMilestone(k, config);
            return [id, `Lv. ${k} (${calculateStudyImproveMultiplier(k, config).toFixed(3)}x) · ${formatInteger(completions)}/${formatInteger(next)}`];
          });
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Concluir Estudos suficientes de um mesmo tipo libera um Nível de Estudo gratuito, que acelera a pesquisa daquele tipo até o próximo Machine Learning.</p>`
            : `<p>Completing enough Studies of one type unlocks a free Study Level that speeds up research for that type until the next Machine Learning.</p>`),
          section("How It Works", pt
            ? `<p>Resgatar um Nível de Estudo <strong>não</strong> consome seus algoritmos. O requisito conta todas as conclusões daquele Estudo desde o último Machine Learning, inclusive os algoritmos que você já converteu.</p>`
            : `<p>Claiming a Study Level does <strong>not</strong> consume your algorithms. The requirement counts Study completions since the last Machine Learning, including algorithms you have converted.</p>`),
          section("Current Values", kvGrid(rows)),
          section("Exact Formulas", formulaBlock([
            `${pt ? "Marcos iniciais" : "Initial milestones"}: [${init.join(", ")}]`,
            `${pt ? "Marcos posteriores" : "Later milestones"} (level > ${init.length}): ceil(${init[init.length - 1]} × ${growth}^(level − ${init.length}))`,
            `SpeedMult(k) = 1 + ${coeff} × log2(k + 1)`,
          ])),
          section("Reset & Persistence", pt
            ? `<p>Os Níveis de Estudo são zerados após Machine Learning e Setup Optimization.</p>`
            : `<p>Study Levels reset after Machine Learning and Setup Optimization.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Um estudo computacional avançado revelado em ${formatInteger(bpCfg.revealARedThreshold ?? 3000)} ARed. Pago diretamente em ARed para elevar o limite do multiplicador de ressonância na produção de Energia.</p>`
            : `<p>A high-tier computational study revealed at ${formatInteger(bpCfg.revealARedThreshold ?? 3000)} A.Red. Spent directly in A.Red to raise the resonance multiplier cap on your Energy production.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Nível" : "Level", `${pt ? "Nv." : "Lv."} ${bp.level} / ${bpCfg.maxLevel ?? 12}`],
            [pt ? "Custo do Próximo Nível" : "Next Level Cost", `${formatInteger(nextCost)} ARed`],
            [pt ? "Multiplicador Ativo" : "Active Multiplier", `${formatNumber(bp.activeMult, 2)}x${bp.isCapped ? (pt ? " (NO LIMITE)" : " (CAPPED)") : ""}`],
            [pt ? "Potencial Sem Limite" : "Uncapped Potential", `${formatNumber(bp.uncappedMult, 2)}x`],
            [pt ? "Limite Atual" : "Current Cap", `${formatNumber(bp.capMult, 0)}x`],
            ["R_eff / Raw R", `${bp.effectiveR.toFixed(1)} / ${formatInteger(bp.rawR)}`],
          ])),
          section("Exact Formulas", formulaBlock([
            `R = max(0, ARed − ${bp.offset}), R_bounded = min(R, ${bp.hardcapStart})`,
            `R_eff = R_bounded > ${bp.softcapStart} ? ${bp.softcapStart} + ${bp.softcapScale} × ln(1 + (R_bounded − ${bp.softcapStart}) / ${bp.softcapScale}) : R_bounded`,
            `Uncapped = ${bp.resonanceBase}^√R_eff, Cap = ${bp.capBase}^N, Active = min(Uncapped, Cap)`,
          ])),
          section("Reset & Persistence", pt
            ? `<p>Volta a zero após Setup Optimization e reinícios de camadas superiores. Nível máximo: ${bpCfg.maxLevel ?? 12}.</p>`
            : `<p>Resets on Setup Optimization and higher resets. Level is capped at ${bpCfg.maxLevel ?? 12}.</p>`),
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
        const pt = isPtBr();
        const prices = [
          ["AImp AutoCalculator", formatEnergy(calculateAutoCalculatorFixedCost("AImp", config, state)), (state.devices?.chips?.allocations?.AImp ?? 0) > 0 ? (pt ? "Instalado" : "Installed") : (pt ? "Disponível" : "Available")],
          ["AUpg AutoCalculator", formatEnergy(calculateAutoCalculatorFixedCost("AUpg", config, state)), (state.devices?.chips?.allocations?.AUpg ?? 0) > 0 ? (pt ? "Instalado" : "Installed") : (pt ? "Disponível" : "Available")],
        ];
        if (hasDisc(state, "arec") || state.unlocks?.ARec) {
          prices.push(["ARec AutoCalculator", formatEnergy(calculateAutoCalculatorFixedCost("ARec", config, state)), (state.devices?.chips?.allocations?.ARec ?? 0) > 0 ? (pt ? "Instalado" : "Installed") : (pt ? "Disponível" : "Available")]);
        }
        if (hasDisc(state, "ared") || state.unlocks?.ARed) {
          prices.push(["ARed AutoCalculator", formatEnergy(calculateAutoCalculatorFixedCost("ARed", config, state)), (state.devices?.chips?.allocations?.ARed ?? 0) > 0 ? (pt ? "Instalado" : "Installed") : (pt ? "Disponível" : "Available")]);
        }
        return [
          section("Purpose", pt
            ? `<p>Trabalhadores paralelos dedicados que realizam Estudos continuamente para seu algoritmo designado, liberando você de segurar atalhos.</p>`
            : `<p>Dedicated parallel workers that continuously perform studies for their assigned algorithm tier, freeing you from holding hotkeys.</p>`),
          section("How It Works", pt
            ? `<p>Os AutoCalculators de AImp, AUpg e ARec ficam disponíveis assim que os Dispositivos desbloqueiam no Nível da Instalação 2. Cada um tem preço fixo (afetado por descontos globais quando desbloqueados) e pode ser ligado/desligado no card do estudo ou na aba Dispositivos.</p>`
            : `<p>A.Imp, A.Upg, and A.Rec AutoCalculators become purchasable as soon as Devices unlock at Facility Level 2. Each AutoCalculator has a fixed price (affected by global device discounts when unlocked) and can be toggled ON/OFF from either the study card or Devices tab.</p>`),
          section("Current Prices & Status", kvGrid(prices.map(([n, p, s]) => [n, `${p} · ${s}`]))),
          section("Reset & Persistence", pt
            ? `<p>Você mantém os AutoCalculators comprados após Machine Learning. Setup Optimization remove os AutoCalculators comprados, mas os obtidos como recompensa permanente são mantidos.</p>`
            : `<p>Purchased AutoCalculators persist across Machine Learning and reset on Setup Optimization (unless granted as persistent rewards).</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>A Placa de Transistores permite comprar e alocar Transistores em Estudos individuais para acelerar sua velocidade de pesquisa. Sua primeira compra inclui <strong>1 Transistor</strong> já instalado em AImp.</p>`
            : `<p>The Transistor Board lets you purchase and allocate Transistors onto individual Studies to accelerate their research speed. Your first purchase includes <strong>1 complimentary Transistor</strong> already installed on A.Imp.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Custo da Placa" : "Board Cost", formatEnergy(calculateDeviceCost("transistorBoard", 0, config, state))],
            [pt ? "Status da Placa" : "Board Status", state.devices?.transistorBoard?.owned ? (pt ? "Instalada" : "Installed") : (pt ? "Disponível" : "Available")],
            [pt ? "Transistores Adquiridos" : "Transistors Purchased", formatInteger(owned)],
            [pt ? "Custo do Próximo Transistor" : "Next Transistor Cost", formatEnergy(calculateDeviceCost("transistor", owned, config, state))],
            [pt ? "Bônus de Velocidade / Transistor" : "Speed Bonus / Transistor", `+${effRate.toFixed(2)}%`],
          ])),
          section("Exact Formulas", formulaBlock([
            `TransistorSpeed(T) = 1 + ${(tCfg.speedBonusPerUnit ?? 0.069)}${s2Mult !== 1 ? ` × ${s2Mult}` : ""} × T × StudySpeedDeviceMult`,
            `BaseCost(N) = ${formatEnergy(tCfg.initialCost ?? 2.5e-10)} × ${tCfg.costMultiplier ?? 1.6}^N`,
            `Late scaling (N > ${tCfg.latePressureStart ?? 24}): extra multiplier via kappa=${tCfg.latePressureKappa ?? 0.18}`,
          ])),
          section("Reset & Persistence", pt
            ? `<p>Você mantém a Placa de Transistores e os Transistores após Machine Learning. Setup Optimization remove ambos.</p>`
            : `<p>Transistor Board and Transistors persist across Machine Learning and reset on Setup Optimization.</p>`),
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
        const microOwned = state.devices?.microprocessor?.owned ?? 0;
        const devMult = resolver ? resolver.resolve("devices.studySpeedMultiplier", { state, config }) : calculateStudySpeedDeviceMultiplier(state, config);
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Dispositivo único que dá a cada Estudo um multiplicador <strong>exponencial</strong> de velocidade com base nos Transistores alocados nele.</p>`
            : `<p>This unique device gives each Study an <strong>exponential</strong> speed multiplier based on its own Transistor allocation.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Status" : "Status", microOwned > 0 ? (pt ? "Instalado" : "Installed") : `${pt ? "Não instalado" : "Uninstalled"} (${formatEnergy(calculateDeviceCost("microprocessor", 0, config, state))})`],
            ...["AImp", "AUpg", "ARec", "ARed"].filter((id) => id === "AImp" || state.unlocks?.[id]).map((id) => {
              const count = state.devices?.transistorAllocations?.[id] ?? 0;
              const { mult } = getDirectMicroMultiplierForTarget(id, state, config, devMult);
              return [id, `${formatInteger(count)} T · ${mult.toFixed(2)}×`];
            }),
          ])),
          section("Exact Formulas", formulaBlock([
            "MicroMult(T) = 1 + (base^T − 1) × M × StudySpeedDeviceMult",
          ])),
          section("Reset & Persistence", pt
            ? `<p>Você mantém o Microprocessador após Machine Learning. Setup Optimization o remove.</p>`
            : `<p>Persists across Machine Learning; resets on Setup Optimization.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Acelera temporariamente o Estudo selecionado reservando e consumindo aos poucos os Transistores alocados nele (T0).</p>`
            : `<p>Temporarily boosts the selected Study by reserving and gradually consuming its allocated Transistors (T0).</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Custo" : "Cost", formatEnergy(calculateDeviceCost("overclocker", 0, config, state))],
            [pt ? "Status" : "Status", state.devices?.overclocker?.active
              ? `${pt ? "Ativo em" : "Active on"} ${state.devices.overclocker.target}`
              : (state.devices?.overclocker?.owned ?? 0) > 0 ? (pt ? "Instalado (Pronto)" : "Installed (Ready)") : (pt ? "Não instalado" : "Uninstalled")],
            [pt ? "T0 do Alvo" : "Target T0", `${formatInteger(prev.T0)} T (min ${prev.minT})`],
            [pt ? "Prévia Bônus / Duração" : "Preview Bonus / Duration", `${prev.bonusMult.toFixed(2)}x ${pt ? "por" : "for"} ${prev.duration.toFixed(2)}s`],
          ])),
          section("Exact Formulas", formulaBlock([
            `Duration(T0) = ln(T0) / ln(${ocCfg.durationBase ?? 1.5})${hasSciencePerk(state, "s6") ? ` × ${config.science?.perks?.s6OverdriveDurationMult ?? 2.0}` : ""}`,
            `Bonus(T0) = 1 + (T0 / ${ocCfg.bonusDivisor ?? 3})${hasSciencePerk(state, "s6") ? ` × ${config.science?.perks?.s6OverdriveBonusMult ?? 1.5}` : ""}`,
          ])),
          section("Reset & Persistence", pt
            ? `<p>A reserva do Overclock ativo persiste com segurança após Machine Learning e é limpa no Setup Optimization.</p>`
            : `<p>Active Overclock reservation persists safely across Machine Learning and clears cleanly on Setup Optimization.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Dispositivo único que amplifica permanentemente a produção de Energia do Cosmic Radiation Condenser durante o ciclo atual de Setup Optimization.</p>`
            : `<p>Unique device that permanently amplifies your Cosmic Radiation Condenser's Energy output for the current Setup Optimization cycle.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Status" : "Status", (state.devices?.crcGadget?.owned ?? 0) > 0 ? (pt ? "Instalado" : "Installed") : `${pt ? "Disponível" : "Available"} (${formatEnergy(calculateDeviceCost("crcGadget", 0, config, state))})`],
            [pt ? "Multiplicador Base" : "Base Multiplier", `${base.toFixed(2)}x`],
            [pt ? "Multiplicador Efetivo" : "Effective Multiplier", `${crcMult.toFixed(2)}x`],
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Amplifica a força unitária de Energia de Algorithm Improvement, propagando esse multiplicador para todos os níveis superiores de algoritmo.</p>`
            : `<p>Amplifies Algorithm Improvement unit Energy strength, cascading that multiplier up to every higher algorithm tier.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Quantidade" : "Owned", formatInteger(owned)],
            [pt ? "Próximo Custo" : "Next Cost", formatEnergy(calculateDeviceCost("capacitor", owned, config, state))],
            [pt ? "Multiplicador Efetivo" : "Effective Multiplier", `${formatNumber(mult, 2)}x`],
            [pt ? "Modo de Escala" : "Scaling Mode", hasFlyback ? (pt ? "Flyback Exponencial (Ciência)" : "Exponential Flyback (Science)") : `${pt ? "Linear" : "Linear"} (+${((cCfg.bonusPerUnit ?? 0.5) * 100).toFixed(0)}%/${pt ? "unid." : "unit base"})`],
          ])),
          section("Exact Formulas", formulaBlock([
            hasFlyback
              ? (pt ? "Escala exponencial Flyback aplicada via e2 (e e6/e8 quando ativos)" : "Flyback exponential scaling applied via e2 (and e6/e8 when owned)")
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Revelado em 1 µJ de Energia armazenada. Cada Processador aumenta a eficácia de todos os dispositivos de velocidade de estudo (Transistores, Microprocessador e Overclocker).</p>`
            : `<p>Revealed at 1 µJ stored Energy. Each Processor boosts the effectiveness of all study speed-efficiency devices (Transistors, Microprocessor, and Overclocker).</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Quantidade" : "Owned", formatInteger(owned)],
            [pt ? "Próximo Custo" : "Next Cost", formatEnergy(calculateDeviceCost("processor", owned, config, state))],
            [pt ? "Multiplicador do Processador" : "Processor Multiplier", `${mult.toFixed(2)}x (+${((pCfg.bonusPerUnit ?? 0.05) * 100).toFixed(1)}%/${pt ? "unid." : "ea"})`],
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Desbloqueado no Setup Optimization 1 (SO1). Multiplica passivamente a contribuição de Dados de Algorithm Improvement sem consumo de Energia, acelerando o Machine Learning.</p>`
            : `<p>Unlocked at Setup Optimization 1 (SO1). Passively multiplies Algorithm Improvement Data contribution with zero Energy drain, helping accelerate Machine Learning.</p>`),
          section("Current Values & Active Modifiers", kvGrid([
            [pt ? "Qtd. / Máx. Útil" : "Owned / Max Useful", `${formatInteger(owned)} / ${formatInteger(maxUseful)}`],
            [pt ? "Bônus Atual" : "Current Bonus", `+${(bonus * 100).toFixed(1)}% (${pt ? "limite" : "cap"} +${Math.round(cap * 100)}%)`],
            [pt ? "Próximo Custo" : "Next Cost", owned >= maxUseful && maxUseful > 0 ? (pt ? "MÁXIMO" : "MAXED") : formatEnergy(calculateDeviceCost("ram", owned, config, state))],
          ])),
          section("Exact Formulas", formulaBlock([
            `Bonus = min(${cap}, ${rCfg.bonusPerUnit ?? 0.09} × Owned × SetupOptMult)`,
          ])),
          section("Reset & Persistence", pt
            ? `<p>Você mantém a RAM após Machine Learning. Setup Optimization a remove.</p>`
            : `<p>RAM persists across Machine Learning and resets on Setup Optimization.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Melhoria única permanente que desbloqueia o painel de Estatísticas e Recordes da Instalação (botão Estatísticas).</p>`
            : `<p>Permanent unique upgrade unlocking the Facility Instrumentation & Records panel (Stats button).</p>`),
          section("Status", kvGrid([
            [pt ? "Status" : "Status", owned ? (pt ? "Instalado (Permanente)" : "Installed (Permanent)") : `${pt ? "Disponível" : "Available"} (${formatEnergy(calculateDeviceCost("statisticsDisplay", 0, config, state))})`],
          ])),
          section("Reset & Persistence", pt
            ? `<p>Uma vez adquirido, o Painel de Estatísticas persiste permanentemente após Machine Learning, Setup Optimization, Síntese de Partículas e Desafios.</p>`
            : `<p>Once purchased, Statistics Display persists permanently across Machine Learning, Setup Optimization, Particle Synthesis, and Challenges.</p>`),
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
      isDiscovered: isMachineLearningRevealed,
      render: (state, config) => {
        const lv = state.computerLevel ?? 1;
        const rawData = calculateAvailableData(state, config);
        const reqData = calculateRequiredDataForNextComputerLevel(lv, config, state);
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>O Machine Learning é a primeira camada de prestígio. Cada Nível da Instalação torna todos os algoritmos drasticamente mais fortes e melhora o rendimento de conversão em todos os níveis.</p>`
            : `<p>Machine Learning is the first prestige layer. Each Facility Level makes every algorithm dramatically stronger and improves conversion yields across every tier.</p>`),
          section("How It Works", pt
            ? `<p>Acumule Dados (XP) suficientes dos seus algoritmos atuais e execute o Machine Learning para avançar do Nível ${lv} para o Nível ${lv + 1}. Seu primeiro Machine Learning (Nível 2) desbloqueia Dispositivos, AutoCalculators e Capacitor.</p>`
            : `<p>Accumulate enough Data (XP) from your current algorithms, then run Machine Learning to advance from Level ${lv} to Level ${lv + 1}. Your first Machine Learning (reaching Level 2) unlocks Devices, AutoCalculators, and Capacitor.</p>`),
          section("Current Values", kvGrid([
            [pt ? "Nível Atual da Instalação" : "Current Facility Level", `${pt ? "Nível" : "Level"} ${lv}`],
            [pt ? "Dados Disponíveis" : "Available Data", `${formatNumber(rawData, rawData % 1 === 0 ? 0 : 1)} / ${formatInteger(reqData)}`],
            [pt ? "Eficiência de Conversão" : "Conversion Efficiency", `${lv + 1}x → ${lv + 2}x ${pt ? "por nível" : "per tier"}`],
            [pt ? "Total de MLs Executados" : "Total MLs Performed", formatInteger(state.stats?.totalMachineLearnings ?? 0)],
          ])),
          section("Reset & Persistence", pt
            ? `<p><strong>Reinicia:</strong> algoritmos, Níveis de Estudo e filas ativas de pesquisa.<br><strong>Mantém:</strong> Energia armazenada, dispositivos, nível da instalação e desbloqueios permanentes.</p>`
            : `<p><strong>Resets:</strong> Owned algorithms, Study Levels, active study queues.<br><strong>Preserves:</strong> Stored Energy, Devices, Facility Level, and permanent unlocks.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>O Setup Optimization reestrutura sua instalação para conceder dispositivos permanentemente mais fortes e desbloqueios de marcos, preservando seu Nível da Instalação.</p>`
            : `<p>Setup Optimization restructures your facility for permanently stronger devices and milestone unlocks while preserving your Facility Level.</p>`),
          section("Milestone Unlocks", pt
            ? `<p><strong>SO1:</strong> Desbloqueia RAM e aumenta o multiplicador de eficácia dos dispositivos.<br><strong>SO2:</strong> Desbloqueia Algorithm Redesign (ARed).${hasDisc(state, "backpropagator") ? `<br><strong>3.000 ARed:</strong> Revela o Backpropagator.` : ""}</p>`
            : `<p><strong>SO1:</strong> Unlocks RAM and increases your device effectiveness multiplier.<br><strong>SO2:</strong> Unlocks Algorithm Redesign (A.Red).${hasDisc(state, "backpropagator") ? `<br><strong>3,000 A.Red:</strong> Reveals Backpropagator.` : ""}</p>`),
          section("Current Values", kvGrid([
            [pt ? "SOs Concluídos" : "Completed SOs", formatInteger(so)],
            [pt ? "Próximo Nível Necessário" : "Next Required Level", `${pt ? "Nível" : "Level"} ${reqLv} (${pt ? "Atual: Nível" : "Current: Level"} ${state.computerLevel ?? 1})`],
            [pt ? "Multiplicador de Dispositivos" : "Device Multiplier", `${curMult.toFixed(2)}x → ${nextMult.toFixed(2)}x`],
          ])),
          section("Exact Formulas", formulaBlock([
            `ReqLevel(S) = ${foCfg.initialLevelRequired ?? 6} + ${foCfg.levelIncrement ?? 3} × S`,
            `DeviceMult(S) = 1 + ${foCfg.deviceEffectCoefficient ?? 1.35} × ln(1 + S)`,
          ])),
          section("Reset & Persistence", pt
            ? `<p><strong>Reinicia:</strong> Energia armazenada, algoritmos, Níveis de Estudo, hardware adquirido e RAM.<br><strong>Mantém:</strong> nível da instalação, multiplicador permanente de SO, desbloqueio de ARec, Painel de Estatísticas${hasDisc(state, "particle-synthesis") ? ", Ciência, Quarks e Células de Energia" : ""}.</p>`
            : `<p><strong>Resets:</strong> Stored Energy, algorithms, Study Levels, purchased hardware, RAM.<br><strong>Preserves:</strong> Facility Level, permanent SO multiplier, A.Rec unlock, Statistics Display${hasDisc(state, "particle-synthesis") ? ", Science, Quarks, and Power Cells" : ""}.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Grande transição de prestígio para a Era da Ciência, convertendo sua Energia Armazenada em Pontos de Ciência (SP) e Quarks (Q) permanentes.</p>`
            : `<p>Major prestige transition into the Science Era, converting your Stored Energy into permanent Science Points (SP) and Quarks (Q).</p>`),
          section("Current Preview", kvGrid([
            [pt ? "Sínteses Concluídas" : "Syntheses Completed", formatInteger(state.science?.synthesisCount ?? 0)],
            [pt ? "Limite de Energia" : "Energy Threshold", formatEnergy(preview.threshold)],
            [pt ? "Ganho Pendente de SP" : "Pending SP Gain", `+${formatInteger(preview.spGain)} SP`],
            [pt ? "Ganho Pendente de Quarks" : "Pending Quarks Gain", `+${formatNumber(preview.quarksGain, 2)} Q`],
          ])),
          section("Reset & Persistence", pt
            ? `<p>Reinicia a Era da Energia, incluindo o nível da instalação, as SOs e o hardware comum. Desbloqueia ou mantém Pontos de Ciência, Quarks, vantagens de Ciência, Células de Energia, Painel de Estatísticas e Desafios concluídos.</p>`
            : `<p>Resets the Energy Era (including Facility Level, SO count, and standard hardware) and unlocks/retains Science Points, Quarks, Science Perks, Power Cells, Statistics Display, and completed Challenges.</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Moeda permanente de progressão obtida na Síntese de Partículas e investida na Árvore de Ciência.</p>`
            : `<p>Permanent progression currency earned from Particle Synthesis and invested in the Science Tree.</p>`),
          section("Current Values", kvGrid([
            [pt ? "Total Histórico de SP" : "Historical Total SP", formatInteger(total)],
            [pt ? "SP Investidos" : "Invested SP", formatInteger(used)],
            [pt ? "SP Disponíveis" : "Available SP", formatInteger(Math.max(0, total - used))],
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Aloque Pontos de Ciência em vantagens permanentes distribuídas em ramos especializados.</p>`
            : `<p>Allocate Science Points into permanent perks across specialized branches.</p>`),
          section(`Active Perks (${active.length})`, active.length > 0
            ? `<ul class="tes-mech-list">${active.map((n) => `<li><strong>${esc(translateCopy(n.name))}</strong> ${translateCopy`(${n.cost} SP): ${esc(n.description || n.summary || "")}`}</li>`).join("")}</ul>`
            : `<p class="muted">${pt ? "Nenhuma vantagem alocada ainda." : "No perks allocated yet."}</p>`),
        ].join("");
      },
    },
    {
      id: "played-time",
      category: "science",
      title: "Accumulated Experience",
      keywords: "study speed total played hours experience logarithm experiência",
      isDiscovered: (state) => Boolean(state.science?.unlocked),
      render: (state) => {
        const pt = isPtBr();
        const hours = (state.stats?.gameTime ?? 0) / 3600;
        return [
          section("Purpose", pt
            ? "<p>Esta vantagem custa 1 SP. Após a compra, acelera todos os Estudos com base no total de horas de jogo, mantido entre reinícios de progresso.</p>"
            : "<p>This perk costs 1 SP. After purchase, it speeds up every Study based on total played hours, which carry across progression resets.</p>"),
          section("Exact Formulas", formulaBlock(["1 + 8 × ln(1 + totalPlayedHours)"])),
          section("Current Values", kvGrid([
            [pt ? "Horas totais" : "Total played hours", hours.toFixed(3)],
            [pt ? "Multiplicador atual" : "Current multiplier", `${calculatePlayedTimeStudyMultiplier(state).toFixed(3)}×`],
          ])),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Quarks são gerados na Síntese de Partículas como <code>floor(StoredEnergy / 100 GJ)</code> e potencializam as vantagens Quânticas com base no seu saldo <strong>atual</strong> disponível.</p>`
            : `<p>Quarks are generated on Particle Synthesis at <code>floor(StoredEnergy / 100 GJ)</code> and empower Quantum perks based on your <strong>current</strong> spendable balance.</p>`),
          section("Current Values", kvGrid([
            [pt ? "Quarks Atuais (Q)" : "Current Quarks (Q)", formatNumber(state.science?.quarks ?? 0, 2)],
            [pt ? "Quarks Acumulados (Total)" : "Lifetime Quarks", formatNumber(state.science?.lifetimeQuarks ?? 0, 2)],
            [pt ? "Mult. Velocidade Estudo (q1)" : "q1 Study Speed Mult", `${qb.q1StudyMult.toFixed(3)}x`],
            [pt ? "Mult. Produção (q2)" : "q2 Production Mult", `${qb.q2ProdMult.toFixed(3)}x`],
            [pt ? "Mult. Custo Dispositivos (q5)" : "q5 Device Cost Mult", `${qb.q5CostMult.toFixed(4)}x`],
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Melhorias permanentes compradas com Quarks que expandem sua capacidade protegida de Energia Armazenada na Era da Ciência, evitando Decaimento por Excedente até esse limite.</p>`
            : `<p>Permanent Quark-purchased upgrades that expand your protected Stored Energy capacity during the Science Era, preventing Overflow Decay up to that limit.</p>`),
          section("Current Values", kvGrid([
            [pt ? "Células de Energia" : "Power Cells Owned", `${owned} / ${maxCells}`],
            [pt ? "Capacidade Protegida" : "Protected Capacity", formatEnergy(cap)],
            [pt ? "Próximo Custo" : "Next Power Cell Cost", nextCost ? `${formatNumber(nextCost, 0)} Q` : (pt ? "MÁXIMO" : "MAXED")],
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Ativo apenas após sua primeira Síntese de Partículas. A Energia Armazenada acima da capacidade protegida pelas Células de Energia decai exponencialmente a ${(rate * 100).toFixed(2)}%/s.</p>`
            : `<p>Active only after your first Particle Synthesis. Stored Energy above your protected Power Cell capacity decays exponentially at ${(rate * 100).toFixed(2)}%/s.</p>`),
          section("Current Values", kvGrid([
            [pt ? "Capacidade Protegida" : "Protected Capacity", formatEnergy(cap)],
            [pt ? "Perda Atual por Decaimento" : "Current Decay Loss", `-${formatRate(loss)}`],
            [pt ? "Total Perdido na Era" : "Era Decay Loss Total", formatEnergy(state.stats?.decayLossEra ?? 0)],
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Automação baseada em regras para compras, alocação de Transistores, Machine Learning, Setup Optimization e Backpropagation desbloqueada através da Árvore de Ciência.</p>`
            : `<p>Rule-driven automation for purchases, transistor allocation, Machine Learning, Setup Optimization, and Backpropagation unlocked through the Science Tree.</p>`),
          section("Current Values", kvGrid([
            [pt ? "Chave Mestra" : "Master Toggle", state.scienceAutomation?.masterEnabled ? (pt ? "Ativada" : "Enabled") : (pt ? "Desativada" : "Disabled")],
            [pt ? "Intervalo de Ciclo" : "Cycle Interval", fmtDur(interval)],
            [pt ? "Ciclos Executados" : "Cycles Executed", formatInteger(state.stats?.automation?.cyclesExecuted ?? 0)],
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Configurações reutilizáveis para distribuir Transistores em números inteiros pelo método dos maiores restos. Respeitam os bloqueios do Overclocker.</p>`
            : `<p>Reusable Transistor distribution templates using largest-remainder integer allocation, respecting Overclocker locks.</p>`),
          section("Configured Slots", kvGrid(slots.map((p, i) => [translateCopy`Slot ${i + 1}: ${esc(p.name)}`, `${p.weights?.AImp ?? 0}/${p.weights?.AUpg ?? 0}/${p.weights?.ARec ?? 0}/${p.weights?.ARed ?? 0}`]))),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Partidas opcionais com restrições que concedem recompensas permanentes como configurações de dispositivos, AutoCalculators permanentes, Níveis de Estudo automáticos e opções avançadas de Automação.</p>`
            : `<p>Optional restriction runs that grant permanent rewards such as Device Presets, persistent AutoCalculators, Automatic Study Levels, and advanced Automation unlocks.</p>`),
          section("Discovered Challenges", visible.length > 0
            ? `<ul class="tes-mech-list">${visible.map((ch) => `<li><strong>${ch.code}: ${esc(translateMessage(ch.name))}</strong>${isChallengeCompleted(state, ch.id) ? " ✓" : ""} — ${esc(translateMessage(getChallengeGoalText(ch, config)))}</li>`).join("")}</ul>`
            : `<p class="muted">${pt ? "Ganhe mais Pontos de Ciência para desbloquear níveis de desafio." : "Earn more Science Points to unlock challenge tiers."}</p>`),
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
        const pt = isPtBr();
        return [
          section("Purpose", pt
            ? `<p>Acompanha métricas totais e da era atual, incluindo tempo de jogo, históricos de ML/SO, pico de Energia e detalhamento da produção.</p>`
            : `<p>Tracks lifetime and era-local metrics including playtime, ML/SO histories, peak Energy, and production breakdowns.</p>`),
          section("Current Snapshot", kvGrid([
            [pt ? "Tempo Total de Jogo" : "Total Playtime", formatDuration(state.stats?.gameTime ?? 0)],
            [pt ? "Maior Nível da Instalação" : "Highest Facility Level", `${pt ? "Nível" : "Level"} ${state.stats?.highestComputerLevel ?? state.computerLevel ?? 1}`],
            [pt ? "Energia Total Produzida" : "Total Energy Produced", formatEnergy(state.stats?.totalEnergyProduced ?? 0)],
            [pt ? "Total de Compras" : "Total Purchases", formatInteger(state.stats?.totalPurchases ?? 0)],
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

export function getTutorialArticleMeta(articleId) {
  const article = MECHANICS_ARTICLE_MAP.get(articleId);
  if (!article || !article.isTutorial) return null;
  return {
    id: article.id,
    tutorialKey: article.tutorialKey,
    title: getMechanicsArticleTitle(article),
  };
}

export function renderTutorialContentHtml(articleId, state, config, resolver = null) {
  const article = MECHANICS_ARTICLE_MAP.get(articleId);
  if (!article || !article.isTutorial) return "";
  // Call the body section without duplicating the Mechanics Guide footer
  const full = article.render(state, config, resolver);
  return full.replace(/<div class="tes-mech-tutorial-footer">[\s\S]*?<\/div>\s*$/, "");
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
