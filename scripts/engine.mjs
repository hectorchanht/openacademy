#!/usr/bin/env node
// The learner engine and account panel OpenAcademy shares with OpenLanguage, copied byte for byte into learn/engine/.
// Never edit those files: change them in hectorchanht/openlanguage app/, then move the pin.
//   node scripts/engine.mjs sync              copy the pinned files again
//   node scripts/engine.mjs check             the committed files are what sync wrote (offline)
//   node scripts/engine.mjs check --upstream  also: OpenLanguage main still has the same files (weekly CI)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PIN = 'ebf780320a2dad88beae65fedac453891909cd69';
const FILES = ['core.js', 'sync.js', 'account.js', 'dom.js', 'vendor/ts-fsrs.js'];
const OUT = fileURLToPath(new URL('../learn/engine/', import.meta.url));
const md5 = (b) => createHash('md5').update(b).digest('hex');
async function source(ref, f) {
  const r = await fetch(`https://raw.githubusercontent.com/hectorchanht/openlanguage/${ref}/app/${f}`);
  if (!r.ok) throw new Error(`${f} at ${ref} answered ${r.status}`);
  return r.text();
}

if (process.argv[2] === 'sync') {
  const got = await Promise.all(FILES.map((f) => source(PIN, f)));
  FILES.forEach((f, i) => { fs.mkdirSync(path.dirname(OUT + f), { recursive: true }); fs.writeFileSync(OUT + f, got[i]); });
  fs.writeFileSync(OUT + 'manifest.json', JSON.stringify({ openlanguage: PIN, files: Object.fromEntries(FILES.map((f, i) => [f, md5(got[i])])) }, null, 2) + '\n');
  console.log(`engine: wrote ${FILES.length} files`);
} else {
  const m = JSON.parse(fs.readFileSync(OUT + 'manifest.json', 'utf8')), bad = [];
  if (m.openlanguage !== PIN || Object.keys(m.files).join() !== FILES.join()) bad.push('the pin changed without `sync`');
  for (const f of FILES) if (md5(fs.readFileSync(OUT + f)) !== m.files[f]) bad.push(`${f} was edited here: edit it in openlanguage`);
  if (process.argv.includes('--upstream')) for (const f of FILES) if (md5(await source('main', f)) !== m.files[f]) bad.push(`OpenLanguage main has a newer ${f}: move the pin, sync, test`);
  for (const b of bad) console.error('engine: ' + b);
  if (!bad.length) console.log('engine: OK');
  process.exitCode = bad.length ? 1 : 0;
}
