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
const LANG_JS = fs.readFileSync(path.join(ROOT, 'learn/lang.js'), 'utf8'); // one language script for every page
const ANALYTICS_JS = scripts.find((s) => s.includes('window.DA ='));
const SWITCH_JS = scripts.find((s) => s.includes('statsSwitch'));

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
test('index.html carries the analytics module and loads the shared language script', () => {
  assert.match(html, /<script src="\/learn\/lang\.js"><\/script>/);
  assert.ok(ANALYTICS_JS, 'analytics script missing');
  assert.match(ANALYTICS_JS, /\$lib_version: '1\.5\.0'/);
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
  assert.equal(end.properties.duration_s, '<60');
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
// the page's own markup, without scripts and styles
const markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');

function runLang({ saved = null, language = 'en-US' } = {}) {
  const store = saved ? { lang: saved } : {};
  const root = { lang: 'en' }, btn = { textContent: '繁中', addEventListener: (_, fn) => { btn.click = fn; } };
  let ready;
  vm.runInNewContext(LANG_JS, {
    document: { documentElement: root, getElementById: (id) => (id === 'langBtn' ? btn : null), addEventListener: (_, fn) => { ready = fn; } },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    navigator: { language },
  });
  ready();
  return { root, btn, store };
}

test('language button switches <html lang>, its own label, and remembers the choice', () => {
  const p = runLang();
  assert.deepEqual([p.root.lang, p.btn.textContent], ['en', '繁中']);
  p.btn.click();
  assert.deepEqual([p.root.lang, p.btn.textContent, p.store.lang], ['zh-Hant', 'EN', 'zh']);
  p.btn.click();
  assert.deepEqual([p.root.lang, p.btn.textContent, p.store.lang], ['en', '繁中', 'en']);
  assert.equal(runLang({ saved: 'zh' }).root.lang, 'zh-Hant');
});

test('the CSS shows one language at a time', () => {
  assert.ok(html.includes('html:not([lang="zh-Hant"]) body [lang="zh-Hant"],html[lang="zh-Hant"] body [lang="en"]{display:none}'));
});

test('every text in <main> has both languages, and the Chinese is Chinese', () => {
  const main = markup.match(/<main>([\s\S]*)<\/main>/)[1];
  const spans = [...main.matchAll(/<span lang="(en|zh-Hant)">([\s\S]*?)<\/span>/g)];
  assert.ok(spans.length >= 30, `only ${spans.length} spans`);
  assert.equal(spans.length % 2, 0);
  for (let i = 0; i < spans.length; i += 2) {
    assert.deepEqual([spans[i][1], spans[i + 1][1]], ['en', 'zh-Hant'], spans[i][2]);
    assert.match(spans[i + 1][2], /[\u4e00-\u9fff]/, `no Chinese for: ${spans[i][2]}`);
  }
  // what is left outside the pairs is names only, so nothing stays English in Chinese mode
  const rest = main.replace(/<span lang="(?:en|zh-Hant)">[\s\S]*?<\/span>/g, '').replace(/<[^>]+>/g, '|').split('|').map((t) => t.trim()).filter((t) => t && t !== '—');
  assert.deepEqual(rest, ['OpenAcademy', 'UNIX Basics', '—', 'Dawn Design', 'OpenLanguage Core'].filter((t) => t !== '—'));
});

// ---------- the statistics switch ----------
function pageWithSwitch(opts) {
  const b = runAnalytics(opts);
  const sw = { attrs: {}, disabled: false, setAttribute: (k, v) => { sw.attrs[k] = v; }, addEventListener: (_, fn) => { sw.click = fn; } };
  b.document.getElementById = (id) => (id === 'statsSwitch' ? sw : null);
  b.ctx.localStorage = b.window.localStorage;
  vm.runInContext(SWITCH_JS, b.ctx);
  return { ...b, sw, on: () => sw.attrs['aria-checked'] };
}

test('the page says what it collects and carries one labelled switch', () => {
  assert.equal(markup.match(/id="statsSwitch"/g).length, 1);
  assert.match(markup, /<button[^>]*id="statsSwitch"[^>]*role="switch"/);
  assert.match(markup, /anonymous statistics \(PostHog\)/);
  assert.match(markup, /匿名統計（PostHog）/);
});

test('switching off stops collection now and after a reload; switching on brings it back', () => {
  const p = pageWithSwitch();
  assert.equal(p.on(), 'true');
  p.sw.click();
  assert.equal(p.on(), 'false');
  assert.equal(p.names().at(-1), 'analytics_optout');
  const n = p.sent.length;
  p.fire('window', 'pagehide');
  assert.equal(p.sent.length, n, 'nothing leaves after the switch is off');
  const again = pageWithSwitch({ ls: p.store });
  again.fire('window', 'pagehide');
  assert.deepEqual([again.on(), again.sent.length], ['false', 0]);
  again.sw.click();
  assert.equal(again.on(), 'true');
  const back = pageWithSwitch({ ls: again.store });
  back.fire('window', 'pagehide');
  assert.deepEqual([back.on(), back.names()], ['true', ['session_start', 'pageview', 'session_end']]);
});

test('Do Not Track: the switch reads off and cannot be turned on', () => {
  const p = pageWithSwitch({ dnt: '1' });
  assert.deepEqual([p.on(), p.sw.disabled], ['false', true]);
});

test('both open courses carry a data-cta id, so cta_click can fire', () => {
  for (const [href, id] of [['/learn', 'course-unix'], ['/learn/metaphysics', 'course-metaphysics']]) assert.ok(markup.includes(`<a href="${href}" data-cta="${id}">`), id);
});

// ---------- static pages ----------
test('404.html loads the shared Dawn 404 stub for this product', () => {
  const p = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
  assert.match(p, /dawnstudio\.app\/lib\/dawn-404\/v1\/dawn-404\.js/);
  assert.match(p, /data-product="openacademy"/);
});

// ---------- analytics: delivery fallbacks ----------
// boot with the fake browser adjusted first
function boot(opts, tweak) {
  const b = makeBrowser(opts);
  tweak(b);
  vm.runInContext(ANALYTICS_JS, b.ctx);
  return b;
}
function recordFetch(b) {
  const calls = [];
  b.ctx.fetch = (url, init) => { calls.push({ url, init }); return Promise.resolve(); };
  return calls;
}

for (const [name, tweak] of [
  ['is missing', (b) => { delete b.ctx.navigator.sendBeacon; }],
  ['refuses the payload', (b) => { b.ctx.navigator.sendBeacon = () => false; }],
  ['throws', (b) => { b.ctx.navigator.sendBeacon = () => { throw new Error('blocked'); }; }],
]) {
  test(`sendBeacon ${name}: the batch goes out once by keepalive fetch`, () => {
    let calls;
    const b = boot({}, (x) => { tweak(x); calls = recordFetch(x); });
    b.window.DA.flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://us.i.posthog.com/batch/');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.keepalive, true);
    assert.deepEqual(JSON.parse(calls[0].init.body).batch.map((e) => e.event), ['session_start', 'pageview']);
  });
}

test('beacon accepted: fetch is not used as well (no double count)', () => {
  let calls;
  const b = boot({}, (x) => { calls = recordFetch(x); });
  b.window.DA.flush();
  assert.equal(b.sent.length, 1);
  assert.equal(calls.length, 0);
});

test('no transport works: flush never throws into the page', () => {
  const b = boot({}, (x) => {
    delete x.ctx.navigator.sendBeacon;
    x.ctx.fetch = () => { throw new Error('blocked by CSP'); };
  });
  assert.doesNotThrow(() => b.window.DA.flush());
});

test('localStorage blocked: page still runs and one in-memory id covers the session', () => {
  const deny = () => { throw new Error('SecurityError'); };
  const b = boot({}, (x) => { x.window.localStorage = { getItem: deny, setItem: deny, removeItem: deny }; });
  b.fire('window', 'pagehide');
  const ids = new Set(b.events().map((e) => e.distinct_id));
  assert.equal(ids.size, 1);
  assert.ok([...ids][0]);
});

test('no crypto.randomUUID: fallback id is still a v4 UUID', () => {
  const b = boot({}, (x) => { x.window.crypto = undefined; x.ctx.crypto = undefined; });
  assert.match(b.store['dawn-anon-id'], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

// ---------- analytics: batching, buckets, platform ----------
test('the 10th queued event triggers a send on its own', () => {
  const b = runAnalytics(); // session_start + pageview = 2
  for (let i = 0; i < 7; i++) b.window.DA.track('t', {});
  assert.equal(b.sent.length, 0);
  b.window.DA.track('t', {});
  assert.equal(b.sent.length, 1);
  assert.equal(b.events().length, 10);
});

test('session_end duration bucket edges', () => {
  for (const [sec, want] of [[59, '<60'], [60, '60-300'], [299, '60-300'], [300, '300-900'], [899, '300-900'], [900, '>900']]) {
    let now = 1_700_000_000_000;
    const b = boot({}, (x) => { x.ctx.Date = class extends Date { static now() { return now; } }; });
    now += sec * 1000;
    b.fire('window', 'pagehide');
    assert.equal(b.events().at(-1).properties.duration_s, want, `${sec}s`);
  }
});

test('pagehide twice: session_end is sent once', () => {
  const b = runAnalytics();
  b.fire('window', 'pagehide');
  b.fire('window', 'pagehide');
  assert.equal(b.names().filter((n) => n === 'session_end').length, 1);
});

test('platform follows the viewport width at its breakpoints', () => {
  for (const [w, want] of [[640, 'mobile'], [641, 'tablet'], [1024, 'tablet'], [1025, 'desktop']]) {
    const b = boot({}, (x) => { x.window.innerWidth = w; });
    b.window.DA.flush();
    assert.equal(b.events()[0].properties.platform, want, `${w}px`);
  }
});

// ---------- analytics: opt-out edges ----------
test('window.doNotTrack (Safari form) also stops collection', () => {
  const b = boot({}, (x) => { x.window.doNotTrack = '1'; });
  b.fire('window', 'pagehide');
  assert.equal(b.sent.length, 0);
  assert.equal(b.store['dawn-anon-id'], undefined);
});

test('opt-out made in another tab stops this tab at its next event', () => {
  const b = runAnalytics();
  b.store['dawn-analytics-off'] = '1';
  b.window.DA.track('after', {});
  b.fire('window', 'pagehide');
  assert.equal(b.sent.length, 0);
});

test('setOptOut(false) clears the flag; resetId while off gives no id', () => {
  const b = runAnalytics({ ls: { 'dawn-analytics-off': '1', 'dawn-anon-id': 'stale' } });
  assert.equal(b.window.DA.resetId(), '');
  assert.equal(b.store['dawn-anon-id'], undefined);
  b.window.DA.setOptOut(false);
  assert.equal(b.store['dawn-analytics-off'], undefined);
});

// KNOWN BUG (todo = reported, does not fail the suite; drop `todo` once fixed upstream
// in dawn-analytics). V8 quotes the parsed text inside the message without escaping it,
// so scrub()'s quote pairs misalign and what the user typed survives between them.
test('scrub hides user text in a real JSON.parse error', { todo: 'scrub() leaks text when the quoted snippet itself contains quotes' }, () => {
  const b = runAnalytics();
  let error;
  try { JSON.parse('["Bob Lee",x]'); } catch (e) { error = e; }
  b.fire('window', 'error', { message: error.message, error, filename: '/a.js', lineno: 1, colno: 1 });
  assert.doesNotMatch(b.events().find((e) => e.event === 'error').properties.message, /Bob Lee/);
});

// ---------- page assets ----------
test('local files the page points at exist, and og.png has its declared size', () => {
  const urls = [...html.matchAll(/(?:href|src|content)="(?:https:\/\/openacademy\.dawnstudio\.app)?(\/[^"/][^"]*)"/g)].map((m) => m[1]);
  assert.ok(urls.includes('/favicon.svg') && urls.includes('/og.png'));
  for (const u of new Set(urls)) assert.ok(fs.existsSync(path.join(ROOT, path.extname(u) ? u : u + '.html')), `missing ${u}`); // Pages serves /learn from learn.html
  const png = fs.readFileSync(path.join(ROOT, 'og.png'));
  const meta = (p) => Number(html.match(new RegExp(`og:image:${p}" content="(\\d+)"`))[1]);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [meta('width'), meta('height')]);
});

// ---------- analytics: module switches ----------
// run the inline script with one exact piece of its source swapped
function bootSource(from, to) {
  assert.equal(ANALYTICS_JS.split(from).length, 2, `expected exactly one: ${from}`);
  const b = makeBrowser();
  vm.runInContext(ANALYTICS_JS.replace(from, () => to), b.ctx);
  return b;
}

test('empty PH_KEY: the module is inert (nothing sent, no id written, no throw)', () => {
  const key = ANALYTICS_JS.match(/var PH_KEY = '[^']+'/)[0];
  const b = bootSource(key, "var PH_KEY = ''");
  b.window.DA.track('x', {});
  b.fire('window', 'error', { message: 'boom', filename: '/a.js', lineno: 1 });
  b.fire('window', 'pagehide');
  assert.equal(b.sent.length, 0);
  assert.deepEqual(b.store, {});
});

test('init({ errors: false }): no error events, the rest still works', () => {
  const b = bootSource("version: 'analytics-v1' }", "version: 'analytics-v1', errors: false }");
  b.fire('window', 'error', { message: 'boom', filename: '/a.js', lineno: 1 });
  b.fire('window', 'unhandledrejection', { reason: new Error('boom') });
  b.fire('window', 'pagehide');
  assert.deepEqual(b.names(), ['session_start', 'pageview', 'session_end']);
});

test('second init is ignored: no second session, product slug unchanged', () => {
  const b = runAnalytics();
  b.window.DA.init({ game: 'other', type: 'app' });
  b.window.DA.flush();
  assert.deepEqual(b.names(), ['session_start', 'pageview']);
  assert.equal(b.window.DA._state.game, 'openacademy');
});

test('resetId starts a fresh session as a new, non-returning visitor', () => {
  const b = runAnalytics({ ls: { 'dawn-anon-id': 'old-id' } });
  const id = b.window.DA.resetId();
  b.window.DA.track('later', {});
  b.window.DA.flush();
  const [first, later] = [b.events()[0], b.events().at(-1)];
  assert.equal(first.properties.is_returning, true);
  assert.equal(later.properties.is_returning, false);
  assert.notEqual(later.properties.session_id, first.properties.session_id);
  assert.equal(b.store['dawn-anon-id'], id);
});

// ---------- analytics: error capture edges ----------
const lastError = (b) => b.events().filter((e) => e.event === 'error').at(-1)?.properties;

test('errors after opt-out are not sent', () => {
  const b = runAnalytics();
  b.window.DA.setOptOut(true);
  b.fire('window', 'error', { message: 'boom', filename: '/a.js', lineno: 1 });
  assert.equal(lastError(b), undefined);
});

test('rejection reasons: a string is scrubbed, an unreadable one never throws', () => {
  const b = runAnalytics();
  b.fire('window', 'unhandledrejection', { reason: 'no user jo@x.com' });
  assert.equal(lastError(b).message, 'no user [email]');
  const hostile = { name: 'E', get message() { throw new Error('nope'); } };
  assert.doesNotThrow(() => b.fire('window', 'unhandledrejection', { reason: hostile }));
  assert.equal(lastError(b).message, 'unreadable rejection');
});

test('error fields: long message cut to 200, bad source blank, missing line and col are 0', () => {
  const b = runAnalytics();
  b.fire('window', 'error', { message: 'x'.repeat(500), filename: 'http://[bad' });
  const p = lastError(b);
  assert.equal(p.message.length, 200);
  assert.deepEqual([p.source, p.line, p.col], ['', 0, 0]);
});

// ---------- site wiring: click edges ----------
test('clicks on mailto:, broken links or non-element targets send nothing and never throw', () => {
  const b = runAnalytics();
  const targets = [
    el([{ href: 'mailto:hi@example.com' }], b.document),
    el([{ href: 'http://[bad' }], b.document),
    b.document,
    null,
  ];
  for (const target of targets) assert.doesNotThrow(() => b.fire('document', 'click', { target }));
  b.window.DA.flush();
  assert.deepEqual(b.names(), ['session_start', 'pageview']);
});

test('a [data-cta] link to another site sends both cta_click and outbound', () => {
  const b = runAnalytics();
  const a = el([{ attrs: {} }, { attrs: { 'data-cta': 'join' }, href: 'https://github.com/x' }], b.document);
  b.fire('document', 'click', { target: a });
  b.window.DA.flush();
  assert.deepEqual(b.names().slice(2), ['cta_click', 'outbound']);
});

// ---------- analytics: visit dates ----------
const DAY = 86400000;
const visit = (last) => {
  const b = runAnalytics({ ls: { 'dawn-anon-id': 'old-id', ...(last === undefined ? {} : { 'dawn-last-visit': last }) } });
  b.window.DA.flush();
  return b;
};

test('last visit missing or corrupt: no return_visit, and the date is repaired', () => {
  for (const last of [undefined, '', 'garbage', '0']) {
    const before = Date.now();
    const b = visit(last);
    assert.deepEqual(b.names(), ['session_start', 'pageview'], `last=${last}`);
    assert.ok(Number(b.store['dawn-last-visit']) >= before, `last=${last}`);
  }
});

test('return visit within a day counts as 0 days', () => {
  const b = visit(String(Date.now() - DAY / 2));
  assert.equal(b.events().find((e) => e.event === 'return_visit').properties.days_since_last, 0);
});

// KNOWN BUG: a device clock that was ahead at the last visit gives a negative day count.
test('last visit in the future never gives a negative day count', { todo: 'days_since_last is not clamped at 0' }, () => {
  const rv = visit(String(Date.now() + 3 * DAY)).events().find((e) => e.event === 'return_visit');
  assert.ok(!rv || rv.properties.days_since_last >= 0, `days_since_last=${rv?.properties.days_since_last}`);
});

// ---------- analytics: consent, remaining paths ----------
// KNOWN BUG: only track() re-reads the opt-out flag; flush() and endSession() do not.
for (const [name, trigger] of [
  ['pagehide', (b) => b.fire('window', 'pagehide')],
  ['the periodic timer', (b) => b.flushTimer()],
]) {
  test(`opt-out made in another tab also holds back ${name}`, { todo: 'flush() and endSession() do not re-check the opt-out flag' }, () => {
    const b = runAnalytics();
    b.store['dawn-analytics-off'] = '1';
    trigger(b);
    assert.deepEqual(b.names(), []);
  });
}

test('setOptOut(true) stops the periodic timer', () => {
  const cleared = [];
  const b = boot({}, (x) => { x.ctx.clearInterval = (id) => cleared.push(id); });
  b.window.DA.setOptOut(true);
  assert.deepEqual(cleared, [1]);
});

test('opting back in restarts collection only at the next page load, as a new visitor', () => {
  const b = runAnalytics();
  b.window.DA.setOptOut(true);
  const n = b.sent.length;
  b.window.DA.setOptOut(false);
  b.window.DA.track('after', {});
  b.fire('window', 'pagehide');
  assert.equal(b.sent.length, n);
  const next = runAnalytics({ ls: b.store });
  next.window.DA.flush();
  assert.deepEqual(next.names(), ['session_start', 'pageview']);
  assert.equal(next.events()[0].properties.is_returning, false);
});

test('visibilitychange back to visible sends nothing', () => {
  const b = runAnalytics();
  b.fire('document', 'visibilitychange');
  assert.equal(b.sent.length, 0);
});

// ---------- analytics: error capture, remaining paths ----------
test('error with an empty message but an Error object is still reported', () => {
  const b = runAnalytics();
  b.fire('window', 'error', { message: '', error: new TypeError('boom'), filename: '/a.js', lineno: 1 });
  assert.equal(lastError(b).message, 'TypeError: boom');
});

test('the same message on two lines is two errors', () => {
  const b = runAnalytics();
  for (const lineno of [1, 2]) b.fire('window', 'error', { message: 'dup', filename: '/a.js', lineno });
  assert.deepEqual(b.events().filter((e) => e.event === 'error').map((e) => e.properties.line), [1, 2]);
});

// KNOWN BUG: same cause as the JSON.parse case above, with an apostrophe in plain words.
test('scrub hides quoted text after a word with an apostrophe', { todo: "scrub() pairs the apostrophe in can't with the opening quote" }, () => {
  const b = runAnalytics();
  b.fire('window', 'error', { message: "Can't save 'Bob Lee'", filename: '/a.js', lineno: 1 });
  assert.doesNotMatch(lastError(b).message, /Bob Lee/);
});

// ---------- search and sharing metadata ----------
test('index.html: indexable, with matching canonical, share URL, titles and descriptions', () => {
  const one = (re) => {
    const all = [...html.matchAll(re)];
    assert.equal(all.length, 1, `expected exactly one ${re}`);
    return all[0][1];
  };
  const meta = (key) => one(new RegExp(`<meta (?:name|property)="${key}" content="([^"]+)"`, 'g'));
  assert.doesNotMatch(html, /noindex/i);
  const canonical = one(/<link rel="canonical" href="([^"]+)"/g);
  assert.equal(canonical, 'https://openacademy.dawnstudio.app/');
  assert.equal(meta('og:url'), canonical);
  const title = one(/<title>([^<]+)<\/title>/g);
  for (const k of ['og:title', 'twitter:title']) assert.equal(meta(k), title, k);
  for (const k of ['og:description', 'twitter:description']) assert.equal(meta(k), meta('description'), k);
  assert.equal(meta('twitter:image'), meta('og:image'));
});

test('404.html is noindex and links home without JavaScript', () => {
  const p = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
  assert.match(p, /<meta name="robots" content="noindex">/);
  assert.match(p.replace(/<script[\s\S]*?<\/script>/g, ''), /<a href="\/">/);
});
