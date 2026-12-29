// Tests for scripts/dawn-chrome.mjs, the repo's only CI gate. The real script runs
// in a child process with fetch stubbed, so no network and no canon component.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function run(args, component, status = 200, fetchStub) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-test-'));
  try {
    const stub = fetchStub ?? `globalThis.fetch = async () => new Response(${JSON.stringify(component)}, { status: ${status} });`;
    const r = spawnSync(process.execPath, [
      '--import', `data:text/javascript,${encodeURIComponent(stub)}`,
      path.join(ROOT, 'scripts/dawn-chrome.mjs'), ...args,
    ], { encoding: 'utf8', env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp } });
    return { ...r, leftovers: fs.readdirSync(tmp).filter((f) => f.startsWith('dawn-chrome-')) };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

test('check passes when the component says OK; gets command + repo root; temp dir removed', () => {
  const r = run(['check'], 'console.log("dawn-chrome: OK", JSON.stringify(process.argv.slice(2)))');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(JSON.stringify(['check', ROOT])), r.stdout);
  assert.deepEqual(r.leftovers, []);
});

test('no argument means check', () => {
  const r = run([], 'console.log("dawn-chrome: OK", process.argv[2])');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /OK check/);
});

test('check fails when the component exits 0 without saying OK (no silent pass)', () => {
  const r = run(['check'], '');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /component did not run/);
});

test('check fails when the component cannot be fetched', () => {
  const r = run(['check'], 'console.log("dawn-chrome: OK")', 503);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /cannot fetch .*HTTP 503/);
});

test('drift: the component exit code and message reach CI', () => {
  const r = run(['check'], 'console.error("drift in index.html"); process.exit(3)');
  assert.equal(r.status, 3);
  assert.match(r.stderr, /drift in index\.html/);
});

test('component killed by a signal is a failure, not a pass', () => {
  const r = run(['check'], 'console.log("dawn-chrome: OK"); process.kill(process.pid, "SIGKILL"); setInterval(() => {}, 1000)');
  assert.equal(r.status, 1);
});

test('sync does not need the OK line', () => {
  const r = run(['sync'], 'console.log("synced")');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /synced/);
});

test('network failure: check exits non-zero and leaves no temp dir', () => {
  const r = run(['check'], '', 200, 'globalThis.fetch = async () => { throw new TypeError("fetch failed"); };');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /fetch failed/);
  assert.deepEqual(r.leftovers, []);
});

test('the component comes from the canonical dawnstudio.app URL, past any cache', () => {
  const stub = `globalThis.fetch = async (url, init) => new Response(
    "console.log('dawn-chrome: OK'); console.log(" + JSON.stringify(JSON.stringify([url, init.headers['cache-control']])) + ")");`;
  const r = run(['check'], '', 200, stub);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').at(-1)),
    ['https://dawnstudio.app/lib/dawn-chrome/v1/dawn-chrome.mjs', 'no-cache']);
});
