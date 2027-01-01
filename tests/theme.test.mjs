import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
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
  applyFirstPaintTheme,
  themeBootstrapScript,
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

  const { doc, root, meta } = fakeDocument();
  const storage = new FakeStorage();
  assert.equal(applyThemeChoice(doc, "dark", true, { storage }), "dark");
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.dataset.themeChoice, "dark");
  assert.equal(storage.getItem(THEME_STORAGE_KEY), "dark");
  assert.equal(meta.getAttribute("content"), "#0b1220");

  assert.equal(applyThemeChoice(doc, "light", false, { storage }), "light");
  assert.equal(root.dataset.theme, "light");
  assert.equal(storage.getItem(THEME_STORAGE_KEY), "light");
  assert.equal(meta.getAttribute("content"), "#f7f6f2");

  assert.equal(applyThemeChoice(doc, "system", true, { storage }), "light");
  assert.equal(root.dataset.theme, "light");
  assert.equal(root.dataset.themeChoice, "system");
  assert.equal(storage.getItem(THEME_STORAGE_KEY), null);
  assert.equal(meta.getAttribute("content"), "#f7f6f2");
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

test("applyFirstPaintTheme sets study theme, meta, focus and class without buttons", () => {
  const { doc, root, meta } = fakeDocument();
  root.dataset.palette = "stale";
  const storage = new FakeStorage({ "gk-web-theme": "grey-dark", "gk-web-focus": "on" });

  const state = applyFirstPaintTheme(doc, { mode: "study", storage });
  assert.deepEqual(state, { theme: "dark", studyTheme: "grey-dark", focus: true });
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.dataset.studyTheme, "grey-dark");
  assert.equal(root.dataset.palette, "grey");
  assert.equal(root.dataset.focus, "on");
  assert.equal(root.classList.contains("focus-reading"), true);
  assert.equal(meta.getAttribute("content"), "#0d0d0d");

  // Legacy grey migrates, unknown values fall back to dark, focus off, palette
  // removed, and blocked storage never throws.
  const second = fakeDocument();
  second.root.dataset.palette = "old";
  const legacy = new FakeStorage({ "gk-web-theme": "grey" });
  assert.equal(applyFirstPaintTheme(second.doc, { storage: legacy }).studyTheme, "grey-dark");
  legacy.throwGet = true;
  const fallback = applyFirstPaintTheme(second.doc, { storage: legacy });
  assert.deepEqual(fallback, { theme: "dark", studyTheme: "dark", focus: false });
  assert.equal("palette" in second.root.dataset, false);
  assert.equal(second.root.dataset.focus, "off");
  assert.equal(second.root.classList.contains("focus-reading"), false);
  assert.equal(second.meta.getAttribute("content"), "#0b1220");
  assert.throws(() => applyFirstPaintTheme(second.doc, { mode: "bogus" }), /Unknown theme mode/);
});

test("applyFirstPaintTheme handles the dark/light/system choice", () => {
  const { doc, root, meta } = fakeDocument();
  const storage = new FakeStorage({ "gk-web-theme": "light", "gk-web-focus": "on" });
  assert.deepEqual(applyFirstPaintTheme(doc, { mode: "choice", storage }), {
    theme: "light",
    choice: "light",
    focus: true,
  });
  assert.equal(root.dataset.theme, "light");
  assert.equal(root.dataset.themeChoice, "light");
  assert.equal(root.dataset.focus, "on");
  assert.equal(root.classList.contains("focus-reading"), true);
  assert.equal(meta.getAttribute("content"), "#f7f6f2");

  const system = fakeDocument();
  assert.deepEqual(
    applyFirstPaintTheme(system.doc, { mode: "choice", storage: new FakeStorage(), prefersLight: true }),
    { theme: "light", choice: "system", focus: false },
  );
  assert.equal(system.root.dataset.theme, "light");
  assert.equal(system.root.dataset.themeChoice, "system");
  assert.equal(system.root.classList.contains("focus-reading"), false);
  assert.equal(system.meta.getAttribute("content"), "#f7f6f2");

  const systemDark = fakeDocument();
  applyFirstPaintTheme(systemDark.doc, { mode: "choice", storage: new FakeStorage(), prefersLight: false });
  assert.equal(systemDark.root.dataset.theme, "dark");
  assert.equal(systemDark.meta.getAttribute("content"), "#0b1220");
});

