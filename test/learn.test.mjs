// The UNIX Basics course: every answer is run in a real shell, and the page lists exactly the deck.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DECK, isRight } from '../learn/deck.js';
import * as core from '../learn/engine/core.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const card = (id) => DECK.find((c) => c.id === 'unix:' + id);

/** A small folder to run a command in. Returns what it printed, and what it left behind. */
function run(command) {
  const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'unix-'))), dir = path.join(top, 'work');
  try {
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.writeFileSync(dir + '/app.log', ['start', 'error one', 'ok', 'ok', 'error two', 'end', ''].join('\n'));
    fs.writeFileSync(dir + '/names.txt', 'mei\nada\nmei\n');
    fs.writeFileSync(dir + '/docs/a.md', 'first\nTODO write\n');
    fs.writeFileSync(dir + '/.hidden', '');
    fs.writeFileSync(dir + '/run.sh', '#!/bin/sh\necho ran\n', { mode: 0o600 });
    const r = spawnSync('sh', ['-c', `${command}\nstatus=$?; pwd > "${top}/pwd"; exit $status`], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, LC_ALL: 'C' } });
    const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
    return { status: r.status, out: r.stdout.trim(), dir, top, pwd: read(top + '/pwd').trim(), files: read(dir + '/files.txt'), runs: Boolean(fs.statSync(dir + '/run.sh').mode & 0o100) };
  } finally { fs.rmSync(top, { recursive: true, force: true }); }
}
const DOES = {
  pwd: (r) => assert.equal(r.out, r.dir),
  'ls-all': (r) => assert.match(r.out, /^\.hidden$/m),
  'cd-up': (r) => assert.equal(r.pwd, r.top),
  grep: (r) => assert.equal(r.out, 'error one\nerror two'),
  'grep-count': (r) => assert.equal(r.out, '2'),
  'grep-tree': (r) => assert.equal(r.out, './docs/a.md:2:TODO write'),
  head: (r) => assert.equal(r.out, 'start\nerror one\nok\nok\nerror two'),
  wc: (r) => assert.match(r.out, /^6\b/),
  pipe: (r) => assert.equal(r.out, 'ada\nmei'),
  find: (r) => assert.equal(r.out, './docs/a.md'),
  redirect: (r) => assert.match(r.files, /^app\.log$/m),
  chmod: (r) => assert.equal(r.runs, true),
};

test('deck: every accepted answer does what its card says, in a real shell', () => {
  assert.deepEqual(DECK.map((c) => c.id), Object.keys(DOES).map((k) => 'unix:' + k));
  for (const c of DECK) for (const a of c.answers) {
    if (a === 'ls --all' && process.platform === 'darwin') continue; // GNU spelling
    const r = run(a);
    assert.equal(r.status, 0, a);
    DOES[c.id.slice(5)](r);
  }
});

test('check: spacing and quoting do not matter; case, files and flags do', () => {
  for (const s of ['grep error app.log', '  $ grep   error app.log ', "grep 'error' app.log", 'grep “error” ./app.log']) assert.ok(isRight(card('grep'), s), s);
  for (const s of ['grep Error app.log', 'grep error', 'grep app.log error', 'Grep error app.log', '']) assert.ok(!isRight(card('grep'), s), s);
  assert.ok(isRight(card('find'), "find . -name '*.md'"));
  assert.ok(!isRight(card('find'), 'find . -name *.md'), 'without quotes the shell expands the star');
  assert.ok(!isRight(card('cd-up'), 'cd .'));
});

test('page: the list a reader without JavaScript sees is the deck', () => {
  const html = fs.readFileSync(ROOT + 'learn.html', 'utf8'), plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const rows = [...html.matchAll(/<li data-card="([^"]+)"><code>(.*?)<\/code><p lang="en">(.*?)<\/p><p lang="zh-Hant">(.*?)<\/p>/g)].map((m) => m.slice(1).map(plain));
  assert.deepEqual(rows, DECK.map((c) => [c.id, c.answers[0], `${c.en[0]}. ${c.en[1]}`, `${c.zh[0]}。${c.zh[1]}`]));
  assert.match(html, /<link rel="canonical" href="https:\/\/openacademy\.dawnstudio\.app\/learn">/);
  JSON.parse(html.match(/ld\+json">(.*?)<\/script>/)[1]);
  assert.match(fs.readFileSync(ROOT + 'sitemap.xml', 'utf8'), /openacademy\.dawnstudio\.app\/learn</);
});

test('copy: written Chinese, and both languages carry the same keys', () => {
  const page = fs.readFileSync(ROOT + 'learn/page.js', 'utf8'), str = page.slice(page.indexOf('const STR'), page.indexOf('const lang ='));
  const [en, zh] = str.split('\n  zh: ').map((s) => [...s.matchAll(/(?:^|[,{]\s+)(\w+): (?=['(`])/g)].map((m) => m[1]).filter((k) => k !== 'en'));
  assert.ok(en.length > 10); assert.deepEqual(zh, en);
  for (const text of [str, JSON.stringify(DECK), fs.readFileSync(ROOT + 'learn.html', 'utf8')]) assert.doesNotMatch(text, /[咗嘅唔冇喺啲嘢畀撳睇这个说时间会习网络]/);
});

test('engine: untouched copies of the pinned OpenLanguage files, and a card runs on it', () => {
  assert.match(execFileSync('node', ['scripts/engine.mjs', 'check'], { cwd: ROOT, encoding: 'utf8' }), /OK/);
  let r = core.meet(core.emptyRecord(), 'unix:pwd', { deck: 'unix' }, 0), event;
  for (let i = 0; i < 3; i++) ({ record: r, event } = core.attempt(r, 'unix:pwd', isRight(card('pwd'), 'pwd'), 3, 0));
  assert.equal(event, 'recalled');
  assert.ok(+core.parseRecord(JSON.stringify(r)).items['unix:pwd'].card.due > 0);
});
