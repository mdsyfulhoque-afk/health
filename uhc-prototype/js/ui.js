/* Browser glue: the only file that touches the DOM. Router, event delegation, re-render with form/focus/scroll
 * preservation, the 1.5 s tick, and on-device text-to-speech. No speech-to-text: browser STT streams audio to a
 * cloud service, so voice input in this prototype is a clearly labelled simulated transcript. */
(function () {
  'use strict';
  const { S, V } = window.UHC;
  const app = document.getElementById('app');
  let ui = V.newUi(), toastTimer = null;
  S.init();

  /* ---------- routing ---------- */
  function route() {
    const [view, sub] = location.hash.replace(/^#\/?/, '').split('/');
    const next = V.routes[view] ? view : 'guide';
    if (next !== ui.view) ui.toast = null;
    ui.view = next; ui.sub = sub || '';
    if (next === 'government') S.flag('govViewed'); // DEMO-18
    render(true);
  }

  /* ---------- render with preserved drafts, focus and scroll ---------- */
  const keyOf = el => (el.name ? ((el.form && el.form.dataset.form + (el.form.dataset.key || '')) || (el.closest('[data-scope]') || {}).dataset?.scope || '') + '|' + el.name + (el.type === 'checkbox' || el.type === 'radio' ? '|' + el.value : '') : null);
  function snapshot() {
    const out = {};
    app.querySelectorAll('input, textarea, select').forEach(el => {
      const k = keyOf(el);
      if (!k || el.type === 'password') return;
      if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked !== el.defaultChecked) out[k] = el.checked; }
      else if (el.tagName === 'SELECT') { const d = [...el.options].find(o => o.defaultSelected) || el.options[0]; if (d && el.value !== d.value) out[k] = el.value; }
      else if (el.value !== el.defaultValue) out[k] = el.value;
    });
    return out;
  }
  function restore(snap, skipForm) {
    app.querySelectorAll('input, textarea, select').forEach(el => {
      const k = keyOf(el);
      if (!k || !(k in snap) || (skipForm && el.form && el.form.dataset.form === skipForm)) return;
      if (el.type === 'checkbox' || el.type === 'radio') el.checked = snap[k]; else el.value = snap[k];
    });
  }
  // <details> keyed by summary text + occurrence, so an open panel (table view, tamper result, cancel form) survives a re-render
  const detailsKeys = () => { const seen = {}; return [...app.querySelectorAll('details')].map(d => { const s = d.querySelector('summary')?.textContent || ''; seen[s] = (seen[s] || 0) + 1; return [d, s + '#' + seen[s]]; }); };
  let lastView = null;
  function render(navigated) {
    tip.hidden = true; // the hovered mark is about to be replaced
    const keep = !navigated && lastView === ui.view;
    const snap = keep ? snapshot() : {};
    const openDetails = new Set(keep ? detailsKeys().filter(([d]) => d.open).map(([, k]) => k) : []);
    const a = document.activeElement, focusKey = keep && a && app.contains(a) ? keyOf(a) || (a.dataset && a.dataset.act ? 'act:' + a.dataset.act + ':' + JSON.stringify(a.dataset) : null) : null;
    const sel = a && typeof a.selectionStart === 'number' ? [a.selectionStart, a.selectionEnd] : null;
    const y = window.scrollY;
    document.documentElement.lang = S.st.prefs.lang;
    document.documentElement.classList.toggle('large-text', !!S.st.prefs.large);
    app.innerHTML = String(V.shell(ui));
    if (openDetails.size) detailsKeys().forEach(([d, k]) => { if (openDetails.has(k)) d.open = true; });
    restore(snap, ui.clearForm); ui.clearForm = null;
    if (focusKey) {
      const el = [...app.querySelectorAll('input, textarea, select, button')].find(e => keyOf(e) === focusKey || (e.dataset.act && 'act:' + e.dataset.act + ':' + JSON.stringify(e.dataset) === focusKey));
      if (el) { el.focus({ preventScroll: true }); if (sel && typeof el.setSelectionRange === 'function') try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* not a text input */ } }
    }
    if (navigated) { window.scrollTo(0, 0); if (lastView !== null) document.getElementById('main').focus({ preventScroll: true }); } else window.scrollTo(0, y);
    lastView = ui.view;
    countdowns();
    if (ui.toast) { clearTimeout(toastTimer); const tk = ui.toast; toastTimer = setTimeout(() => { if (ui.toast === tk) { ui.toast = null; const t = app.querySelector('.toast'); if (t) t.remove(); } }, 6000); }
  }
  function countdowns() {
    app.querySelectorAll('[data-countdown]').forEach(el => {
      const left = Math.max(0, +el.dataset.countdown - S.now());
      const txt = `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
      el.textContent = S.st.prefs.lang === 'en' ? txt : UHC.D.toBn(txt);
    });
  }

  /* ---------- delegation ---------- */
  function formValues(form) {
    const o = {};
    if (!form) return o;
    for (const [k, v] of new FormData(form)) o[k] = k in o ? [].concat(o[k], v) : v;
    form.querySelectorAll('[data-multi]').forEach(el => { if (!(el.name in o)) o[el.name] = []; else if (!Array.isArray(o[el.name])) o[el.name] = [o[el.name]]; });
    return o;
  }
  let busy = false;
  function call(name, data, local) {
    if (busy && !local) return; // a live-server call is in flight (js/live.js): ignore clicks rather than race it; change/input events are local UI state
    const h = SHELL[name] || V.act[name];
    if (!h) { console.warn('No handler for', name); return; }
    let r;
    try { r = h(ui, data); } catch (e) { console.error(e); ui.toast = { kind: 'bad', msg: e.message }; }
    if (r && typeof r.then === 'function') {
      busy = true; app.setAttribute('aria-busy', 'true'); render(false);
      r.then(x => { if (x && x.clearForm) ui.clearForm = x.clearForm; }, e => { console.error(e); ui.toast = { kind: 'bad', msg: e.message }; })
        .finally(() => { busy = false; app.removeAttribute('aria-busy'); render(false); });
      return;
    }
    if (r && r.clearForm) ui.clearForm = r.clearForm;
    render(false);
  }
  app.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled || !app.contains(el)) return;
    e.preventDefault();
    call(el.dataset.act, Object.assign(formValues(el.closest('form')), el.dataset));
  });
  app.addEventListener('submit', e => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    const submitter = e.submitter && e.submitter.dataset ? e.submitter.dataset : {};
    call(form.dataset.form, Object.assign(formValues(form), form.dataset, submitter));
  });
  app.addEventListener('change', e => {
    const el = e.target.closest('[data-change]');
    if (el) call(el.dataset.change, Object.assign({ value: el.type === 'checkbox' ? el.checked : el.value, name: el.name }, el.dataset), true);
  });
  app.addEventListener('input', e => {
    const el = e.target.closest('[data-input]');
    if (el) call(el.dataset.input, Object.assign({ value: el.value, name: el.name }, el.dataset), true);
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('storage', ev => { if (ev.key === S.KEY) { S.load(); render(false); } }); // another tab changed the demo

  /* ---------- chart tooltips: data-tip="value|label|detail", inserted as text only ---------- */
  const tip = document.createElement('div');
  tip.className = 'tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true; document.body.appendChild(tip);
  function showTip(el, x, y) {
    tip.replaceChildren(...el.dataset.tip.split('|').map((t, i) => { const n = document.createElement(i ? 'span' : 'strong'); n.textContent = t; return n; }));
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(window.innerWidth - r.width - 8, x + 14)) + 'px';
    tip.style.top = Math.max(8, y - r.height - 12) + 'px';
  }
  app.addEventListener('pointermove', e => { const el = e.target.closest('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); else tip.hidden = true; });
  app.addEventListener('pointerleave', () => { tip.hidden = true; });
  app.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el) { const b = el.getBoundingClientRect(); showTip(el, b.left + b.width / 2, b.top); } });
  app.addEventListener('focusout', () => { tip.hidden = true; });

  /* ---------- shell actions ---------- */
  function speak(text) {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return false;
    const want = S.st.prefs.lang === 'en' ? 'en' : 'bn';
    const voice = synth.getVoices().find(v => v.localService && v.lang.toLowerCase().startsWith(want)); // on-device voices only
    if (!voice) return false;
    const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice.lang;
    synth.cancel(); synth.speak(u);
    return true;
  }
  const SHELL = {
    'shell.net': (u, d) => {
      const r = S.setNet(d.to);
      u.toast = d.to === 'offline' ? { kind: 'warn', msg: 'Offline: local actions are queued in the encrypted-in-production outbox (this demo: localStorage, not encrypted).' }
        : r && r.ok ? { kind: r.conflicts || r.rejected ? 'warn' : 'ok', msg: `Back online · delta sync: ${r.applied} applied, ${r.duplicates} duplicate, ${r.conflicts} conflict, ${r.rejected} rejected, ${r.pulled} server events pulled` } : null;
    },
    'shell.sync': u => { const r = S.sync(); u.toast = r.ok ? { kind: r.conflicts ? 'warn' : 'ok', msg: `Delta sync: ${r.applied} applied, ${r.duplicates} duplicate, ${r.conflicts} conflict, ${r.rejected} rejected` } : { kind: 'warn', msg: 'Offline — cannot sync' }; },
    'shell.lang': () => { S.st.prefs.lang = S.st.prefs.lang === 'bn' ? 'en' : 'bn'; S.save(); },
    'shell.large': () => { S.st.prefs.large = !S.st.prefs.large; S.save(); },
    'shell.privacy': () => { S.st.prefs.privacy = !S.st.prefs.privacy; S.save(); },
    'shell.events': u => { u.events = !u.events; },
    'shell.reset': u => {
      if (!window.confirm('Reset all demo data to the initial synthetic dataset? Everything you did in this browser will be cleared.')) return;
      S.reset(); const view = u.view; ui = V.newUi(); ui.view = view; ui.toast = { kind: 'ok', msg: 'Demo data reset to the synthetic seed.' };
    },
    'shell.speak': (u, d) => {
      S.flag('voiceGuidance'); // DEMO-02
      if (!speak(d.text || '')) u.toast = { kind: 'info', msg: S.st.prefs.lang === 'en' ? 'No on-device voice for this language — showing text instead. (No cloud voice is used.)' : 'এই ভাষার জন্য ডিভাইসে ভয়েস নেই — লেখা দেখানো হচ্ছে। (কোনো ক্লাউড ভয়েস ব্যবহার করা হয় না।)' };
    },
    'shell.go': (u, d) => { location.hash = '#/' + d.view + (d.sub ? '/' + d.sub : ''); },
  };

  /* ---------- tick ---------- */
  setInterval(() => {
    const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (S.tick() && !typing) render(false); else countdowns();
  }, 1000);
  if (window.speechSynthesis) window.speechSynthesis.getVoices(); // warm the voice list
  route();
})();
