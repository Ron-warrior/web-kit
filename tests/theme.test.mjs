import test from "node:test";
import assert from "node:assert/strict";
import {
  THEME_STORAGE_KEY,
  FOCUS_STORAGE_KEY,
  STUDY_THEMES,
  normalizeStudyTheme,
  applyStudyTheme,
  readStudyTheme,
  setStudyTheme,
  readThemeChoice,
  resolveTheme,
  nextThemeChoice,
  applyThemeChoice,
  paintThemeChoiceToggle,
  toggleThemeChoice,
  systemPrefersLight,
  watchSystemTheme,
  readFocus,
  applyFocus,
  toggleFocus,
} from "../lib/theme.js";
import { FakeStorage, FakeElement, fakeDocument } from "./helpers.mjs";

function pickerTheme() {
  const sets = Object.keys(STUDY_THEMES).map((id) => {
    const button = new FakeElement({ "data-theme-set": id });
    button.children["[data-theme-check]"] = new FakeElement();
    button.children["[data-theme-check]"].hidden = true;
    return button;
  });
  const toggle = new FakeElement({ "data-theme-toggle": "" });
  toggle.children["[data-theme-label]"] = new FakeElement();
  const { doc, root, meta } = fakeDocument({ sets, toggles: [toggle] });
  return { doc, root, meta, sets, toggle };
}

test("normalizeStudyTheme migrates grey and falls back to dark", () => {
  assert.equal(normalizeStudyTheme("dark"), "dark");
  assert.equal(normalizeStudyTheme("light"), "light");
  assert.equal(normalizeStudyTheme("grey"), "grey-dark");
  assert.equal(normalizeStudyTheme("grey-light"), "grey-light");
  assert.equal(normalizeStudyTheme("sepia"), "dark");
  assert.equal(normalizeStudyTheme(null), "dark");
  assert.deepEqual(Object.keys(STUDY_THEMES), ["dark", "light", "grey-dark", "grey-light"]);
});

test("applyStudyTheme updates root data, meta, picker and toggle buttons", () => {
  const { doc, root, meta, sets, toggle } = pickerTheme();
  root.dataset.palette = "old";

  const applied = applyStudyTheme(doc, "grey-dark");
  assert.equal(applied, "grey-dark");
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.dataset.studyTheme, "grey-dark");
  assert.equal(root.dataset.palette, "grey");
  assert.equal(meta.getAttribute("content"), "#0d0d0d");

  const grey = sets.find((b) => b.getAttribute("data-theme-set") === "grey-dark");
  const dark = sets.find((b) => b.getAttribute("data-theme-set") === "dark");
  assert.equal(grey.getAttribute("aria-pressed"), "true");
  assert.equal(grey.querySelector("[data-theme-check]").hidden, false);
  assert.equal(dark.getAttribute("aria-pressed"), "false");
  assert.equal(dark.querySelector("[data-theme-check]").hidden, true);

  assert.equal(toggle.getAttribute("aria-label"), "Theme: Graphite. Choose a theme.");
  assert.equal(toggle.getAttribute("title"), "Theme: Graphite. Choose a theme.");
  assert.equal(toggle.querySelector("[data-theme-label]").textContent, "Graphite");

  // Switching to a theme without a palette removes the old attribute.
  applyStudyTheme(doc, "light");
  assert.equal(root.dataset.theme, "light");
  assert.equal(root.dataset.studyTheme, "light");
  assert.equal("palette" in root.dataset, false);
  assert.equal(meta.getAttribute("content"), "#f7f6f2");

  // Unknown ids fall back to dark.
  assert.equal(applyStudyTheme(doc, "bogus"), "dark");
});

test("readStudyTheme and setStudyTheme persist only valid themes", () => {
  const { doc } = pickerTheme();
  const storage = new FakeStorage();
  assert.equal(readStudyTheme(storage), "dark");
  assert.equal(setStudyTheme(doc, "grey-dark", { storage }), "grey-dark");
  assert.equal(storage.getItem(THEME_STORAGE_KEY), "grey-dark");
  assert.equal(readStudyTheme(storage), "grey-dark");

  storage.setItem(THEME_STORAGE_KEY, "grey");
  assert.equal(readStudyTheme(storage), "grey-dark");
  storage.setItem(THEME_STORAGE_KEY, "sepia");
  assert.equal(readStudyTheme(storage), "dark");
  storage.throwGet = true;
  assert.equal(readStudyTheme(storage), "dark");
  assert.equal(setStudyTheme(doc, "light", { storage: null }), "light");
});

