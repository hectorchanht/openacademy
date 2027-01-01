// The Metaphysics course: the reader of lessons.json, and a learner answering on the shared engine.
// HALLS_LIVE=1 also reads the real file (daily, .github/workflows/halls-contract.yml).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { answer, itemId, itemOf, lastSaid, loadCourse, pick, readCourse, SOURCE, stateOf, WORDS_MAX } from '../learn/halls.js';
import * as core from '../learn/engine/core.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const both = (s) => ({ en: s, zh: s });
// Made up on purpose: no title or question of OpenMetaphysics is copied into this repo.
const lesson = (id) => ({ id, url: `${SOURCE.home}hall#${id}`, title: both('T ' + id), group: both('Hall'), question: { ...both('Q ' + id), answer: { id: 'open', ...both('Open') } } });
const file = (...ids) => ({ format: SOURCE.format, lessons: ids.map(lesson) });
const DAY = 86_400_000, NOW = Date.UTC(2027, 0, 1);
const [a, b] = file('a', 'b').lessons;

test('reader: takes a good file, ignores fields it does not know', () => {
  const f = file('a', 'b');
  f.extra = 1; f.lessons[0].extra = 1;
  assert.deepEqual(readCourse(f).lessons.map((l) => l.id), ['a', 'b']);
});

test('reader: refuses the whole file when one needed field is missing or wrong', () => {
  const breaks = {
    'format': (f) => { f.format = 'openmetaphysics.lessons/v2'; }, 'no lessons': (f) => { f.lessons = []; },
    'bad id': (f) => { f.lessons[1].id = 'B 1'; }, 'id used twice': (f) => { f.lessons[1].id = 'a'; },
    'url is not on': (f) => { f.lessons[1].url = 'https://example.com/'; }, 'title missing': (f) => { delete f.lessons[1].title.zh; },
    'group missing': (f) => { delete f.lessons[1].group; }, 'question missing': (f) => { f.lessons[1].question.en = ' '; },
    'label of our answer': (f) => { delete f.lessons[1].question.answer; },
  };
  for (const [what, change] of Object.entries(breaks)) {
    const f = file('a', 'b'); change(f);
    const got = readCourse(f);
    assert.equal(got.error, 'format', what); assert.ok(got.detail.includes(what), got.detail); assert.equal(got.lessons, undefined);
  }
  for (const f of [null, [], 'x', { format: SOURCE.format, lessons: [null] }]) assert.equal(readCourse(f).error, 'format');
});

test('loading: down, refused, not JSON and cut off are told apart', async () => {
  const res = (body, status = 200) => async () => new Response(body, { status });
  assert.equal((await loadCourse(res(JSON.stringify(file('a'))))).lessons.length, 1);
  assert.equal((await loadCourse(res('', 503))).error, 'unreachable');
  assert.equal((await loadCourse(async () => { throw new TypeError('offline'); })).error, 'unreachable');
  assert.equal((await loadCourse(res('<html>'))).error, 'format');
  assert.equal((await loadCourse(async () => ({ ok: true, json: async () => { throw new DOMException('timed out', 'TimeoutError'); } }))).error, 'unreachable');
});

test('an answer is kept, and its question returns later: sooner when the lesson was needed', () => {
  const yes = answer(core.emptyRecord(), a, '  my words ', true, NOW), no = answer(core.emptyRecord(), a, 'my words', false, NOW);
  const due = (r) => +itemOf(r, a).card.due;
  assert.deepEqual(lastSaid(yes, a), { words: 'my words', at: NOW });
  assert.ok(due(no) >= NOW + DAY / 2, 'not at once'); assert.ok(due(yes) > due(no));
  assert.equal(stateOf(yes, a, NOW), 'later'); assert.equal(stateOf(yes, a, due(yes)), 'due'); assert.equal(stateOf(yes, b, NOW), 'new');
  const again = answer(yes, a, 'now I think otherwise', true, due(yes));
  assert.ok(due(again) - due(yes) > due(yes) - NOW, 'the gap grows');
  assert.equal(lastSaid(again, a).words, 'now I think otherwise');
});

test('answering early keeps the date; said aloud keeps the last written words; a long answer is cut', () => {
  const r = answer(core.emptyRecord(), a, 'first', true, NOW), early = answer(r, a, '', true, NOW + 1000);
  assert.equal(+itemOf(early, a).card.due, +itemOf(r, a).card.due);
  assert.equal(lastSaid(early, a).words, 'first');
  assert.equal(lastSaid(answer(core.emptyRecord(), a, '', true, NOW), a), null);
  assert.equal(lastSaid(answer(core.emptyRecord(), a, 'x'.repeat(5000), true, NOW), a).words.length, WORDS_MAX);
});

test('what is asked: the longest overdue, then new lessons in order, then nothing', () => {
  let r = core.emptyRecord();
  const all = [a, b];
  assert.equal(pick(r, all, NOW), a);
  r = answer(r, a, '', true, NOW); assert.equal(pick(r, all, NOW), b);
  r = answer(r, b, '', false, NOW); assert.equal(pick(r, all, NOW), null);
  assert.equal(pick(r, all, NOW + 30 * DAY), b);
});

test('one record with /learn and OpenLanguage: words survive storage and a merge, and no other card is touched', () => {
  const unix = core.meet(core.emptyRecord(), 'unix:pwd', { deck: 'unix' }, NOW);
  const here = answer(unix, a, 'older', true, NOW), there = answer(unix, a, 'newer', true, NOW + 5 * DAY);
  const merged = core.mergeRecords(core.parseRecord(JSON.stringify(here)), core.parseRecord(JSON.stringify(there)));
  assert.equal(lastSaid(merged, a).words, 'newer');
  assert.deepEqual(merged.items['unix:pwd'], core.parseRecord(JSON.stringify(unix)).items['unix:pwd']);
  assert.equal(itemId(a), 'openmetaphysics:a', 'permanent: progress is saved under it');
});

test('page: listed, described, written Chinese, both languages complete, and no lesson copied in', () => {
  const html = read('learn/metaphysics.html'), page = read('learn/halls-page.js');
  assert.match(html, /<link rel="canonical" href="https:\/\/openacademy\.dawnstudio\.app\/learn\/metaphysics">/);
  assert.doesNotMatch(html, /UNIX/);
  JSON.parse(html.match(/ld\+json">(.*?)<\/script>/)[1]);
  assert.match(read('sitemap.xml'), /\/learn\/metaphysics</);
  assert.match(read('index.html'), /href="\/learn\/metaphysics"/);
  const str = page.slice(page.indexOf('const STR'), page.indexOf('const t ='));
  const [en, zh] = str.split('\n  zh: ').map((s) => [...s.matchAll(/(?:^|[,{]\s+)(\w+): (?=['(`])/g)].map((m) => m[1]));
  assert.ok(en.length > 20); assert.deepEqual(zh, en);
  for (const text of [str, html]) assert.doesNotMatch(text, /[咗嘅唔冇喺啲嘢畀撳睇这个说时间会习网络]/);
});

test('live: OpenMetaphysics serves a file this page can read, to this origin', { skip: !process.env.HALLS_LIVE }, async () => {
  const got = await loadCourse();
  assert.equal(got.error, undefined, got.detail);
  assert.ok(got.lessons.length >= 34);
  const cors = (await fetch(SOURCE.url, { headers: { origin: 'https://openacademy.dawnstudio.app' } })).headers.get('access-control-allow-origin');
  assert.ok(['*', 'https://openacademy.dawnstudio.app'].includes(cors), `a browser would refuse it: ${cors}`);
});
