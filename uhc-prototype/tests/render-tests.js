// Run: node --test tests/render-tests.js — renders every view in several states and checks the UI "never" rules.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../js/views-common.js');
const path = require('node:path');
for (const m of ['patient', 'care', 'ecosystem', 'govern']) require(path.join(__dirname, '..', 'js', 'views-' + m + '.js'));
const { S, D } = V;

const PATIENT_TABS = ['home', 'passport', 'appts', 'help', 'settings'];
const PATIENT_SCREENS = [null, 'register', 'symptoms', 'result', 'book', 'token', 'video', 'rx', 'labs', 'devices', 'upload', 'emergency'];
const SUBVIEWS = { lab: [{ labRole: 'lab_technician' }, { labRole: 'lab_reviewer', lab: 'LAB-PART' }], pharmacy: [{ pharmacy: 'PHA-SAV' }, { pharmacy: 'PHA-PART' }], hospital: [{ hospitalFac: 'FAC-DH' }, { hospitalFac: 'FAC-SAV' }, { hospitalFac: 'FAC-MCH' }], doctor: [{ actingPr: 'PR-1001' }, { actingPr: 'PR-1002' }], inventory: [{ inv: { fac: 'WH-CMSD' } }] };

function check(out, label) {
  const i = out.indexOf('View error');
  assert.equal(i, -1, `${label} crashed:\n${out.slice(i, i + 900)}`);
  const bad = out.match(/.{0,80}(undefined|NaN|\[object Object\]).{0,20}/); // a missing field concatenated into text
  assert.equal(bad, null, `${label} renders a missing value: …${bad && bad[0]}`);
  return out;
}
function renderView(view, patch) {
  const ui = Object.assign(V.newUi(), { view }, patch || {});
  return check(String(V.shell(ui)), `${view} ${JSON.stringify(patch || {})}`);
}
const DOC_TABS = ['passport', 'video', 'notes', 'docs', 'cdss', 'orders'];
function renderEverything(label) {
  const outs = {};
  for (const view of Object.keys(V.routes)) {
    outs[view] = renderView(view);
    for (const patch of SUBVIEWS[view] || []) renderView(view, patch);
  }
  for (const tab of PATIENT_TABS) for (const screen of PATIENT_SCREENS) {
    const ui = V.newUi(); ui.view = 'patient'; ui.p.tab = tab; ui.p.screen = screen;
    ui.p.triageId = Object.keys(S.st.triage).pop() || null;
    ui.p.lastAppt = Object.keys(S.st.appointments).pop() || null;
    ui.p.videoAppt = ui.p.lastAppt;
    check(String(V.shell(ui)), `${label}: patient ${tab}/${screen}`);
  }
  // every doctor tab for every appointment, with no passport access decision yet
  for (const a of Object.values(S.st.appointments)) for (const tab of DOC_TABS) {
    const out = renderView('doctor', { actingPr: a.prId, doc: { apptId: a.id, opened: {}, tab, rx: null } });
    assert.doesNotMatch(out, /data-passport-open/, `${label}: passport rendered without an access decision (${a.id})`);
  }
  for (const screen of ['idle', 'menu', 'spec', 'day', 'slot', 'confirm', 'done', 'tokens', 'cancel', 'emergency']) for (const channel of ['ussd', 'ivr', 'sms']) {
    const ui = V.newUi(); ui.view = 'phone'; ui.fp.screen = screen; ui.fp.channel = channel; ui.fp.ctx = { spec: 'medicine', day: S.dayStr(S.now()), msg: 'x' };
    renderView('phone', { fp: ui.fp });
  }
  return outs;
}
function checkNever(outs, label) {
  // Feature-phone sessions never show medicines, prescriptions or a full NID (§11)
  assert.doesNotMatch(outs.phone, /Demo (Analgesic|ORS|Antihypertensive|Antibiotic|Antidiabetic)|MED-D\d|NID-\d{4}/, label + ': phone leaks clinical detail');
  // Government dashboard: aggregate only — no patient identifiers, names or phone numbers
  if (outs.government) {
    const ids = Object.values(S.st.patients).flatMap(p => [p.id, p.phone, p.healthId, p.name.bn, p.name.en].filter(Boolean));
    for (const id of ids) assert.ok(!outs.government.includes(id), `${label}: government view shows patient-level data (${id})`);
  }
}

test('every view renders at the fresh seed', () => { S.clock = () => Date.now(); S.reset(); checkNever(renderEverything('seed'), 'seed'); });

