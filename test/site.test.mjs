// Tests for the inline scripts in index.html (analytics module + site wiring,
// language toggle). No dependencies: node --test test/
// The scripts are extracted from the real index.html and run in a vm sandbox
// with a minimal fake browser, so a broken edit to the page fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const LANG_JS = scripts.find((s) => s.includes('langBtn'));
const ANALYTICS_JS = scripts.find((s) => s.includes('window.DA'));

// ---------- fake browser ----------
function makeBrowser({ ls = {}, dnt = null, host = 'openacademy.example', path: pathname = '/' } = {}) {
  const store = { ...ls };
  const sent = [];
  const listeners = { window: {}, document: {} };
  const on = (bag) => (t, fn) => { (bag[t] ||= []).push(fn); };
  const location = new URL(`https://${host}${pathname}`);
  class FakeBlob { constructor(parts) { this.text = parts.join(''); } }
  const intervals = [];
  const document = {
    documentElement: { lang: 'en' },
    visibilityState: 'visible',
    addEventListener: on(listeners.document),
  };
  const window = {
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    innerWidth: 1280,
    doNotTrack: null,
    crypto: { randomUUID: () => crypto.randomUUID() },
    addEventListener: on(listeners.window),
  };
  const navigator = {
    doNotTrack: dnt,
    sendBeacon: (url, blob) => { sent.push({ url, body: JSON.parse(blob.text) }); return true; },
  };
  const ctx = {
    window, document, navigator, location, crypto: window.crypto,
    Blob: FakeBlob, URL, JSON, Date, Math, String, Object, parseInt,
    setInterval: (fn) => { intervals.push(fn); return intervals.length; },
    clearInterval: () => {},
    fetch: () => Promise.resolve(),
  };
  window.window = window;
  vm.createContext(ctx);
  // the module reads globals like `DA`, `location`, `crypto` both as window.* and bare
  Object.defineProperty(ctx, 'DA', { get: () => window.DA, configurable: true });
  const fire = (target, type, ev = {}) => (listeners[target][type] || []).forEach((fn) => fn(ev));
  const events = () => sent.flatMap((s) => s.body.batch);
  const names = () => events().map((e) => e.event);
  return { ctx, window, document, store, sent, fire, events, names, flushTimer: () => intervals.forEach((f) => f()) };
}

function runAnalytics(opts) {
  const b = makeBrowser(opts);
  vm.runInContext(ANALYTICS_JS, b.ctx);
  return b;
}

// element whose ancestor chain is given leaf-first: [{attrs, href?}, ...]
function el(chain, document) {
  let parent = document;
  const nodes = [];
  for (const spec of [...chain].reverse()) {
    const n = {
      parentNode: parent,
      attrs: spec.attrs || {},
      href: spec.href,
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    };
    nodes.unshift(n);
    parent = n;
  }
  for (const n of nodes) {
    n.closest = (sel) => {
      if (sel !== 'a[href]') throw new Error('unexpected selector ' + sel);
      let c = n;
      while (c && c !== document) { if (c.href) return c; c = c.parentNode; }
      return null;
    };
  }
  return nodes[0];
}

// ---------- extraction ----------
test('index.html carries both inline scripts', () => {
  assert.ok(LANG_JS, 'language toggle script missing');
  assert.ok(ANALYTICS_JS, 'analytics script missing');
  assert.match(ANALYTICS_JS, /\$lib_version: '1\.3\.0'/);
});

// ---------- analytics: session lifecycle ----------
test('first visit: session_start + pageview queued, sent on pagehide with session_end', () => {
  const b = runAnalytics();
  assert.equal(b.sent.length, 0, 'nothing sent before a flush trigger');
  b.fire('window', 'pagehide');
  assert.deepEqual(b.names(), ['session_start', 'pageview', 'session_end']);
  assert.equal(b.window.DA._state.queue.length, 0);
  assert.equal(b.sent[0].url, 'https://us.i.posthog.com/batch/');
  const end = b.events().at(-1);
  assert.equal(end.properties.duration_bucket, '<60');
});

test('every event: product slug, site type, guardrails, same anon id', () => {
  const b = runAnalytics();
  b.fire('window', 'pagehide');
  const ev = b.events();
  const id = b.store['dawn-anon-id'];
  assert.ok(id, 'anon id persisted');
  for (const e of ev) {
    assert.equal(e.distinct_id, id);
    assert.equal(e.properties.game, 'openacademy');
    assert.equal(e.properties.product_type, 'site');
    assert.equal(e.properties.$ip, '0.0.0.0');
    assert.equal(e.properties.$geoip_disable, true);
    assert.equal(e.properties.$process_person_profile, false);
    assert.equal(e.properties.is_returning, false);
  }
  assert.equal(ev.find((e) => e.event === 'pageview').properties.page, '/');
});

