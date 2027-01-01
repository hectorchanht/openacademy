// The Metaphysics course page: answer, compare, say whether you needed the lesson, and the question comes back later.
import { busy, h, icon, put, skeleton } from './engine/dom.js';
import { answer, itemOf, lastSaid, loadCourse, pick, stateOf, WORDS_MAX } from './halls.js';
import { day, lang, openLearner } from './record.js';

const STR = {
  en: {
    first: 'New to this one? Read the lesson first:', again: 'Answer before you open the lesson again:', newTab: '(opens in a new tab)',
    ask: 'Your answer, in your own words', kept: 'Kept with your progress, so you can see it next time. You can also say it aloud and leave this empty.', compare: 'Compare',
    now: 'What you say now', before: (d) => `What you said on ${d}`, ours: 'Our answer is at the end of the lesson, under “Compare with ours”:', label: (l) => `We label our answer “${l}”.`,
    noMark: 'Yours can differ from ours and still be a good answer. Nobody marks it.', could: 'Could you answer without going back to the lesson?', yes: 'Yes', no: 'Not yet',
    saved: (d) => `Saved. This question comes back on ${d}.`, next: 'Next question', allDone: 'No question is waiting. Pick any one below.',
    count: (n, all) => `${n} of ${all} questions answered`, stateNew: 'New', stateDue: 'Ask again', stateLater: (d) => `Back ${d}`, open: 'Answer',
    unreachable: 'The lessons could not be fetched from OpenMetaphysics. Check your connection and try again, or read them there.', format: 'OpenMetaphysics changed its lesson file and this page cannot read it yet. You can still read the lessons there.', retry: 'Try again', visit: 'Go to OpenMetaphysics',
    full: 'This browser refuses to save, so progress is lost when you close the page.',
  },
  zh: {
    first: '初見此題？請先讀此課：', again: '作答前，先勿重開此課：', newTab: '（於新分頁開啟）',
    ask: '用自己的話作答', kept: '答案會連同進度保存，下次可以對照。亦可大聲說出，此欄留空。', compare: '對照',
    now: '你今次所答', before: (d) => `你於 ${d} 所答`, ours: '我們的答案在該課末段「對照參考答案」之內：', label: (l) => `我們為自己的答案標明「${l}」。`,
    noMark: '你的答案與我們不同，仍可以是好答案。此處不作評分。', could: '不翻看課文，你能否作答？', yes: '能', no: '尚未',
    saved: (d) => `已保存。此題將於 ${d} 再問你。`, next: '下一題', allDone: '暫無待答之題。可於下方任選一題。',
    count: (n, all) => `已答 ${n} / ${all} 題`, stateNew: '未答', stateDue: '再問', stateLater: (d) => `${d} 再問`, open: '作答',
    unreachable: '未能從 OpenMetaphysics 取得課文。請檢查網絡後再試，或直接到該站閱讀。', format: 'OpenMetaphysics 的課程檔案格式已改，此頁暫時未能讀取。你仍可到該站閱讀。', retry: '重試', visit: '前往 OpenMetaphysics',
    full: '此瀏覽器不允許儲存，關閉頁面後進度即失。',
  },
};
const t = (k, ...a) => { const s = STR[lang()][k]; return typeof s === 'function' ? s(...a) : s; };
const $ = (id) => document.getElementById(id);

let course = null; // null while it loads, then { lessons } or { error }
const at = { lesson: null, step: 'answer', words: '', before: null }; // step: answer | compare | saved
const me = openLearner({
  onOtherTab: () => drawList(),
  // never redraw under a learner who is writing
  onMerge: () => { drawList(); if (at.step === 'answer' && !at.words) { if (course?.lessons && !document.activeElement?.closest('#card')) at.lesson = pick(me.record, course.lessons, Date.now()); drawCard(); } },
});

function go(lesson) {
  Object.assign(at, { lesson, step: 'answer', words: '', before: null });
  drawCard(); $('task')?.focus();
}
function save(alone) {
  me.keep(answer(me.record, at.lesson, at.words, alone, Date.now())); me.changed();
  at.step = 'saved';
  drawCard(); drawList(); $('next').focus();
}