test('every view renders after the full journey', () => {
  S.reset(); assert.ok(S.runJourneyTo(15).ok); checkNever(renderEverything('journey'), 'journey');
  // positive control: after an allowed access decision the passport does render (so the negative check above is meaningful)
  const a = Object.values(S.st.appointments).find(x => x.patientId === 'DEMO-001');
  const out = renderView('doctor', { actingPr: a.prId, doc: { apptId: a.id, opened: { 'DEMO-001': true }, tab: 'passport', rx: null } });
  assert.match(out, /data-passport-open="DEMO-001"/);
  // ...but not once consent for care is withdrawn
  assert.ok(S.act('revoke_consent', { patientId: 'DEMO-001', scope: 'care' }, { role: 'patient' }).ok);
  assert.doesNotMatch(renderView('doctor', { actingPr: a.prId, doc: { apptId: a.id, opened: { 'DEMO-001': true }, tab: 'passport', rx: null } }), /data-passport-open/);
});

test('every view renders offline with queued work, and queued items are visible to the patient', () => {
  S.reset(); S.runJourneyTo(2);
  S.setNet('offline');
  assert.ok(S.act('device_observation', { patientId: 'DEMO-001', kind: 'temp', value: 38.4 }, { role: 'patient' }).queued);
  assert.ok(S.act('submit_symptoms', { patientId: 'DEMO-001', text: 'জ্বর ২ দিন' }, { role: 'patient' }).queued);
  const outs = renderEverything('offline');
  checkNever(outs, 'offline');
  const ui = V.newUi(); ui.view = 'patient'; ui.p.tab = 'passport';
  assert.match(String(V.shell(ui)), /সিঙ্ক বাকি|pending sync/i, 'offline records are shown as Pending Sync');
  S.setNet('online');
});

test('every view renders five days later, in English with privacy mode on', () => {
  S.reset(); S.runJourneyTo(15);
  const later = Date.now() + 5 * S.DAY; S.clock = () => later; S.init();
  S.st.prefs.lang = 'en'; S.st.prefs.privacy = true;
  const outs = renderEverything('later');
  checkNever(outs, 'later');
  for (const view of ['operator', 'triage', 'doctor', 'hospital']) for (const p of Object.values(S.st.patients)) assert.ok(!outs[view].includes(p.name.en), `privacy mode masks ${p.id} in ${view}`);
  S.clock = () => Date.now();
});

test('USSD booking works while the app device is offline (telecom channel)', () => {
  S.reset(); S.setNet('offline');
  const ui = V.newUi(); ui.view = 'phone'; ui.fp.persona = 'DEMO-003';
  const { fpInput } = V.patientInternals;
  V.act['fp.dial'](ui, {});
  fpInput(ui, '1'); fpInput(ui, '1');
  // find a day with free in-person medicine slots
  let ok = false;
  for (const d of ['1', '2', '3']) {
    ui.fp.screen = 'day'; fpInput(ui, d);
    if (ui.fp.screen === 'slot' && !String(V.shell(ui)).includes('খালি সময় নেই')) { fpInput(ui, '1'); fpInput(ui, '1'); ok = true; break; }
  }
  assert.ok(ok, 'found a slot');
  assert.equal(ui.fp.screen, 'done');
  const appt = Object.values(S.st.appointments).find(a => a.patientId === 'DEMO-003' && a.channel === 'ussd');
  assert.ok(appt, 'USSD booking was applied, not queued');
  assert.ok(S.st.sms.some(m => m.to === 'DEMO-01700000003' && m.text.includes(appt.token)));
  S.setNet('online');
});