test('returning visitor: is_returning + return_visit with days_since_last', () => {
  const twoDaysAgo = Date.now() - 2 * 86400000 - 1000;
  const b = runAnalytics({ ls: { 'dawn-anon-id': 'old-id', 'dawn-last-visit': String(twoDaysAgo) } });
  b.fire('window', 'pagehide');
  const ev = b.events();
  assert.ok(ev.every((e) => e.distinct_id === 'old-id'));
  const rv = ev.find((e) => e.event === 'return_visit');
  assert.ok(rv, 'return_visit missing');
  assert.equal(rv.properties.days_since_last, 2);
  assert.equal(rv.properties.is_returning, true);
});

test('visibilitychange hidden flushes; periodic timer flushes', () => {
  const b = runAnalytics();
  b.document.visibilityState = 'hidden';
  b.fire('document', 'visibilitychange');
  assert.deepEqual(b.names(), ['session_start', 'pageview']);
  b.window.DA.track('x', {});
  b.flushTimer();
  assert.deepEqual(b.names(), ['session_start', 'pageview', 'x']);
});

test('caller props starting with $ are dropped', () => {
  const b = runAnalytics();
  b.window.DA.track('probe', { $ip: '1.2.3.4', $set: { email: 'a@b.co' }, ok: 1 });
  b.window.DA.flush();
  const p = b.events().find((e) => e.event === 'probe').properties;
  assert.equal(p.$ip, '0.0.0.0');
  assert.equal(p.$set, undefined);
  assert.equal(p.ok, 1);
});

// ---------- analytics: opt-out ----------
test('stored opt-out: nothing is ever sent, no id written', () => {
  const b = runAnalytics({ ls: { 'dawn-analytics-off': '1' } });
  b.fire('window', 'pagehide');
  b.window.DA.flush();
  assert.equal(b.sent.length, 0);
  assert.equal(b.store['dawn-anon-id'], undefined);
});

test('Do-Not-Track: nothing is sent', () => {
  const b = runAnalytics({ dnt: '1' });
  b.fire('window', 'pagehide');
  assert.equal(b.sent.length, 0);
});

test('setOptOut(true): sends analytics_optout last, then stops and forgets the id', () => {
  const b = runAnalytics();
  b.window.DA.setOptOut(true);
  assert.equal(b.names().at(-1), 'analytics_optout');
  const n = b.sent.length;
  b.window.DA.track('after', {});
  b.fire('window', 'pagehide');
  assert.equal(b.sent.length, n, 'nothing after opt-out');
  assert.equal(b.store['dawn-analytics-off'], '1');
  assert.equal(b.store['dawn-anon-id'], undefined);
});

test('resetId: pending events go under the old id, later ones under a new id', () => {
  const b = runAnalytics();
  const oldId = b.store['dawn-anon-id'];
  const newId = b.window.DA.resetId();
  assert.notEqual(newId, oldId);
  b.window.DA.track('later', {});
  b.window.DA.flush();
  const ev = b.events();
  assert.ok(ev.filter((e) => e.event !== 'later').every((e) => e.distinct_id === oldId));
  assert.equal(ev.find((e) => e.event === 'later').distinct_id, newId);
});

