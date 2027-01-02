---
created: 2026-12-29
title: Finish Chinese mode and put the main text in the HTML
severity: medium
source: .planning/audits/drift-2026-12-29.md (D4)
files: [index.html]
---

## Problem
The STATUS line has the same English text in `data-zh` (`index.html:48`). The heading, roadmap and catalogue have no Chinese at all. The toggle leaves `<html lang>` as `en` (`index.html:61`). STATUS and END GOAL are empty until JavaScript runs.

## Done when
- All page copy switches language, and `<html lang>` switches with it.
- STATUS and END GOAL are readable with JavaScript off.

## Done 2027-01-01
Fixed with its tests in `test/site.test.mjs` and the steps in `.github/workflows/test.yml`.
