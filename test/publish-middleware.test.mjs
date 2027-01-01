// Tests for functions/_middleware.js, the default-deny gate in front of the whole site.
// The real source runs with its two JSON imports inlined (plain node needs import
// attributes for JSON; the Pages bundler does not).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ORIGIN = 'https://openacademy.example';

async function load(overrides = {}) {
  let n = 0;
  const src = read('functions/_middleware.js').replace(/^import (\w+) from '\.\.\/([^']+\.json)';$/gm, (_, name, file) => {
    n++;
    return `const ${name} = ${JSON.stringify(overrides[file] ?? JSON.parse(read(file)))};`;
  });
  assert.equal(n, 2, 'expected two JSON imports');
  return import(`data:text/javascript,${encodeURIComponent(src)}`);
}

async function ask(mod, urlPath, init) {
  const assets = [];
  const res = await mod.onRequest({
    request: new Request(ORIGIN + urlPath, init),
    env: { ASSETS: { fetch: async (url) => { assets.push(String(url)); return new Response('not-found page'); } } },
    next: async () => new Response('served'),
  });
  return { res, assets, body: await res.text() };
}

const mod = await load();

test('published paths, and the spellings Pages redirects, are served', async () => {
  for (const p of ['/', '/index.html', '/index', '/404', '/404.html', '/404/', '/favicon.svg', '/og.png', '/dawn-chrome.json', '/?utm=x']) {
    const { res, body } = await ask(mod, p);
    assert.deepEqual([res.status, body], [200, 'served'], p);
  }
});

test('of all tracked files only the site files are public', () => {
  const r = spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const open = r.stdout.trim().split('\n').filter((f) => mod.isPublic('/' + f)).sort();
  assert.deepEqual(open, ['404.html', 'apple-touch-icon.png', 'dawn-chrome.json', 'favicon.svg', 'icon-192.png', 'icon-512-maskable.png', 'icon-512.png', 'index.html', 'learn.html',
    'learn/deck.js', 'learn/engine/account.js', 'learn/engine/core.js', 'learn/engine/dom.js', 'learn/engine/manifest.json', 'learn/engine/sync.js', 'learn/engine/vendor/ts-fsrs.js',
    'learn/halls-page.js', 'learn/halls.js', 'learn/lang.js', 'learn/metaphysics.html', 'learn/page.css', 'learn/page.js', 'learn/record.js', 'og.png', 'robots.txt', 'site.webmanifest', 'sitemap.xml', 'sw.js']);
});

test('repo-only, encoded, look-alike and unknown paths get the 404 page', async () => {
  for (const p of ['/README.md', '/platform-stores.json', '/scripts/engine.mjs', '/.git/config', '/test/site.test.mjs', '/%52EADME.md', '/og.png.bak', '/og.pngx', '/404/x', '/FAVICON.SVG', '/nope?next=/og.png']) {
    const { res, assets, body } = await ask(mod, p);
    assert.deepEqual([res.status, body], [404, 'not-found page'], p);
    assert.deepEqual(assets, [ORIGIN + '/404'], `${p}: only the not-found page is read`);
  }
});

test('a blocked path is not cached and carries the safety headers', async () => {
  const { res } = await ask(mod, '/README.md');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
});

test('HEAD on a blocked path: 404 with no body; POST is blocked too', async () => {
  const head = await ask(mod, '/README.md', { method: 'HEAD' });
  assert.deepEqual([head.res.status, head.body], [404, '']);
  assert.equal((await ask(mod, '/README.md', { method: 'POST', body: 'x' })).res.status, 404);
});

test('wildcard rules match by prefix; config.functions paths reach their function', async () => {
  const m = await load({
    '_routes.json': { exclude: ['/', '/assets/*'] },
    'dawn-publish.json': { functions: ['/api/*', '/hook'] },
  });
  for (const [p, want] of [['/assets/a/b.js', 200], ['/assetsx', 404], ['/api/v1', 200], ['/hook', 200], ['/hook2', 404]]) {
    assert.equal((await ask(m, p)).res.status, want, p);
  }
});

test('every local file index.html points at is on the allowlist', () => {
  const urls = [...read('index.html').matchAll(/(?:href|src|content)="(?:https:\/\/openacademy\.dawnstudio\.app)?(\/(?!\/)[^"]*)"/g)].map((m) => m[1]);
  assert.ok(urls.includes('/og.png') && urls.includes('/favicon.svg'));
  for (const u of new Set(urls)) assert.ok(mod.isPublic(u), `${u} would answer 404`);
});

test('_routes.json sends every other path through the gate', () => {
  const r = JSON.parse(read('_routes.json'));
  assert.equal(r.version, 1);
  assert.deepEqual(r.include, ['/*']);
  assert.ok(!r.exclude.includes('/*'));
});
