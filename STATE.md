# web-kit state

Date: 2027-01-01

## What it does

Reusable, dependency-free static-site modules extracted from the duplicated
code in leaving-cert-study, leaving-cert-study-rushed and English-Read:

- `bin/check-links.mjs` + `lib/link-checker.js` - internal link checker for a
  built site, with `--base` prefix support.
- `lib/search.js` - search scoring, snippets, filters, result lists, palette
  keyboard movement, recent searches, index loading.
- `lib/review.js` - spaced review schedule, due checks, rubric marks,
  weakest-first review queue and counts.
- `lib/storage.js` - safe storage reads/writes, JSON with validators,
  namespaced keys, settings, debounce, progress export/parse/restore.
- `lib/theme.js` - four study themes, dark/light/system choice, system theme
  watching, focus mode, plus first-paint helpers `applyFirstPaintTheme` and
  `themeBootstrapScript({mode: "study"|"choice"})` (classic inline head script
  that sets theme/focus attributes before the first stylesheet paints).
  Choice mode also updates `meta[name="theme-color"]` (`#0b1220` dark,
  `#f7f6f2` light).
- `styles/print.css` - shared `@media print` rules (print only; no screen
  rules). Hides `.demo` blocks, overlays/palettes/dialogs, toasts/install
  elements and interactive review controls, and flattens question-bank and
  review surfaces to readable dark-on-light print output, including `.qcard`,
  `.qanswer`, `.topic-panel`, `.qcode`, `.qbox` and `.qbar`.
- `package.json` - ESM exports map, `bin`, zero dependencies, `npm test`
  (version `0.2.2`).

## Tests

`npm test` runs:

- `tests/link-checker.test.mjs` - module + CLI (good site, missing links,
  base prefix, single-quote notes, missing folder/no HTML, child process).
- `tests/search.test.mjs` - terms, scoring, snippets, filters, sorting,
  movement, keyboard actions, recents, index loading.
- `tests/review.test.mjs` - schedule/mark/clear/due maths, rubric marks, rank,
  queue order, counts.
- `tests/storage.test.mjs` - blocked/quota storage, bad JSON, validators,
  empty cleanup, keys, settings, debounce, snapshots.
- `tests/theme.test.mjs` - study themes, picker/toggle painting, three-state
  choice, system media changes, focus mode, first-paint helpers, choice-mode
  theme-color sync.
- `tests/print.test.mjs` - print CSS structure/content (including `.demo`,
  palette/dialog, review-control and question-bank print rules) and package
  exports.
- `tests/selftest.sh` - original shell check with a fake site.

All 56 Node tests + selftest pass on Node 24 locally (Node 22 in CI). No
Android/Rust/QEMU needed. Local Playwright/Chromium browser checks against the
built sites passed: leaving-cert-study 49/49 checks, leaving-cert-study-rushed
30/30 checks, English-Read 26/26 checks, covering first-paint theme/focus,
light/dark themes, print media, search palette, review controls, question-bank
print contrast and choice-mode theme-color.

CI (`.github/workflows/ci.yml`) runs `npm test` on push and pull request.
Code/fix head: `961d0e27c337386c7e353ad492a1ddf416044673` (local equivalent
`76e87aa`, package `0.2.2`). CI green on main commit
`052702fc673a9ddb0c2401ac94d8f7126c3ea77c` (run `53117917784`, push run
covering the v0.2.2 code and STATE update). This STATE.md correction is
docs-only and triggers a final push CI run.

## Adopted by

- **leaving-cert-study**: re-pinned to
  `961d0e27c337386c7e353ad492a1ddf416044673` in local HEAD `5de5698`
  (earlier local commits `f330b7d` theme-color order fix, `e4830c4`
  question-bank print contrast, `6ea7c82` final re-vendor). Remote head after
  push: `075b31e6d58d54d12d3c43dc878560e91f23e43e`. Vendored `lib/*.js` and `styles/print.css`
  match the kit. The first-paint study bootstrap runs in `<head>` after
  `theme-color` and before the first stylesheet. Local browser check: 49/49
  passed.
- **leaving-cert-study-rushed**: re-pinned to
  `961d0e27c337386c7e353ad492a1ddf416044673` in local HEAD `973c4af`
  (earlier local commits `1f95b0c`, `952254b`, `08a4dcf`). Remote head after
  push: `b6ae8601e36a53481a68c699c22f2e4061273b25`. Uses
  `themeBootstrapScript({mode: "choice"})`; shared print rules are imported
  last and the old local `.demo` override is gone. Local browser check: 30/30
  passed.
- **English-Read**: storage helpers adopted earlier; reader Clear now persists
  across reload (`98aad82` + `593c622`), and a readable print-only layout was
  added (`f844930`). Re-pinned to `961d0e27c337386c7e353ad492a1ddf416044673`
  in local HEAD `a019213`; remote head after push:
  `9dd0730779bcc62a1fc52e9e9149220839ca2a45`. The three `index.html` copies are
  byte-identical. Local browser check: 26/26 passed.

## Commits

Small topical commits in this repo (oldest first):

- Add shared storage, search, review and theme modules
- Extract link checker core and add CLI tests
- Add shared print stylesheet and tests
- Document modules, adoption map and CI
- Add first-paint theme bootstrap and restore `.demo` print hiding (local
  `8c2064d`; remote equivalent `6fdc3df`)
- Hide palettes, dialogs and review controls when printing (local `6571f11`)
- Update print contrast, hide markers and sync choice theme-color (local
  `76e87aa`, package `0.2.2`; code/fix remote head
  `961d0e27c337386c7e353ad492a1ddf416044673`)
