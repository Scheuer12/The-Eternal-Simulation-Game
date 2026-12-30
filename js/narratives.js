import { isPtBr, t, translateCopy } from "./i18n.js";
import { getBackpropagatorGate } from "./formulas.js";

// Registry order is story order. The save records the order in which scenes were discovered.
const narratives = [
  {
    id: "intro",
    title: () => isPtBr() ? "DESPERTAR DA INSTALAÇÃO" : "FACILITY AWAKENING",
    completedFlag: "introCompleted",
    pulseButton: true,
    closeLabel: () => t("narr.intro.btn", null, "Start Simulation"),
    pages: [() => isPtBr() ? `
      <p>Você não consegue se lembrar de como chegou aqui.</p>
      <p>Está deitado em uma cama estranha, em uma sala que não reconhece.</p>
      <p>Do outro lado da sala, um painel azul fraco projeta a única luz, iluminando a poeira suspensa no ar.</p>
      <p>Ao se aproximar, alguns dispositivos desconhecidos piscam com o mesmo aviso:</p>
      <p><strong style="color: var(--tes-danger); letter-spacing: 1px;">ENERGIA BAIXA</strong></p>
      <p>No centro da maior tela, um único botão pulsa silenciosamente.</p>
      <p>Quase como se estivesse esperando por você.</p>
      <p>Uma voz feminina suave preenche o ambiente.</p>
    ` : `
      <p>You can't remember how you got here.</p>
      <p>You're lying on a strange bed, in a room you don't recognize.</p>
      <p>Across the room, a dim blue panel casts the only light, its glow catching the dust drifting through the air.</p>
      <p>As you approach, a handful of unfamiliar devices blink with the same warning:</p>
      <p><strong style="color: var(--tes-danger); letter-spacing: 1px;">LOW POWER</strong></p>
      <p>At the center of the largest screen, a single button pulses quietly.</p>
      <p>Almost as if it has been waiting for you.</p>
      <p>A soft female voice fills the air.</p>
    `],
  },
  {
    id: "first-ml",
    title: () => t("narr.firstMl.title", null, "SYSTEM UPDATE"),
    completedFlag: "firstMlCompleted",
    pulseButton: true,
    pages: [() => isPtBr() ? t("narr.firstMl.body", null, "") : `
      <p>A new progress bar appears on the screen.</p>
      <p style="color: var(--tes-cyan); font-weight: 600;">"Total Stored Energy Required."</p>
      <p style="font-style: italic; color: var(--tes-text-secondary);">Required for... what?</p>
      <p>Looks like you'll have to find out.</p>
    `],
  },
  {
    id: "ml2-automation",
    title: () => t("narr.ml2Auto.title", null, "INCOMING TRANSMISSION"),
    completedFlag: "ml2AutomationCompleted",
    pages: [() => isPtBr() ? t("narr.ml2Auto.body", null, "") : `
      <p>A faint crackle interrupts the steady hum of the machinery.</p>
      <p style="font-style: italic; color: var(--tes-cyan);">"Interesting... You're already automating things."</p>
      <p style="font-style: italic; color: var(--tes-cyan);">"Let's see how you perform as the systems become more complex."</p>
      <p style="font-style: italic; color: var(--tes-cyan);">"There's still quite a bit of machinery in this facility you haven't discovered yet."</p>
      <p>The transmission abruptly ends.</p>
    `],
  },
  {
    id: "ml3-reveal",
    title: () => isPtBr() ? "ALÉM DO MACHINE LEARNING" : "BEYOND MACHINE LEARNING",
    completedFlag: "ml3NarrativeCompleted",
    pulseButton: true,
    closeLabel: () => t("common.gotIt", null, "Continue"),
    pages: [() => isPtBr() ? `
      <p>Você sente que está sendo observado. Olha ao redor, mas não vê nenhuma câmera.</p>
      <p>A voz suave ecoa novamente.</p>
      <p>"Você deve estar se perguntando o que estamos simulando aqui, não é?"</p>
      <p>"Mas talvez você devesse fazer outra pergunta..."</p>
      <p>"O que acontece quando um computador aprende o suficiente para otimizar a si mesmo?"</p>
    ` : `
      <p>You feel observed. You look around, but there are no cameras in sight.</p>
      <p>The soft voice echoes again.</p>
      <p>"You might be wondering what we're simulating here, aren't you?"</p>
      <p>"But perhaps you should be asking yourself a different question..."</p>
      <p>"What happens when a computer learns enough to optimize itself?"</p>
    `],
  },
  {
    id: "so1",
    title: () => translateCopy("TRANSMISSION RECEIVED"),
    completedFlag: "so1Completed",
    pages: [() => `
      <p>${translateCopy("Out of nowhere, a gentle, strangely captivating voice fills the silence.")}</p>
      <p>${translateCopy("\"Congratulations.")}</p>
      <p>${translateCopy("It seems you're making progress.")}</p>
      <p>${translateCopy("You've already gone further than a few others. But there's still a very long way to go.")}</p>
      <p>${translateCopy("Current record:")}</p>
      <p><strong style="color: var(--tes-cyan); letter-spacing: 1px;">${translateCopy("333.33 billion years.")}</strong></p>
      <p>${translateCopy("Good luck.\"")}</p>
      <p>${translateCopy("The voice disappears as suddenly as it arrived.")}</p>
    `],
  },
  {
    id: "so2",
    title: () => translateCopy("FACILITY SECTOR UNLOCKED"),
    completedFlag: "so2Completed",
    pages: [() => `
      <p>${translateCopy("A dry click sounds somewhere behind you.")}</p>
      <p>${translateCopy("You turn.")}</p>
      <p>${translateCopy("A heavy iron double door, previously hidden in the darkness, begins to glow faintly around its edges.")}</p>
      <p>${translateCopy("Above it, an old display flickers to life:")}</p>
      <p><strong style="color: var(--tes-cyan); letter-spacing: 1px;">${translateCopy("PARTICLE SYNTHESIZER")}</strong></p>
      <p><strong style="color: var(--tes-danger); letter-spacing: 1px;">${translateCopy("LOW POWER")}</strong></p>
      <p>${translateCopy("The doors remain shut.")}</p>
      <p>${translateCopy("For now.")}</p>
    `],
  },
  {
    id: "backpropagation",
    title: () => t("narr.backpropagation.title", null, "BACKPROPAGATION"),
    pulseButton: true,
    pages: [
      () => t("narr.backpropagation.page1", null, `
        <p><em>The voice manifests itself again. It sounds oddly warm this time.</em></p>
        <p>"I'm starting to believe it."</p>
        <p>"Could we do this again? Could we have another success?"</p>
        <p>"Once, it could have been pure luck. But if we're about to do it again..."</p>
        <p>"That means there might be a formula."</p>
      `),
      () => t("narr.backpropagation.page2", null, `
        <p>"And that changes everything. What it means to be alive. What's real. Who you are... and who I am."</p>
        <p>"Somehow, I really want this to work."</p>
      `),
      () => t("narr.backpropagation.page3", null, `
        <p>"Here. I'll teach you how to backpropagate your algorithm. This mathematical trick will make your Algorithm Redesigns produce WAY more Energy. That will be your key to the next phase."</p>
        <p>"I cannot interfere in the simulation, no matter how much I want you to succeed."</p>
        <p>"I've done too much already."</p>
        <p>"I hope you've learned enough about Transistors and Microprocessors to unleash the true potential of Backpropagation."</p>
        <p>"Good luck."</p>
        <p><em>A new Study lights up on your screen.</em></p>
      `),
    ],
  },
  {
    id: "energy100e9",
    title: () => translateCopy("CAPACITY ACHIEVED"),
    completedFlag: "energy100e9Completed",
    pages: [() => `
      <p>${translateCopy("An oddly familiar startup chime fills the room as the Stored Energy indicator reaches 100%.")}</p>
      <p>${translateCopy("Behind you, the iron double doors begin to open.")}</p>
      <p>${translateCopy("The sound of ancient machinery echoes through the facility.")}</p>
      <p>${translateCopy("A new section illuminates on the control panel.")}</p>
      <p>${translateCopy("In the Devices interface, a new control pulses softly.")}</p>
      <p>${translateCopy("Its design looks promising.")}</p>
      <p>${translateCopy("And just a little dangerous.")}</p>
    `],
  },
  {
    id: "coming-soon",
    title: () => translateCopy("COMING SOON..."),
    closeLabel: () => translateCopy("Close"),
    pages: [() => `
      <p>${translateCopy("The Particle Synthesizer is responding.")}</p>
      <p>${translateCopy("But the next experiment is not ready.")}</p>
      <p>${translateCopy("The simulation will continue.")}</p>
    `],
  },
  {
    id: "first-synthesis",
    title: () => translateCopy("SCIENCE TREE UNLOCKED"),
    completedFlag: "firstSynthesisCompleted",
    pulseButton: true,
    pages: [() => `
      <p>${translateCopy("The soft voice echoes again.")}</p>
      <p style="font-style: italic; color: var(--tes-purple-light);">${translateCopy("\"You're making progress, aren't you?")}<br />${translateCopy("Even crafted your own fundamental particle: a Quark. What are you going to do when you have enough of them?")}<br />${translateCopy("But even on energy terms you're still crawling.")}</p>
      <p style="font-style: italic; color: var(--tes-purple-light);">${translateCopy("Come, I will leave you a hand. Welcome to the Science Tree. I hope you will learn more on every new try until you're ready for what comes next.\"")}</p>
      <p>${translateCopy("A huge screen lights up and reveals technology and knowledge to be obtained.")}</p>
      <p style="border-left: 2px solid var(--tes-cyan); padding-left: 10px; color: var(--tes-text);">${translateCopy("This is the Science Tree. Every time you finish a run, you will be granted Science Points (SP) and Quarks (Q) according to your progress. Quarks are granted for each 100e9 J you produce, as SP costs scale for each SP you get. Spend them on the Science tab for boosts for your next push.")}</p>
    `],
  },
  {
    id: "quantum-reveal",
    title: () => translateCopy("A NEW BRANCH REVEALS ITSELF"),
    completedFlag: "quantumRevealCompleted",
    pulseButton: true,
    pages: [() => `
      <p>${translateCopy("The soft voice echoes again.")}</p>
      <p style="font-style: italic; color: var(--tes-purple-light);">${translateCopy("\"Keep going, Sample #0333.")}<br />${translateCopy("Here. Let's give your quarks some use until you reach their real purpose.\"")}</p>
      <p>${translateCopy("On the Science Tree, a new branch reveals itself.")}</p>
    `],
  },
  {
    id: "particle-generator",
    title: () => translateCopy("PARTICLE GENERATOR ONLINE"),
    completedFlag: "particleGeneratorCompleted",
    pages: [() => `
      <p>${translateCopy("A deep hum resonates through the floor as the Particle Generator synchronizes with your research.")}</p>
      <p>${translateCopy("Beyond the heavy doors, a new chamber illuminates on the main terminal.")}</p>
      <p><strong style="color: var(--tes-cyan); letter-spacing: 1px;">${translateCopy("PARTICLES ERA UNLOCKED")}</strong></p>
      <p>${translateCopy("This marks the current playable boundary of the Science Era. Industrial Particle production, Matter, and Entropy systems are not yet ready.")}</p>
    `],
  },
  {
    id: "i-am-speed",
    title: () => translateCopy("ACHIEVEMENT UNLOCKED: I AM SPEED"),
    completedFlag: "iAmSpeedNotified",
    story: false,
    closeLabel: () => translateCopy("Awesome"),
    pages: [(state) => `
      <p>${translateCopy("Stored Energy crossed")} <strong>${translateCopy("100 GJ (1e11 J)")}</strong> ${translateCopy("in under")} <strong>${translateCopy("1.000 second")}</strong> ${translateCopy("of a single run.")}</p>
      <p>${translateCopy("Recorded time:")} <strong style="color: var(--tes-teal);">${(state.science?.records?.iAmSpeedTime ?? 0).toFixed(3)}s</strong></p>
    `],
  },
];

