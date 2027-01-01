import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as index from "../lib/index.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

test("print.css contains the shared print rules only inside @media print", () => {
  const css = readFileSync(resolve(ROOT, "styles", "print.css"), "utf8");
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  assert.match(withoutComments, /^@media print\s*\{/, "no screen rules before @media print");
  assert.equal((withoutComments.match(/@media print/g) || []).length, 1);
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length);

  // The original study stylesheets hid .demo when printing; keep that rule in
  // the shared hide list (a local override was easy to miss).
  assert.match(css, /\.demo,\s*\n\s*\.demo-bar,/);

  for (const needle of [
    "@page",
    ".site-head",
    ".demo,",
    ".cmdk-launch",
    ".cmdk-backdrop",
    ".palette-backdrop",
    ".palette,",
    ".nav-drawer",
    ".toast",
    ".install-dock",
    ".keys-panel",
    ".review-note",
    ".qnote,",
    ".bank-sets,",
    ".qbox,",
    ".qbar,",
    ".qcard,",
    ".qanswer,",
    ".topic-panel",
    ".qprompt,",
    ".qscheme summary,",
    ".qtag,",
    ".qnum",
    ".qcode,",
    "pre.qcode",
    "button,",
    "input,",
    "select,",
    "textarea,",
    "[role=\"dialog\"]",
    "[aria-modal=\"true\"]",
    ".theme-sheet",
    ".workbook-actions",
    ".print-head",
    ".print-foot",
    "body.printing-bank .bank-print",
    ".note-page",
    "background: #fff !important",
    "color: #000 !important",
    "break-inside: avoid",
  ]) {
    assert.ok(css.includes(needle), `print.css should include ${needle}`);
  }
});

test("package exports point to files and the entry point re-exports all modules", async () => {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.type, "module");
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  for (const [name, target] of Object.entries(pkg.exports)) {
    if (typeof target === "string") {
      assert.ok(existsSync(resolve(ROOT, target)), `export ${name} -> ${target} exists`);
    }
  }
  for (const name of [
    "searchDocs",
    "readRecent",
    "scheduleReviewState",
    "reviewQueue",
    "readSettings",
    "exportSnapshot",
    "applyStudyTheme",
    "toggleThemeChoice",
    "checkSite",
    "runCli",
  ]) {
    assert.equal(typeof index[name], "function", `index exports ${name}`);
  }
  // Subpath modules resolve from disk as ESM.
  for (const path of ["lib/search.js", "lib/review.js", "lib/storage.js", "lib/theme.js", "lib/link-checker.js"]) {
    const mod = await import(resolve(ROOT, path));
    assert.ok(Object.keys(mod).length > 0, `${path} has exports`);
  }
});
