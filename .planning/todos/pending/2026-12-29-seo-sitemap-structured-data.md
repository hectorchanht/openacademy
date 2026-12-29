---
created: 2026-12-29
title: Add a sitemap and structured data
severity: low
source: .planning/audits/drift-2026-12-29.md (D10)
files: [sitemap.xml, _routes.json, index.html]
---

## Problem
The live `/sitemap.xml` answers 404 and the page has no JSON-LD. The board's consistency template (v1) asks for both on public pages.

## Done when
- `/sitemap.xml` answers 200 live, which needs an entry in `_routes.json`.
- `index.html` has valid JSON-LD.
