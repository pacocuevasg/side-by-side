// Tiny EN/ES switcher shared by the site pages. Each page defines window.STRINGS = { en: {...}, es: {...} }.
(() => {
  const saved = localStorage.getItem('sbs-lang');
  let lang = saved || ((navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en');

  window.tr = (key, ...subs) => {
    let s = (window.STRINGS[lang] || {})[key] ?? window.STRINGS.en[key] ?? key;
    subs.forEach((v, i) => (s = s.replace('$' + (i + 1), v)));
    return s;
  };

  function apply() {
    document.documentElement.lang = lang;
    for (const el of document.querySelectorAll('[data-t]')) el.innerHTML = tr(el.dataset.t);
    for (const el of document.querySelectorAll('[data-t-ph]')) el.placeholder = tr(el.dataset.tPh);
    const t = tr('pageTitle');
    if (t !== 'pageTitle') document.title = t;
    for (const b of document.querySelectorAll('.lang')) b.textContent = lang === 'es' ? 'English' : 'Español';
    document.dispatchEvent(new Event('langchange'));
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.lang')) return;
    lang = lang === 'es' ? 'en' : 'es';
    localStorage.setItem('sbs-lang', lang);
    apply();
  });
  document.addEventListener('DOMContentLoaded', apply);
})();
