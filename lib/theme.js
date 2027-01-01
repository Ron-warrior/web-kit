// Shared theme handling for the study apps:
//
// - Four named themes (Midnight, Daylight, Graphite, Silver) used by
//   leaving-cert-study, with `data-theme`, `data-study-theme`, `data-palette`,
//   the theme-color meta tag, the theme picker buttons and the toggle label.
// - Three-state dark / light / system choice used by leaving-cert-study-rushed,
//   with `data-theme`, `data-theme-choice`, system changes and the cycle toggle.
// - Focus mode helpers shared by both apps.
//
// Functions take the document (or window) as an argument, so tests can pass a
// small fake; no module-level DOM access happens on import.

import { readRaw, writeRaw, removeRaw } from "./storage.js";

export const THEME_STORAGE_KEY = "gk-web-theme";
export const FOCUS_STORAGE_KEY = "gk-web-focus";

/** The four study themes. `grey` is the old id for `grey-dark`. */
export const STUDY_THEMES = {
  dark: { theme: "dark", palette: "", name: "Midnight", color: "#0b1220" },
  light: { theme: "light", palette: "", name: "Daylight", color: "#f7f6f2" },
  "grey-dark": { theme: "dark", palette: "grey", name: "Graphite", color: "#0d0d0d" },
  "grey-light": { theme: "light", palette: "grey-light", name: "Silver", color: "#f1f1f1" },
};

/**
 * Resolve a stored or requested theme id to one of `STUDY_THEMES`. Unknown ids
 * fall back to `dark`; `grey` migrates to `grey-dark`.
 *
 * @param {string|null|undefined} id
 * @returns {"dark"|"light"|"grey-dark"|"grey-light"}
 */
export function normalizeStudyTheme(id) {
  if (id === "grey") return "grey-dark";
  return Object.prototype.hasOwnProperty.call(STUDY_THEMES, id) ? id : "dark";
}

function metaThemeColor(doc) {
  return doc.querySelector?.('meta[name="theme-color"]') ?? null;
}

function setData(root, key, value) {
  if (root.dataset) root.dataset[key] = value;
}

/**
 * Apply one of the four study themes to the document. Updates the root data
 * attributes, the `theme-color` meta tag, `[data-theme-set]` picker buttons
 * and `[data-theme-toggle]` buttons. With `persist`, also saves the theme key.
 *
 * @param {Document|object} doc
 * @param {string} id
 * @param {{storage?: Storage|null, key?: string, persist?: boolean}} [options]
 * @returns {string} the canonical theme id
 */
export function applyStudyTheme(
  doc,
  id,
  { storage = null, key = THEME_STORAGE_KEY, persist = false } = {},
) {
  const themeId = normalizeStudyTheme(id);
  const spec = STUDY_THEMES[themeId];
  const root = doc.documentElement;
  setData(root, "theme", spec.theme);
  setData(root, "studyTheme", themeId);
  if (spec.palette) setData(root, "palette", spec.palette);
  else if (root.dataset) delete root.dataset.palette;

  const meta = metaThemeColor(doc);
  if (meta) meta.setAttribute("content", spec.color);

  doc.querySelectorAll?.("[data-theme-set]").forEach((button) => {
    const selected = button.getAttribute("data-theme-set") === themeId;
    button.setAttribute("aria-pressed", selected ? "true" : "false");
    const check = button.querySelector?.("[data-theme-check]");
    if (check) check.hidden = !selected;
  });

  const description = `Theme: ${spec.name}. Choose a theme.`;
  doc.querySelectorAll?.("[data-theme-toggle]").forEach((button) => {
    button.setAttribute("aria-label", description);
    button.setAttribute("title", description);
    const label = button.querySelector?.("[data-theme-label]");
    if (label) label.textContent = spec.name;
  });

  if (persist) writeRaw(storage, key, themeId);
  return themeId;
}

/**
 * Read the saved study theme, migrating `grey` and falling back to `dark`.
 *
 * @param {Storage|null} storage
 * @param {string} [key]
 * @returns {string}
 */
export function readStudyTheme(storage, key = THEME_STORAGE_KEY) {
  return normalizeStudyTheme(readRaw(storage, key, null));
}

/**
 * Apply a study theme and save it.
 *
 * @param {Document|object} doc
 * @param {string} id
 * @param {{storage?: Storage|null, key?: string}} [options]
 * @returns {string}
 */
export function setStudyTheme(
  doc,
  id,
  { storage = null, key = THEME_STORAGE_KEY } = {},
) {
  return applyStudyTheme(doc, id, { storage, key, persist: true });
}

/**
 * Read the saved dark/light/system choice. No saved value means `system`.
 *
 * @param {Storage|null} storage
 * @param {string} [key]
 * @returns {"dark"|"light"|"system"}
 */
export function readThemeChoice(storage, key = THEME_STORAGE_KEY) {
  const saved = readRaw(storage, key, null);
  return saved === "light" || saved === "dark" ? saved : "system";
}

/**
 * Resolve a choice to the actual light or dark theme.
 *
 * @param {"dark"|"light"|"system"|string} choice
 * @param {boolean} prefersLight
 * @returns {"dark"|"light"}
 */
export function resolveTheme(choice, prefersLight) {
  if (choice === "light" || choice === "dark") return choice;
  return prefersLight ? "light" : "dark";
}

