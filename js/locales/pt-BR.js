/**
 * js/locales/pt-BR.js
 * Brazilian Portuguese localization dictionary for The Eternal Simulation.
 * Preserves scientific notation, formulas, internal IDs, abbreviations
 * (AImp, AUpg, ARec, ARed, ML, SO, SP, Q, CRC, RAM), and hotkeys.
 */

export const PT_BR = Object.freeze({
  "achievements.button": "Conquistas",
  "mech.title.tutorial-beyond-ml": "Além do Machine Learning",
  "tut.beyond.p1": "A esta altura, você já percebeu que atingir a meta de energia armazenada não será uma tarefa fácil. Você precisa melhorar seu sistema e escolher boas estratégias. Isto é TES: diferente de um idle clicável em que você apenas segue o roteiro, aqui você tem o poder de criar o roteiro.",
  "tut.beyond.p2": "Para ajudar nesse caminho, você pode fazer Otimizações de Setup (SOs). A primeira requer nível 6, e cada SO seguinte exigirá três níveis adicionais.",
  "tut.beyond.p3": "Uma SO reseta todo o seu progresso atual, exceto seu nível, mas oferece um boost gigantesco para a performance de seus devices, te permitindo alcançar muito mais longe.",
  "tut.beyond.p4": "<strong>Seu próximo objetivo: Realize um SO.</strong>",
  // Navigation & Header
  "nav.energy": "Energia",
  "nav.devices": "Dispositivos",
  "nav.science": "Ciência",
  "nav.particles": "Partículas",
  "nav.challenges": "Desafios",
  "nav.settings": "Configurações",
  "nav.mechanicsGuide": "Guia de Mecânicas",
  "nav.story": "História",
  "story.entries": "Histórias descobertas",
  "story.previous": "Página anterior",
  "story.next": "Próxima página",
  "nav.measure": "Medição",
  "nav.stats": "Estatísticas",
  "nav.news": "Notícias",
  "nav.save": "Salvar",
  "nav.new": "NOVO",
  "nav.devicesTitleUnlocked": "Dispositivos e Hardware",
  "nav.devicesTitleLocked": "Desbloqueia após seu primeiro Machine Learning.",
  "nav.devicesAriaLocked": "Dispositivos bloqueados. Desbloqueia após seu primeiro Machine Learning.",
  "nav.scienceTitleUnlocked": "Árvore de Ciência e Automação",
  "nav.scienceTitleLocked": "Desbloqueie via Síntese de Partículas (100e9 J)",
  "nav.particlesTitleUnlocked": "Era das Partículas",
  "nav.particlesTitleLocked": "Bloqueado",
  "nav.challengesTitleUnlocked": "Desafios de Energia",
  "nav.challengesTitleLocked": "Desbloqueie via Síntese de Partículas",
  "nav.indicatorNewDevice": "Novo dispositivo acessível disponível",
  "nav.indicatorUpgrade": "Melhoria acessível disponível",

  // Sidebar / Rail
  "rail.facilityLevel": "NÍVEL DA INSTALAÇÃO",
  "rail.level": "Nível {level}",
  "rail.dataXp": "Dados (XP)",
  "rail.storedEnergy": "ENERGIA ARMAZENADA",
  "rail.mlAvailable": "Machine Learning disponível",
  "rail.sciencePoints": "PONTOS DE CIÊNCIA",
  "rail.quarks": "QUARKS",

  // Energy Tab
  "energy.storedTitle": "ENERGIA ARMAZENADA",
  "energy.requiredLabel": "ENERGIA TOTAL ARMAZENADA NECESSÁRIA",
  "energy.crcEyebrow": "DISPOSITIVO ATIVO",
  "energy.crcTitle": "Cosmic Radiation Condenser",
  "energy.crcDesc": "Converte desempenho algorítmico em Energia.",
  "energy.crcLevel": "NÍVEL {level}",
  "energy.crcGross": "Bruta:",
  "energy.crcNet": "Líquida:",
  "energy.crcCap": "Cap:",
  "energy.crcDecay": "Decaimento:",
  "energy.perSec": "/s",

  // Studies Section
  "study.sectionTitle": "ESTUDOS",
  "study.btn": "Estudar",
  "study.requiresMl": "Requer Machine Learning",
  "study.autoLocked": "Auto: Bloq.",
  "study.autoOn": "Auto: ON",
  "study.autoOff": "Auto: OFF",
  "study.autoLockedTitle": "Requer AutoCalculator",
  "study.autoToggleTitle": "Clique para alternar o estudo automático",
  "study.installTransistor": "Instalar Transistor",
  "study.requiresBoard": "Requer Placa de Transistores",
  "study.studyLocked": "Estudo bloqueado",
  "study.insufficientEnergy": "Energia insuficiente ({cost} necessária)",
  "study.installTransistorTitle": "Instalar 1 Transistor em {target} ({alloc} instalados)",
  "study.improveClaimTitle": "Clique para obter Melhoria Nível {level} ({mult}x velocidade de estudo)",
  "study.improveLockedTitle": "Melhoria de Estudo: {lvlPrefix}{cur} / {req} estudos atuais",
  "study.improveLevelPrefix": "Nível {level} | ",
  "study.firstLevelTip": "Quando você acumula o suficiente de um estudo, pode subir seu nível para acelerá-lo!",

  "study.aimp.name": "Algorithm Improvement",
  "study.aimp.desc": "Gera Energia por meio de melhorias computacionais.",
  "study.aupg.name": "Algorithm Upgrade",
  "study.aupg.desc": "Acelere a produção de energia: converta {cost} Algorithm Improvements em uma versão mais poderosa!",
  "study.aupg.title": "Estudar Algorithm Upgrade (Atalho: U)",
  "study.arec.name": "Algorithm Recalculation",
  "study.arec.desc": "Acelere a produção de energia: converta {cost} Algorithm Upgrades em uma versão mais poderosa!",
  "study.arec.title": "Estudar Algorithm Recalculation (Atalho: R)",
  "study.ared.name": "Algorithm Redesign",
  "study.ared.desc": "Acelere a produção de energia: converta {cost} Algorithm Recalculations em uma versão mais poderosa!",

  // Prestige Cards
  "ml.eyebrow": "APRENDIZADO DE MÁQUINA",
  "ml.title": "Machine Learning (Reset Suave)",
  "ml.levelUp": "Subir de nível:",
  "ml.levelRange": "Nível {current} → {next}",
  "ml.desc": "Reseta estudos para torná-los mais fortes.",
  "ml.availableData": "Dados Disponíveis (XP)",
  "ml.btnRun": "Executar Machine Learning (Avançar para Nível {level})",
  "ml.btnDev": "[DEV] Avançar para Nível {level}",
  "ml.btnNeed": "Precisa de {req} Dados",
  "ml.dataSuffix": "Dados",
  "ml.mobileToast": "Machine Learning disponível",

  "so.eyebrow": "OTIMIZAÇÃO DA INSTALAÇÃO",
  "so.title": "Setup Optimization (Reset Forte)",
  "so.desc": "Reestrutura a instalação para aplicar um multiplicador permanente aos dispositivos.",
  "so.shortDesc": "Reseta Energia e dispositivos para um multiplicador permanente nos dispositivos.",
  "so.progressLabel": "Progresso até o próximo SO",
  "so.levelProgress": "Nível {cur} / {req}",
  "so.btnRun": "Executar Setup Optimization (Nv. {level})",
  "so.btnNeed": "Requer Nível do Computador {req} (Atual: Nv. {cur})",
  "so.bonusLabel": "Bônus de Dispositivos:",

  // Contextual Hotkey Hint
  "hint.dismiss": "Fechar",
  "hint.desktop": "Dica: Segure {key} para estudar {plural} continuamente.",
  "hint.mobile": "Dica: Pressione e segure {key} na barra inferior para estudar {plural} continuamente.",
  "hint.plural.AImp": "Algorithm Improvements",
  "hint.plural.AUpg": "Algorithm Upgrades",
  "hint.plural.ARec": "Algorithm Recalculations",
  "hint.plural.ARed": "Algorithm Redesigns",

  // Common Buttons & Actions
  "common.continue": "Continuar",
  "common.close": "Fechar",
  "common.cancel": "Cancelar",
  "common.confirm": "Confirmar",
  "common.gotIt": "Entendi",
  "common.topics": "Tópicos",
  "common.discovered": "{count} Descobertos",
  "common.viewFullMechanics": "Ver mecânicas completas →",
  "common.new": "NOVO",
  "common.tutorial": "TUTORIAL",

  // Settings Drawer
  "settings.title": "Configurações",
  "settings.language": "Idioma",
  "settings.languageDesc": "Escolha o idioma exibido no jogo. Aplicado imediatamente.",
  "settings.notation": "Notação Numérica",
  "settings.theme": "Tema Visual",
  "settings.autosave": "Salvamento Automático",
  "settings.mobileHotkeys": "Barra de Atalhos Móvel",
  "settings.saveManagement": "Gerenciamento de Saves",
  "settings.exportCode": "Exportar Código",
  "settings.importCode": "Importar Código",
  "settings.exportJson": "Exportar JSON",
  "settings.importJson": "Importar JSON",
  "settings.reset": "Resetar Save",

  // Mechanics Guide
  "mech.title": "Guia de Mecânicas",
  "mech.searchPlaceholder": "Buscar mecânicas descobertas...",
  "mech.noMatches": "Nenhuma mecânica descoberta corresponde a \"{q}\".",
  "mech.dontAutoOpenTutorials": "Não mostrar novos tutoriais automaticamente",
  "settings.autoOpenTutorials": "Mostrar novos tutoriais automaticamente",
  "mech.cat.tutorials": "Tutoriais",
  "mech.cat.core": "Sistemas Principais",
  "mech.cat.studies": "Algoritmos e Estudos",
  "mech.cat.devices": "Dispositivos e Hardware",
  "mech.cat.prestige": "Camadas de Prestígio",
  "mech.cat.science": "Era da Ciência",
  "mech.cat.reference": "Referência e Controles",

  // Mechanics Article Titles (PT-BR)
  "mech.title.tutorial-getting-started": "Primeiros Passos",
  "mech.title.tutorial-energy-or-data": "Energia ou Dados?",
  "mech.title.tutorial-infrastructure": "Construindo Sua Infraestrutura",
  "mech.title.tutorial-transistors": "Transistores",
  "device.board.desc": "Distribui recursos computacionais entre os Estudos. Inclui 1 Transistor instalado em AImp.",
  "mech.title.energy": "Energia e Produção",
  "mech.title.crc": "Cosmic Radiation Condenser (CRC)",
  "mech.title.data-xp": "Dados (XP) e Níveis da Instalação",
  "mech.title.offline-progression": "Progresso Offline",
  "mech.title.controls-settings": "Controles, Notação e Saves",
  "mech.title.aimp": "Algorithm Improvement",
  "mech.title.aupg": "Algorithm Upgrade",
  "mech.title.arec": "Algorithm Recalculation",
  "mech.title.ared": "Algorithm Redesign",
  "mech.title.study-levels": "Níveis de Estudo",
  "mech.title.autocalculators": "AutoCalculators",
  "mech.title.transistor-board": "Placa de Transistores e Transistores",
  "mech.title.microprocessor": "Microprocessador",
  "mech.title.overclocker": "Overclocker",
  "mech.title.crc-gadget": "CRC Gadget",
  "mech.title.capacitor": "Capacitor",
  "mech.title.processor": "Processador",
  "mech.title.ram": "RAM",
  "mech.title.backpropagator": "Backpropagator",
  "mech.title.statistics-display": "Painel de Estatísticas",
  "mech.title.machine-learning": "Machine Learning",
  "mech.title.setup-optimization": "Setup Optimization",
  "mech.title.particle-synthesis": "Síntese de Partículas",
  "mech.title.science-points": "Pontos de Ciência (SP)",
  "mech.title.science-tree": "Árvore de Ciência e Vantagens",
  "mech.title.quarks-quantum": "Quarks e Efeitos Quânticos",
  "mech.title.power-cells": "Células de Energia",
  "mech.title.overflow-decay": "Decaimento por Excedente",
  "mech.title.challenges": "Desafios de Energia",
  "mech.title.automation-systems": "Sistemas de Automação",
  "mech.title.presets": "Predefinições de Dispositivos",
  "mech.title.statistics": "Estatísticas e Medição",

  // Tutorials (PT-BR)
  "tut.gettingStarted.p1": "Sua instalação gera Energia por meio de algoritmos. Realizar Estudos melhora esses algoritmos, aumentando a produção de Energia.",
  "tut.gettingStarted.p2": "Estudos também fornecem <strong>Dados (XP)</strong>, que permitem subir de nível através do Machine Learning.",
  "tut.gettingStarted.p3": "<strong>Seu primeiro objetivo: executar o Machine Learning.</strong>",
  "tut.gettingStarted.p4": "Use os ícones \"?\" para saber mais.",

  "tut.energyOrData.p1": "O Machine Learning reseta seus Estudos, mas torna seus algoritmos mais poderosos.",
  "tut.energyOrData.p2": "Cada {conv} estudos de um tipo podem ser convertidos em um estudo de nível superior (ou seja, cada Estudo de nível superior <em>custa</em> {conv} algoritmos do nível anterior). Um estudo superior é muito melhor para a produção de Energia. O quanto melhor depende do seu Nível da Instalação (MLs).",
  "tut.energyOrData.p3": "Porém, converter algoritmos pode reduzir seus Dados disponíveis. <strong>Mais Energia significa Dispositivos melhores. Mais Dados significa subir de nível mais rápido.</strong> Encontrar o equilíbrio certo em cada momento cabe a você.",
  "tut.energyOrData.p4": "Use os ícones \"?\" para saber mais.",

  "tut.infrastructure.p1": "Gaste Energia em Dispositivos para acelerar pesquisas, aumentar a produção e automatizar tarefas.",
  "tut.infrastructure.p2": "<strong>AutoCalculators</strong> — Realizam Estudos automaticamente, mesmo enquanto você está ausente.",
  "tut.infrastructure.p3": "<strong>Placa de Transistores</strong> — Permite instalar Transistores para acelerar Estudos específicos.",
  "tut.infrastructure.p4": "<strong>Microprocessadores</strong> — Amplificam os efeitos dos Transistores.",
  "tut.infrastructure.p5": "<strong>Capacitores</strong> — Aumentam a produção de Energia ao longo da cadeia de algoritmos.",
  "tut.infrastructure.p6": "Experimente diferentes configurações e use os ícones <strong>?</strong> para saber mais.",

  "tut.transistors.p1": "Sua Placa de Transistores vem com um <strong>Transistor</strong>, já instalado em Algorithm Improvement!",
  "tut.transistors.p2": "Transistores aceleram os Estudos em que estão instalados.",
  "tut.transistors.p3": "Compre mais usando <strong>Instalar Transistor</strong> na aba Energia e use os controles de <strong>Realocar</strong> da Placa de Transistores para movê-los entre os Estudos.",
  "tut.transistors.p4": "<strong>Experimente diferentes alocações.</strong> A melhor configuração depende do que você está tentando alcançar.",
  "tut.transistors.p5": "Use os botões <strong>\"?\"</strong> ou o <strong>Guia de Mecânicas</strong> para saber mais.",

  // Narrative Modals (PT-BR)
  "narr.intro.title": "DESPERTAR DA INSTALAÇÃO",
  "narr.intro.btn": "Iniciar Simulação",
  "narr.intro.body": `<p>Os sistemas estão despertando lentamente.</p><p>O Cosmic Radiation Condenser capta energia residual suficiente para manter as operações básicas.</p><p>Execute <strong>Algorithm Improvements</strong> para aumentar a produção e acumular <strong>Dados (XP)</strong>.</p>`,
  "narr.firstMl.title": "ATUALIZAÇÃO DO SISTEMA",
  "narr.firstMl.btn": "Continuar",
  "narr.firstMl.body": `<p>Uma nova barra de progresso aparece na tela.</p><p>"Energia Total Armazenada Necessária."</p><p><em>Necessária para... o quê?</em></p><p>Parece que você vai ter que descobrir.</p>`,
  "narr.ml2Auto.title": "TRANSMISSÃO RECEBIDA",
  "narr.ml2Auto.btn": "Continuar",
  "narr.ml2Auto.body": `<p style="color: var(--tes-text-secondary); font-style: italic;">Um chiado suave interrompe o zumbido constante do maquinário.</p><p>"Interessante... Você já está automatizando as coisas."</p><p>"Vamos ver como você se sai quando os sistemas ficarem mais complexos."</p><p>"Ainda há bastante maquinário nesta instalação que você não descobriu."</p><p style="color: var(--tes-text-secondary); font-style: italic;">A transmissão se encerra abruptamente.</p>`,
  "narr.comingSoon.title": "EM BREVE...",
  "narr.backpropagation.title": "RETROPROPAGAÇÃO",
  "narr.backpropagation.page1": `
    <p><em>A voz se manifesta novamente. Desta vez, ela soa estranhamente acolhedora.</em></p>
    <p>"Estou começando a acreditar."</p>
    <p>"Será que conseguimos fazer isso de novo? Será que podemos ter outro sucesso?"</p>
    <p>"Uma vez, poderia ter sido pura sorte. Mas se estamos prestes a fazer isso novamente..."</p>
    <p>"Isso significa que talvez exista uma fórmula."</p>
  `,
  "narr.backpropagation.page2": `
    <p>"E isso muda tudo. O que significa estar vivo. O que é real. Quem você é... e quem eu sou."</p>
    <p>"De alguma forma, eu realmente quero que isso dê certo."</p>
  `,
  "narr.backpropagation.page3": `
    <p>"Aqui. Vou te ensinar a fazer a retropropagação do seu algoritmo. Esse truque matemático fará com que seus Algorithm Redesigns produzam MUITO mais Energia. Essa será sua chave para a próxima fase."</p>
    <p>"Não posso interferir na simulação, por mais que eu queira que você tenha sucesso."</p>
    <p>"Já fiz demais."</p>
    <p>"Espero que você tenha aprendido o suficiente sobre Transistores e Microprocessadores para liberar o verdadeiro potencial da Retropropagação."</p>
    <p>"Boa sorte."</p>
    <p><em>Um novo Estudo se ilumina na sua tela.</em></p>
  `,
  "narr.comingSoon.btn": "Fechar",
  "narr.comingSoon.body": `<p>O Sintetizador de Partículas está respondendo.</p><p>Mas o próximo experimento ainda não está pronto.</p><p>A simulação continuará.</p>`,

  // Introductory Tooltips (PT-BR)
  "devices.production": "Produção de energia",
  "tip.energy.title": "Energia",
  "tip.energy.p1": "Energia é a primeira camada de The Eternal Simulation.",
  "tip.energy.p2": "Estudos geram Energia. Dispositivos automatizam tarefas e melhoram a eficiência.",
  "tip.energy.p3": "Gaste Energia para desenvolver sua instalação e aumentar a produção. Seu objetivo final nesta era é preencher a barra de Energia Necessária e desbloquear a próxima camada da simulação.",
  "tip.energy.net": "A produção líquida é a produção bruta menos a energia perdida por decaimento do excedente.",
  "tip.energy.capacityActive": "A capacidade estável é a quantidade de Energia armazenada que suas Células de Energia protegem do decaimento.",
  "tip.energy.capacityInactive": "A capacidade estável é ilimitada enquanto o decaimento por excedente estiver inativo.",
  "tip.energy.decay": "Decaimento por Excedente ativo:",
  "tip.energy.decayDesc": "A Energia excedente acima da capacidade protegida das Células de Energia decai a {rate}%/s.",

  "tip.data.title": "Dados (XP)",
  "tip.data.p1": "Dados representam o conhecimento computacional contido nos seus algoritmos atuais.",
  "tip.data.p2": "Cada algoritmo contribui com uma quantidade diferente de Dados. Converter algoritmos pode alterar seu total.",
  "tip.data.p3": "Acumule Dados suficientes para executar o Machine Learning e avançar seu Nível da Instalação.",
  "tip.data.progress": "Progresso:",
  "tip.data.colAlg": "Algoritmo",
  "tip.data.colUnit": "Dados / unid.",
  "tip.data.colOwned": "Qtd.",

  "tip.crc.title": "Cosmic Radiation Condenser",
  "tip.crc.p1": "Produz energia com base nos algoritmos estudados.",

  "tip.study.energy": "Fornece energia com base no nível da instalação (machine learnings);",
  "tip.aimp.title": "Algorithm Improvement",
  "tip.aimp.data": "Cada Algorithm Improvement fornece {data} Dados (XP).",

  "tip.aupg.title": "Algorithm Upgrade",
  "tip.aupg.locked": "Requer Machine Learning (Nível da Instalação 2).",
  "tip.aupg.requires": "Requer {conv} Algorithm Improvements (estudo anterior);",
  "tip.aupg.data": "Cada Algorithm Upgrade fornece {data} Dados (XP).",

  "tip.arec.title": "Algorithm Recalculation",
  "tip.arec.locked": "Requer Machine Learning (Nível da Instalação 2).",
  "tip.arec.requires": "Requer {conv} Algorithm Upgrades (estudo anterior);",
  "tip.arec.data": "Cada Algorithm Recalculation fornece {data} Dados (XP).",

  "tip.ared.title": "Algorithm Redesign",
  "tip.ared.requires": "Requer {conv} Algorithm Recalculations (estudo anterior);",
  "tip.ared.data": "Cada Algorithm Redesign fornece {data} Dados (XP).",

  "tip.studyImprove.title": "Níveis de Estudo",
  "tip.studyImprove.p1": "Acumule algoritmos suficientes do mesmo tipo para melhorar seu Nível de Estudo.",
  "tip.studyImprove.p2": "Níveis de Estudo mais altos reduzem o tempo de pesquisa sem consumir seus algoritmos.",
  "tip.studyImprove.p3": "Os Níveis de Estudo são resetados após o Machine Learning ou Setup Optimization.",

  "tip.ml.title": "Machine Learning",
  "tip.ml.p1": "Cada nível de Machine Learning torna seus algoritmos mais poderosos.",
  "tip.ml.p2": "O Machine Learning exige Dados (XP), vindos dos seus algoritmos atuais.",
  "tip.ml.p3": "Converter algoritmos inferiores em superiores aumenta a produção de Energia, mas normalmente reduz seus Dados disponíveis.",
  "tip.ml.p4": "Encontre o equilíbrio certo entre gerar Energia e avançar sua instalação.",
  "tip.ml.p5": "O Machine Learning reseta seus algoritmos e Níveis de Estudo, mas preserva sua Energia e Dispositivos.",

  "tip.fo.title": "Setup Optimization",
  "tip.fo.p1": "Reestrutura sua instalação para conceder um multiplicador permanente aos dispositivos operacionais.",
  "tip.fo.p2": "Reseta Energia, algoritmos, Níveis de Estudo e hardware convencional, preservando Nível da Instalação e conquistas permanentes.",

});
