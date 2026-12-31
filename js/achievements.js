import { big } from "./numeric.js";

// Disable this flag when the Alpha ends. Previously earned unlocks remain in saves.
export const ALPHA_ACTIVE = true;
export const ACHIEVEMENTS = [
  { id: "alpha_pioneer", icon: "🏅", name: "Alpha Pioneer", requirement: "Play during Alpha", flavor: "Google sign-in is coming soon. You will be remembered.", pt: ["Pioneiro Alpha", "Jogue durante o Alpha", "O login com Google chegará em breve. Você será lembrado."], unlocked: () => ALPHA_ACTIVE },
  { id: "smart_computers", icon: "🧠", name: "Smart Computers", requirement: "Perform your first Machine Learning", flavor: "You're going places.", pt: ["Computadores Inteligentes", "Realize seu primeiro Machine Learning", "Você vai longe."], unlocked: s => (s.stats?.totalMachineLearnings ?? 0) > 0 || (s.stats?.highestComputerLevel ?? 1) >= 2 },
  { id: "powerhouse", icon: "⚡", name: "Powerhouse of the Cell", requirement: "Reach 1e-12 J of stored Energy", flavor: "Around the top production of a mitochondria", pt: ["A Usina da Célula", "Alcance 1e-12 J de Energia armazenada", "Cerca da produção máxima de uma mitocôndria"], unlocked: s => big(s.stats?.highestStoredEnergy ?? 0).gte("1e-12") || big(s.energy ?? 0).gte("1e-12") },
  { id: "laziness", icon: "⚙️", name: "Laziness", requirement: "Purchase your first automation", flavor: "This is promising.", pt: ["Preguiça", "Compre sua primeira automação", "Isso é promissor."], unlocked: s => Boolean(s.telemetryMilestones?.first_autocalc_purchase || (s.devices?.chips?.owned ?? 0) > 0) },
  { id: "silicon_valley", icon: "🍌", name: "Silicon Valley Awaits", requirement: "Install your first Transistor", flavor: "Now imagine many on a microprocessor. Power, Data, BANANA!", pt: ["O Vale do Silício Aguarda", "Instale seu primeiro Transistor", "Agora imagine muitos em um microprocessador. Poder, Dados, BANANA!"], unlocked: s => Boolean(s.discovery?.firstTransistorBoardGranted || (s.devices?.transistorsPurchased ?? 0) > 0 || s.telemetryMilestones?.first_transistor) },
  { id: "unlimited_power", icon: "🔋", name: "Phenomenal Powers Within a Tiny Lamp", requirement: "Purchase your first Capacitor", flavor: "", pt: ["Poderes Fenomenais Dentro de uma Lampadazinha", "Compre seu primeiro Capacitor", ""], unlocked: s => (s.devices?.capacitors ?? 0) > 0 },
  { id: "flea_jump", icon: "🦘", name: "Flea Jump", requirement: "Reach 3e-6 J of stored Energy", flavor: "Enough energy for a single flea jump.", pt: ["Salto de Pulga", "Alcance 3e-6 J de Energia armazenada", "Energia suficiente para um salto de pulga."], unlocked: s => big(s.stats?.highestStoredEnergy ?? 0).gte("3e-6") || big(s.energy ?? 0).gte("3e-6") },
  { id: "reset_mechanics", icon: "🔄", name: "Uh! Reset Mechanics!", requirement: "Perform your first Setup Optimization", flavor: "", pt: ["Ah! Mecânicas de Reset!", "Realize sua primeira Otimização de Configuração", ""], unlocked: s => (s.facilityOptimizations ?? 0) > 0 || (s.stats?.totalFacilityOptimizations ?? 0) > 0 },
];

export function evaluateAchievements(state, now = Date.now()) {
  state.achievements ??= {};
  const unlocked = [];
  for (const item of ACHIEVEMENTS) {
    if (!state.achievements[item.id] && item.unlocked(state)) {
      state.achievements[item.id] = new Date(now).toISOString();
      unlocked.push(item.id);
    }
  }
  return unlocked;
}

export function collectStartupAchievementNotifications(previouslyUnlocked, achievements, notifications) {
  const offlineUnlocks = Object.keys(achievements ?? {})
    .filter((id) => !previouslyUnlocked.has(id));
  return Array.from(new Set([...offlineUnlocks, ...notifications]));
}
