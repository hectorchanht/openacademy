// Page language, set before the first paint; the header button switches it. page.js redraws on the change.
(() => {
  const set = (zh) => { document.documentElement.lang = zh ? 'zh-Hant' : 'en'; const b = document.getElementById('langBtn'); if (b) b.textContent = zh ? 'EN' : '繁中'; };
  let saved = null;
  try { saved = localStorage.getItem('lang'); } catch { /* private mode */ }
  set((saved || navigator.language || '').toLowerCase().startsWith('zh'));
  document.addEventListener('DOMContentLoaded', () => {
    set(document.documentElement.lang === 'zh-Hant');
    document.getElementById('langBtn').addEventListener('click', () => {
      const zh = document.documentElement.lang !== 'zh-Hant';
      set(zh);
      try { localStorage.setItem('lang', zh ? 'zh' : 'en'); } catch { /* the choice lasts for this page */ }
    });
  });
})();
