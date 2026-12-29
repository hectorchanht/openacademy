---
created: 2026-12-29
title: Fix the pinned analytics bugs in the dawn-analytics repo
severity: medium
source: .planning/audits/drift-2026-12-29.md (D5)
files: [test/site.test.mjs]
---

## Problem
Five `todo` tests pin three bugs in the shared module, all still present in v1.5.0:
1. `scrub()` leaks quoted text when quotes are nested or follow an apostrophe (`:430`, `:627`).
2. An opt-out made in another tab does not hold back queued events (`:578`, two tests).
3. `days_since_last` can be negative (`:567`).

## Done when
- Fixed in the canonical `dawn-analytics` repo, never in this copy.
- Synced here, with the `todo` markers removed and the tests passing.
