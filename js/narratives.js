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
    pages: [
      () => isPtBr() ? `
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
      `,
      () => isPtBr() ? `
        <p class="tes-narrative-dialogue">"Você está vendo aquele dispositivo na tela? O Cosmic Radiation Condenser.</p>
        <p class="tes-narrative-dialogue">Ele parece captar radiação do espaço e convertê-la em energia, com base em um algoritmo.</p>
        <p class="tes-narrative-dialogue">Melhore o algoritmo para melhorar a produção de energia."</p>
      ` : `
        <p class="tes-narrative-dialogue">"You see that device on the screen? The Cosmic Radiation Condenser.</p>
        <p class="tes-narrative-dialogue">It seems to capture radiation from space and convert it into energy, based on an algorithm.</p>
        <p class="tes-narrative-dialogue">Improve the algorithm to improve energy production."</p>
      `,
    ],
  },
  {
    id: "first-aimp",
    title: () => t("narr.firstAimp.title", null, "FIRST IMPROVEMENT"),
    completedFlag: "firstAImpCompleted",
    pulseButton: true,
    closeLabel: () => t("common.continue", null, "Continue"),
    pages: [() => isPtBr() ? `
      <p>Um contador de energia armazenada começa a carregar na tela.</p>
      <p><strong>1e-15 Joules por segundo?</strong></p>
      <p>Isso é 15 casas depois da vírgula! É 0,000000000000001 J por segundo!</p>
      <p class="tes-narrative-dialogue">"É muito pouco. Você vai precisar de muito mais energia para avançar.</p>
      <p class="tes-narrative-dialogue">Melhore seu algoritmo 12 vezes."</p>
    ` : `
      <p>A stored energy counter starts to load on the screen.</p>
      <p><strong>1e-15 Joules per second?</strong></p>
      <p>That’s 15 decimal places! That's 0.000000000000001 Joules per second.</p>
      <p class="tes-narrative-dialogue">"Just too little. You will need a whole lot more energy to move further.</p>
      <p class="tes-narrative-dialogue">Improve your algorithm 12 times."</p>
    `],
  },
  {
    id: "aupg-discovery",
    title: () => t("narr.aupg.title", null, "ALGORITHM UPGRADE"),
    completedFlag: "aUpgDiscoveryCompleted",
    pulseButton: true,
    closeLabel: () => t("common.continue", null, "Continue"),
    pages: [() => isPtBr() ? `
      <p class="tes-narrative-dialogue">"Você melhorou seu algoritmo 12 vezes.</p>
      <p class="tes-narrative-dialogue">Você aprendeu tanto que agora pode atualizá-lo com um estudo de nível superior.</p>
      <p class="tes-narrative-dialogue">Experimente e busque <strong>5e-12 J</strong> de energia armazenada."</p>
      <div class="tes-narrative-note">Estudos de nível superior custam 12 algoritmos do nível anterior, mas produzem muito mais energia por meio de um algoritmo melhor.</div>
    ` : `
      <p class="tes-narrative-dialogue">"You improved your algorithm 12 times.</p>
      <p class="tes-narrative-dialogue">You learned so much that you can now upgrade it with a higher-level study.</p>
      <p class="tes-narrative-dialogue">Try it and go for <strong>5e-12 J</strong> of stored energy."</p>
      <div class="tes-narrative-note">Higher-level studies cost 12 algorithms from the previous tier, but produce way more energy through a better algorithm.</div>
    `],
  },
  {
    id: "arec-discovery",
    title: () => t("narr.arec.title", null, "ALGORITHM RECALCULATION"),
    completedFlag: "aRecDiscoveryCompleted",
    pulseButton: true,
    closeLabel: () => t("common.continue", null, "Continue"),
    pages: [(state) => {
      const energyAlreadyReached = state?.narrative?.aRecVariant === "energy-already-reached";
      if (isPtBr()) {
        const finalParagraph = energyAlreadyReached
          ? `"Você já armazenou energia suficiente. Vamos ver o que acontece quando você recalcular seu algoritmo."`
          : `"Experimente e busque <strong>5e-12 J</strong> de energia armazenada."`;
        return `
          <p class="tes-narrative-dialogue">"Você atualizou seu algoritmo 12 vezes.</p>
          <p class="tes-narrative-dialogue">Você aprendeu tanto que agora pode recalculá-lo com um estudo de nível superior.</p>
          <p class="tes-narrative-dialogue">${energyAlreadyReached ? finalParagraph.slice(1) : `Experimente e busque <strong>5e-12 J</strong> de energia armazenada."`}</p>
          <div class="tes-narrative-note">Estudos de nível superior custam 12 algoritmos do nível anterior, mas produzem muito mais energia por meio de um algoritmo melhor. Você pode perder alguns Dados (XP) no caminho, porém.</div>
        `;
      }
      return `
        <p class="tes-narrative-dialogue">"You upgraded your algorithm 12 times.</p>
        <p class="tes-narrative-dialogue">You learned so much that you can now recalculate it with a higher-level study.</p>
        <p class="tes-narrative-dialogue">${energyAlreadyReached ? `You've already stored enough energy. Let's see what happens when you recalculate your algorithm."` : `Try it and go for <strong>5e-12 J</strong> of stored energy."`}</p>
        <div class="tes-narrative-note">Higher-level studies cost 12 algorithms from the previous tier, but produce way more energy through a better algorithm. You may lose some Data (XP) along the way, though.</div>
      `;
    }],
  },
  {
    id: "ml-online",
    title: () => t("narr.mlOnline.title", null, "MACHINE LEARNING"),
    completedFlag: "mlOnlineCompleted",
    pulseButton: true,
    closeLabel: () => t("common.continue", null, "Continue"),
    pages: [
      () => isPtBr() ? `
        <p>Um novo painel que antes exibia "Energia Baixa" pisca ao lado da tela principal.</p>
        <p>Ele finalmente se acende.</p>
        <p><strong style="color: var(--tes-cyan);">"Sistemas de Machine Learning online."</strong></p>
        <p>A voz ecoa novamente.</p>
        <p class="tes-narrative-dialogue">"Finalmente. Seus estudos produzem dados. Você pode chamar de experiência, se quiser.</p>
        <p class="tes-narrative-dialogue">Com dados suficientes, você pode executar um Machine Learning e melhorar o nível do seu computador.</p>
        <p class="tes-narrative-dialogue">Isso vai reiniciar todos os seus estudos, mas também vai torná-los mais fortes."</p>
      ` : `
        <p>A new panel previously showing "Low Power" flickers beside the main screen.</p>
        <p>It finally lights up.</p>
        <p><strong style="color: var(--tes-cyan);">"Machine Learning systems online."</strong></p>
        <p>The voice echoes again.</p>
        <p class="tes-narrative-dialogue">"Finally. Your studies produce data. You can call it experience, if you will.</p>
        <p class="tes-narrative-dialogue">With enough data, you can perform a Machine Learning and improve your computer level.</p>
        <p class="tes-narrative-dialogue">That will reset all your studies, but will also make them stronger."</p>
      `,
      () => isPtBr() ? `
        <p class="tes-narrative-dialogue">"Só tome cuidado.</p>
        <p class="tes-narrative-dialogue">Estudos de nível superior produzem muito mais energia, mas fornecem menos dados do que os 12 estudos que consomem.</p>
        <p class="tes-narrative-dialogue">Em outras palavras, quando você converte estudos em níveis superiores, ganha energia, mas perde dados."</p>
        <div class="tes-narrative-note">Por exemplo, 12 Algorithm Improvements fornecem 12 Dados. Convertê-los em um Algorithm Upgrade aumenta a produção de energia, mas deixa você com apenas 9 Dados.</div>
      ` : `
        <p class="tes-narrative-dialogue">"Just be careful.</p>
        <p class="tes-narrative-dialogue">Higher-level studies produce way more energy, but provide less data than the 12 studies they consume.</p>
        <p class="tes-narrative-dialogue">In other words, when you convert studies into higher ones, you gain energy, but lose data."</p>
        <div class="tes-narrative-note">For example, 12 Algorithm Improvements provide 12 Data. Converting them into an Algorithm Upgrade increases energy production, but leaves you with only 9 Data.</div>
      `,
    ],
  },
  {
    id: "first-ml",
    title: () => t("narr.firstMl.title", null, "SYSTEM UPDATE"),
    completedFlag: "firstMlCompleted",
    pulseButton: true,
    pages: [() => isPtBr() ? `
      <p>Uma nova barra de progresso aparece na tela.</p>
      <p style="color: var(--tes-cyan); font-weight: 600;">"Energia Total Armazenada Necessária."</p>
      <p style="font-style: italic; color: var(--tes-text-secondary);">Necessária para... o quê?</p>
      <p>Parece que você vai ter que descobrir.</p>
      <p class="tes-narrative-dialogue">"Seus algoritmos estão mais fortes agora.</p>
      <p class="tes-narrative-dialogue">E parece que você finalmente tem recursos suficientes para começar a melhorar seu equipamento.</p>
      <p class="tes-narrative-dialogue">Dê uma olhada nos seus Dispositivos."</p>
    ` : `
      <p>A new progress bar appears on the screen.</p>
      <p style="color: var(--tes-cyan); font-weight: 600;">"Total Stored Energy Required."</p>
      <p style="font-style: italic; color: var(--tes-text-secondary);">Required for... what?</p>
      <p>Looks like you'll have to find out.</p>
      <p class="tes-narrative-dialogue">"Your algorithms are stronger now.</p>
      <p class="tes-narrative-dialogue">And it seems you finally have enough resources to start improving your equipment.</p>
      <p class="tes-narrative-dialogue">Take a look at your Devices."</p>
    `],
  },
  {
    id: "first-devices",
    title: () => t("narr.firstDevices.title", null, "DEVICES"),
    completedFlag: "firstDevicesCompleted",
    pulseButton: true,
    closeLabel: () => t("common.continue", null, "Continue"),
    pages: [() => isPtBr() ? `
      <p class="tes-narrative-dialogue">"Agora as coisas devem começar a ficar interessantes.</p>
      <p class="tes-narrative-dialogue">Você pode gastar energia em dispositivos para acelerar seus estudos, melhorar a produção de energia e até automatizar algumas das suas tarefas.</p>
      <p class="tes-narrative-dialogue">O que você escolher melhorar primeiro fica totalmente a seu critério."</p>
      <div class="tes-narrative-note">Use os botões "?" ou o Guia de Mecânicas para saber mais.</div>
    ` : `
      <p class="tes-narrative-dialogue">"Now things should start getting interesting.</p>
      <p class="tes-narrative-dialogue">You can spend energy on devices to accelerate your studies, improve energy production and even automate some of your tasks.</p>
      <p class="tes-narrative-dialogue">What you choose to improve first is entirely up to you."</p>
      <div class="tes-narrative-note">Use the "?" buttons or the Mechanics Guide to learn more.</div>
    `],
  },
  {
    id: "first-transistor-board",
    title: () => t("narr.firstBoard.title", null, "TRANSISTOR BOARD"),
    completedFlag: "firstTransistorBoardCompleted",
    pulseButton: true,
    closeLabel: () => t("common.continue", null, "Continue"),
    pages: [() => isPtBr() ? `
      <p class="tes-narrative-dialogue">"Sua Placa de Transistores vem com um transistor já instalado.</p>
      <p class="tes-narrative-dialogue">Ele deve deixar seus Algorithm Improvements um pouco mais rápidos.</p>
      <p class="tes-narrative-dialogue">Você pode instalar mais deles e redistribuí-los entre os seus estudos.</p>
      <p class="tes-narrative-dialogue">Experimente diferentes arranjos. Você pode se surpreender com o que um pouco de otimização pode fazer."</p>
      <div class="tes-narrative-note">Instale Transistores na aba Energia. Use Realocar na sua Placa de Transistores para movê-los entre os Estudos.</div>
    ` : `
      <p class="tes-narrative-dialogue">"Your Transistor Board comes with a transistor already installed.</p>
      <p class="tes-narrative-dialogue">It should make your Algorithm Improvements a little faster.</p>
      <p class="tes-narrative-dialogue">You can install more of them and redistribute them between your studies.</p>
      <p class="tes-narrative-dialogue">Try different arrangements. You might be surprised by what a little optimization can do."</p>
      <div class="tes-narrative-note">Install Transistors in the Energy tab. Use Reassign on your Transistor Board to move them between Studies.</div>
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
    pages: [
      () => isPtBr() ? `
        <p>Você sente que está sendo observado. Olha ao redor, mas não vê nenhuma câmera.</p>
        <p>A voz suave ecoa novamente.</p>
        <p class="tes-narrative-dialogue">"Você deve estar se perguntando o que estamos simulando aqui, não é?"</p>
        <p class="tes-narrative-dialogue">"Mas talvez você devesse fazer outra pergunta..."</p>
        <p class="tes-narrative-dialogue">"O que acontece quando um computador aprende o suficiente para otimizar a si mesmo?"</p>
      ` : `
        <p>You feel observed. You look around, but there are no cameras in sight.</p>
        <p>The soft voice echoes again.</p>
        <p class="tes-narrative-dialogue">"You might be wondering what we're simulating here, aren't you?"</p>
        <p class="tes-narrative-dialogue">"But perhaps you should be asking yourself a different question..."</p>
        <p class="tes-narrative-dialogue">"What happens when a computer learns enough to optimize itself?"</p>
      `,
      () => isPtBr() ? `
        <p class="tes-narrative-dialogue">"A esta altura, você provavelmente já percebeu que atingir a quantidade necessária de energia armazenada não vai ser uma tarefa fácil.</p>
        <p class="tes-narrative-dialogue">Você vai precisar melhorar seu sistema e escolher suas estratégias com cuidado.</p>
        <p class="tes-narrative-dialogue">Felizmente, seu computador agora é capaz de realizar Setup Optimizations.</p>
        <p class="tes-narrative-dialogue">O primeiro vai exigir Nível da Instalação 6.</p>
        <p class="tes-narrative-dialogue">Vamos ver até onde você consegue ir."</p>
        <div class="tes-narrative-note">Um Setup Optimization reinicia seus Estudos e Dispositivos, preservando o Nível da Instalação e melhorando permanentemente a eficiência dos Dispositivos nesta partida. Cada otimização seguinte exige três níveis adicionais.</div>
      ` : `
        <p class="tes-narrative-dialogue">"By now, you've probably realized that reaching the required amount of stored energy won't be an easy task.</p>
        <p class="tes-narrative-dialogue">You'll need to improve your system and choose your strategies carefully.</p>
        <p class="tes-narrative-dialogue">Fortunately, your computer is now capable of performing Setup Optimizations.</p>
        <p class="tes-narrative-dialogue">Your first one will require Facility Level 6.</p>
        <p class="tes-narrative-dialogue">Let's see how far you can go."</p>
        <div class="tes-narrative-note">A Setup Optimization resets your Studies and Devices while preserving your Facility Level and permanently improving Device efficiency within this run. Each subsequent optimization requires three additional levels.</div>
      `,
    ],
  },
  {
    id: "so1",
    title: () => translateCopy("TRANSMISSION RECEIVED"),
    completedFlag: "so1Completed",
    pages: [() => `
      <p>${translateCopy("The soft voice echoes again.")}</p>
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
    "first-aimp": state.narrative.firstAImpCompleted || state.discovery?.firstImprovementCompleted || highestLevel > 1 || synthesized,
    "aupg-discovery": state.narrative.aUpgDiscoveryCompleted || state.unlocks?.AUpg || (state.algorithms?.AUpg?.produced ?? 0) > 0 || highestLevel > 1 || synthesized,
    "arec-discovery": state.narrative.aRecDiscoveryCompleted || state.unlocks?.ARec || (state.algorithms?.ARec?.produced ?? 0) > 0 || highestLevel > 1 || synthesized,
    "ml-online": state.narrative.mlOnlineCompleted || highestLevel >= 2 || (state.stats?.totalMachineLearnings ?? 0) > 0 || synthesized,
    "first-ml": highestLevel >= 2 || state.stats.totalMachineLearnings > 0 || synthesized,
    "first-devices": state.narrative.firstDevicesCompleted || state.discovery?.devicesVisited || (state.stats?.totalPurchases ?? 0) > 0 || highestSetup > 0 || synthesized,
    "first-transistor-board": state.narrative.firstTransistorBoardCompleted || state.discovery?.firstTransistorBoardGranted || state.devices?.transistorBoard?.owned || highestSetup > 0 || synthesized,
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
