/**
 * js/i18n.js
 * Lightweight centralized internationalization layer for The Eternal Simulation.
 * English ("en") is the default and fallback language.
 * Adding a new language only requires registering a dictionary in LOCALES.
 */

import { PT_BR } from "./locales/pt-BR.js";
import { PT_BR_COPY, PT_BR_COPY_KEYS, PT_BR_MESSAGE_TEMPLATES } from "./locales/pt-BR-ui.js";

const STORAGE_KEY = "tes.language";

export const SUPPORTED_LANGUAGES = Object.freeze([
  { code: "en", label: "English" },
  { code: "pt-BR", label: "Português (Brasil)" },
]);

const LOCALES = {
  "pt-BR": PT_BR,
};

let currentLanguage = (() => {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
        return saved;
      }
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return "en";
})();

export function getLanguage() {
  return currentLanguage;
}

export function setLanguage(lang) {
  const valid = SUPPORTED_LANGUAGES.some((l) => l.code === lang) ? lang : "en";
  currentLanguage = valid;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEY, valid);
    }
  } catch {
    // Ignore storage access errors
  }
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = valid;
  }
  return valid;
}

export function interpolate(template, params = null) {
  const str = String(template ?? "");
  if (!params || typeof params !== "object") return str;
  return str.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => {
    return Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : `{${k}}`;
  });
}

/**
 * Translate a key into the active language, falling back to `fallback` (English).
 * When active language is "en", returns `fallback` directly (zero overhead, exact EN text).
 */
export function t(key, params = null, fallback = "") {
  if (currentLanguage !== "en") {
    const dict = LOCALES[currentLanguage];
    if (dict && Object.prototype.hasOwnProperty.call(dict, key)) {
      return interpolate(dict[key], params);
    }
    if (currentLanguage === "pt-BR") {
      const alias = Object.hasOwn(PT_BR_COPY_KEYS, key) ? PT_BR_COPY_KEYS[key] : null;
      if (alias) return interpolate(dict[alias], params);
      if (Object.hasOwn(PT_BR_COPY, key)) return interpolate(PT_BR_COPY[key], params);
    }
  }
  return interpolate(fallback || key, params);
}

/**
 * Convenience helper for inline EN/PT-BR text inside rich article/modal templates
 * where English is already the canonical literal.
 */
export function isPtBr() {
  return currentLanguage === "pt-BR";
}

/**
 * Localize display copy that does not already have a named message key.
 * A tagged template keeps its dynamic values separate from translatable text.
 */
export function translateCopy(source, ...values) {
  if (typeof source === "string") return t(source);
  if (currentLanguage === "en") return String.raw({ raw: source }, ...values);
  const message = source.reduce((text, piece, index) => text + `{${index - 1}}` + piece);
  return t(message, values);
}

let messagePatterns;

/**
 * Some simulation messages are stored as English text in existing saves.
 * Localize them at display time, leaving the saved value and its parameters intact.
 */
export function translateMessage(source) {
  if (typeof source !== "string" || !isPtBr() || !source) return source;
  const exact = translateCopy(source);
  if (exact !== source) return exact;
  messagePatterns ??= PT_BR_MESSAGE_TEMPLATES.map((template) => {
    const fields = [];
    const pattern = template.split(/(\{\d+\})/).map((part, index) => {
      if (index % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      fields.push(part.slice(1, -1));
      return "(.*?)";
    }).join("");
    return { template, fields, regex: new RegExp(`^${pattern}$`) };
  });
  for (const { template, fields, regex } of messagePatterns) {
    const match = regex.exec(source);
    if (match) {
      return t(template, Object.fromEntries(fields.map((field, i) => [field, match[i + 1]])));
    }
  }
  return source;
}

const staticTextSources = new WeakMap();
const localizedAttributes = ["title", "placeholder", "aria-label", "aria-description", "alt"];

export function applyI18nAttributes(rootEl) {
  if (!rootEl || typeof rootEl.querySelectorAll !== "function") return;
  rootEl.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (!key) return;
    if (!el.dataset.i18nFallback) {
      el.dataset.i18nFallback = el.textContent;
    }
    const next = t(key, null, el.dataset.i18nFallback);
    if (el.textContent !== next) el.textContent = next;
  });
  rootEl.querySelectorAll("[data-i18n-text]").forEach((el) => {
    for (const node of el.childNodes) {
      if (node.nodeType !== 3) continue;
      if (!staticTextSources.has(node)) staticTextSources.set(node, node.nodeValue);
      const original = staticTextSources.get(node);
      const message = original.trim();
      const next = message ? original.replace(message, () => translateCopy(message)) : original;
      if (node.nodeValue !== next) node.nodeValue = next;
    }
  });
  for (const attr of localizedAttributes) {
    const marker = `data-i18n-${attr}`;
    rootEl.querySelectorAll(`[${marker}]`).forEach((el) => {
      const fallback = `${marker}-fallback`;
      if (!el.hasAttribute(fallback)) el.setAttribute(fallback, el.getAttribute(attr) || "");
      const original = el.getAttribute(fallback);
      const next = t(el.getAttribute(marker) || original, null, original);
      if (el.getAttribute(attr) !== next) el.setAttribute(attr, next);
    });
  }
}