function runBootstrap(script, { storage, prefersLight = false, meta = new FakeElement() } = {}) {
  const { doc, root } = fakeDocument({ meta });
  vm.runInNewContext(script, {
    document: doc,
    localStorage: storage,
    window: { matchMedia: () => ({ matches: prefersLight }) },
  });
  return { root, meta };
}

test("themeBootstrapScript study script paints before paint from shared keys", () => {
  const script = themeBootstrapScript({ mode: "study" });
  assert.doesNotMatch(script, /\b(import|export)\b/);
  assert.equal(script.includes("</script"), false);
  const storage = new FakeStorage({ "gk-web-theme": "grey-light", "gk-web-focus": "on" });
  const { root, meta } = runBootstrap(script, { storage });
  assert.equal(root.dataset.theme, "light");
  assert.equal(root.dataset.studyTheme, "grey-light");
  assert.equal(root.dataset.palette, "grey-light");
  assert.equal(root.dataset.focus, "on");
  assert.equal(root.classList.contains("focus-reading"), true);
  assert.equal(meta.getAttribute("content"), "#f1f1f1");

  const legacy = runBootstrap(script, { storage: new FakeStorage({ "gk-web-theme": "grey" }) });
  assert.equal(legacy.root.dataset.studyTheme, "grey-dark");
  assert.equal(legacy.root.dataset.palette, "grey");
  assert.equal(legacy.meta.getAttribute("content"), "#0d0d0d");

  const blocked = new FakeStorage();
  blocked.throwGet = true;
  const fallback = runBootstrap(script, { storage: blocked });
  assert.equal(fallback.root.dataset.theme, "dark");
  assert.equal(fallback.root.dataset.studyTheme, "dark");
  assert.equal("palette" in fallback.root.dataset, false);
  assert.equal(fallback.root.dataset.focus, "off");
  assert.equal(fallback.root.classList.contains("focus-reading"), false);
  assert.equal(fallback.meta.getAttribute("content"), "#0b1220");
});

test("themeBootstrapScript choice script resolves dark/light/system and focus", () => {
  const script = themeBootstrapScript({ mode: "choice" });
  assert.doesNotMatch(script, /\b(import|export)\b/);
  assert.equal(script.includes("</script"), false);

  const systemLight = runBootstrap(script, { storage: new FakeStorage(), prefersLight: true });
  assert.equal(systemLight.root.dataset.theme, "light");
  assert.equal(systemLight.root.dataset.themeChoice, "system");
  assert.equal(systemLight.root.dataset.focus, "off");
  assert.equal(systemLight.root.classList.contains("focus-reading"), false);
  assert.equal(systemLight.meta.getAttribute("content"), "#f7f6f2");

  const systemDark = runBootstrap(script, {
    storage: new FakeStorage({ "gk-web-theme": "bogus", "gk-web-focus": "on" }),
    prefersLight: true,
  });
  assert.equal(systemDark.root.dataset.theme, "light");
  assert.equal(systemDark.root.dataset.themeChoice, "system");
  assert.equal(systemDark.root.dataset.focus, "on");
  assert.equal(systemDark.root.classList.contains("focus-reading"), true);
  assert.equal(systemDark.meta.getAttribute("content"), "#f7f6f2");

  const savedDark = runBootstrap(script, {
    storage: new FakeStorage({ "gk-web-theme": "dark" }),
    prefersLight: true,
  });
  assert.equal(savedDark.root.dataset.theme, "dark");
  assert.equal(savedDark.root.dataset.themeChoice, "dark");
  assert.equal(savedDark.meta.getAttribute("content"), "#0b1220");

  const blocked = new FakeStorage();
  blocked.throwGet = true;
  const fallback = runBootstrap(script, { storage: blocked, prefersLight: false });
  assert.equal(fallback.root.dataset.theme, "dark");
  assert.equal(fallback.root.dataset.themeChoice, "system");
  assert.equal(fallback.root.dataset.focus, "off");
  assert.equal(fallback.root.classList.contains("focus-reading"), false);
  assert.equal(fallback.meta.getAttribute("content"), "#0b1220");
  assert.throws(() => themeBootstrapScript({ mode: "nope" }), /Unknown theme mode/);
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
