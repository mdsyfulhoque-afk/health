/* Care team: operator console, triage nurse, doctor workspace (§17), hospital & referral desk. Staff portals are in English. */
(function (root) {
  const V = (root && root.UHC && root.UHC.V) || require('./views-common.js');
  const { D, S, html, raw, pick, when, btn, badge, card, table, kv, note, opts, roleHead, qr, run, nm, classChip, fmtObs, prName, facName, spec, short } = V;
  const A = V.act;
  const P = id => S.st.patients[id];
  const ptLine = p => (p ? html`<b>${nm(p)}</b> <code>${p.id}</code> · ${p.sex} · ${V.ageOf(p) === null ? '—' : V.ageOf(p) + ' y'}` : '—');
  const levelBadge = l => badge(l, { emergency: 'bad', urgent: 'warn', uncertain: 'warn', routine: 'ok', 'self-care': 'ok' }[l]);
  const symChips = ex => html`<span class="chips-row">${(ex.symptoms || []).map(s => html`<span class="chip c-${s.negated ? 'info' : s.redFlag ? 'bad' : 'ok'}">${s.negated ? 'no ' : ''}${s.label.en}${s.contradiction ? ' ⚠' : ''}</span>`)}</span>`;
  const freeSlots = (pred, n) => Object.values(S.st.slots).filter(s => s.status === 'free' && s.start > S.now() && pred(s)).sort((a, b) => a.start - b.start).slice(0, n);
  const t5 = t => new Date(t).toTimeString().slice(0, 5);

  /* ================= Operator console (M08) ================= */
  function operator(ui) {
    const pid = ui.op.pid, pt = P(pid), wq = S.st.workqueue.filter(w => w.status === 'new'), cbs = S.st.callbacks.filter(c => c.status === 'open');
    const pre = ui.op.wq ? (S.st.workqueue.find(w => w.id === ui.op.wq) || {}).person || {} : {};
    const tri = ui.op.triage && S.st.triage[ui.op.triage];
    const sp = ui.op.spec || 'medicine', mode = ui.op.mode || 'in_person';
    const slots = freeSlots(s => S.st.practitioners[s.prId].specialty === sp && s.mode === mode, 8);
    const appts = pt ? Object.values(S.st.appointments).filter(a => a.patientId === pid).sort((a, b) => b.start - a.start).slice(0, 4) : [];
    return html`${roleHead('Operator console', 'operator', 'Assisted service for people who cannot use the app: registration, symptom capture, booking and callbacks — same identity and workflow as the app.')}
      ${note('Operators can route cases but cannot authorize diagnosis, prescriptions or clinical discharge.', 'warn')}
      <div class="grid-2"><div>
        ${card('Work queue', html`${wq.map(w => html`<div class="doc-card"><b>${w.title}</b><br>${S.st.prefs.privacy ? V.mask(w.person.nameBn) : w.person.nameBn} ·<code>${w.person.phone}</code> · ${when(w.at)}<br>${btn('Start assisted registration', 'op.wq', { wq: w.id }, 'sm')}</div>`)}
          <h3>Callback requests</h3>${table(['Patient', 'Channel', 'Reason', 'Requested', ''], cbs.map(c => [c.patientId ? html`<code>${c.patientId}</code>` : '—', badge(c.channel, 'info'), c.reason, when(c.at), btn('Mark called back', 'op.resolve', { cb: c.id }, 'sm ghost')]), 'No open callbacks.')}`)}
        ${card('Assisted registration', html`<form data-form="op.register">
          <div class="form-grid"><div><label for="om">Mode</label><select id="om" name="mode">${opts([['standard', 'Standard (NID if available)'], ['guardian', 'Child linked to guardian'], ['emergency', 'Emergency provisional']])}</select></div>
          <div><label for="on">Name (Bangla)</label><input id="on" name="nameBn" type="text" value="${pre.nameBn || ''}" required></div>
          <div><label for="oe">Name (English, optional)</label><input id="oe" name="nameEn" type="text"></div>
          <div><label for="os">Sex</label><select id="os" name="sex">${opts([['F', 'Female'], ['M', 'Male'], ['U', 'Other / not stated']], pre.sex)}</select></div>
          <div><label for="od">Date of birth</label><input id="od" name="dob" type="date" value="${pre.dob || ''}"></div>
          <div><label for="op">Phone (synthetic)</label><input id="op" name="phone" type="text" value="${pre.phone || ''}" placeholder="DEMO-01XXXXXXXXX" required></div>
          <div><label for="oni">NID (if available)</label><input id="oni" name="nid" type="text" placeholder="DEMO-NID-7005"></div>
          <div><label for="og">Guardian patient ID (child)</label><input id="og" name="guardianId" type="text" placeholder="DEMO-00X"></div></div>
          <fieldset><legend>Consent script — read aloud in Bangla</legend><p lang="bn">“আপনার স্বাস্থ্য তথ্য শুধু আপনার চিকিৎসার জন্য স্বাস্থ্যসাথী প্ল্যাটফর্মে সংরক্ষিত হবে। ডাক্তার, ফার্মেসি, ল্যাব ও রেফারেল হাসপাতাল প্রয়োজন অনুযায়ী দেখতে পারবে। আপনি যেকোনো সময় সম্মতি প্রত্যাহার করতে পারবেন। আপনি কি রাজি?” (CONSENT-DEMO-v1.2)</p>
            <label class="inline"><input type="checkbox" name="consentAttested"> Verbal consent given and recorded</label>
            <label class="inline"><input type="checkbox" name="sharedPhoneReviewed"> Shared family phone confirmed — create a separate profile</label></fieldset>
          <button class="btn" type="submit">Register patient</button> <small class="muted">NID missing or not matched → provisional Health ID; duplicates go to MPI review, never auto-merged.</small></form>`)}
      </div><div>
        ${card('Patient', html`<div data-scope="op.find"><label for="opid">Find patient</label><select id="opid" name="pid" data-change="op.pid">${opts(Object.values(S.st.patients).map(p => [p.id, `${p.id} · ${nm(p)} · ${p.phone}`]), pid)}</select></div>
          ${pt ? html`${kv([['Patient', ptLine(pt)], ['Health ID', pt.healthId ? html`<code>${pt.healthId}</code> ${badge(pt.idStatus)}` : badge(pt.idStatus)], ['Consent', S.consentActive(pid, 'care') ? badge('active') : badge('none', 'bad')], ['Appointments', appts.length ? html`${appts.map(a => html`<div>${when(a.start)} · <code>${a.token}</code> ${badge(a.status)}</div>`)}` : '—']])}
            ${note('Health Passport and clinical records are not available to the operator role (RBAC).')}` : ''}`)}
        ${pt ? card('Assisted symptom capture', html`<form data-form="op.triage"><label for="otx">What the patient says (type in Bangla)</label><textarea id="otx" name="text" lang="bn" placeholder="যেমন: পাঁচ দিন ধরে জ্বর, খুব দুর্বল"></textarea>
            <div class="form-grid"><div><label for="odd">Duration (days)</label><input id="odd" name="durationDays" type="number" min="0"></div></div>
            <button class="btn" type="submit">Run pre-triage (demo rules)</button></form>
          ${tri ? html`<div class="doc-card">${levelBadge(tri.result.level)} → <b>${tri.result.pathway}</b> ${badge(tri.status)}<br>${symChips(tri.extracted)}<small>${tri.result.reasons.join(' · ')} · ${tri.result.ruleSet}</small>
            ${tri.result.level === 'emergency' ? note('Red flag: give the emergency guidance now (nearest emergency department / 999). Booking is not required.', 'bad') : ''}
            ${tri.status !== 'awaiting_review' ? btn('Escalate to triage nurse', 'op.escalate', { tri: tri.id }, 'ghost sm') : badge('in nurse queue', 'warn')}</div>` : ''}`) : ''}
        ${pt ? card('Assisted booking', html`<div class="form-grid" data-scope="op.filters"><div><label for="osp">Specialty</label><select id="osp" name="spec" data-change="op.filter">${opts(Object.keys(S.SPECIALTIES).map(k => [k, spec(k)]), sp)}</select></div>
            <div><label for="omd">Mode</label><select id="omd" name="mode" data-change="op.filter">${opts([['in_person', 'In person'], ['video', 'Video']], mode)}</select></div></div>
          <div class="slots">${slots.length ? slots.map(s => btn(`${V.day(s.start)} ${t5(s.start)} · ${prName(s.prId).replace(' (demo)', '')}`, 'op.book', { slot: s.id }, 'ghost sm')) : html`<p class="empty">No free slots for this filter.</p>`}</div>
          <small class="muted">Authoritative slot transaction; offline bookings are queued as “pending confirmation”.</small>`) : ''}
        ${pt ? card('Update address (registry-governed)', html`<form data-form="op.demo"><input type="hidden" name="baseVersion" value="${pt.version}"><label for="oun">Union</label><input id="oun" name="union" type="text" value="${pt.address.union}">
          <button class="btn sm" type="submit">Save (base v${pt.version})</button> <small class="muted">Offline edits carry the base version; if the registry changed meanwhile, sync raises a demographic conflict for review.</small></form>`) : ''}
        ${card('Guardrail check', html`<p>Try a clinical action as the operator — the platform denies it and records the denial in the audit trail.</p>${btn('Try: sign a prescription', 'op.try', { action: 'sign_rx' }, 'danger sm')} ${btn('Try: open a Health Passport', 'op.try', { action: 'view_passport' }, 'danger sm')}`)}
      </div></div>`;
  }
  A['op.wq'] = (ui, d) => { ui.op.wq = d.wq; return { clearForm: 'op.register' }; };
  A['op.register'] = (ui, d) => {
    const r = run(ui, 'register_patient', { nameBn: d.nameBn, nameEn: d.nameEn, sex: d.sex, dob: d.dob, phone: String(d.phone || '').trim(), nid: String(d.nid || '').trim().toUpperCase() || undefined, mode: d.mode, guardianId: d.guardianId || null, consentAttested: d.consentAttested === 'on', sharedPhoneReviewed: d.sharedPhoneReviewed === 'on', wqId: ui.op.wq }, { ok: p => `Registered ${p.id} · ${p.idStatus} · ${p.healthId || 'Health ID pending NID service'}` });
    if (r.ok && !r.queued) { ui.op.pid = r.result.id; ui.op.wq = null; return { clearForm: 'op.register' }; }
    return r.queued ? { clearForm: 'op.register' } : undefined;
  };
  A['op.pid'] = (ui, d) => { ui.op.pid = d.value; ui.op.triage = null; };
  A['op.filter'] = (ui, d) => { ui.op[d.name] = d.value; };
  A['op.triage'] = (ui, d) => {
    const r = run(ui, 'submit_symptoms', { patientId: ui.op.pid, text: d.text, durationDays: d.durationDays, channel: 'operator', at: S.iso() }, { ok: t => `Pre-triage: ${t.result.level} → ${t.result.pathway}` });
    if (r.ok && !r.queued) { ui.op.triage = r.result.id; return { clearForm: 'op.triage' }; }
    if (r.queued) { ui.toast = { kind: r.preview.result.level === 'emergency' ? 'bad' : 'warn', msg: `Saved offline (pending sync). Local rules: ${r.preview.result.level} → ${r.preview.result.pathway}` }; return { clearForm: 'op.triage' }; }
    return undefined;
  };
  A['op.escalate'] = (ui, d) => { run(ui, 'escalate', { triageId: d.tri }, { ok: 'Escalated to the triage nurse queue' }); };
  A['op.book'] = (ui, d) => { run(ui, 'book', { patientId: ui.op.pid, slotId: d.slot, idemKey: D.uid('IDEM'), channel: 'operator', triageId: ui.op.triage }, { ok: a => (a.duplicate ? 'Duplicate suppressed' : `Booked ${a.token} — SMS sent to the patient`) }); };
  A['op.resolve'] = (ui, d) => { run(ui, 'resolve_callback', { id: d.cb, note: 'Called back (demo)' }, { ok: 'Callback closed' }); };
  A['op.demo'] = (ui, d) => { run(ui, 'update_demographics', { patientId: ui.op.pid, union: d.union, baseVersion: +d.baseVersion }, { ok: 'Address updated' }); };
  A['op.try'] = (ui, d) => { run(ui, d.action, d.action === 'sign_rx' ? { encId: 'ENC-ANY', pin: S.DEMO_PIN } : { patientId: ui.op.pid }); };

  /* ================= Triage nurse ================= */
  const LEVEL_ORDER = { emergency: 0, urgent: 1, uncertain: 2, routine: 3, 'self-care': 4 };
  function triage(ui) {
    const all = Object.values(S.st.triage);
    const queue = all.filter(t => t.status === 'awaiting_review').sort((a, b) => LEVEL_ORDER[a.result.level] - LEVEL_ORDER[b.result.level] || (a.at < b.at ? -1 : 1));
    const sel = (ui.triage.sel && S.st.triage[ui.triage.sel]) || queue[0] || null;
    const done = all.filter(t => t.status === 'reviewed').slice(-6).reverse();
    const pt = sel && P(sel.patientId), shown = sel && ui.triage.summary && ui.triage.summary[sel.patientId];
    return html`${roleHead('Triage nurse', 'triage_nurse', 'Human review of urgent, uncertain and escalated pre-triage. NLP only structures what the patient said; the deterministic demo rules decide routing; the nurse confirms or overrides with a reason.')}
      <div class="grid-2"><div>${card(`Review queue (${queue.length})`, queue.length ? queue.map(t => html`<button type="button" class="queue-item" data-act="tri.sel" data-tri="${t.id}" aria-current="${sel && sel.id === t.id}">${levelBadge(t.result.level)} <b>${nm(P(t.patientId))}</b> · ${t.source}/${t.channel} · ${when(t.at)}<br><small>${t.text || '(icons only)'}</small></button>`) : html`<p class="empty">Queue is empty.</p>`)}
        ${card('Recently reviewed', table(['Patient', 'System', 'Nurse decision', 'Reason'], done.map(t => [nm(P(t.patientId)), `${t.result.level} → ${t.result.pathway}`, html`${t.review.pathway} ${t.review.override ? badge('override', 'warn') : ''}`, t.review.reason])))}</div>
      <div>${sel ? card('Case', html`${kv([['Patient', ptLine(pt)], ['Said', html`<span lang="bn">${sel.text || '—'}</span>`], ['Understood', symChips(sel.extracted)], ['Duration', sel.extracted.durationDays === null ? '—' : sel.extracted.durationDays + ' days'], ['Severity', sel.extracted.severity], ['NLP confidence', Math.round(sel.extracted.confidence * 100) + '%' + (sel.extracted.ambiguous ? ' (ambiguous)' : '')], ['Rules', html`${levelBadge(sel.result.level)} → ${sel.result.pathway}<br><small>${sel.result.reasons.join(' · ')}<br>${sel.result.ruleSet}</small>`], ['AI available', sel.aiAvailable === false ? badge('no — structured answers only', 'warn') : 'yes']])}
          ${btn('View passport summary', 'tri.summary', { pid: sel.patientId }, 'ghost sm')}
          ${shown ? html`<div class="doc-card"><b>Summary (limited view)</b><br>Allergy: ${pt.allergies.status}<br>${(S.st.passport[pt.id] || []).slice(-3).map(r => html`<div>${r.title} ${classChip(r.classification)}</div>`)}</div>` : ''}
          ${sel.status === 'awaiting_review' ? html`<form data-form="tri.review" data-tri="${sel.id}"><div class="form-grid"><div><label for="tp">Route to</label><select id="tp" name="pathway">${opts([['emergency', 'Emergency'], ['telemedicine', 'Telemedicine'], ['in-person', 'In-person visit'], ['home-care', 'Home care (approved protocol)']], sel.result.pathway === 'nurse-review' ? 'in-person' : sel.result.pathway)}</select></div></div>
            <label for="tr">Reason (required when overriding the rules)</label><textarea id="tr" name="reason" placeholder="e.g. Called patient: high fever, elderly, lives alone — same-day in-person visit"></textarea>
            <button class="btn" type="submit">Confirm routing</button></form>` : note(`Reviewed: ${sel.review.pathway} — ${sel.review.reason}`, 'ok')}`) : card('Case', html`<p class="empty">Nothing selected.</p>`)}</div></div>`;
  }
  A['tri.sel'] = (ui, d) => { ui.triage.sel = d.tri; };
  A['tri.summary'] = (ui, d) => { const r = run(ui, 'view_passport_summary', { patientId: d.pid }); if (r.ok) ui.triage.summary = Object.assign({}, ui.triage.summary, { [d.pid]: true }); };
  A['tri.review'] = (ui, d) => {
    const t = S.st.triage[d.tri], system = t && (t.result.pathway === 'nurse-review' ? null : t.result.pathway);
    const r = run(ui, 'triage_review', { triageId: d.tri, pathway: d.pathway, reason: d.reason || (system && system !== d.pathway ? '' : 'Confirmed by nurse') }, { ok: 'Routing confirmed — patient notified' });
    return r.ok ? { clearForm: 'tri.review' } : undefined;
  };

  /* ================= Doctor workspace (§17, M11–M14, M20, M21) ================= */
  const DEMO_RX = [{ code: 'MED-D001', dose: '1', unit: 'tablet', route: 'oral', frequency: 'দিনে ৩ বার (demo)', durationDays: '5', quantity: '20', instructionBn: 'খাবারের পরে (ডেমো নির্দেশনা)' }, { code: 'MED-D002', dose: '1', unit: 'sachet', route: 'oral', frequency: 'প্রয়োজনে (demo)', durationDays: '3', quantity: '10', instructionBn: 'পানিতে গুলে (ডেমো নির্দেশনা)' }];
  const EMPTY_LINE = { code: 'MED-D001', dose: '', unit: '', route: 'oral', frequency: '', durationDays: '', quantity: '', instructionBn: '' };
  function rxLinesFrom(d) {
    const n = +d.lines || 0, out = [];
    for (let i = 0; i < n; i++) if (d['code_' + i]) out.push({ code: d['code_' + i], dose: d['dose_' + i], unit: d['unit_' + i], route: d['route_' + i], frequency: d['frequency_' + i], durationDays: d['durationDays_' + i], quantity: d['quantity_' + i], instructionBn: d['instructionBn_' + i] });
    return out;
  }
  function doctor(ui) {
    const me = ui.actingPr, pr = S.st.practitioners[me];
    const queue = Object.values(S.st.appointments).filter(a => a.prId === me && !['cancelled'].includes(a.status)).sort((a, b) => a.start - b.start);
    const a = (ui.doc.apptId && S.st.appointments[ui.doc.apptId] && S.st.appointments[ui.doc.apptId].prId === me && S.st.appointments[ui.doc.apptId]) || queue.find(x => x.status === 'in_progress') || queue.find(x => x.status !== 'completed') || queue[0] || null;
    const inbox = S.st.staffInbox.filter(m => m.prId === me).slice(-5).reverse();
    const crit = Object.values(S.st.labOrders).filter(l => l.prId === me && l.critical && !l.critical.ackBy);
    const myRx = Object.values(S.st.prescriptions).filter(r => r.prId === me).sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1)).slice(0, 5);
    return html`${roleHead('Doctor workspace', 'doctor', 'Patient context, Health Passport, video, notes, Zone A document extraction, Zone B advisory CDSS, orders and digital signature. The doctor makes every clinical decision.',
      html`<span data-scope="doc.acting"><label for="dap" class="inline">Acting as</label><select id="dap" name="pr" data-change="doc.acting" style="width:auto">${opts(Object.values(S.st.practitioners).map(p => [p.id, `${pick(p.name)} · ${spec(p.specialty)}`]), me)}</select></span>`)}
      <div class="grid-3">
        <div>${card(`Queue · ${pick(pr.name)}`, queue.length ? queue.map(x => html`<button type="button" class="queue-item" data-act="doc.select" data-appt="${x.id}" aria-current="${!!a && a.id === x.id}"><b>${nm(P(x.patientId))}</b> ${badge(x.status)}<br><small>${when(x.start)} · ${x.mode === 'video' ? '🎥 video' : 'in person'} · <code>${x.token}</code></small>${x.triageId && S.st.triage[x.triageId] ? html`<br>${levelBadge(S.st.triage[x.triageId].result.level)}` : ''}</button>`) : html`<p class="empty">No appointments for this doctor.</p>`)}
          ${card('Results & alerts', html`${crit.map(l => html`<div class="note n-bad"><b>Critical result</b> ${l.patientId}: ${l.results.filter(r => r.flag === 'critical').map(r => `${r.name} ${r.value} ${r.unit}`).join(', ')}<br>${btn('Acknowledge', 'doc.ackCritical', { lo: l.id }, 'sm danger')}</div>`)}
            ${inbox.length ? inbox.map(m => html`<div class="sms">${m.text}<small>${when(m.at)}</small></div>`) : html`<p class="empty">No new results.</p>`}`)}</div>
        <div>${a ? encounterPanel(ui, a) : card('Encounter', html`<p class="empty">Select a patient from the queue.</p>`)}</div>
        <div>${card('My signed prescriptions', myRx.length ? myRx.map(rx => html`<div class="doc-card"><b>${rx.id}</b> v${rx.version} ${badge(rx.status)}<br><small>${nm(P(rx.patientId))} · ${rx.items.map(i => i.name + ' × ' + i.quantity).join(', ')}</small>
            ${rx.status === 'signed' ? html`<details><summary>Amend / cancel</summary><form data-form="doc.amend" data-key="${rx.id}" data-rx="${rx.id}" data-lines="${rx.items.length}">${rx.items.map((it, i) => html`<label>${it.name} quantity</label><input name="qty_${i}" type="number" min="1" value="${it.quantity}">`)}
              <label>Reason</label><input name="reason" type="text" required><label>Re-authenticate (demo PIN 2468)</label><input name="pin" type="password" inputmode="numeric" required autocomplete="off">
              <div class="row"><button class="btn sm" type="submit">Sign amendment (v${rx.version + 1})</button><button class="btn sm danger" type="submit" data-cancel="1">Cancel prescription</button></div></form>
              <small class="muted">The signed version is immutable: an amendment creates a new signed version that supersedes it.</small></details>` : ''}</div>`) : html`<p class="empty">None yet.</p>`)}
          ${card('Safety rules in force', html`<ul><li>Signing needs re-authentication and only the treating clinician's key can sign.</li><li>AI output is advisory and can never sign, diagnose, discharge or authorise a referral.</li><li>Extracted document data is unverified until you confirm each field.</li></ul>`)}</div>
      </div>`;
  }
  function encounterPanel(ui, a) {
    const pt = P(a.patientId), e = a.encounterId && S.st.encounters[a.encounterId], tab = ui.doc.tab || 'passport';
    const tri = a.triageId ? S.st.triage[a.triageId] : S.latestTriage(pt.id);
    const head = html`<div class="row"><div>${ptLine(pt)}<br><small>Health ID <code>${pt.healthId || '—'}</code> ${badge(pt.idStatus)} · Allergy: ${badge(pt.allergies.status === 'not_documented' ? 'not documented' : pt.allergies.status, pt.allergies.status === 'not_documented' ? 'warn' : 'ok')} · Consent (care): ${S.consentActive(pt.id, 'care') ? badge('active') : badge('none', 'bad')}${tri ? html` · Triage ${levelBadge(tri.result.level)}` : ''}</small></div>
      <div class="right">${!e ? html`${a.mode === 'video' ? btn('Start video call', 'doc.video', { appt: a.id }) : ''} ${btn('Open encounter', 'doc.open', { appt: a.id }, a.mode === 'video' ? 'ghost' : '')}` : html`${badge('encounter ' + e.status, e.status === 'completed' ? 'ok' : 'info')} <code>${e.id}</code>`}</div></div>`;
    const TABS = [['passport', 'Health Passport'], ['video', 'Video'], ['notes', 'Notes'], ['docs', 'Documents & OCR (Zone A)'], ['cdss', 'CDSS (Zone B)'], ['orders', 'Orders & sign']];
    const body = { passport: () => passportTab(ui, pt), video: () => videoTab(ui, a, e), notes: () => notesTab(ui, e), docs: () => docsTab(ui, pt, e), cdss: () => cdssTab(ui, e), orders: () => ordersTab(ui, pt, e) }[tab]();
    return card(`Encounter · ${a.mode === 'video' ? 'video consultation' : 'in-person'} · ${when(a.start)}`, html`${head}<div class="tabs" role="tablist" style="margin-top:.6rem">${TABS.map(([k, l]) => html`<button type="button" class="btn" role="tab" aria-selected="${tab === k}" data-act="doc.tab" data-tab="${k}">${l}</button>`)}</div>${body}`);
  }
  function passportTab(ui, pt) {
    const allowed = S.consentActive(pt.id, 'care') || S.breakGlassActive(pt.id);
    if (!ui.doc.opened[pt.id] || !allowed) {
      return html`<p>Opening the Health Passport is an access decision: role + consent (purpose: treatment) are checked and the access is audited.</p>${btn('Open Health Passport', 'doc.passport', { pid: pt.id })}
        ${!S.consentActive(pt.id, 'care') ? html`<form data-form="doc.glass" data-pid="${pt.id}" style="margin-top:.6rem">${note('No active consent for care. Emergency break-glass access requires a specific reason, expires in 30 minutes and is reviewed.', 'bad')}<label for="bgr">Break-glass reason</label><input id="bgr" name="reason" type="text" placeholder="e.g. Unconscious patient in emergency department" required><button class="btn danger sm" type="submit">Break glass &amp; open</button></form>` : ''}`;
    }
    const recs = (S.st.passport[pt.id] || []).slice().reverse();
    const obs = S.st.observations.filter(o => o.patientId === pt.id).slice(-5).reverse();
    return html`<div data-passport-open="${pt.id}">${S.breakGlassActive(pt.id) && !S.consentActive(pt.id, 'care') ? note('Break-glass session active — every view is audited for review.', 'bad') : ''}
      <h3>Latest observations</h3>${table(['When', 'Measurement', 'Source', 'Quality'], obs.map(o => [when(o.at), fmtObs(o), html`${badge(o.source, 'info')} ${o.deviceId ? html`<code>${o.deviceId}</code>` : ''}`, badge(o.quality)]), 'No observations.')}
      <h3>Timeline</h3><ul class="timeline">${recs.map(r => html`<li><b>${r.title}</b> ${classChip(r.classification)} <small>v${r.version}</small><br><small>${r.summary}</small><br><small class="muted">${when(r.at)} · ${r.author} · source ${r.source}</small></li>`)}</ul></div>`;
  }
  function videoTab(ui, a, e) {
    if (a.mode !== 'video') return note('In-person appointment — no video call.');
    if (!e || !e.video) return html`<p>No call started.</p>${btn('Start video call', 'doc.video', { appt: a.id })}`;
    const v = e.video;
    return html`<div class="video"><div><b>${nm(P(a.patientId))}</b><br>${badge(v.state)} ${badge(v.mode, 'info')}<p>${v.state === 'ringing' ? 'Waiting for the patient to join (patient app → “Join call”).' : v.state === 'connected' ? 'Connected (simulated — no camera or microphone).' : 'Call ended.'}</p></div><div class="self">You</div></div>
      ${v.state !== 'ended' ? html`<p>Simulate network quality (adaptive fallback):</p><div class="row">${[['good', 'Good → HD video'], ['fair', 'Fair → low video'], ['poor', 'Poor → audio only'], ['lost', 'Lost → callback']].map(([q, l]) => btn(l, 'doc.quality', { enc: e.id, q }, v.quality === q ? 'sm' : 'ghost sm'))}</div><p>${btn('End call', 'doc.endVideo', { enc: e.id }, 'danger sm')}</p>` : ''}
      ${note('No recording. Consultation notes are written by the doctor in the Notes tab.')}`;
  }
  function notesTab(ui, e) {
    if (!e) return html`<p class="empty">Open the encounter first.</p>`;
    const n = e.notes, ro = e.status === 'completed';
    return html`<form data-form="doc.notes" data-enc="${e.id}"><input type="hidden" name="baseVersion" value="${e.notesVersion}">
      ${[['cc', 'Chief complaint'], ['hx', 'History (incl. patient-reported data — label its source)'], ['exam', 'Examination'], ['assessment', 'Assessment — the doctor’s own (required to sign)'], ['plan', 'Plan']].map(([k, l]) => html`<label for="n-${k}">${l}</label><textarea id="n-${k}" name="${k}" ${ro ? raw('readonly') : ''}>${n[k] || ''}</textarea>`)}
      ${ro ? note('Signed and finalised — the record is read-only; corrections are made as an addendum.', 'ok') : html`<button class="btn" type="submit">Save notes (v${e.notesVersion} → v${e.notesVersion + 1})</button> <small class="muted">Offline: saved locally and synced with the base version; concurrent edits keep both versions for clinician review.</small>`}</form>`;
  }
  function docsTab(ui, pt, e) {
    const docs = Object.values(S.st.documents).filter(d => d.patientId === pt.id);
    if (!docs.length) return html`<p class="empty">No uploaded documents. (Patient app → Upload a report.)</p>`;
    const doc = (ui.doc.docId && S.st.documents[ui.doc.docId]) || docs[docs.length - 1], ex = S.st.extractions[doc.id];
    const lines = doc.pages[0].lines;
    return html`<div class="row">${docs.map(d => btn(d.title.slice(0, 28) + ' · ' + d.status, 'doc.docsel', { doc: d.id }, d.id === doc.id ? 'sm' : 'ghost sm'))}</div>
      <div class="grid-2" style="margin-top:.6rem"><div><div class="doc-src" role="img" aria-label="Synthetic source document with highlighted extraction regions">${lines.map(ln => { const f = ex && ex.fields.find(x => x.sourceLine === ln.text); return html`<div class="ln ${f ? (f.reviewRequired ? 'rev' : 'hit') : ''}" style="left:${ln.bbox[0]}%;top:${ln.bbox[1]}%;width:${ln.bbox[2]}%;height:${ln.bbox[3]}%">${ln.text}</div>`; })}</div>
        <small class="muted">${doc.id} · sha256 ${short(doc.sha256)} · ${classChip(doc.status === 'validated' ? 'Clinically reviewed' : 'Unverified source')}</small></div>
      <div>${!ex ? html`<p>Zone A extracts only what is written in the source. Nothing is inferred.</p>${btn('Run extraction (AI service, Zone A)', 'doc.extract', { doc: doc.id })}`
        : html`${note(`Contract: inferredClinicalFacts = [] · no-hallucination check: ${D.noHallucination(ex) ? 'PASS' : 'FAIL'} · ${ex.model}`, D.noHallucination(ex) ? 'ok' : 'bad')}
          ${table(['Field', 'Source text', 'Value', 'OCR conf.', 'Review', 'Decision'], ex.fields.map((f, i) => [f.field, html`<code>${f.sourceText}</code>`, f.value === null ? html`<i>not extracted</i>` : html`${f.value}${f.unit ? ' ' + f.unit : f.field === 'observation.value' ? html` <span class="badge b-warn">unit missing</span>` : ''}`, Math.round(f.ocrConfidence * 100) + '%', f.reviewRequired ? html`${badge('review', 'warn')}<br><small>${f.reason}</small>` : badge('ok'),
            f.validation ? badge(f.validation === 'confirmed' ? 'confirmed' : 'rejected', f.validation === 'confirmed' ? 'ok' : 'bad') : html`${btn('Confirm', 'doc.validate', { doc: doc.id, i, decision: 'confirmed' }, 'sm')} ${btn('Reject', 'doc.validate', { doc: doc.id, i, decision: 'rejected' }, 'sm danger')}`]))}
          <small class="muted">Confirmed fields enter the passport as “Clinically reviewed”; unconfirmed fields are excluded from CDSS.</small>`}</div></div>`;
  }
  function cdssTab(ui, e) {
    if (!e) return html`<p class="empty">Open the encounter first.</p>`;
    const cards = S.st.advisories[e.id];
    return html`<p class="split-zones"><span>${note('Zone B is a separate advisory service: it reads a versioned snapshot of the record and returns cards. It cannot write to the record, sign, diagnose or discharge.')}</span></p>
      ${btn(cards ? 'Re-evaluate CDSS' : 'Evaluate CDSS', 'doc.cdss', { enc: e.id }, cards ? 'ghost' : '')}
      ${cards && !cards.length ? html`<p class="empty">No advisory triggered by the demo rules.</p>` : ''}
      ${(cards || []).map(c => html`<div class="cdss"><div class="zone">Advisory only · ${c.status} · requires clinician review</div><b>${c.advisoryId}</b> · guideline <code>${c.guidelineReference}</code> ${c.guidelineVersion} · data <code>${c.patientDataVersion}</code>
        ${kv([['Relevant findings', c.relevantFindings.join('; ') || '—'], ['Missing information', c.missingInformation.join('; ') || '—'], ['Considerations', c.clinicalConsiderations.join('; ')], ['Limitations', c.limitations.join('; ')]])}
        ${c.decision ? note(`Doctor decision: ${c.decision.type}${c.decision.rationale ? ' — ' + c.decision.rationale : ''} (${c.decision.by})`, c.decision.type === 'accepted' ? 'ok' : 'warn')
          : html`<form data-form="doc.decide" data-key="${c.advisoryId}" data-enc="${e.id}" data-adv="${c.advisoryId}"><label>Rationale (required to dismiss or override)</label><input name="rationale" type="text"><div class="row"><button class="btn sm" type="submit" data-decision="accepted">Accept</button><button class="btn sm ghost" type="submit" data-decision="dismissed">Dismiss</button><button class="btn sm ghost" type="submit" data-decision="overridden">Override</button></div></form>`}</div>`)}`;
  }
  function ordersTab(ui, pt, e) {
    if (!e) return html`<p class="empty">Open the encounter first.</p>`;
    if (e.status === 'completed') return signedPanel(e);
    const lines = ui.doc.rx && ui.doc.rx.length ? ui.doc.rx : e.orders.rx.length ? e.orders.rx.map(i => Object.assign({}, i)) : [Object.assign({}, EMPTY_LINE)];
    const meds = Object.values(S.st.catalog.meds), checks = ui.doc.checks;
    const ref = e.orders.referral || {};
    return html`<form data-form="doc.allergy" data-pid="${pt.id}" class="row"><label for="as" class="inline">Allergy status</label><select id="as" name="status" style="width:auto">${opts([['not_documented', 'Not documented'], ['none_known', 'No known allergy'], ['documented', 'Documented allergy']], pt.allergies.status)}</select>
        <select name="items" style="width:auto" aria-label="Allergy class">${opts([['', '— class —'], ...meds.map(m => [m.cls, m.cls])], pt.allergies.items[0] || '')}</select><button class="btn sm ghost" type="submit">Record</button></form>
      <form data-form="doc.orders" data-enc="${e.id}" data-lines="${lines.length}">
        <fieldset><legend>Prescription (approved demo catalogue)</legend>${lines.map((l, i) => html`<div class="rx-line">
          <div><label>Medicine</label><select name="code_${i}">${opts(meds.map(m => [m.code, `${m.name} ${m.strength}`]), l.code)}</select></div>
          <div><label>Dose</label><input name="dose_${i}" type="text" value="${l.dose}"></div><div><label>Unit</label><input name="unit_${i}" type="text" value="${l.unit}"></div>
          <div><label>Route</label><select name="route_${i}">${opts([['oral', 'oral'], ['topical', 'topical'], ['inhaled', 'inhaled']], l.route)}</select></div>
          <div><label>Frequency</label><input name="frequency_${i}" type="text" value="${l.frequency}"></div><div><label>Days</label><input name="durationDays_${i}" type="number" value="${l.durationDays}"></div>
          <div><label>Qty</label><input name="quantity_${i}" type="number" value="${l.quantity}"></div><div><label>Bangla instruction</label><input name="instructionBn_${i}" type="text" lang="bn" value="${l.instructionBn}"></div></div>`)}
          <div class="row">${btn('+ Line', 'doc.addLine', {}, 'ghost sm')}${lines.length > 1 ? btn('− Last line', 'doc.dropLine', {}, 'ghost sm') : ''}${btn('Fill demo prescription', 'doc.demoRx', {}, 'ghost sm')}</div></fieldset>
        <fieldset><legend>Laboratory order</legend>${Object.values(S.st.catalog.labs).map(t => html`<label class="inline"><input type="checkbox" name="tests" value="${t.code}" data-multi ${e.orders.labs && e.orders.labs.tests.includes(t.code) ? raw('checked') : ''}> ${t.name}</label>`)}
          <label for="ol" class="inline">Lab</label><select id="ol" name="labId" style="width:auto">${opts([['LAB-SAV', facName('LAB-SAV')], ['LAB-PART', facName('LAB-PART')]], e.orders.labs ? e.orders.labs.labId : 'LAB-SAV')}</select></fieldset>
        <fieldset><legend>Referral</legend><div class="form-grid"><div><label>To</label><select name="refTo">${opts([['', '— no referral —'], ['FAC-DH', facName('FAC-DH')], ['FAC-MCH', facName('FAC-MCH')]], ref.to || '')}</select></div>
          <div><label>Specialty</label><select name="refSpec">${opts(Object.keys(S.SPECIALTIES).map(k => [k, spec(k)]), ref.specialty || 'cardiology')}</select></div><div><label>Urgency</label><select name="refUrg">${opts([['routine', 'Routine'], ['urgent', 'Urgent']], ref.urgency)}</select></div></div>
          <label>Reason</label><input name="refReason" type="text" value="${ref.reason || ''}"></fieldset>
        <button class="btn" type="submit">Save orders &amp; run safety checks</button></form>
      ${checks ? html`<div class="doc-card"><b>Safety checks</b>${checks.length ? html`<ul>${checks.map(c => html`<li>${badge(c.severity, c.severity === 'block' ? 'bad' : c.severity === 'warn' ? 'warn' : 'info')} ${c.msg}</li>`)}</ul>` : html` ${badge('no issues', 'ok')}`}<small class="muted">Demo rules — not a validated interaction database.</small></div>` : ''}
      <form data-form="doc.sign" data-enc="${e.id}" class="doc-card"><b>Sign &amp; finalise</b> <small>(${e.orders.rx.length} medicine line(s) · ${e.orders.labs ? e.orders.labs.tests.length : 0} test(s) · ${e.orders.referral ? 'referral' : 'no referral'})</small>
        <div class="form-grid"><div><label>Pharmacy</label><select name="pharmacy">${opts([['PHA-SAV', facName('PHA-SAV')], ['PHA-PART', facName('PHA-PART')]])}</select></div><div><label>Follow-up</label><select name="followupDays">${opts([['0', 'None'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days']], '14')}</select></div>
        <div><label>Re-authenticate (demo PIN 2468)</label><input name="pin" type="password" inputmode="numeric" autocomplete="off" required></div></div>
        <label class="inline"><input type="checkbox" name="ack"> I reviewed the safety alerts and the AI advisories are my decision to use or ignore</label>
        <button class="btn" type="submit">Sign with ${S.st.practitioners[e.prId].keyId} (simulated HSM)</button></form>`;
  }
  function signedPanel(e) {
    const rx = Object.values(S.st.prescriptions).filter(r => r.encounterId === e.id).pop(), lo = Object.values(S.st.labOrders).find(l => l.encounterId === e.id), rf = Object.values(S.st.referrals).find(r => r.encounterId === e.id);
    return html`${note(`Encounter signed and finalised by ${prName(e.signedBy)} at ${when(e.completedAt)}.`, 'ok')}
      ${rx ? html`<div class="doc-card"><b>Prescription ${rx.id}</b> v${rx.version} ${badge(rx.status)} ${D.verifySignature(rx.signed) ? badge('signature valid', 'ok') : badge('signature INVALID', 'bad')}
        ${kv([['Payload hash (SHA-256)', html`<code>${rx.signed.payloadHash}</code>`], ['Signature', html`<code>${short(rx.signed.signature)}</code>`], ['Certificate', html`<code>${rx.signed.certificateRef}</code>`], ['Algorithm', rx.signed.alg], ['Signed at', when(rx.signed.signedAt)], ['Routed to', facName(rx.routing.pharmacyId)]])}${qr(rx.qrRef, 104)}</div>` : ''}
      ${lo ? html`<div class="doc-card"><b>Lab order ${lo.id}</b> ${badge(lo.status)} · ${lo.tests.join(', ')} · ${facName(lo.labId)}</div>` : ''}
      ${rf ? html`<div class="doc-card"><b>Referral ${rf.id}</b> ${badge(rf.status)} → ${facName(rf.to)} · ${spec(rf.specialty)} · ${rf.urgency}<br>Code <code>${rf.code}</code> <small>(75-bit opaque code + check character)</small></div>` : ''}`;
  }
  A['doc.acting'] = (ui, d) => { ui.actingPr = d.value; ui.doc.apptId = null; ui.doc.rx = null; ui.doc.checks = null; };
  A['doc.select'] = (ui, d) => { ui.doc.apptId = d.appt; ui.doc.tab = 'passport'; ui.doc.rx = null; ui.doc.checks = null; ui.doc.docId = null; };
  A['doc.tab'] = (ui, d) => { ui.doc.tab = d.tab; };
  A['doc.open'] = (ui, d) => { ui.doc.apptId = d.appt; run(ui, 'open_encounter', { apptId: d.appt }, { ok: 'Encounter opened' }); };
  A['doc.video'] = (ui, d) => { ui.doc.apptId = d.appt; ui.doc.tab = 'video'; run(ui, 'start_video', { apptId: d.appt }, { ok: 'Calling the patient (push notification sent)' }); };
  A['doc.quality'] = (ui, d) => { run(ui, 'video_quality', { encId: d.enc, quality: d.q }, { ok: v => (v.mode === 'callback' ? 'Call lost — audio callback queued for the operator' : 'Adapted to ' + v.mode) }); };
  A['doc.endVideo'] = (ui, d) => { run(ui, 'end_video', { encId: d.enc }, { ok: 'Call ended' }); };
  A['doc.passport'] = (ui, d) => { const r = run(ui, 'view_passport', { patientId: d.pid, purpose: 'treatment' }, { ok: 'Access permitted (role + consent) and audited' }); if (r.ok) ui.doc.opened = Object.assign({}, ui.doc.opened, { [d.pid]: true }); };
  A['doc.glass'] = (ui, d) => {
    const r = run(ui, 'break_glass', { patientId: d.pid, reason: d.reason });
    if (!r.ok) return undefined;
    const v = run(ui, 'view_passport', { patientId: d.pid, purpose: 'emergency' }, { ok: 'Break-glass access granted for 30 minutes — flagged for review' });
    if (v.ok) ui.doc.opened = Object.assign({}, ui.doc.opened, { [d.pid]: true });
    return { clearForm: 'doc.glass' };
  };
  A['doc.notes'] = (ui, d) => { const r = run(ui, 'write_notes', { encId: d.enc, baseVersion: +d.baseVersion, notes: { cc: d.cc, hx: d.hx, exam: d.exam, assessment: d.assessment, plan: d.plan } }, { ok: x => `Notes saved (v${x.version})` }); return r.ok ? { clearForm: 'doc.notes' } : undefined; };
  A['doc.docsel'] = (ui, d) => { ui.doc.docId = d.doc; };
  A['doc.extract'] = (ui, d) => { ui.doc.docId = d.doc; run(ui, 'run_extraction', { docId: d.doc }, { ok: x => `${x.fields.length} field(s) extracted · ${x.fields.filter(f => f.reviewRequired).length} need review` }); };
  A['doc.validate'] = (ui, d) => { run(ui, 'validate_extraction', { docId: d.doc, index: +d.i, decision: d.decision }); };
  A['doc.cdss'] = (ui, d) => { run(ui, 'cdss_evaluate', { encId: d.enc }, { ok: c => `${c.length} advisory card(s) — advisory only` }); };
  A['doc.decide'] = (ui, d) => { const r = run(ui, 'cdss_decision', { encId: d.enc, advisoryId: d.adv, decision: d.decision, rationale: d.rationale }, { ok: 'Decision recorded (feeds the AI governance log)' }); return r.ok ? { clearForm: 'doc.decide' } : undefined; };
  A['doc.allergy'] = (ui, d) => { run(ui, 'record_allergy', { patientId: d.pid, status: d.status, items: d.status === 'documented' && d.items ? [d.items] : [] }, { ok: 'Allergy status recorded' }); };
  A['doc.addLine'] = (ui, d) => { ui.doc.rx = rxLinesFrom(d).concat([Object.assign({}, EMPTY_LINE)]); return { clearForm: 'doc.orders' }; };
  A['doc.dropLine'] = (ui, d) => { ui.doc.rx = rxLinesFrom(d).slice(0, -1); return { clearForm: 'doc.orders' }; };
  A['doc.demoRx'] = ui => { ui.doc.rx = DEMO_RX.map(l => Object.assign({}, l)); return { clearForm: 'doc.orders' }; };
  A['doc.orders'] = (ui, d) => {
    // an untouched blank line is not an order (referral- or lab-only encounters); a partly filled line is kept and validated
    const items = rxLinesFrom(d).filter(it => [it.dose, it.frequency, it.durationDays, it.quantity].some(v => String(v ?? '').trim()));
    ui.doc.rx = items;
    const r1 = run(ui, 'draft_rx', { encId: d.enc, items });
    if (!r1.ok) return undefined;
    ui.doc.checks = r1.result;
    const r2 = run(ui, 'order_lab', { encId: d.enc, tests: [].concat(d.tests || []), labId: d.labId });
    if (!r2.ok) return undefined;
    const r3 = d.refTo ? run(ui, 'create_referral', { encId: d.enc, to: d.refTo, specialty: d.refSpec, urgency: d.refUrg, reason: d.refReason }) : run(ui, 'create_referral', { encId: d.enc, clear: true });
    if (r3.ok) ui.toast = { kind: r1.result.some(c => c.severity === 'block') ? 'bad' : r1.result.length ? 'warn' : 'ok', msg: `Orders saved · ${r1.result.length} safety message(s)` };
    return { clearForm: 'doc.orders' };
  };
  A['doc.sign'] = (ui, d) => {
    const r = run(ui, 'sign_rx', { encId: d.enc, pin: d.pin, ackAlerts: d.ack === 'on', followupDays: +d.followupDays, pharmacyId: d.pharmacy }, { ok: o => `Signed: ${[o.rxId, o.labOrderId, o.referralId].filter(Boolean).join(' · ') || 'encounter finalised'} — events published` });
    if (r.ok) { ui.doc.rx = null; ui.doc.checks = null; }
    return { clearForm: 'doc.sign' };
  };
  A['doc.amend'] = (ui, d) => {
    if (d.cancel) { run(ui, 'cancel_rx', { rxId: d.rx, pin: d.pin, reason: d.reason }, { ok: 'Prescription cancelled; reservations released' }); return { clearForm: 'doc.amend' }; }
    const old = S.st.prescriptions[d.rx];
    const items = old.items.map((it, i) => Object.assign({}, it, { quantity: +d['qty_' + i] || it.quantity }));
    run(ui, 'amend_rx', { rxId: d.rx, pin: d.pin, reason: d.reason, items }, { ok: rx => `Amendment signed: ${rx.id} v${rx.version} supersedes ${rx.supersedes}` });
    return { clearForm: 'doc.amend' };
  };
  A['doc.ackCritical'] = (ui, d) => { run(ui, 'ack_critical', { labOrderId: d.lo }, { ok: 'Critical result acknowledged' }); };

  /* ================= Hospital & referral desk ================= */
  function hospital(ui) {
    const fac = ui.hospitalFac, refs = Object.values(S.st.referrals).filter(r => r.to === fac);
    const appts = Object.values(S.st.appointments).filter(a => a.facilityId === fac && ['confirmed', 'checked_in'].includes(a.status)).sort((a, b) => a.start - b.start).slice(0, 8);
    const accepted = refs.filter(r => r.status === 'accepted');
    const due = S.st.tasks.filter(t => t.status === 'scheduled').slice(0, 6);
    const c = ui.hosp, tom = new Date(S.now() + S.DAY); tom.setHours(10, 0, 0, 0);
    const local = new Date(tom.getTime() - tom.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    return html`${roleHead('Hospital & referral desk', 'hospital_admin', 'Receiving facility: reception check-in, referral inbox (accept or redirect), check-in by opaque referral code, care and counter-referral closure.',
      html`<span data-scope="hosp.fac"><label for="hf" class="inline">Facility</label><select id="hf" name="fac" data-change="hosp.fac" style="width:auto">${opts(['FAC-DH', 'FAC-MCH', 'FAC-SAV'].map(f => [f, facName(f)]), fac)}</select></span>`)}
      <div class="grid-2"><div>
        ${card(`Referral inbox · ${facName(fac)}`, table(['Patient', 'From', 'Need', 'Status', 'Action'], refs.filter(r => ['sent', 'accepted', 'redirected'].includes(r.status)).map(r => [html`${nm(P(r.patientId))}<br><code>${r.id}</code>`, facName(r.from), html`${spec(r.specialty)} · ${badge(r.urgency, r.urgency === 'urgent' ? 'warn' : 'info')}<br><small>${r.reason}</small>`, html`${badge(r.status)}${r.token ? html`<br><code>${r.token}</code> ${when(r.slot)}` : ''}`,
          r.status === 'sent' ? html`<form data-form="hosp.accept" data-key="${r.id}" data-ref="${r.id}"><input name="when" type="datetime-local" value="${local}" aria-label="Appointment time"><button class="btn sm" type="submit">Accept</button></form>
            <form data-form="hosp.redirect" data-key="${r.id}" data-ref="${r.id}"><select name="to" aria-label="Redirect to">${opts(['FAC-DH', 'FAC-MCH', 'FAC-SAV'].filter(f => f !== fac && f !== r.from).map(f => [f, facName(f)]))}</select><input name="reason" type="text" placeholder="Redirect reason" aria-label="Redirect reason"><button class="btn sm ghost" type="submit">Redirect</button></form>` : '']), 'No referrals waiting.'))}
        ${card('Check-in by referral code', html`<form data-form="hosp.codeCheckin"><div class="form-grid"><div><label for="rc">Referral code</label><input id="rc" name="code" type="text" value="${c.code || ''}" placeholder="RF-XXXX-XXXX-XXXX-XXXX" autocomplete="off"></div>
            <div><label for="l4">Health ID — last 4 digits</label><input id="l4" name="last4" type="text" inputmode="numeric" maxlength="4" value="${c.last4 || ''}"></div></div><button class="btn" type="submit">Verify &amp; check in</button></form>
          ${accepted.length ? html`<p class="muted">Demo helpers (the patient would show the code on their phone):</p><div class="row">${accepted.map(r => html`${btn('Use code of ' + r.patientId, 'hosp.fill', { ref: r.id }, 'ghost sm')}${btn('Try a forged code', 'hosp.forge', { ref: r.id }, 'danger sm')}`)}</div>` : ''}
          <small class="muted">Checks: format + check character (forged/mistyped), exists, not expired, not already used, addressed to this facility, identity match.</small>`)}
      </div><div>
        ${card('In care', table(['Patient', 'Referral', 'Status', 'Action'], refs.filter(r => ['checked_in', 'in_care'].includes(r.status)).map(r => [nm(P(r.patientId)), html`<code>${r.id}</code><br><small>${r.reason}</small>`, badge(r.status),
          r.status === 'checked_in' ? btn('Start care', 'hosp.care', { ref: r.id }, 'sm') : html`<form data-form="hosp.outcome" data-key="${r.id}" data-ref="${r.id}"><select name="outcome" aria-label="Outcome">${opts([['completed', 'Completed — return to UHC'], ['follow_up_required', 'Follow-up required']])}</select><textarea name="counterNote" placeholder="Counter-referral: findings and return plan for the referring doctor" aria-label="Counter-referral note"></textarea><button class="btn sm" type="submit">Close referral</button></form>`]), 'Nobody in care.'))}
        ${card('Closed referrals', table(['Patient', 'Outcome', 'Counter-referral'], refs.filter(r => r.status === 'closed').map(r => [nm(P(r.patientId)), badge(r.outcome), r.counterNote]), 'None yet.'))}
        ${card(`Reception · appointments at ${facName(fac)}`, table(['When', 'Patient', 'Token', 'Status', ''], appts.map(a => [when(a.start), nm(P(a.patientId)), html`<code>${a.token}</code>`, badge(a.status), html`${a.status === 'confirmed' ? btn('Check in', 'hosp.checkin', { appt: a.id }, 'sm') : ''} ${btn('Delay +20 min', 'hosp.delay', { appt: a.id }, 'ghost sm')}`]), 'No upcoming appointments here.'))}
        ${card('Follow-ups (demo time-skip)', table(['Patient', 'Due', 'Note', ''], due.map(t => [nm(P(t.patientId)), when(t.dueAt), t.note, btn('Make due now', 'hosp.trigger', { task: t.id }, 'ghost sm')]), 'No scheduled follow-ups.'))}
      </div></div>`;
  }
  A['hosp.fac'] = (ui, d) => { ui.hospitalFac = d.value; ui.hosp = {}; };
  A['hosp.checkin'] = (ui, d) => { run(ui, 'checkin', { apptId: d.appt }, { ok: 'Checked in' }); };
  A['hosp.delay'] = (ui, d) => { run(ui, 'announce_delay', { apptId: d.appt, minutes: 20 }, { ok: 'Delay SMS sent (no clinical detail)' }); };
  A['hosp.accept'] = (ui, d) => { run(ui, 'referral_accept', { refId: d.ref, when: Date.parse(d.when) || undefined }, { ok: r => `Accepted — token ${r.token}; patient notified` }); };
  A['hosp.redirect'] = (ui, d) => { run(ui, 'referral_redirect', { refId: d.ref, to: d.to, reason: d.reason }, { ok: r => 'Redirected to ' + facName(r.to) }); };
  A['hosp.fill'] = (ui, d) => { const r = S.st.referrals[d.ref]; ui.hosp = { code: r.code, last4: (P(r.patientId).healthId || '').slice(-4) }; return { clearForm: 'hosp.codeCheckin' }; };
  A['hosp.forge'] = (ui, d) => { const r = S.st.referrals[d.ref], last = r.code.slice(-1); ui.hosp = { code: r.code.slice(0, -1) + (last === 'A' ? 'B' : 'A'), last4: (P(r.patientId).healthId || '').slice(-4) }; return { clearForm: 'hosp.codeCheckin' }; };
  A['hosp.codeCheckin'] = (ui, d) => { const r = run(ui, 'referral_checkin', { code: d.code, facilityId: ui.hospitalFac, last4: d.last4 }, { ok: x => `Code verified — ${x.patientId} checked in` }); if (r.ok) { ui.hosp = {}; return { clearForm: 'hosp.codeCheckin' }; } return undefined; };
  A['hosp.care'] = (ui, d) => { run(ui, 'referral_start_care', { refId: d.ref }, { ok: 'Care started' }); };
  A['hosp.outcome'] = (ui, d) => { run(ui, 'referral_outcome', { refId: d.ref, outcome: d.outcome, counterNote: d.counterNote }, { ok: 'Referral closed — counter-referral returned to the referring doctor and the passport' }); };
  A['hosp.trigger'] = (ui, d) => { run(ui, 'trigger_followup', { taskId: d.task }, { ok: 'Follow-up is due — patient notified (push, SMS, IVR)' }); };

  V.routes.operator = { render: operator };
  V.routes.triage = { render: triage };
  V.routes.doctor = { render: doctor };
  V.routes.hospital = { render: hospital };
  if (typeof module === 'object' && module.exports) module.exports = V;
})(typeof self !== 'undefined' ? self : this);
