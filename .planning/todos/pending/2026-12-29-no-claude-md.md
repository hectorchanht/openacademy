---
created: 2026-12-29
title: Add a short CLAUDE.md
severity: low
source: .planning/audits/drift-2026-12-29.md (D7)
files: [CLAUDE.md]
---

## Problem
The rules for this repo exist only as comments in separate files, so a new session can easily edit a generated block by hand.

## Done when
- `CLAUDE.md` follows `~/.claude/claude-md-standard.md` and covers:
  - blocks not to edit by hand: chrome, analytics module, `404.html`, `functions/_middleware.js`;
  - the sync command for each;
  - new public files go in `_routes.json`;
  - the test command, and that `main` is the integration branch.