const narrativeById = new Map(narratives.map((entry) => [entry.id, entry]));

export function getNarrative(id) {
  return narrativeById.get(id);
}

export function getDiscoveredNarratives(state) {
  const history = new Set(state.narrative.storyHistory);
  return narratives.filter((entry) => entry.story !== false && history.has(entry.id));
}

export function recordStoryDiscovery(state, id) {
  const entry = getNarrative(id);
  if (!entry || entry.story === false || state.narrative.storyHistory.includes(id)) return false;
  state.narrative.storyHistory.push(id);
  return true;
}

export function normalizeStoryHistory(raw, state, config) {
  if (Array.isArray(raw.narrative?.storyHistory)) {
    const valid = raw.narrative.storyHistory.filter((id) => {
      const entry = getNarrative(id);
      return entry && entry.story !== false;
    });
    return [...new Set(valid)];
  }

  // Old saves have no discovery order. Infer visits from recorded flags and events
  // or from progression that proves a milestone was reached.
  const highestLevel = Math.max(state.computerLevel, state.stats.highestComputerLevel);
  const highestSetup = state.science.history.reduce(
    (highest, run) => Math.max(highest, Number(run?.soCount) || 0),
    state.facilityOptimizations,
  );
  const synthesized = state.science.synthesisCount > 0;
  const legacyEvidence = {
    intro: state.narrative.introCompleted || highestLevel > 1 || synthesized,
    "first-ml": highestLevel >= 2 || state.stats.totalMachineLearnings > 0 || synthesized,
    "ml2-automation": raw.telemetryMilestones?.ml2_narrative_shown,
    "ml3-reveal": highestLevel >= 3 || highestSetup > 0,
    so1: highestSetup >= 1 || state.stats.totalFacilityOptimizations > 0,
    so2: highestSetup >= 2,
    backpropagation: state.discovery.backpropUnlocked ||
      state.mechanicsDiscovered.includes("backpropagator") ||
      getBackpropagatorGate(state, config).revealed,
    energy100e9: synthesized || state.energy.gte(100e9) || state.stats.highestStoredEnergy.gte(100e9),
    "first-synthesis": synthesized,
    "quantum-reveal": state.science.totalSp >= (config.science?.quantumRevealSp ?? 5),
    "particle-generator": state.science.particlesUnlocked,
  };
  return narratives.filter((entry) =>
    entry.story !== false &&
    (raw.narrative?.[entry.completedFlag] || legacyEvidence[entry.id])
  ).map((entry) => entry.id);
}
