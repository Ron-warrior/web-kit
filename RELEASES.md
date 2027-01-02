# Releases

- Unreleased (Round 15, 2027-01-02) — Added `tools/kit-upgrade.sh` (one-command pin upgrade with `--check`), selftest coverage, identical `docs/KITS-INDEX.md`, and the README "One-command upgrade" section; newest tag stays `v0.3.0`. CI run `53263192073` green. Proof on temporary branch `r15-upgrade-proof` in English-Read: upgrade from `v0.2.0` to `v0.3.0` rewritten files passed Kit check run `53264067519` green; branch deleted, app main unchanged.
- v0.3.0 — Annotated tag cut at `8d7ad4ebe20096e29ae5a86f34897be5160745bf` (tag object `94ecc2303d7eef77e3cfc1648eb7bc52c8ff3ce4`); includes the kit-check version guard (fails old or unknown pins), docs/UPGRADE.md and TEMPLATE.md; adopters moved to v0.3.0. CI run `53251365776` green.
- v0.2.0 — Tag pin support in kit-check, release sync guard, adopter pin table and docs.
- v0.1.0 — Initial shared web modules, offline assets, link checker and kit-check workflow.
