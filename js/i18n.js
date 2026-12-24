/**
 * js/i18n.js
 * Lightweight centralized internationalization layer for The Eternal Simulation.
 * English ("en") is the default and fallback language.
 * Adding a new language only requires registering a dictionary in LOCALES.
 */

import { PT_BR } from "./locales/pt-BR.js";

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
  rootEl.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (!key) return;
    if (!el.dataset.i18nTitleFallback) {
      el.dataset.i18nTitleFallback = el.getAttribute("title") || "";
    }
    const next = t(key, null, el.dataset.i18nTitleFallback);
    if (el.getAttribute("title") !== next) el.setAttribute("title", next);
  });
  rootEl.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (!key) return;
    if (!el.dataset.i18nPlaceholderFallback) {
      el.dataset.i18nPlaceholderFallback = el.getAttribute("placeholder") || "";
    }
    const next = t(key, null, el.dataset.i18nPlaceholderFallback);
    if (el.getAttribute("placeholder") !== next) el.setAttribute("placeholder", next);
  });
}
