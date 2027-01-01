# Changelog

Notable changes to web-kit, by round.

## Round 4 - 2027-01-01

- Documentation: added the "Use this in 3 steps" adoption section to
  `README.md` (manifest link, `initOfflineUI({ base: "/" })` call, all four
  offline/update DOM hooks, generation and CI checks, and no-build vendoring
  of both CLIs with sibling `bin/` and `lib/` folders) and this
  `CHANGELOG.md`.

## Round 3 - 2027-01-01

- Added the offline layer (package version `0.3.0`): `lib/offline.js`,
  `lib/offline-build.js`, `bin/offline-assets.mjs` and `styles/offline.css`.
- Added service worker and web manifest generation, offline-ready state,
  new-version update prompt, offline study support and safe versioned cache
  cleanup limited to each site's cache prefix.
- Adopted by leaving-cert-study, leaving-cert-study-rushed and English-Read.
  The browser offline/online suite passed 70/70 checks.

## Round 2 - 2027-01-01

- Added `pickWeakestTopic` to the review helpers.
- Added first-paint theme bootstrap, print contrast fixes, hidden print
  markers and theme-color sync for choice mode.
- Updated the package to `0.2.3` and recorded browser and CI adoption evidence.

## Round 1 - 2027-01-01

- Initial shared kit: storage, search, review and theme modules, link checker
  core and CLI with tests, shared print stylesheet, README and CI.