test('pharmacy, lab, inventory, sync and integration consoles render at every workflow state', () => {
  S.clock = () => Date.now(); S.reset(); assert.ok(S.runJourneyTo(9).ok);
  const po = Object.values(S.st.pharmacyOrders)[0], lo = Object.values(S.st.labOrders)[0];
  const ph = () => renderView('pharmacy', { pharmacy: po.pharmacyId, ph: { sel: po.id } });
  const lb = () => { for (const labRole of ['lab_technician', 'lab_reviewer']) renderView('lab', { lab: lo.labId, labRole, lb: { sel: lo.id } }); };
  ph(); lb();
  for (const step of ['pharmacy_ack', 'pharmacy_reserve', 'pharmacy_verify']) { assert.ok(S.act(step, { orderId: po.id }, { role: 'pharmacist' }).ok, step); ph(); }
  assert.ok(S.act('dispense', { orderId: po.id, idemKey: 'T-1', qtys: { [po.items[0].code]: 1 } }, { role: 'pharmacist' }).ok);
  assert.match(ph(), /partially dispensed/);
  for (const step of ['lab_ack', 'lab_collect', 'lab_process']) { assert.ok(S.act(step, { labOrderId: lo.id }, { role: 'lab_technician' }).ok, step); lb(); }
  const crit = Object.fromEntries(lo.tests.map(c => { const t = S.st.catalog.labs[c]; return [c, t.narrative ? 'normal' : t.critHigh !== undefined ? t.critHigh + 2 : Math.max(0, t.critLow - 1)]; }));
  assert.ok(S.act('lab_enter_result', { labOrderId: lo.id, values: crit }, { role: 'lab_technician' }).ok); lb();
  for (const step of ['lab_validate', 'lab_release']) { assert.ok(S.act(step, { labOrderId: lo.id }, { role: 'lab_reviewer' }).ok, step); lb(); }
  // closed loop: the critical value reaches the ordering doctor until acknowledged
  assert.match(renderView('doctor', { actingPr: lo.prId }), /Critical result/);
  assert.ok(S.act('ack_critical', { labOrderId: lo.id }, { role: 'doctor', actorId: lo.prId }).ok);
  assert.doesNotMatch(renderView('doctor', { actingPr: lo.prId }), /Critical result/);
  // requisition loop
  const req = S.act('inv_requisition', { facilityId: 'PHA-SAV', code: 'MED-D004' }, { role: 'inventory_officer' });
  assert.ok(req.ok); renderView('inventory');
  assert.ok(S.act('inv_dispatch', { reqId: req.result.id }, { role: 'inventory_officer' }).ok); renderView('inventory');
  assert.ok(S.act('inv_receive', { reqId: req.result.id }, { role: 'inventory_officer' }).ok); renderView('inventory');
  // sync conflict: an offline booking whose slot is taken on the server meanwhile
  S.setNet('offline');
  const slot = Object.values(S.st.slots).find(s => s.status === 'free' && s.start > S.now());
  assert.ok(S.act('book', { patientId: 'DEMO-003', slotId: slot.id, idemKey: 'T-OFF', channel: 'app' }, { role: 'patient' }).queued);
  renderView('sync');
  assert.ok(S.simulateServerChange().length);
  S.setNet('online');
  assert.match(renderView('sync'), /booking collision/);
  // adapter outage → retries → dead-letter queue
  S.act('adapter_toggle', { id: 'dghs', up: false }, { role: 'system_admin' });
  S.act('import_openmrs', {}, { role: 'system_admin' });
  for (let i = 0; i < 5; i++) S.processDeliveries(true);
  assert.match(renderView('integration'), /dead letter/);
  assert.ok(S.act('replay_dlq', {}, { role: 'system_admin' }).ok);
  renderView('integration');
});

test('governance views: spec planning figures, AI isolation audited, tamper demo leaves the live chain intact', () => {
  S.reset();
  const prog = renderView('program');
  for (const s of ['600', '৳180,000', '৳93.15 lakh', 'not passed', 'Not authorized']) assert.ok(prog.includes(s), 'programme shows ' + s); // §64, §66, §73, §79 defaults
  const gov = renderView('government');
  assert.match(gov, /Illustrative analytics only/);
  assert.equal((gov.match(/class="hit"/g) || []).length, 30, 'one hover/focus target per month: 24 observed + 6 forecast');
  const ui = V.newUi();
  V.act['ai.try'](ui, { action: 'sign_rx' });
  const last = S.st.audit[S.st.audit.length - 1];
  assert.deepEqual([last.role, last.action, last.outcome], ['ai_service', 'sign_rx', 'denied']);
  V.act['sec.tamper'](ui);
  assert.equal(ui.sec.tamper.ok, false, 'tampered copy must fail verification');
  assert.ok(D.verifyChain(S.st.audit).ok, 'live audit chain untouched');
  ui.view = 'program'; // run() acts as the role of the current view (program_manager)
  V.act['prog.review'](ui, { rid: 'R07', value: true });
  assert.equal(S.st.reviews.R07, true);
  V.act['prog.set'](ui, { name: 'demand', value: '6000' });
  assert.match(String(V.shell(ui)), /1,200/);
});

test('doctor orders: an untouched blank medicine line is not saved as an order (referral-only encounter)', () => {
  S.reset();
  assert.ok(S.runJourneyTo(6).ok);
  const e = Object.values(S.st.encounters).find(x => x.status === 'in_progress');
  assert.ok(e, 'journey step 6 leaves an open encounter');
  const ui = Object.assign(V.newUi(), { view: 'doctor', actingPr: e.prId });
  V.act['doc.orders'](ui, { enc: e.id, lines: '1', code_0: 'MED-D001', dose_0: '', unit_0: '', route_0: 'oral', frequency_0: '', durationDays_0: '', quantity_0: '', instructionBn_0: '', labId: 'LAB-SAV', refTo: 'FAC-DH', refSpec: 'cardiology', refUrg: 'urgent', refReason: 'Specialist review' });
  assert.equal(S.st.encounters[e.id].orders.rx.length, 0);
  assert.deepEqual(ui.doc.checks, [], 'no medicine ordered → no "No medication lines" block shown');
  assert.equal(S.st.encounters[e.id].orders.referral.to, 'FAC-DH');
  V.act['doc.orders'](ui, { enc: e.id, lines: '1', code_0: 'MED-D001', dose_0: '1', unit_0: 'tablet', route_0: 'oral', frequency_0: '', durationDays_0: '', quantity_0: '', instructionBn_0: '', labId: 'LAB-SAV' });
  assert.equal(S.st.encounters[e.id].orders.rx.length, 1, 'a partly filled line is kept so the safety checks can block it');
});