const PILL = { new: ['new', 'ring'], due: ['due', 'clock'], later: ['known', 'check'] };
function pill(lesson) {
  const s = stateOf(me.record, lesson, Date.now());
  return h('span', { class: `pill pill-${PILL[s][0]}` }, icon(PILL[s][1]), s === 'later' ? t('stateLater', day(itemOf(me.record, lesson).card.due)) : t(s === 'new' ? 'stateNew' : 'stateDue'));
}
const lessonLink = (l) => h('a', { href: l.url, target: '_blank', rel: 'noopener', 'aria-label': `${l.title[lang()]} ${t('newTab')}` }, l.title[lang()]);
const said = (title, words) => [h('h3', {}, title), h('blockquote', {}, words)];

function answerStep(l) {
  const field = h('textarea', { id: 'answer', rows: 4, maxlength: WORDS_MAX, value: at.words, 'aria-describedby': 'kept', oninput: () => { at.words = field.value; } });
  return [
    h('p', { class: 'muted' }, t(itemOf(me.record, l) ? 'again' : 'first'), ' ', lessonLink(l)),
    h('form', { class: 'typed', onsubmit: (e) => { e.preventDefault(); at.before = lastSaid(me.record, l); at.step = 'compare'; drawCard(); $('task').focus(); } },
      h('label', { for: 'answer' }, t('ask')), field, h('p', { id: 'kept', class: 'fine' }, t('kept')),
      h('button', { class: 'btn btn-primary', type: 'submit' }, t('compare')))];
}
function compareStep(l) {
  return [
    at.words.trim() ? said(t('now'), at.words.trim()) : null,
    at.before ? said(t('before', day(at.before.at)), at.before.words) : null,
    h('p', {}, t('ours'), ' ', lessonLink(l)),
    h('p', { class: 'muted' }, t('label', l.question.answer[lang()]), ' ', t('noMark')),
    h('fieldset', {}, h('legend', {}, t('could')), h('div', { class: 'choices' },
      h('button', { class: 'btn', type: 'button', onclick: () => save(true) }, t('yes')), h('button', { class: 'btn', type: 'button', onclick: () => save(false) }, t('no'))))];
}
const savedStep = (l) => [
  h('p', { class: 'said said-good', role: 'status' }, icon('check'), t('saved', day(itemOf(me.record, l).card.due))),
  h('button', { id: 'next', class: 'btn btn-primary', type: 'button', onclick: () => go(pick(me.record, course.lessons, Date.now())) }, t('next'))];
const STEP = { answer: answerStep, compare: compareStep, saved: savedStep };

function drawCard() {
  const box = $('card'), l = at.lesson;
  box.setAttribute('aria-busy', String(!course));
  if (!course) { put(box, skeleton(3, 'skeleton-row')); return; }
  if (course.error) {
    put(box, h('p', { role: 'alert' }, t(course.error)), h('div', { class: 'choices' },
      h('button', { class: 'btn', type: 'button', onclick: (e) => busy(e.currentTarget, load) }, t('retry')), h('a', { class: 'btn', href: 'https://openmetaphysics.dawnstudio.app/' }, t('visit'))));
    return;
  }
  put(box, l
    ? [h('div', { class: 'card-top' }, h('p', { class: 'muted' }, l.group[lang()]), pill(l)), h('h2', { id: 'task', tabindex: -1 }, l.question[lang()]), STEP[at.step](l)]
    : h('p', { id: 'task', tabindex: -1, class: 'muted' }, t('allDone')),
  me.saved ? null : h('p', { class: 'notice', role: 'alert' }, t('full')));
}

function drawList() {
  const box = $('lessons'), lessons = course?.lessons;
  put($('count'), lessons ? t('count', lessons.filter((l) => itemOf(me.record, l)).length, lessons.length) : null);
  if (!lessons) { put(box, course ? null : skeleton(6, 'skeleton-row')); return; }
  put(box, Object.values(Object.groupBy(lessons, (l) => l.group.en)).map((hall) => [
    h('h3', {}, hall[0].group[lang()]),
    h('ul', { class: 'commands' }, hall.map((l) => h('li', {}, lessonLink(l), h('div', { class: 'do' }, pill(l),
      h('button', { class: 'btn', type: 'button', 'aria-label': `${t('open')}: ${l.title[lang()]}`, onclick: () => { go(l); $('card').scrollIntoView({ block: 'start' }); } }, t('open')))))),
  ]));
}

const draw = () => { drawCard(); drawList(); };
async function load() {
  course = await loadCourse();
  if (course.error) console.error(`lessons.json: ${course.error}: ${course.detail}`);
  else at.lesson = pick(me.record, course.lessons, Date.now());
  draw();
}
me.start(draw);
load();