/**
 * The next choice in the three-state cycle dark -> light -> system -> dark.
 *
 * @param {"dark"|"light"|"system"|string} choice
 * @returns {"dark"|"light"|"system"}
 */
export function nextThemeChoice(choice) {
  return choice === "dark" ? "light" : choice === "light" ? "system" : "dark";
}

/**
 * Apply a dark/light/system choice: sets `data-theme` and `data-theme-choice`,
 * and saves it (removing the key when following the system).
 *
 * @param {Document|object} doc
 * @param {"dark"|"light"|"system"|string} choice
 * @param {boolean} prefersLight
 * @param {{storage?: Storage|null, key?: string, persist?: boolean}} [options]
 * @returns {"dark"|"light"} the resolved theme
 */
export function applyThemeChoice(
  doc,
  choice,
  prefersLight,
  { storage = null, key = THEME_STORAGE_KEY, persist = true } = {},
) {
  const clean = choice === "light" || choice === "dark" ? choice : "system";
  const resolved = resolveTheme(clean, prefersLight);
  const root = doc.documentElement;
  setData(root, "theme", resolved);
  setData(root, "themeChoice", clean);
  if (persist) {
    if (clean === "system") removeRaw(storage, key);
    else writeRaw(storage, key, clean);
  }
  return resolved;
}

/**
 * Paint one `[data-theme-toggle]` button for the three-state theme control.
 *
 * @param {object} button
 * @param {{choice: string, resolvedTheme: string}} state
 */
export function paintThemeChoiceToggle(button, { choice, resolvedTheme }) {
  const dark = resolvedTheme !== "light";
  button.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  button.setAttribute("aria-pressed", dark ? "true" : "false");
  const label = button.querySelector?.("[data-theme-label]");
  if (label) {
    label.textContent =
      choice === "system" ? "System theme" : dark ? "Light mode" : "Dark mode";
  }
}

/**
 * Cycle dark -> light -> system, apply and save the next choice, and repaint
 * every `[data-theme-toggle]` button.
 *
 * @param {Document|object} doc
 * @param {{storage?: Storage|null, key?: string, prefersLight?: boolean}} [options]
 * @returns {{choice: "dark"|"light"|"system", theme: "dark"|"light"}}
 */
export function toggleThemeChoice(
  doc,
  { storage = null, key = THEME_STORAGE_KEY, prefersLight = false } = {},
) {
  const root = doc.documentElement;
  const choice = nextThemeChoice(root.dataset?.themeChoice || "dark");
  const theme = applyThemeChoice(doc, choice, prefersLight, { storage, key, persist: true });
  doc.querySelectorAll?.("[data-theme-toggle]").forEach((button) => {
    paintThemeChoiceToggle(button, { choice, resolvedTheme: theme });
  });
  return { choice, theme };
}

/**
 * True when the browser/OS asks for a light colour scheme.
 *
 * @param {Window|object} win
 * @returns {boolean}
 */
export function systemPrefersLight(win) {
  try {
    return !!win.matchMedia?.("(prefers-color-scheme: light)")?.matches;
  } catch {
    return false;
  }
}

/**
 * Watch the system light/dark setting. Calls `onChange(prefersLight)` whenever
 * it changes and returns an unsubscribe function.
 *
 * @param {Window|object} win
 * @param {(prefersLight: boolean) => void} onChange
 * @returns {() => void}
 */
export function watchSystemTheme(win, onChange) {
  let media = null;
  try {
    media = win.matchMedia?.("(prefers-color-scheme: light)") ?? null;
  } catch {
    media = null;
  }
  if (!media) return () => {};
  const listener = (event) => onChange(!!event.matches);
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", listener);
    return () => media.removeEventListener?.("change", listener);
  }
  if (typeof media.addListener === "function") {
    media.addListener(listener);
    return () => media.removeListener?.(listener);
  }
  return () => {};
}

/**
 * Read whether focus mode was on.
 *
 * @param {Storage|null} storage
 * @param {string} [key]
 * @returns {boolean}
 */
export function readFocus(storage, key = FOCUS_STORAGE_KEY) {
  return readRaw(storage, key, "off") === "on";
}

/**
 * Apply focus mode to the document and paint `[data-focus-toggle]` buttons.
 * With `persist`, save `on`/`off`.
 *
 * @param {Document|object} doc
 * @param {boolean} on
 * @param {{storage?: Storage|null, key?: string, persist?: boolean}} [options]
 */
export function applyFocus(
  doc,
  on,
  { storage = null, key = FOCUS_STORAGE_KEY, persist = false } = {},
) {
  const value = on ? "on" : "off";
  const root = doc.documentElement;
  setData(root, "focus", value);
  root.classList?.toggle("focus-reading", on);
  doc.querySelectorAll?.("[data-focus-toggle]").forEach((button) => {
    button.textContent = on ? "Exit focus" : "Focus";
    button.setAttribute("aria-label", on ? "Exit focus mode" : "Enter focus mode");
    button.setAttribute("aria-pressed", on ? "true" : "false");
  });
  if (persist) writeRaw(storage, key, value);
}

/**
 * Flip focus mode, save it and return the new state.
 *
 * @param {Document|object} doc
 * @param {{storage?: Storage|null, key?: string}} [options]
 * @returns {boolean}
 */
export function toggleFocus(doc, { storage = null, key = FOCUS_STORAGE_KEY } = {}) {
  const on = doc.documentElement.dataset?.focus !== "on";
  applyFocus(doc, on, { storage, key, persist: true });
  return on;
}
