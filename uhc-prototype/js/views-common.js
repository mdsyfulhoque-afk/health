/* Shared view layer. Views are pure functions (state → HTML string) so Node tests can render every route.
 * Only ui.js touches the DOM. Every user action goes through S.act() — role + ABAC + offline policy + audit. */
(function (root, factory) {
  const U = (root && root.UHC) || {};
  const api = factory(U.D || require('./domain.js'), U.S || require('./store.js'));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.UHC.V = api;
})(typeof self !== 'undefined' ? self : this, function (D, S) {
  'use strict';
  const V = { D, S, routes: {}, act: {} };

  /* ---------- escaping template ---------- */
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const raw = s => new Raw(s === undefined || s === null ? '' : String(s));
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const val = v => (v === null || v === undefined || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v));
  const html = (strings, ...vals) => raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? val(vals[i]) : ''), ''));

  /* ---------- language ---------- */
  const lang = () => (S.st && S.st.prefs.lang) || 'bn';
  const L = (bn, en) => (lang() === 'en' ? en : bn);
  const num = n => (lang() === 'en' ? String(n) : D.toBn(n));
  const pick = o => (o && typeof o === 'object' ? o[lang()] || o.en || o.bn : o);

  /* ---------- formatting ---------- */
  const when = t => new Date(typeof t === 'number' ? t : Date.parse(t)).toLocaleString(lang() === 'en' ? 'en-GB' : 'bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const day = t => new Date(t).toLocaleDateString(lang() === 'en' ? 'en-GB' : 'bn-BD', { weekday: 'short', day: 'numeric', month: 'short' });
  const clock = t => new Date(typeof t === 'number' ? t : Date.parse(t)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const short = h => (h ? String(h).slice(0, 10) + '…' : '—');
  const mask = s => String(s).split(/\s+/).map(w => (w.startsWith('(') ? w : w.slice(0, 1) + '•••')).join(' ');
  const nm = pt => (!pt ? '—' : S.st.prefs.privacy ? mask(pick(pt.name)) : pick(pt.name));
  const ageOf = pt => S.ageOf(pt);
  const fmtObs = o => (o.code === 'bp' ? `${o.value.sys}/${o.value.dia} ${o.unit}` : `${o.value} ${o.unit}`);
  const prName = id => (S.st.practitioners[id] ? pick(S.st.practitioners[id].name) : id);
  const facName = id => (S.st.facilities[id] ? pick(S.st.facilities[id].name) : id);
  const medName = code => { const m = S.st.catalog.meds[code]; return m ? `${m.name} ${m.strength}` : code; };
  const spec = k => (S.SPECIALTIES[k] ? S.SPECIALTIES[k][lang() === 'en' ? 1 : 0] : k);

  /* ---------- components ---------- */
  const KIND = {
    ok: ['confirmed', 'acked', 'dispensed', 'released', 'closed', 'completed', 'verified', 'applied', 'acknowledged', 'ok', 'active', 'routed', 'reviewed', 'validated', 'connected', 'resolved', 'received', 'accepted', 'approved-for-demo', 'up', 'success', 'good', 'self-care', 'routine'],
    warn: ['pending', 'pending_sync', 'queued', 'retrying', 'held', 'reserved', 'awaiting_review', 'reorder', 'urgent', 'uncertain', 'partially_dispensed', 'due', 'restricted', 'shadow', 'fair', 'review_required', 'provisional', 'pending_nid', 'follow_up_required', 'corrected', 'dispatched', 'raised', 'requisitioned', 'duplicate', 'poor', 'ringing', 'implausible — repeat', 'calibration due', 'scheduled', 'redirected'],
    bad: ['conflict', 'dead_letter', 'cancelled', 'unavailable', 'expired', 'rejected', 'denied', 'stockout', 'emergency', 'critical', 'error', 'down', 'lost', 'no_show', 'open', 'amended', 'blocked-offline'],
  };
  const kindOf = s => (KIND.ok.includes(s) ? 'ok' : KIND.warn.includes(s) ? 'warn' : KIND.bad.includes(s) ? 'bad' : 'info');
  const badge = (text, kind) => html`<span class="badge b-${kind || kindOf(text)}">${String(text).replace(/_/g, ' ')}</span>`;
  const CLASS_KIND = { Identity: 'info', 'Patient-reported': 'warn', 'Source-tagged observation': 'info', 'Unverified source': 'bad', 'Pending validation': 'warn', 'Clinically reviewed': 'ok', 'Clinician-authored': 'ok', 'Verified clinical order': 'ok', 'Verified fulfillment': 'ok', 'Lab-validated': 'ok' };
  const classChip = c => html`<span class="chip c-${CLASS_KIND[c] || 'info'}">${c}</span>`;
  const btn = (label, act, data, cls, extra) => html`<button type="button" class="btn ${cls || ''}" data-act="${act}" ${raw(Object.entries(data || {}).map(([k, v]) => ` data-${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${esc(v)}"`).join(''))} ${raw(extra || '')}>${label}</button>`;
  const card = (title, body, cls, aside) => html`<section class="card ${cls || ''}">${title ? html`<header class="card-h"><h2>${title}</h2>${aside || ''}</header>` : ''}${body}</section>`;
  const table = (cols, rows, empty) => (rows.length
    ? html`<div class="tbl-wrap"><table><thead><tr>${cols.map(c => html`<th scope="col">${c}</th>`)}</tr></thead><tbody>${rows.map(r => html`<tr>${r.map(c => html`<td>${c}</td>`)}</tr>`)}</tbody></table></div>`
    : html`<p class="empty">${empty || 'Nothing here yet.'}</p>`);
  const kv = pairs => html`<dl class="kv">${pairs.filter(Boolean).map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl>`;
  const note = (text, kind) => html`<p class="note n-${kind || 'info'}">${text}</p>`;
  const opts = (list, sel) => list.map(([v, label]) => html`<option value="${v}" ${String(v) === String(sel) ? raw('selected') : ''}>${label}</option>`);
  const roleHead = (title, role, sub, aside) => html`<header class="page-h"><div><h1>${title}</h1>${sub ? html`<p class="sub">${sub}</p>` : ''}</div><div class="page-aside">${aside || ''}<span class="role-tag" title="Demo role switch — not authentication">Acting role: <b>${role}</b> · demo switch, not authentication</span></div></header>`;

  // Simulated QR: a deterministic 21×21 pattern from the code's hash, clearly labelled — not a scannable QR.
  function qr(text, size) {
    const h = D.sha256(text), n = 21, cells = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x >= n - 7 ? x - (n - 7) : x, fy = y >= n - 7 ? y - (n - 7) : y;
      const finder = (x < 7 || x >= n - 7) && (y < 7 || y >= n - 7) && !(x >= n - 7 && y >= n - 7);
      const i = (y * n + x) % 256;
      const on = finder ? fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4) : (parseInt(h[i >> 2], 16) >> (i & 3)) & 1;
      if (on) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
    }
    return html`<figure class="qr"><svg viewBox="-1 -1 23 23" width="${size || 132}" height="${size || 132}" role="img" aria-label="Simulated QR code for ${text}"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/><g fill="#0f2a2a">${raw(cells.join(''))}</g></svg><figcaption>${text}<br><small>QR (simulated)</small></figcaption></figure>`;
  }

  /* ---------- pending (offline-captured) work for a patient ---------- */
  const pending = (pid, op) => S.st.outbox.filter(e => e.syncStatus === 'pending' && (!op || e.opType === op) && e.payload && e.payload.patientId === pid);

  /* ---------- action dispatch ---------- */
  const VIEW_ROLE = { guide: 'patient', patient: 'patient', phone: 'patient', operator: 'operator', triage: 'triage_nurse', doctor: 'doctor', hospital: 'hospital_admin', pharmacy: 'pharmacist', lab: 'lab_technician', inventory: 'inventory_officer', sync: 'system_admin', integration: 'system_admin', security: 'security_auditor', ai: 'ai_governance', government: 'dghs_analyst', program: 'program_manager' };
  const roleOf = ui => (ui.view === 'lab' ? ui.labRole : VIEW_ROLE[ui.view]) || 'patient';
  function actorOf(ui, role) {
    if (role === 'doctor') return ui.actingPr;
    if (role === 'pharmacist') return 'pharmacist@' + ui.pharmacy;
    if (role === 'hospital_admin') return 'desk@' + ui.hospitalFac;
    if (role === 'lab_technician' || role === 'lab_reviewer') return role.replace('lab_', '') + '@' + ui.lab;
    return undefined;
  }
  function run(ui, name, payload, o) {
    o = o || {};
    const role = o.role || roleOf(ui);
    const r = S.act(name, payload, { role, actorId: o.actorId || actorOf(ui, role), channel: o.channel });
    if (r.ok && r.queued) ui.toast = { kind: 'warn', msg: L('অফলাইনে সংরক্ষিত — সংযোগ ফিরলে সিঙ্ক হবে (Pending Sync)', 'Saved offline — will sync when connectivity returns (Pending Sync)') };
    else if (r.ok) ui.toast = o.ok ? { kind: 'ok', msg: typeof o.ok === 'function' ? o.ok(r.result) : o.ok } : null;
    else ui.toast = { kind: r.denied ? 'bad' : r.offline ? 'warn' : 'bad', msg: (r.denied ? 'Access denied: ' : r.offline ? '' : r.conflict ? 'Conflict: ' : '') + (r.reason || r.error) };
    return r;
  }

  /* ---------- navigation ---------- */
  const NAV = [
    ['Demo', [['guide', '▶', 'Demo guide & scenarios']]],
    ['Citizens', [['patient', '📱', 'Patient app'], ['phone', '☎', 'Feature phone (USSD · IVR · SMS)']]],
    ['Care team', [['operator', '🎧', 'Operator console'], ['triage', '🩺', 'Triage nurse'], ['doctor', '⚕', 'Doctor workspace'], ['hospital', '🏥', 'Hospital & referral desk']]],
    ['Ecosystem', [['pharmacy', '💊', 'Pharmacy'], ['lab', '🧪', 'Laboratory'], ['inventory', '📦', 'Medicine inventory']]],
    ['Platform', [['sync', '⇅', 'Offline & sync centre'], ['integration', '🔌', 'Integration console'], ['security', '🛡', 'Security & audit'], ['ai', '◈', 'AI governance']]],
    ['Government', [['government', '📊', 'Government dashboard'], ['program', '🗺', 'Programme, pilot & gates']]],
  ];

  function newUi() {
    return { view: 'guide', sub: '', toast: null, events: false, actingPr: 'PR-1001', hospitalFac: 'FAC-DH', pharmacy: 'PHA-SAV', lab: 'LAB-SAV', labRole: 'lab_technician',
      p: { tab: 'home', screen: null, spec: 'medicine', gender: 'any', mode: 'video', hold: null, triageId: null, preview: null, text: '', voice: false, rxView: null },
      fp: { persona: 'DEMO-003', channel: 'ussd', screen: 'idle', input: '', ctx: {} },
      op: { pid: 'DEMO-002', triage: null }, doc: { apptId: null, opened: {}, tab: 'notes', rx: [] }, triage: { sel: null },
      hosp: { checkin: null }, inv: { fac: 'PHA-SAV', sim: { physical: 100, reserved: 0, dispensed: 0, rxQty: 20, dailyDemand: 4, leadTimeDays: 5, safetyStock: 10 } }, ph: {}, lb: {},
      fhirPid: 'DEMO-001', abac: { role: 'doctor', action: 'view_passport', consent: 'yes', glass: 'no' }, tamper: null, isolation: null, nlp: 'আমার তিন দিন ধরে জ্বর আর কাশি। শ্বাসকষ্ট নেই।',
      prog: { demand: 3000, suitablePct: 40, completionPct: 50, saving: 300, months: 6, team: 8, setup: 18, ops: 2.5, contingencyPct: 15 }, gov: { disease: 'fever' } };
  }

  /* ---------- shell ---------- */
  const STATUS_TXT = { online: ['অনলাইন', 'Online'], offline: ['অফলাইন', 'Offline'], pending: ['সিঙ্ক বাকি', 'Pending Sync'], conflict: ['দ্বন্দ্ব', 'Conflict'] };
  function shell(ui) {
    const st = S.status(), p = S.st.prefs;
    const route = V.routes[ui.view] || V.routes.guide;
    let body;
    try { body = route ? route.render(ui) : html`<p>Loading…</p>`; } catch (e) { body = html`<section class="card"><h2>View error</h2><pre>${e.stack || e.message}</pre></section>`; }
    const label = STATUS_TXT[st.label][lang() === 'en' ? 1 : 0];
    return html`
<a class="skip" href="#main">Skip to content</a>
<div class="demo-banner" role="note"><b>L4 interactive functional prototype</b> · synthetic data only · not production (not L8) · mock integrations · role switching is not authentication · browser storage is <b>not encrypted</b></div>
<header class="topbar">
  <div class="brand"><span class="logo" aria-hidden="true">✚</span><div><b>স্বাস্থ্যসাথী</b> <small>Digital Health Platform · Demo</small></div></div>
  <div class="tools">
    <span class="pill s-${st.label}" role="status" aria-live="polite"><span class="dot" aria-hidden="true"></span>${label}${st.pending ? html` · ${num(st.pending)}` : ''}${st.conflicts ? html` · ${st.conflicts} conflict` : ''}</span>
    ${btn(st.net === 'online' ? 'Go offline' : 'Go online', 'shell.net', { to: st.net === 'online' ? 'offline' : 'online' }, 'ghost', `aria-pressed="${st.net === 'offline'}"`)}
    ${btn('Sync now', 'shell.sync', {}, 'ghost', st.net === 'offline' || !st.pending ? 'disabled' : '')}
    ${btn(p.lang === 'bn' ? 'English' : 'বাংলা', 'shell.lang', {}, 'ghost', 'lang="' + (p.lang === 'bn' ? 'en' : 'bn') + '"')}
    ${btn('A+', 'shell.large', {}, 'ghost', `aria-pressed="${!!p.large}" title="Large text"`)}
    ${btn(p.privacy ? 'Privacy: on' : 'Privacy: off', 'shell.privacy', {}, 'ghost', `aria-pressed="${!!p.privacy}" title="Shared-device mode: mask names, hide notification content"`)}
    ${btn(ui.events ? 'Events ▾' : 'Events ▸', 'shell.events', {}, 'ghost', `aria-expanded="${ui.events}"`)}
    ${btn('Reset demo', 'shell.reset', {}, 'danger')}
  </div>
</header>
<div class="layout">
  <nav class="sidenav" aria-label="Views">${NAV.map(([g, items]) => html`<div class="nav-g"><h3>${g}</h3><ul>${items.map(([id, icon, name]) => html`<li><a href="#/${id}" class="${ui.view === id ? 'active' : ''}" ${ui.view === id ? raw('aria-current="page"') : ''}><span aria-hidden="true">${icon}</span> ${name}</a></li>`)}</ul></div>`)}
  <p class="nav-foot">Synthetic identifiers use the <code>DEMO-</code> prefix. No real patient, doctor, facility system or government service is connected.</p></nav>
  <main id="main" tabindex="-1">${ui.toast ? html`<div class="toast t-${ui.toast.kind}" role="alert">${ui.toast.msg}</div>` : ''}${body}</main>
  ${ui.events ? eventPanel() : ''}
</div>`;
  }
  function eventPanel() {
    const ev = S.st.events.slice(-40).reverse();
    return html`<aside class="events" aria-label="Domain event stream"><h2>Domain events <small>(${S.st.events.length})</small></h2>
      <p class="muted">Signed envelopes: eventId · correlationId · schemaVersion · producer · payloadHash · system signature (separate from clinical signatures).</p>
      <ol>${ev.map(e => html`<li><b>${e.type}</b> <small>${clock(e.timestamp)} · ${e.producer}</small><br><code>${e.eventId}</code> <small>corr ${e.correlationId} · v${e.schemaVersion}</small><br><small>hash ${short(e.payloadHash)} · sig ${short(e.signature)}</small></li>`)}</ol></aside>`;
  }

  Object.assign(V, { html, raw, esc, lang, L, num, pick, when, day, clock, short, mask, nm, ageOf, fmtObs, prName, facName, medName, spec,
    badge, kindOf, classChip, btn, card, table, kv, note, opts, roleHead, qr, pending, run, roleOf, actorOf, NAV, VIEW_ROLE, newUi, shell });
  return V;
});
