export const OFFLINE_MAX_SECONDS = 604800;
export const OFFLINE_FINE_WINDOW_MS = 86400000;
export const DEFAULT_OFFLINE_ACCURACY = "balanced";

export const OFFLINE_ACCURACIES = {
  performance: { label: "Performance", firstDayMs: 1000, laterMs: 5000 },
  balanced: { label: "Balanced", firstDayMs: 250, laterMs: 1000 },
  high: { label: "High", firstDayMs: 250, laterMs: 250 },
  maximum: { label: "Maximum", firstDayMs: 100, laterMs: 100 },
};

export function normalizeOfflineAccuracy(value) {
  return typeof value === "string" && Object.hasOwn(OFFLINE_ACCURACIES, value) ? value : DEFAULT_OFFLINE_ACCURACY;
}

export function getOfflineMaxSeconds(config) {
  const cap = Number(config.offlineProgress?.maxOfflineSeconds);
  return Number.isFinite(cap) && cap > 0 ? Math.min(cap, OFFLINE_MAX_SECONDS) : OFFLINE_MAX_SECONDS;
}
