---
created: 2026-12-29
title: Run node --test in CI
severity: medium
source: .planning/audits/drift-2026-12-29.md (D3)
files: [.github/workflows/]
---

## Problem
74 tests exist and none runs in CI. The two workflows only run the shared chrome and publish checks.

## Done when
- A workflow runs `node --test` on push and pull request.
- The workflow is shown to go red on a deliberately broken test, on a branch.

## Done 2027-01-01
Fixed with its tests in `test/site.test.mjs` and the steps in `.github/workflows/test.yml`.
