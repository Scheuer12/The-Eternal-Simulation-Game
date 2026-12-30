export const HOTKEY_ACTIONS = Object.freeze({
  A: "Study A.Imp", U: "Study A.Upg", R: "Study A.Rec",
  G: "Study A.Red", T: "Install Transistor", M: "Run Machine Learning",
});

const ACTION_ORDER = Object.keys(HOTKEY_ACTIONS);
const SEQUENTIAL_KEYS = "QWERASDF";

export function normalizeHotkeys(raw = {}) {
  const layout = ["classic", "sequential", "custom"].includes(raw?.layout) ? raw.layout : "classic";
  const keys = ACTION_ORDER.map((action) => String(raw?.custom?.[action] ?? action).toUpperCase());
  const valid = keys.every(isHotkeyLetter) && new Set(keys).size === ACTION_ORDER.length;
  return { layout, custom: Object.fromEntries(ACTION_ORDER.map((action, index) => [action, valid ? keys[index] : action])) };
}

export function isHotkeyLetter(key) {
  return typeof key === "string" && /^[A-Z]$/.test(key);
}

export function getHotkey(state, action) {
  const settings = state.settings?.hotkeys;
  if (settings?.layout === "sequential") return SEQUENTIAL_KEYS[ACTION_ORDER.indexOf(action)] ?? action;
  if (settings?.layout === "custom") return settings.custom[action] ?? action;
  return action;
}

export function getHotkeyAction(state, key) {
  return ACTION_ORDER.find((action) => getHotkey(state, action) === key.toUpperCase());
}
