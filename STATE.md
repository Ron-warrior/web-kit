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
  watching, focus mode.
- `styles/print.css` - shared `@media print` rules (print only; no screen
  rules).
- `package.json` - ESM exports map, `bin`, zero dependencies, `npm test`.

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
  choice, system media changes, focus mode.
- `tests/print.test.mjs` - print CSS structure/content and package exports.
- `tests/selftest.sh` - original shell check with a fake site.

All pass on Node 24 locally (Node 22 in CI). No Android/Rust/QEMU needed.

## Adopted by

- leaving-cert-study: adoption prepared in this workstream; not yet pushed.
- leaving-cert-study-rushed: adoption prepared in this workstream; not yet
  pushed.
- English-Read: adoption prepared in this workstream; not yet pushed.

(The adoption commits and final state live in the member repos; update this
list when they land.)

## Commits

Small topical commits in this repo (oldest first):

- Add shared storage, search, review and theme modules
- Extract link checker core and add CLI tests
- Add shared print stylesheet and tests
- Document modules, adoption map and CI
