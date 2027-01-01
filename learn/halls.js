// Metaphysics: the reader question of every OpenMetaphysics lesson, asked again after a growing gap.
// The lessons stay on OpenMetaphysics and are read live; nothing of them is stored here. No page in this file:
// the course page and the daily contract check use this same reader.
//
// Contract: only the fields readCourse() checks are needed, any other field is ignored, and the file is taken
// whole or refused whole. A lesson id is permanent, because the learner's progress is saved under it.
import * as core from './engine/core.js';

export const SOURCE = {
  home: 'https://openmetaphysics.dawnstudio.app/',
  url: 'https://openmetaphysics.dawnstudio.app/lessons.json',
  format: 'openmetaphysics.lessons/v1',
};
export const WORDS_MAX = 1000;
const DECK = 'openmetaphysics';

const text = (x) => typeof x === 'string' && x.trim() !== '';
const both = (x) => text(x?.en) && text(x?.zh);

/** The parsed file → { lessons } or { error: 'format', detail }. */
export function readCourse(file) {
  const no = (detail) => ({ error: 'format', detail });
  if (file?.format !== SOURCE.format) return no(`format is not ${SOURCE.format}`);
  if (!Array.isArray(file.lessons) || !file.lessons.length) return no('no lessons');
  const seen = new Set();
  for (const [i, l] of file.lessons.entries()) {
    const at = text(l?.id) ? l.id : `lesson ${i + 1}`;
    if (!text(l?.id) || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(l.id)) return no(`${at}: bad id`);
    if (seen.has(l.id)) return no(`${at}: id used twice`);
    if (!text(l.url) || !l.url.startsWith(SOURCE.home)) return no(`${at}: url is not on ${SOURCE.home}`);
    if (!both(l.title)) return no(`${at}: title missing`);
    if (!both(l.group)) return no(`${at}: group missing`);
    if (!both(l.question)) return no(`${at}: question missing`);
    if (!both(l.question.answer)) return no(`${at}: the label of our answer is missing`);
    seen.add(l.id);
  }
  return { lessons: file.lessons };
}

export async function loadCourse(fetchImpl = fetch) {
  let r;
  try {
    r = await fetchImpl(SOURCE.url, { cache: 'no-cache', signal: AbortSignal.timeout(12_000) });
    if (!r.ok) return { error: 'unreachable', detail: `HTTP ${r.status}` };
  } catch (e) { return { error: 'unreachable', detail: String(e?.message ?? e) }; }
  try { return readCourse(await r.json()); } catch (e) { return { error: e instanceof SyntaxError ? 'format' : 'unreachable', detail: String(e?.message ?? e) }; }
}

// ---------------------------------------------------------------- the learner
export const itemId = (lesson) => `${DECK}:${lesson.id}`;
export const itemOf = (record, lesson) => record.items[itemId(lesson)];

/** 'new' (never answered) | 'due' (ask again now) | 'later' */
export function stateOf(record, lesson, now) {
  const it = itemOf(record, lesson);
  return !it ? 'new' : core.isDue(it, now) ? 'due' : 'later';
}

/** What to ask: the longest overdue, else the first lesson not answered yet, else nothing. */
export function pick(record, lessons, now) {
  const due = core.dueItems(record, now).map((it) => lessons.find((l) => itemId(l) === it.id)).find(Boolean);
  return due ?? lessons.find((l) => stateOf(record, l, now) !== 'later') ?? null;
}

/**
 * Saves an answer. Nobody marks it: these questions have no right answer. `alone` is the learner's own word that
 * they answered without going back to the lesson; it only sets how soon the question returns.
 * With no words (said aloud), the words from last time stay.
 */
export function answer(record, lesson, words, alone, now) {
  const id = itemId(lesson), said = words.trim().slice(0, WORDS_MAX), old = record.items[id]?.data;
  const r = core.meet(record, id, said ? { deck: DECK, said, saidAt: now } : { ...old, deck: DECK }, now);
  return alone ? core.attempt(r, id, true, 1, now).record : core.forget(r, id, now);
}

/** The learner's words from last time, or null. The record comes from storage, so its shape is checked. */
export function lastSaid(record, lesson) {
  const d = itemOf(record, lesson)?.data;
  return text(d?.said) && Number.isFinite(d.saidAt) ? { words: d.said, at: d.saidAt } : null;
}
