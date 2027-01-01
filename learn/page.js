// UNIX Basics on the learner core and the Dawn account of OpenLanguage (learn/engine/, vendored by scripts/engine.mjs).
// Three right answers in a row = recalled; FSRS then sets the next review, and the help fades with each recall.
import * as core from './engine/core.js';
import { h, icon, put } from './engine/dom.js';
import { DECK, isRight } from './deck.js';
import { day, lang, openLearner } from './record.js';

const NEED = 3;
const STR = {
  en: {
    ask: 'Type the command', check: 'Check', next: 'Next', again: 'Try again', start: 'Start', type: 'Copy it once, then type it from memory.',
    right: (n) => (n === 1 ? 'Right. Once more from memory.' : 'Right. Two in a row.'), wrong: 'Not that one. Here it is; type it again.',
    done: (d) => `Recalled three times in a row. Next review: ${d}.`, early: 'Still there. Your review date has not moved.',
    allDone: 'Nothing is due. Pick any command below to practise it.', count: (n) => `${n} of ${DECK.length} commands recalled`,
    stateNew: 'New', stateLearning: 'Learning', stateDue: 'Review', stateKnown: 'Recalled', practise: 'Practise', full: 'This browser refuses to save, so progress is lost when you close the page.',
  },
  zh: {
    ask: '輸入指令', check: '核對', next: '下一個', again: '再試', start: '開始', type: '先照樣輸入一次，再憑記憶輸入。',
    right: (n) => (n === 1 ? '正確。請憑記憶再輸入一次。' : '正確。已連中兩次。'), wrong: '並非此指令。答案如下，請重新輸入。',
    done: (d) => `已連中三次。下次溫習：${d}。`, early: '仍然記得。溫習日期不變。',
    allDone: '暫無須溫習之指令。可於下方任選一個練習。', count: (n) => `已記住 ${n} / ${DECK.length} 個指令`,
    stateNew: '未學', stateLearning: '學習中', stateDue: '溫習', stateKnown: '已記住', practise: '練習', full: '此瀏覽器不允許儲存，關閉頁面後進度即失。',
  },
};
const t = (k, ...a) => { const s = STR[lang()][k]; return typeof s === 'function' ? s(...a) : s; };

const me = openLearner({
  onOtherTab: () => drawList(),
  onMerge: () => { drawList(); if (!document.getElementById('answer')?.value) { if (!itemOf(at.card ?? DECK[0])?.streak) at.card = pick(); drawCard(); } },
});

// ---------------------------------------------------------------- which card
const itemOf = (card) => me.record.items[card.id];
const stateOf = (card) => { const it = itemOf(card); return !it ? 'New' : it.card.reps === 0 ? 'Learning' : core.isDue(it, Date.now()) ? 'Due' : 'Known'; };
/** Reviews first, then what is half learned, then something new. */
function pick(except) {
  const cards = DECK.filter((c) => c !== except);
  const due = core.dueItems(me.record, Date.now()).map((it) => cards.find((c) => c.id === it.id)).find(Boolean);
  return due ?? cards.find((c) => stateOf(c) === 'Learning') ?? cards.find((c) => stateOf(c) === 'New') ?? null;
}
const at = { card: pick(), said: null, over: false };

const PILL = { New: ['new', 'ring'], Learning: ['learning', 'dots'], Due: ['due', 'clock'], Known: ['known', 'check'] };
const pill = (card) => { const s = stateOf(card); return h('span', { class: `pill pill-${PILL[s][0]}` }, icon(PILL[s][1]), t(`state${s}`)); };

function go(card) { Object.assign(at, { card, said: null, over: false }); drawCard(); document.getElementById('answer')?.focus(); }

function submit(typed) {
  const { card } = at, now = Date.now(), right = isRight(card, typed);
  if (!itemOf(card)) me.keep(core.meet(me.record, card.id, { deck: 'unix' }, now));
  const wasDue = core.isDue(itemOf(card), now), { record: next, event } = core.attempt(me.record, card.id, right, NEED, now);
  me.keep(next); me.changed();
  at.over = event === 'recalled';
  at.said = event === 'miss' ? ['miss', t('wrong')] : event === 'pass' ? ['good', t('right', itemOf(card).streak)] : ['good', wasDue ? t('done', day(itemOf(card).card.due)) : t('early')];
  at.missed = event === 'miss';
  drawCard(); drawList();
  document.getElementById(at.over ? 'next' : 'answer')?.focus();
}

function drawCard() {
  const box = document.getElementById('card'), { card } = at;
  if (!card) { put(box, h('p', { class: 'muted' }, t('allDone'))); return; }
  const it = itemOf(card), [task, why] = card[lang()], shown = at.over || at.missed || (!it?.streak && !core.helpLevel(it));
  const field = h('input', { id: 'answer', type: 'text', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', maxlength: 120 });
  put(box,
    h('div', { class: 'card-top' }, h('h2', { id: 'task' }, task), pill(card)),
    shown ? h('p', { class: 'answer' }, h('code', {}, card.answers[0]), h('span', { class: 'muted' }, why)) : null,
    shown && !at.said ? h('p', { class: 'muted' }, t('type')) : null,
    at.said ? h('p', { class: `said said-${at.said[0]}`, role: 'status' }, icon(at.said[0] === 'good' ? 'check' : 'ring'), at.said[1]) : null,
    at.over
      ? h('button', { id: 'next', class: 'btn btn-primary', type: 'button', onclick: () => { at.missed = false; go(pick(card)); } }, t('next'))
      : h('form', { class: 'typed', onsubmit: (e) => { e.preventDefault(); if (field.value.trim()) submit(field.value); else field.focus(); } },
        h('label', { for: 'answer' }, t('ask')), h('div', { class: 'search-line' }, field, h('button', { class: 'btn btn-primary', type: 'submit' }, t('check')))),
    me.saved ? null : h('p', { class: 'notice', role: 'alert' }, t('full')));
}

/** The list is in the HTML, readable without a script; this adds the state and a way in. */
function drawList() {
  put(document.getElementById('count'), t('count', DECK.filter((c) => itemOf(c)?.card.reps > 0).length));
  for (const card of DECK) {
    put(document.querySelector(`[data-card="${card.id}"] .do`), pill(card),
      h('button', { class: 'btn', type: 'button', 'aria-label': `${t('practise')}: ${card[lang()][0]}`, onclick: () => { at.missed = false; go(card); document.getElementById('card').scrollIntoView({ block: 'center' }); } }, t('practise')));
  }
}

me.start(() => { drawCard(); drawList(); });