test("three-state theme choice resolves, cycles and persists", () => {
  assert.equal(readThemeChoice(new FakeStorage()), "system");
  assert.equal(readThemeChoice(new FakeStorage({ "gk-web-theme": "light" })), "light");
  assert.equal(readThemeChoice(new FakeStorage({ "gk-web-theme": "dark" })), "dark");
  assert.equal(readThemeChoice(new FakeStorage({ "gk-web-theme": "weird" })), "system");

  assert.equal(resolveTheme("dark", true), "dark");
  assert.equal(resolveTheme("light", false), "light");
  assert.equal(resolveTheme("system", true), "light");
  assert.equal(resolveTheme("system", false), "dark");

  assert.equal(nextThemeChoice("dark"), "light");
  assert.equal(nextThemeChoice("light"), "system");
  assert.equal(nextThemeChoice("system"), "dark");
  assert.equal(nextThemeChoice("weird"), "dark");

  const { doc, root } = fakeDocument();
  const storage = new FakeStorage();
  assert.equal(applyThemeChoice(doc, "dark", true, { storage }), "dark");
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.dataset.themeChoice, "dark");
  assert.equal(storage.getItem(THEME_STORAGE_KEY), "dark");

  assert.equal(applyThemeChoice(doc, "light", false, { storage }), "light");
  assert.equal(root.dataset.theme, "light");
  assert.equal(storage.getItem(THEME_STORAGE_KEY), "light");

  assert.equal(applyThemeChoice(doc, "system", true, { storage }), "light");
  assert.equal(root.dataset.theme, "light");
  assert.equal(root.dataset.themeChoice, "system");
  assert.equal(storage.getItem(THEME_STORAGE_KEY), null);
});

test("toggleThemeChoice cycles and repaints every toggle button", () => {
  const button = new FakeElement({ "data-theme-toggle": "" });
  const label = new FakeElement();
  button.children["[data-theme-label]"] = label;
  const { doc, root } = fakeDocument({ toggles: [button] });
  const storage = new FakeStorage({ [THEME_STORAGE_KEY]: "dark" });

  root.dataset.themeChoice = "dark";
  const first = toggleThemeChoice(doc, { storage, prefersLight: false });
  assert.deepEqual(first, { choice: "light", theme: "light" });
  assert.equal(root.dataset.themeChoice, "light");
  assert.equal(root.dataset.theme, "light");
  assert.equal(storage.getItem(THEME_STORAGE_KEY), "light");
  assert.equal(button.getAttribute("aria-label"), "Switch to dark mode");
  assert.equal(button.getAttribute("aria-pressed"), "false");
  assert.equal(label.textContent, "Dark mode");

  const second = toggleThemeChoice(doc, { storage, prefersLight: true });
  assert.deepEqual(second, { choice: "system", theme: "light" });
  assert.equal(storage.getItem(THEME_STORAGE_KEY), null);
  assert.equal(button.getAttribute("aria-label"), "Switch to dark mode");
  assert.equal(label.textContent, "System theme");

  const third = toggleThemeChoice(doc, { storage, prefersLight: true });
  assert.deepEqual(third, { choice: "dark", theme: "dark" });
  assert.equal(storage.getItem(THEME_STORAGE_KEY), "dark");
  assert.equal(button.getAttribute("aria-label"), "Switch to light mode");
  assert.equal(button.getAttribute("aria-pressed"), "true");
  assert.equal(label.textContent, "Light mode");
});

test("paintThemeChoiceToggle handles a button without a label", () => {
  const button = new FakeElement();
  paintThemeChoiceToggle(button, { choice: "dark", resolvedTheme: "dark" });
  assert.equal(button.getAttribute("aria-pressed"), "true");
  assert.equal(button.getAttribute("aria-label"), "Switch to light mode");
});

test("system theme helpers read matchMedia and unsubscribe", () => {
  const listeners = new Map();
  const media = {
    matches: true,
    addEventListener(type, fn) {
      listeners.set(fn, type);
    },
    removeEventListener(type, fn) {
      listeners.delete(fn);
    },
  };
  const win = { matchMedia: (query) => (query.includes("light") ? media : null) };
  assert.equal(systemPrefersLight(win), true);
  assert.equal(systemPrefersLight({}), false);
  assert.equal(
    systemPrefersLight({
      matchMedia() {
        throw new Error("blocked");
      },
    }),
    false,
  );

  const seen = [];
  const unsubscribe = watchSystemTheme(win, (value) => seen.push(value));
  for (const [fn] of listeners) fn({ matches: false });
  assert.deepEqual(seen, [false]);
  unsubscribe();
  assert.equal(listeners.size, 0);
  assert.equal(typeof watchSystemTheme({}, () => {}), "function");
});

test("focus helpers read, apply, paint and toggle", () => {
  const button = new FakeElement();
  const { doc, root } = fakeDocument({ focus: [button] });
  const storage = new FakeStorage();

  assert.equal(readFocus(storage), false);
  storage.setItem(FOCUS_STORAGE_KEY, "on");
  assert.equal(readFocus(storage), true);
  storage.throwGet = true;
  assert.equal(readFocus(storage), false);
  storage.throwGet = false;

  applyFocus(doc, true);
  assert.equal(root.dataset.focus, "on");
  assert.equal(root.classList.contains("focus-reading"), true);
  assert.equal(button.textContent, "Exit focus");
  assert.equal(button.getAttribute("aria-label"), "Exit focus mode");
  assert.equal(button.getAttribute("aria-pressed"), "true");

  assert.equal(toggleFocus(doc, { storage }), false);
  assert.equal(root.dataset.focus, "off");
  assert.equal(root.classList.contains("focus-reading"), false);
  assert.equal(button.textContent, "Focus");
  assert.equal(button.getAttribute("aria-label"), "Enter focus mode");
  assert.equal(button.getAttribute("aria-pressed"), "false");
  assert.equal(storage.getItem(FOCUS_STORAGE_KEY), "off");

  assert.equal(toggleFocus(doc, { storage }), true);
  assert.equal(storage.getItem(FOCUS_STORAGE_KEY), "on");
});
