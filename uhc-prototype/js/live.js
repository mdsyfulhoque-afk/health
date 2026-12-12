/* Live backend mode (opt-in, off by default). When on, the patient app's registration → OTP → consent → NID → passport →
 * slot hold → booking steps go to the real Postgres-backed API in server/. What the server returns is mirrored into the
 * local demo state (with the store's own constructors), so the existing screens and the staff views render it unchanged.
 * Only the copy of index.html that server/app.js serves loads this file; the on-disk demo stays zero-network.
 * Rule: never hold an S.st reference across an await (a reset or a rolled-back action replaces S.st). */
(function (root) {
  'use strict';
  const V = (root && root.UHC && root.UHC.V) || require('./views-patient.js'); // in Node, loading views-patient registers the p.* handlers first
  const { D, S, html, L, btn, note, card } = V;
  const A = V.act, PID = 'DEMO-001', TAKEN = 'LIVE-SERVER (taken)';
  const cfg = { base: '', timeoutMs: 8000 };

  const on = () => !!(S.st.live && S.st.live.on);
  const live = () => S.st.live || (S.st.live = { on: false, patientId: null, token: null });
  const ok = (bn, en) => ({ kind: 'ok', msg: L(bn, en) });
  const fail = (status, msg, body) => Object.assign(new Error(msg), { status, body });

  async function api(method, url, body) {
    if (S.st.net === 'offline') throw fail(0, L('সিমুলেটেড অফলাইন — লাইভ সার্ভারে যাওয়া বন্ধ। "Go online" চাপুন।', 'Simulated offline: live server calls are paused. Press "Go online".'));
    const headers = { 'Content-Type': 'application/json' }, token = S.st.live && S.st.live.token;
    if (token) headers.Authorization = 'Bearer ' + token;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), cfg.timeoutMs);
    let res, j;
    try {
      res = await fetch(cfg.base + url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
      j = await res.json().catch(() => ({}));
    } catch (e) {
      throw fail(0, L('লাইভ সার্ভারে পৌঁছানো যায়নি', 'Could not reach the live server') + (e.name === 'AbortError' ? ' (timeout)' : ''));
    } finally { clearTimeout(timer); }
    if (res.status === 401) { dropSession(); throw fail(401, L('সেশন শেষ — আবার ওটিপি দিয়ে লগইন করুন', 'Session expired — log in again with OTP')); }
    if (!res.ok || j.ok === false) throw fail(res.status, j.error || 'HTTP ' + res.status, j);
    return j;
  }
  function dropSession() { // only reachable in live mode, where every session depends on the server token
    if (S.st.live) S.st.live.token = null;
    S.st.auth.session = null;
    needOtp();
    S.save();
  }
  function needOtp() { // without a token, a patient mid-onboarding must get back to the wizard's "Send OTP" step
    const pt = S.st.patients[PID];
    if (pt && !pt.passportActive) pt.otpVerified = false;
  }

  /* ---------- one mirror path: GET /api/bootstrap → local records, idempotent (keyed by server ids) ---------- */
  function mirror(b) {
    const s = S.st, sp = b.patient;
    const pt = s.patients[PID] || (s.patients[PID] = S.newPatient(PID, S.PERSONAS[PID], { channel: 'app' }));
    Object.assign(pt, { serverId: sp.id, otpVerified: true, idStatus: sp.id_status, nidMasked: sp.nid_masked });
    if (pt.passportActive && pt.healthId !== sp.health_id) { // a stale local Health ID: drop its identity record so it is re-added once, with the server's
      s.passport[PID] = (s.passport[PID] || []).filter(r => r.kind !== 'identity');
      pt.passportActive = false;
    }
    if (sp.passport_active) { pt.healthId = sp.health_id; S.activateCore(pt); } // activateCore keeps this healthId and adds the passport record once
    else Object.assign(pt, { passportActive: false, healthId: null });
    const active = s.consents.filter(c => c.patientId === PID && c.status === 'active');
    if (!b.consent) active.forEach(c => { c.status = 'superseded'; }); // the server is authoritative for this patient in live mode
    else if (!active.some(c => c.serverId === b.consent.id)) Object.assign(S.giveConsentCore(PID, b.consent.scopes, 'app'), { serverId: b.consent.id, serverReceipt: b.consent.receipt_hash });
    for (const r of b.appointments) {
      const start = Date.parse(r.start);
      let a = s.appointments[r.id];
      if (!a) { // same field set as store.js's book action, so doctor/operator views can pick it up
        a = { id: r.id, patientId: PID, prId: r.pr_id, facilityId: r.facility_id, slotId: r.slot_id, start, mode: r.mode, status: 'requested', channel: 'app', idemKey: r.idem_key, triageId: null, createdAt: r.created_at, history: [], bookedBy: 'patient', live: true };
        D.move('appointment', a, 'slot_held', r.created_at);
        D.move('appointment', a, 'confirmed', r.created_at);
        s.appointments[a.id] = a;
      }
      Object.assign(a, { token: r.token, start });
      const tk = s.facilities[r.facility_id].code + S.dayStr(start) + r.mode; // keep local token numbers from repeating a server-issued one
      s.tokenSeq[tk] = Math.max(s.tokenSeq[tk] || 0, +r.token.split('-').pop());
      const sl = s.slots[r.slot_id]; // claim the slot only if no other local appointment or hold owns it
      if (sl && (!sl.apptId || sl.apptId === r.id || sl.apptId === TAKEN) && (!sl.hold || sl.hold.by === PID)) Object.assign(sl, { status: 'booked', hold: null, apptId: r.id });
    }
    const onServer = new Set(b.appointments.map(r => r.id)); // a live booking the server no longer has (e.g. the dev DB was reset) is not real
    for (const x of Object.values(s.appointments)) if (x.live && x.status === 'confirmed' && !onServer.has(x.id)) {
      D.move('appointment', x, 'cancelled', S.iso());
      const sl = s.slots[x.slotId]; if (sl && sl.apptId === x.id) Object.assign(sl, { status: 'free', apptId: null }); // as cancel_booking does
    }
    S.save();
  }
  const pull = async () => mirror(await api('GET', '/api/bootstrap'));

  // Offer a slot only if it is free both here and on the server; never flip a locally booked slot to free.
  async function refreshSlots() {
    const free = new Set((await api('GET', '/api/slots')).slots.map(x => x.id));
    for (const sl of Object.values(S.st.slots)) {
      if (sl.status === 'free' && !free.has(sl.id) && sl.start > S.now()) Object.assign(sl, { status: 'booked', apptId: TAKEN }); // past slots are absent server-side by design
      else if (sl.apptId === TAKEN && free.has(sl.id)) Object.assign(sl, { status: 'free', apptId: null });
    }
    S.save();
  }
  function clearMarkers() { for (const sl of Object.values(S.st.slots)) if (sl.apptId === TAKEN) Object.assign(sl, { status: 'free', apptId: null }); }

  /* ---------- handlers: each p.* step keeps its demo behaviour when live mode is off ---------- */
  async function guard(ui, fn) {
    try { return await fn(); } catch (e) {
      ui.toast = { kind: e.status === 409 || e.status === 0 ? 'warn' : 'bad', msg: (e.body && e.body.conflict ? 'Conflict: ' : '') + e.message };
      return undefined;
    }
  }
  function wrap(name, liveFn) {
    const orig = A[name];
    if (!orig) throw new Error('live.js: no handler ' + name);
    A[name] = (ui, d) => (on() ? guard(ui, () => liveFn(ui, d || {}, orig)) : orig(ui, d));
  }
  const blocked = (bn, en) => ui => { ui.toast = { kind: 'warn', msg: L(bn, en) }; };

  async function sendOtp(ui) { // register and "resend"/"log in with OTP" are one call: the server creates, or reuses and logs in
    const per = S.PERSONAS[PID];
    const j = await api('POST', '/api/auth/register', { phone: per.phone, nameBn: per.nameBn, nameEn: per.nameEn, sex: per.sex, dob: per.dob });
    const s = S.st;
    live().patientId = j.patientId;
    s.auth.pendingOtp = { patientId: PID, live: true, until: S.now() + 5 * 60e3, attempts: 0 };
    if (j.devOtp) s.sms.push({ id: D.uid('SMS'), to: per.phone, text: D.smsText('otp', { code: j.devOtp }, 'bn'), textEn: D.smsText('otp', { code: j.devOtp }, 'en'), at: S.iso(), live: true });
    S.save();
    ui.toast = j.devOtp ? ok('লাইভ সার্ভার ওটিপি পাঠিয়েছে (সিমুলেটেড SMS দেখুন)', 'The live server sent an OTP (see the simulated SMS)')
      : ok('ওটিপি সার্ভারের কনসোলে আছে ([SIM-SMS])', 'The OTP is in the server console ([SIM-SMS])');
  }
  wrap('p.register', async ui => { await sendOtp(ui); ui.p.screen = 'register'; });
  wrap('p.resend', sendOtp);
  wrap('p.otp', async (ui, d) => {
    const j = await api('POST', '/api/auth/otp/verify', { patientId: live().patientId, code: d.code });
    live().token = j.token;
    S.st.auth.pendingOtp = null;
    S.st.auth.session = { patientId: PID, method: 'otp (live)', at: S.iso(), live: true };
    await pull();
    ui.toast = ok('মোবাইল নম্বর যাচাই হয়েছে', 'Mobile number verified');
    return { clearForm: 'p.otp' };
  });
  wrap('p.consent', async (ui, d) => {
    await api('POST', '/api/consent', { scopes: { pharmacy: !!d.pharmacy, lab: !!d.lab, referral: !!d.referral, sms: !!d.sms, research: !!d.research } });
    await pull();
    ui.toast = ok('সম্মতি সার্ভারে সংরক্ষিত হয়েছে (রসিদসহ)', 'Consent recorded on the server (with receipt)');
  });
  // Withdraw/allow one scope (Settings, Passport): the server gets the full merged scope set; a local-only change would be undone by the next pull
  const setScope = val => async (ui, d) => {
    const c = S.st.consents.filter(x => x.patientId === PID && x.status === 'active').pop();
    await api('POST', '/api/consent', { scopes: Object.assign({}, c ? c.scopes : {}, { [d.scope]: val }) });
    await pull();
    ui.toast = val ? ok('অনুমতি দেওয়া হয়েছে', 'Permission granted') : ok('সম্মতি প্রত্যাহার করা হয়েছে — নতুন রসিদ তৈরি', 'Consent withdrawn — new receipt issued');
  };
  wrap('p.revoke', setScope(false));
  wrap('p.grant', setScope(true));
  wrap('p.nid', async (ui, d) => {
    await api('POST', '/api/nid/verify', { nid: String(d.nid || '').trim().toUpperCase(), dob: d.dob });
    await pull();
    ui.toast = ok('এনআইডি যাচাই সফল', 'NID verified');
  });
  wrap('p.nonid', blocked('লাইভ সার্ভারে অস্থায়ী আইডি এখনো নেই — এটি দেখতে লাইভ মোড বন্ধ করুন', 'The live server has no provisional-ID route yet — turn live mode off to demo this path'));
  wrap('p.activate', async ui => {
    await api('POST', '/api/passport/activate');
    await pull();
    ui.toast = ok('হেলথ পাসপোর্ট চালু হয়েছে', 'Health Passport activated');
  });
  wrap('p.login', async (ui, d, orig) => { // a passkey only unlocks this device; it needs a live server session behind it
    if (d.method === 'passkey' && live().token) return orig(ui, d);
    ui.toast = { kind: 'warn', msg: L('লাইভ মোডে ওটিপি দিয়ে লগইন করুন', 'In live mode, log in with OTP') };
  });
  wrap('p.logout', async (ui, d, orig) => { live().token = null; return orig(ui, d); }); // shortcut: the server session is not revoked, it expires in 24 h; add POST /api/auth/logout when sessions matter
  wrap('p.bookFrom', async (ui, d, orig) => { orig(ui, d); await refreshSlots(); });
  wrap('p.hold', async (ui, d) => {
    const holdKey = D.uid('HOLD');
    let j;
    try { j = await api('POST', '/api/slots/' + encodeURIComponent(d.slot) + '/hold', { holdKey }); }
    catch (e) { if (e.status === 409) await refreshSlots().catch(() => {}); throw e; }
    const sl = S.st.slots[d.slot];
    if (sl) Object.assign(sl, { status: 'held', hold: { key: holdKey, by: PID, until: Date.parse(j.slot.hold_until) } });
    S.save();
    ui.p.hold = { slotId: d.slot, holdKey, idemKey: D.uid('IDEM') };
    ui.toast = null;
  });
  wrap('p.confirm', async ui => {
    const h = ui.p.hold;
    if (!h) return;
    let j;
    try { j = await api('POST', '/api/appointments', { slotId: h.slotId, holdKey: h.holdKey, idemKey: h.idemKey }); }
    catch (e) { if (e.status === 409) { ui.p.hold = null; await refreshSlots().catch(() => {}); } throw e; } // a network error keeps the hold: retrying is safe (same idemKey)
    await pull();
    const a = S.st.appointments[j.appointment.id];
    if (a && !a.triageId) { a.triageId = ui.p.triageId || null; S.save(); }
    Object.assign(ui.p, { lastAppt: j.appointment.id, screen: 'token', keepHold: h, hold: null });
    ui.toast = j.duplicate ? ok('আগেই বুক করা — দ্বিতীয়বার বুকিং হয়নি', 'Already booked — no duplicate created') : ok('বুকিং সার্ভারে নিশ্চিত', 'Booking confirmed on the server');
  });
  wrap('p.retryBook', async ui => {
    const h = ui.p.keepHold;
    if (!h) return;
    const j = await api('POST', '/api/appointments', { slotId: h.slotId, holdKey: h.holdKey, idemKey: h.idemKey });
    ui.toast = j.duplicate ? ok('একই অনুরোধ আবার এসেছে — সার্ভার দ্বিতীয় বুকিং তৈরি করেনি (idempotency)', 'Same request received again — the server created no second booking (idempotency)') : ok('বুক হয়েছে', 'Booked');
  });
  wrap('p.unhold', async (ui, d, orig) => { // the slot stays held here until the server hold ends (same hold_until), then the store tick frees it
    orig(ui, d);
    ui.toast = { kind: 'warn', msg: L('এখানে ছেড়ে দেওয়া হয়েছে; সার্ভারের হোল্ড ৫ মিনিটে শেষ হবে', 'Released here; the server hold expires within 5 minutes') }; // no release route yet
  });

  A['live.toggle'] = ui => guard(ui, async () => {
    const lv = live();
    if (lv.on) {
      lv.on = false; clearMarkers();
      if (S.st.auth.pendingOtp && S.st.auth.pendingOtp.live) S.st.auth.pendingOtp = null;
      S.save();
      ui.toast = ok('ডেমো মোড: সবকিছু আবার এই ব্রাউজারে', 'Demo mode: everything runs in this browser again');
      return;
    }
    lv.on = true;
    if (!lv.token) { S.st.auth.session = null; needOtp(); } // a local-only session means nothing to the server: log in with OTP
    S.save();
    ui.toast = ok('লাইভ মোড চালু — নিবন্ধন ও বুকিং আসল সার্ভারে যাবে', 'Live mode on — registration and booking now go to the real server');
    if (live().token) await pull();
    await refreshSlots();
  });

  V.liveCard = () => card('Live backend (real API)', html`<p>${on()
    ? 'ON: registration, OTP, consent, NID, passport, slot hold and booking go to the Postgres-backed API on this server. Results are mirrored into this demo, so staff views see the booking.'
    : 'OFF: everything runs locally in this browser — the default demo. Turning it on makes the server the source of truth for Amena (DEMO-001): her local passport and consent are replaced by the server record and are not restored when you turn it off ("Reset demo" restores them).'}</p>
    ${btn(on() ? 'Turn live mode off' : 'Turn live mode on', 'live.toggle', {}, on() ? 'ghost' : '', `aria-pressed="${on()}"`)}
    ${on() ? note('Still local in live mode: provisional ID (no NID), cancelling, symptom triage, video, prescriptions, labs.', 'warn') : ''}`);

  const api_ = { cfg, on, mirror, refreshSlots, TAKEN };
  if (typeof module === 'object' && module.exports) module.exports = api_;
  else root.UHC.live = api_;
})(typeof self !== 'undefined' ? self : this);
