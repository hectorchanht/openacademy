// What every course page shares: the page language, the learner's record in this browser, and its account.
import * as core from './engine/core.js';
import { AccountPanel } from './engine/account.js';
import { LearnerSync } from './engine/sync.js';

// The account lives on OpenLanguage. Only the real address shares its cookie; a preview keeps to this browser.
const ACCOUNT = 'https://openlanguage.dawnstudio.app';
const SHARES_ACCOUNT = ['openacademy.dawnstudio.app', 'localhost'];

export const lang = () => (document.documentElement.lang === 'zh-Hant' ? 'zh' : 'en');
export const day = (d) => new Intl.DateTimeFormat(lang() === 'zh' ? 'zh-HK' : 'en', { month: 'short', day: 'numeric', weekday: 'short' }).format(d);

/** `onOtherTab()` = another tab changed the record; `onMerge()` = the account brought something new. */
export function openLearner({ onOtherTab, onMerge }) {
  let store = null;
  try { store = globalThis.localStorage; } catch { /* storage is blocked: practise without a record */ }
  const load = () => { try { return core.parseRecord(store.getItem(core.STORE_KEY)); } catch { return core.emptyRecord(); } };
  const box = document.getElementById('account');
  const me = {
    record: load(),
    saved: true, // false: this browser refuses to save
    keep(next) {
      me.record = next;
      try { store.setItem(core.STORE_KEY, JSON.stringify(next)); me.saved = true; } catch { me.saved = false; }
    },
    changed: () => sync?.changed(),
    /** Draws now and after every language switch, then looks for a signed-in account. */
    start(draw) {
      const all = () => { draw(); panel.draw(); };
      new MutationObserver(all).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      all();
      if (!SHARES_ACCOUNT.includes(location.hostname)) { box.hidden = true; return; }
      sync?.start();
      document.addEventListener('visibilitychange', () => (document.hidden ? sync?.leave() : sync?.resume()));
      addEventListener('online', () => sync?.resume());
    },
  };
  const sync = store && new LearnerSync({ base: ACCOUNT, storage: store, get: () => me.record, onState: () => panel.draw(), set: (r) => { me.keep(r); onMerge(); } });
  const panel = new AccountPanel(box, { sync, lang });
  addEventListener('storage', (e) => { if (e.key === core.STORE_KEY) { me.record = load(); onOtherTab(); } });
  return me;
}
