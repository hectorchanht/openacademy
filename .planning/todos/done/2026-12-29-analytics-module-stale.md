---
created: 2026-12-29
title: Sync the inlined analytics module to v1.5.0 and check it in CI
severity: high
source: .planning/audits/drift-2026-12-29.md (D1)
files: [index.html, test/site.test.mjs, .github/workflows/]
---

## Problem
`index.html:171` carries v1.3.0; the canonical `dawn-analytics` module is v1.5.0. This site still sends `duration_bucket` instead of `duration_s`.

## Done when
- `node <dawn-analytics>/scripts/check-inline.mjs --write index.html` has been run and the check exits 0.
- The tests pinning the old version are updated (`test/site.test.mjs:98`, `:110`, `:384`).
- CI runs `check-inline`, so the next upstream release turns it red.

## Done 2027-01-01
Fixed with its tests in `test/site.test.mjs` and the steps in `.github/workflows/test.yml`.