// ---------- analytics: error capture ----------
test('error event: message scrubbed of quotes, e-mail, long numbers, URL query; source has no query', () => {
  const b = runAnalytics();
  b.fire('window', 'error', {
    message: 'Uncaught TypeError: bad "secret input" for jo@x.com amount 1234567 at https://api.x.com/p?token=abc',
    filename: 'https://openacademy.example/app.js?v=9#frag',
    lineno: 12, colno: 3,
  });
  const e = b.events().find((x) => x.event === 'error');
  assert.ok(e, 'error event must flush at once');
  const m = e.properties.message;
  assert.doesNotMatch(m, /secret input|jo@x\.com|1234567|token=abc/);
  assert.match(m, /^TypeError: bad "\.\.\." for \[email\] amount # at https:\/\/api\.x\.com\/p$/);
  assert.equal(e.properties.source, '/app.js');
  assert.equal(e.properties.line, 12);
  assert.equal(e.properties.col, 3);
  assert.equal(e.properties.error_kind, 'error');
  assert.equal(e.properties.page_path, '/');
});

test('error from another origin keeps origin + path only', () => {
  const b = runAnalytics();
  b.fire('window', 'error', { message: 'x', filename: 'https://cdn.other.com/lib.js?k=1', lineno: 1, colno: 1 });
  assert.equal(b.events().find((x) => x.event === 'error').properties.source, 'https://cdn.other.com/lib.js');
});

test('unhandled rejection becomes one rejection event', () => {
  const b = runAnalytics();
  b.fire('window', 'unhandledrejection', { reason: new RangeError('too big 99999') });
  const e = b.events().find((x) => x.event === 'error');
  assert.equal(e.properties.error_kind, 'rejection');
  assert.equal(e.properties.message, 'RangeError: too big #');
  b.fire('window', 'unhandledrejection', { reason: 42 });
  assert.equal(b.events().filter((x) => x.event === 'error').at(-1).properties.message, 'non-error rejection');
});

test('errors: same error once, at most 5 per page load, bare Events ignored', () => {
  const b = runAnalytics();
  const errs = () => b.events().filter((x) => x.event === 'error');
  b.fire('window', 'error', { message: 'dup', filename: '/a.js', lineno: 1 });
  b.fire('window', 'error', { message: 'dup', filename: '/a.js', lineno: 1 });
  assert.equal(errs().length, 1);
  b.fire('window', 'error', {}); // resource load failure: no message
  assert.equal(errs().length, 1);
  for (let i = 0; i < 10; i++) b.fire('window', 'error', { message: 'e' + i, filename: '/a.js', lineno: i + 100 });
  assert.equal(errs().length, 5);
});

// ---------- site wiring: clicks ----------
test('outbound link click tracks destination host only; same-host link does not', () => {
  const b = runAnalytics();
  const out = el([{ attrs: {}, href: 'https://github.com/x/y?ref=abc' }], b.document);
  b.fire('document', 'click', { target: out });
  const inner = el([{ attrs: {}, href: 'https://openacademy.example/about' }], b.document);
  b.fire('document', 'click', { target: inner });
  b.window.DA.flush();
  const ob = b.events().filter((e) => e.event === 'outbound');
  assert.equal(ob.length, 1);
  assert.equal(ob[0].properties.dest, 'github.com');
});

test('click inside a [data-cta] ancestor tracks cta_click with its id', () => {
  const b = runAnalytics();
  const span = el([{ attrs: {} }, { attrs: { 'data-cta': 'hero-start' } }], b.document);
  b.fire('document', 'click', { target: span });
  b.window.DA.flush();
  const c = b.events().find((e) => e.event === 'cta_click');
  assert.equal(c.properties.cta_id, 'hero-start');
});

// ---------- language toggle ----------
test('language toggle swaps every [data-en] text and the button label', () => {
  const mk = (en, zh) => ({ attrs: { 'data-en': en, 'data-zh': zh }, textContent: '', getAttribute(k) { return this.attrs[k]; } });
  const els = [mk('Hello', '你好'), mk('Learn', '學習')];
  const btn = { textContent: '', onclick: null };
  const ctx = vm.createContext({
    document: {
      querySelectorAll: (sel) => { assert.equal(sel, '[data-en]'); return els; },
      getElementById: (id) => { assert.equal(id, 'langBtn'); return btn; },
    },
  });
  vm.runInContext(LANG_JS, ctx);
  assert.deepEqual(els.map((e) => e.textContent), ['Hello', 'Learn']);
  assert.equal(btn.textContent, '繁中');
  btn.onclick();
  assert.deepEqual(els.map((e) => e.textContent), ['你好', '學習']);
  assert.equal(btn.textContent, 'EN');
  btn.onclick();
  assert.equal(els[0].textContent, 'Hello');
});

test('every [data-en] element in index.html also has data-zh (no blank text on toggle)', () => {
  const tags = [...html.matchAll(/<[^>]*\bdata-en=[^>]*>/g)].map((m) => m[0]);
  assert.ok(tags.length > 0);
  for (const t of tags) assert.match(t, /\bdata-zh=/, `missing data-zh: ${t}`);
  assert.match(html, /id="langBtn"/);
});

// ---------- static pages ----------
test('404.html loads the shared Dawn 404 stub for this product', () => {
  const p = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
  assert.match(p, /dawnstudio\.app\/lib\/dawn-404\/v1\/dawn-404\.js/);
  assert.match(p, /data-product="openacademy"/);
});
