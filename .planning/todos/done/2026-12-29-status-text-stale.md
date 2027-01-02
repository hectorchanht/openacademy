---
created: 2026-12-29
title: Update the STATUS text, or stop calling it current
severity: low
source: .planning/audits/drift-2026-12-29.md (D6)
files: [index.html, README.md, README.en.md]
---

## Problem
Both READMEs (line 9) say the page carries the current STATUS. The text at `index.html:48` has not changed since the first commit on 2026-11-26.

## Done when
- STATUS describes the project as it is now, or the README wording no longer says "current".

## Done 2027-01-01
Fixed with its tests in `test/site.test.mjs` and the steps in `.github/workflows/test.yml`.
