---
created: 2026-12-29
title: Give visitors an analytics opt-out that works on this site
severity: high
source: .planning/audits/drift-2026-12-29.md (D2)
files: [index.html]
---

## Problem
`index.html:62` promises an opt-out in the footer, but nothing calls `DA.setOptOut`. The checkbox on `dawnstudio.app/privacy` saves to that origin's `localStorage`, so it has no effect on `openacademy.dawnstudio.app`.

## Done when
- A control on this site calls `DA.setOptOut(true/false)` and shows its state.
- Confirmed in a real browser: after opting out and reloading, no request goes to PostHog.
- The shared footer or privacy page is considered first, since other subdomains may have the same gap.

## Done 2027-01-01
Fixed with its tests in `test/site.test.mjs` and the steps in `.github/workflows/test.yml`.
