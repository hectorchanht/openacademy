---
created: 2026-12-29
title: Remove the finished coverage worktrees
severity: low
source: .planning/audits/drift-2026-12-29.md (D11)
files: [.claude/worktrees/]
---

## Problem
Seven `coverage-*` worktrees from 2026-12-07 to 2026-12-28 remain. On 2026-12-29 all were clean, with no commits missing from `main`. Three of their branches are also on GitHub.

## Done when
- Each is checked again for uncommitted work and live sessions, then removed with `git worktree remove` and `git branch -d` (no force).
