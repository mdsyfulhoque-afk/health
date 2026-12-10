// Run: node --test tests/run-tests.js   (Node 18+; no dependencies)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../js/domain.js');
const S = require('../js/store.js');

const ok = r => { assert.ok(r.ok, JSON.stringify(r)); return r.result; };
const fresh = () => { S.clock = () => Date.now(); S.reset(); };

/* ---------------- domain rules ---------------- */
test('sha256 matches node:crypto (ASCII, Bangla, block edges)', () => {
  for (const s of ['', 'abc', 'আমার জ্বর', 'x'.repeat(55), 'y'.repeat(64), 'z'.repeat(1000)])
    assert.equal(D.sha256(s), crypto.createHash('sha256').update(s, 'utf8').digest('hex'));
});

test('opaque referral codes validate; a typo is caught by the check character', () => {
  const c = D.opaqueCode('RF');
  assert.match(c, /^RF-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  assert.ok(D.codeWellFormed(c));
  const last = c.slice(-1), swap = last === '0' ? '1' : '0';
  assert.equal(D.codeWellFormed(c.slice(0, -1) + swap), false);
  // typed from SMS or paper: any case, spaces or no dashes still match the same referral
  for (const typed of [c.toLowerCase(), c.replace(/-/g, ' '), c.replace(/-/g, '')]) assert.ok(D.codeWellFormed(typed), typed);
  const refs = { R1: { code: c, codeExpiresAt: Date.now() + 1e6, status: 'accepted' } };
  assert.ok(D.checkReferralCode(c.toLowerCase().replace(/-/g, ' '), refs, Date.now()).ok);
});

test('Bangla NLP: negation, duration, red flags, Roman Bangla', () => {
  const a = D.extractSymptoms('আমার তিন দিন ধরে জ্বর আর কাশি। শ্বাসকষ্ট নেই।');
  assert.deepEqual(a.symptoms.map(s => s.code + (s.negated ? '-' : '+')).sort(), ['breathless-', 'cough+', 'fever+']);
  assert.equal(a.durationDays, 3);
  assert.equal(D.triage({ symptoms: a.symptoms, durationDays: 3, age: 58, confidence: a.confidence }).pathway, 'telemedicine');
  const b = D.extractSymptoms('বুকে খুব ব্যথা আর ঘাম হচ্ছে');
  const tb = D.triage({ symptoms: b.symptoms, severity: b.severity, confidence: b.confidence });
  assert.equal(tb.level, 'emergency');
  assert.equal(tb.bookingRequired, false, 'red flag must never force booking');
  const c = D.extractSymptoms('জ্বর নেই কাশি আছে');
  assert.deepEqual(c.symptoms.map(s => s.code + (s.negated ? '-' : '+')).sort(), ['cough+', 'fever-'], 'negation must not leak into the next clause');
  assert.deepEqual(D.extractSymptoms('jor nai kashi ache').symptoms.map(s => s.code + (s.negated ? '-' : '+')).sort(), ['cough+', 'fever-']);
  const u = D.extractSymptoms('জ্বর কাশি নেই'); // genuinely unclear negation scope → a human decides
  assert.equal(u.ambiguous, true);
  assert.equal(D.triage({ symptoms: u.symptoms, confidence: u.confidence }).pathway, 'nurse-review');
  assert.equal(D.extractSymptoms('sordi 2 din').durationDays, 2);
  assert.equal(D.extractSymptoms('khub durbol').severity, 'severe');
  assert.equal(D.extractSymptoms('I scold him').symptoms.length, 0, 'Latin terms need word boundaries');
});

test('state machines reject illegal transitions', () => {
  const o = { status: 'created' };
  assert.throws(() => D.move('pharmacy', o, 'dispensed', 'now'), /Illegal/);
  D.move('pharmacy', o, 'sent', 'now');
  assert.equal(o.history.length, 1);
});

test('prescription checks: block missing fields and allergy, warn interaction', () => {
  const cat = { A: { name: 'A', cls: 'CLS-ANALG-A' }, B: { name: 'B', cls: 'CLS-ANTIHTN-B' } };
  const full = { dose: '1', unit: 'tablet', route: 'oral', frequency: 'x', durationDays: 3, quantity: 5 };
  const pt = { allergies: { status: 'documented', items: ['CLS-ANALG-A'] } };
  const out = D.rxChecks([Object.assign({ code: 'A' }, full), { code: 'B', quantity: 2 }], pt, cat);
  assert.ok(out.some(x => x.type === 'allergy' && x.severity === 'block'));
  assert.ok(out.some(x => x.type === 'missing' && x.severity === 'block'));
  assert.ok(out.some(x => x.type === 'interaction' && x.severity === 'warn'));
});

test('simulated signature detects any change to the signed payload', () => {
  const s = D.signPayload({ rx: 1, items: [{ q: 20 }] }, { keyId: 'KEY-PR-1001' }, 'now');
  assert.ok(D.verifySignature(s));
  const t = JSON.parse(JSON.stringify(s)); t.payload.items[0].q = 200;
  assert.equal(D.verifySignature(t), false);
});

test('inventory ledger: available, ROP, FEFO, fulfilment balance', () => {
  const it = { batches: [{ batch: 'late', expiry: '2027-12-01', onHand: 50, quarantined: 0 }, { batch: 'early', expiry: '2027-02-01', onHand: 10, quarantined: 2 }, { batch: 'expired', expiry: '2026-01-01', onHand: 99, quarantined: 0 }], reserved: 5, incoming: 0, dailyDemand: 4, leadTimeDays: 5, safetyStock: 10 };
  assert.equal(D.available(it), 50 + 10 + 99 - 5 - 2);
  assert.equal(D.itemRop(it), 30);
  assert.deepEqual(D.fefo(it, 12, '2026-12-09').map(a => [a.batch, a.qty]), [['early', 8], ['late', 4]]);
  assert.throws(() => D.fefo(it, 59, '2026-12-09'), /Insufficient/);
  const rx = { items: [{ code: 'M', quantity: 10 }], fulfillment: { M: 8 } };
  assert.throws(() => D.fulfillmentCheck(rx, 'M', 3), /balance/);
  D.fulfillmentCheck(rx, 'M', 2);
});

test('OCR never invents: missing unit and ambiguous date stay null and flagged', () => {
  const ex = D.ocrExtract(Object.assign({ id: 'DOC-T' }, D.SAMPLE_DOCS.lab));
  const v = ex.fields.find(f => f.field === 'observation.value');
  assert.equal(v.value, 120); assert.equal(v.unit, null); assert.ok(v.reviewRequired);
  assert.equal(ex.fields.find(f => f.field === 'observation.effectiveDate').value, null);
  assert.ok(D.noHallucination(ex));
  const rx = D.ocrExtract(Object.assign({ id: 'DOC-R' }, D.SAMPLE_DOCS.rx));
  assert.equal(rx.fields.find(f => f.field === 'medication.dose').value, null, 'illegible dose is not guessed');
  assert.deepEqual(ex.inferredClinicalFacts, []);
});

test('CDSS cards are advisory only and carry no decision', () => {
  const cards = D.cdssEvaluate({ recordVersion: 'v1', observations: [{ code: 'bp', value: { sys: 150, dia: 95 }, source: 'device', quality: 'ok' }], allergyStatus: 'not_documented', symptoms: ['fever'], durationDays: 3, labs: [] });
  assert.equal(cards.length, 3);
  for (const c of cards) { assert.equal(c.status, 'advisory_only'); assert.equal(c.requiresClinicianReview, true); assert.equal(c.decision, null); }
});

test('RBAC/ABAC: AI and operator can never sign, publish, discharge or authorise', () => {
  for (const role of ['ai_service', 'operator', 'patient', 'pharmacist'])
    for (const a of ['sign_rx', 'amend_rx', 'publish_diagnosis', 'discharge', 'authorize_referral']) assert.equal(D.can(role, a).allow, false, role + ' ' + a);
  assert.equal(D.can('doctor', 'view_passport', { needsConsent: true, consentActive: false }).allow, false);
  assert.equal(D.can('doctor', 'view_passport', { needsConsent: true, consentActive: false, breakGlass: true }).allow, true);
  assert.equal(D.can('ai_service', 'run_extraction').allow, true);
});

test('audit hash chain detects tampering', () => {
  let prev = 'GENESIS'; const log = [];
  for (let i = 0; i < 4; i++) { const e = D.chainEntry(prev, { i, action: 'x' }); log.push(e); prev = e.hash; }
  assert.ok(D.verifyChain(log).ok);
  log[1].action = 'y';
  assert.equal(D.verifyChain(log).brokenAt, 1);
});

test('SMS/USSD templates carry no clinical detail', () => {
  for (const k of Object.keys(D.SMS)) for (const lang of ['bn', 'en']) {
    const t = D.smsText(k, { code: '123456', when: 'tomorrow', facility: 'Demo UHC', token: 'SAV-OPD-001', minutes: 20 }, lang);
    assert.ok(D.smsSafe(t), k + ' ' + lang);
    assert.doesNotMatch(t, /16263|১৬২৬৩/, 'no real hotline numbers in demo templates');
  }
  assert.equal(D.smsSafe('Take Demo Analgesic A 500 mg'), false);
});

test('pilot calculators', () => {
  assert.deepEqual(D.pilotBudget({ months: 6, team: 10, setup: 15, ops: 1, contingencyPct: 15 }), { subtotal: 81, contingency: 12.15, total: 93.15 });
  assert.deepEqual(D.pilotOutcome({ demand: 3000, suitablePct: 25, completionPct: 80, saving: 300 }), { avoided: 600, other: 2400, savings: 180000 });
});

/* ---------------- store: the 15-step journey (§68) ---------------- */
test('scripted journey 1→15 reaches every done-state with consistent side effects', () => {
  fresh();
  const r = S.runJourneyTo(15);
  assert.ok(r.ok, JSON.stringify(r));
  const s = S.st;
  for (const j of S.JOURNEY) assert.ok(j.done(s), 'step ' + j.n);
  const pt = s.patients['DEMO-001'];
  assert.equal(pt.idStatus, 'verified');
  assert.equal(pt.nidMasked, '••••••7001');
  assert.ok(!JSON.stringify(pt).includes('DEMO-NID-7001'), 'raw NID is never stored on the patient');
  // stock: 20 reserved then deducted FEFO from the earliest batch; reservation released
  const d1 = s.inventory['PHA-SAV']['MED-D001'];
  assert.equal(D.onHand(d1), 80); assert.equal(d1.reserved, 0);
  assert.equal(d1.batches.find(b => b.batch === 'B-2401').onHand, 20);
  assert.ok(s.events.some(e => e.type === 'StockBelowThreshold' && e.payload.code === 'MED-D002'));
  const ref = Object.values(s.referrals).find(x => x.patientId === 'DEMO-001');
  assert.equal(ref.status, 'closed');
  assert.ok(s.staffInbox.some(m => m.ref === ref.id && m.prId === s.encounters[ref.encounterId].prId), 'counter-referral reaches the referring clinician (closed loop)');
  const classes = new Set(s.passport['DEMO-001'].map(x => x.classification));
  for (const c of ['Identity', 'Patient-reported', 'Source-tagged observation', 'Unverified source', 'Clinically reviewed', 'Clinician-authored', 'Verified clinical order', 'Verified fulfillment', 'Lab-validated'])
    assert.ok(classes.has(c), 'passport classification ' + c);
  assert.equal(s.outbox.filter(e => e.syncStatus === 'pending').length, 0);
  assert.ok(s.deliveries.every(d => d.status === 'acked'), 'all simulated deliveries acknowledged');
  assert.ok(s.deliveries.every(d => d.ackId.startsWith('SIM-ACK-')), 'acks are labelled simulated');
  for (const t of ['PatientRegistered', 'TriageCompleted', 'AppointmentConfirmed', 'DocumentUploaded', 'PrescriptionSigned', 'StockReserved', 'MedicationDispensed', 'LabOrderCreated', 'LabResultVerified', 'ReferralCreated', 'ReferralAccepted', 'ReferralCompleted', 'EncounterCompleted', 'DeviceObservationRecorded', 'DhisReportPrepared', 'FollowUpDue'])
    assert.ok(s.events.some(e => e.type === t), 'event ' + t);
  for (const e of s.events) { assert.equal(e.payloadHash, D.hashOf(e.payload)); assert.equal(e.signature, D.systemSign(e.payloadHash)); }
  assert.ok(D.verifyChain(s.audit).ok, 'audit chain intact');
  assert.ok(s.sms.every(m => D.smsSafe(m.text) && D.smsSafe(m.textEn)), 'no clinical detail in any SMS sent');
  const rx = Object.values(s.prescriptions).find(x => x.patientId === 'DEMO-001');
  assert.ok(D.verifySignature(rx.signed));
  const bundle = S.patientBundle('DEMO-001');
  const types = bundle.entry.map(e => e.resource.resourceType);
  for (const t of ['Patient', 'Consent', 'Appointment', 'Encounter', 'Observation', 'MedicationRequest', 'ServiceRequest', 'DiagnosticReport', 'Task']) assert.ok(types.includes(t), 'FHIR ' + t);
  assert.ok(bundle.entry.every(e => e.resource.meta.tag[0].code === 'SYNTHETIC'));
});

test('all 18 demo scenarios can be reached', () => {
  fresh();
  assert.ok(S.runJourneyTo(15).ok);
  // DEMO-03 operator-assisted registration of the walk-in
  const wq = S.st.workqueue.find(w => w.kind === 'registration');
  ok(S.act('register_patient', { nameBn: wq.person.nameBn, sex: 'F', dob: wq.person.dob, phone: wq.person.phone, nid: 'DEMO-NID-7005', consentAttested: true, wqId: wq.id }, { role: 'operator' }));
  // DEMO-04 USSD booking from a feature phone
  const sl = Object.values(S.st.slots).find(x => x.status === 'free' && x.start > Date.now());
  ok(S.act('book', { patientId: 'DEMO-003', slotId: sl.id, idemKey: 'IDEM-USSD-1', channel: 'ussd' }, { role: 'patient' }));
  // DEMO-17 duplicate booking suppressed by the idempotency key
  const again = ok(S.act('book', { patientId: 'DEMO-003', slotId: sl.id, idemKey: 'IDEM-USSD-1', channel: 'ussd' }, { role: 'patient' }));
  assert.equal(again.duplicate, true);
  // DEMO-16 outage → retry → dead letter → replay
  ok(S.act('adapter_toggle', { id: 'dghs', up: false }, { role: 'system_admin' }));
  ok(S.act('import_openmrs', {}, { role: 'system_admin' }));
  for (let i = 0; i < 5; i++) S.processDeliveries(true);
  assert.ok(S.st.deliveries.some(d => d.status === 'dead_letter'));
  ok(S.act('adapter_toggle', { id: 'dghs', up: true }, { role: 'system_admin' }));
  ok(S.act('replay_dlq', {}, { role: 'system_admin' }));
  S.processDeliveries(true);
  S.flag('govViewed'); // DEMO-18 is reached by opening the government dashboard
  const missing = S.SCENARIOS.filter(x => !x.done(S.st)).map(x => x.id);
  assert.deepEqual(missing, []);
});

/* ---------------- safety rules and failure paths ---------------- */
test('AI service and operator are denied clinical actions, and the denial is audited', () => {
  fresh();
  for (const role of ['ai_service', 'operator']) {
    const r = S.act('sign_rx', { encId: 'ENC-X', pin: S.DEMO_PIN }, { role });
    assert.equal(r.ok, false); assert.equal(r.denied, true);
  }
  assert.equal(S.st.audit.filter(a => a.action === 'sign_rx' && a.outcome === 'denied').length, 2);
});

test('offline red flag: guidance is immediate, no booking forced, submission queued', () => {
  fresh();
  S.runJourneyTo(2);
  S.setNet('offline');
  const r = S.act('submit_symptoms', { patientId: 'DEMO-001', text: 'বুকে খুব ব্যথা আর ঘাম হচ্ছে' }, { role: 'patient' });
  assert.ok(r.queued);
  assert.equal(r.preview.result.level, 'emergency');
  assert.equal(r.preview.result.bookingRequired, false);
  const blocked = S.act('sign_rx', { encId: 'x', pin: S.DEMO_PIN }, { role: 'doctor' });
  assert.equal(blocked.offline, true, 'signing is blocked offline (§28)');
  const res = S.setNet('online');
  assert.equal(res.applied, 2, 'queued symptom + the seeded operator booking applied');
});

test('OTP: wrong codes are counted (not rolled back) and lock after five', () => {
  fresh();
  ok(S.act('register_self', { persona: 'DEMO-001' }, { role: 'patient' }));
  for (let i = 0; i < 5; i++) assert.equal(S.act('verify_otp', { patientId: 'DEMO-001', code: '000000' }, { role: 'patient' }).ok, false);
  assert.equal(S.st.auth.pendingOtp.attempts, 5);
  const code = S.st.sms[S.st.sms.length - 1].textEn.match(/(\d{6})/)[1];
  const r = S.act('verify_otp', { patientId: 'DEMO-001', code }, { role: 'patient' });
  assert.equal(r.ok, false); assert.match(r.error, /Too many/);
});

test('NID duplicate goes to MPI review and enrols nobody', () => {
  fresh();
  S.runJourneyTo(1);
  const before = Object.keys(S.st.patients).length;
  const r = S.act('register_patient', { nameBn: 'পরীক্ষা', phone: 'DEMO-01700000009', nid: 'DEMO-NID-7001', dob: '1968-03-12', consentAttested: true }, { role: 'operator' });
  assert.equal(r.ok, false);
  assert.equal(Object.keys(S.st.patients).length, before);
  assert.ok(S.st.conflicts.some(c => c.type === 'identity_duplicate' && c.status === 'open'));
});

test('slot hold expires after 5 minutes; a collision is rejected', () => {
  fresh();
  S.runJourneyTo(2);
  const t0 = Date.now();
  const sl = Object.values(S.st.slots).find(x => x.status === 'free' && x.start > t0 + 3600e3);
  ok(S.act('hold_slot', { slotId: sl.id, holdKey: 'H1', patientId: 'DEMO-001' }, { role: 'patient' }));
  const other = S.act('hold_slot', { slotId: sl.id, holdKey: 'H2', patientId: 'DEMO-002' }, { role: 'operator' });
  assert.equal(other.conflict, 'booking_collision');
  S.clock = () => t0 + 6 * 60e3;
  const late = S.act('book', { patientId: 'DEMO-001', slotId: sl.id, holdKey: 'H1', idemKey: 'I1' }, { role: 'patient' });
  assert.equal(late.ok, false); assert.match(late.error, /expired/);
  S.clock = () => Date.now();
});

test('delta sync: booking collision, registry conflict, duplicate retry', () => {
  fresh();
  S.runJourneyTo(2);
  ok(S.act('update_demographics', { patientId: 'DEMO-002', union: 'নতুন ইউনিয়ন', baseVersion: S.st.patients['DEMO-002'].version }, { role: 'operator' })); // online: applies
  S.setNet('offline');
  const sl = Object.values(S.st.slots).find(x => x.status === 'free' && x.mode === 'in_person' && x.start > Date.now());
  assert.ok(S.act('book', { patientId: 'DEMO-001', slotId: sl.id, idemKey: 'IDEM-OFF-1', channel: 'app' }, { role: 'patient' }).queued);
  assert.ok(S.act('update_demographics', { patientId: 'DEMO-002', union: 'অফলাইন সম্পাদনা', baseVersion: S.st.patients['DEMO-002'].version }, { role: 'operator' }).queued);
  assert.ok(S.act('device_observation', { patientId: 'DEMO-001', kind: 'temp', value: 38.2 }, { role: 'patient' }).queued);
  assert.ok(S.simulateServerChange().length >= 2);
  const res = S.setNet('online');
  assert.ok(res.conflicts >= 2, JSON.stringify(res));
  assert.equal(res.applied, 1, 'independent observation appends cleanly');
  const book = S.st.conflicts.find(c => c.type === 'booking_collision' && c.payload.patientId === 'DEMO-001');
  ok(S.act('sync_resolve', { conflictId: book.id, resolution: 'alternative_slot' }, { role: 'system_admin' }));
  assert.ok(Object.values(S.st.appointments).some(a => a.patientId === 'DEMO-001' && a.status === 'confirmed'));
  const demo = S.st.conflicts.find(c => c.type === 'demographic_update');
  assert.equal(demo.policy, D.conflictPolicy('demographic_update'));
  ok(S.act('sync_resolve', { conflictId: demo.id, resolution: 'keep_server' }, { role: 'system_admin' }));
  const dup = S.simulateDuplicateRetry();
  assert.equal(dup.duplicates, 1); assert.equal(dup.applied, 0);
});

test('signed prescription is immutable; tamper blocks dispensing; amendment supersedes', () => {
  fresh();
  const appt = Object.values(S.st.appointments).find(a => a.patientId === 'DEMO-002');
  const enc = ok(S.act('open_encounter', { apptId: appt.id }, { role: 'doctor' }));
  ok(S.act('write_notes', { encId: enc.id, notes: { assessment: 'Demo assessment' } }, { role: 'doctor' }));
  const checks = ok(S.act('draft_rx', { encId: enc.id, items: [{ code: 'MED-D003', dose: '1', unit: 'tablet', route: 'oral', frequency: 'x', durationDays: 30, quantity: 30 }, { code: 'MED-D001', dose: '1', unit: 'tablet', route: 'oral', frequency: 'x', durationDays: 3, quantity: 6 }] }, { role: 'doctor' }));
  assert.ok(checks.some(c => c.type === 'interaction'));
  assert.match(S.act('sign_rx', { encId: enc.id, pin: S.DEMO_PIN }, { role: 'doctor' }).error, /Acknowledge/);
  assert.match(S.act('sign_rx', { encId: enc.id, pin: '0000', ackAlerts: true }, { role: 'doctor' }).error, /Re-authentication/);
  const out = ok(S.act('sign_rx', { encId: enc.id, pin: S.DEMO_PIN, ackAlerts: true }, { role: 'doctor' }));
  const order = Object.values(S.st.pharmacyOrders).find(o => o.rxId === out.rxId);
  ok(S.act('pharmacy_ack', { orderId: order.id }, { role: 'pharmacist' }));
  ok(S.act('pharmacy_reserve', { orderId: order.id }, { role: 'pharmacist' }));
  assert.equal(S.st.inventory['PHA-SAV']['MED-D003'].reserved, 30);
  S.st.prescriptions[out.rxId].signed.payload.items[0].quantity = 300; // tamper with the stored copy
  assert.match(S.act('pharmacy_verify', { orderId: order.id }, { role: 'pharmacist' }).error, /INVALID/);
  S.st.prescriptions[out.rxId].signed.payload.items[0].quantity = 30;
  const v2 = ok(S.act('amend_rx', { rxId: out.rxId, pin: S.DEMO_PIN, reason: 'Dose change (demo)' }, { role: 'doctor' }));
  assert.equal(S.st.prescriptions[out.rxId].status, 'amended');
  assert.equal(v2.supersedes, out.rxId); assert.equal(v2.version, 2);
  assert.equal(S.st.inventory['PHA-SAV']['MED-D003'].reserved, 0, 'old reservation released');
  assert.equal(S.st.pharmacyOrders[order.id].status, 'cancelled');
});

test('dispense is idempotent and never exceeds the prescription balance', () => {
  fresh();
  S.runJourneyTo(9);
  const o = Object.values(S.st.pharmacyOrders).find(x => x.patientId === 'DEMO-001');
  for (const a of ['pharmacy_ack', 'pharmacy_reserve', 'pharmacy_verify']) ok(S.act(a, { orderId: o.id }, { role: 'pharmacist' }));
  ok(S.act('dispense', { orderId: o.id, idemKey: 'K1', qtys: { 'MED-D001': 10 } }, { role: 'pharmacist' }));
  const dup = ok(S.act('dispense', { orderId: o.id, idemKey: 'K1', qtys: { 'MED-D001': 10 } }, { role: 'pharmacist' }));
  assert.equal(dup.duplicate, true);
  assert.equal(D.onHand(S.st.inventory['PHA-SAV']['MED-D001']), 90);
  assert.match(S.act('dispense', { orderId: o.id, idemKey: 'K2', qtys: { 'MED-D001': 11 } }, { role: 'pharmacist' }).error, /balance/);
});

test('referral codes: forged, used and wrong-facility check-ins are rejected', () => {
  fresh();
  S.runJourneyTo(11);
  const r = Object.values(S.st.referrals).find(x => x.patientId === 'DEMO-001');
  const tampered = r.code.slice(0, -1) + (r.code.slice(-1) === '0' ? '1' : '0');
  ok(S.act('referral_accept', { refId: r.id }, { role: 'hospital_admin' }));
  const last4 = S.st.patients['DEMO-001'].healthId.slice(-4);
  assert.match(S.act('referral_checkin', { code: tampered, facilityId: 'FAC-DH', last4 }, { role: 'hospital_admin' }).error, /forged|mistyped/);
  assert.match(S.act('referral_checkin', { code: r.code, facilityId: 'FAC-MCH', last4 }, { role: 'hospital_admin' }).error, /another facility/);
  ok(S.act('referral_checkin', { code: r.code, facilityId: 'FAC-DH', last4 }, { role: 'hospital_admin' }));
  assert.match(S.act('referral_checkin', { code: r.code, facilityId: 'FAC-DH', last4 }, { role: 'hospital_admin' }).error, /already used/);
});

test('consent revoke blocks the doctor; break-glass is reasoned and audited', () => {
  fresh();
  S.runJourneyTo(2);
  ok(S.act('revoke_consent', { patientId: 'DEMO-001', scope: 'care' }, { role: 'patient' }));
  assert.equal(S.act('view_passport', { patientId: 'DEMO-001' }, { role: 'doctor' }).denied, true);
  assert.equal(S.act('break_glass', { patientId: 'DEMO-001', reason: 'short' }, { role: 'doctor' }).ok, false);
  ok(S.act('break_glass', { patientId: 'DEMO-001', reason: 'Unconscious patient in emergency (demo)' }, { role: 'doctor' }));
  ok(S.act('view_passport', { patientId: 'DEMO-001' }, { role: 'doctor' }));
  assert.ok(S.st.audit.some(a => a.action === 'view_passport' && /Break-glass/.test(a.reason)));
});

test('lab: critical flag, correction keeps the previous version', () => {
  fresh();
  S.runJourneyTo(9);
  const l = Object.values(S.st.labOrders).find(x => x.patientId === 'DEMO-001');
  for (const [a, role] of [['lab_ack', 'lab_technician'], ['lab_collect', 'lab_technician'], ['lab_process', 'lab_technician']]) ok(S.act(a, { labOrderId: l.id }, { role }));
  ok(S.act('lab_enter_result', { labOrderId: l.id, values: { 'LAB-GLU': 25 } }, { role: 'lab_technician' }));
  assert.equal(S.act('lab_release', { labOrderId: l.id }, { role: 'lab_reviewer' }).ok, false, 'cannot release before validation');
  ok(S.act('lab_validate', { labOrderId: l.id }, { role: 'lab_reviewer' }));
  ok(S.act('lab_release', { labOrderId: l.id }, { role: 'lab_reviewer' }));
  assert.equal(S.st.labOrders[l.id].critical.flag, true);
  ok(S.act('lab_correct', { labOrderId: l.id, values: { 'LAB-GLU': 6.2 }, reason: 'Transcription error (demo)' }, { role: 'lab_reviewer' }));
  const lo = S.st.labOrders[l.id];
  assert.equal(lo.version, 2); assert.equal(lo.versions[0].results[0].value, 25); assert.equal(lo.status, 'corrected');
});

test('reorder loop: alert → requisition → CMSD dispatch → receive closes the alert', () => {
  fresh();
  S.runJourneyTo(10);
  const it = () => S.st.inventory['PHA-SAV']['MED-D002'];
  assert.equal(D.stockStatus(it()), 'reorder');
  const req = ok(S.act('inv_requisition', { facilityId: 'PHA-SAV', code: 'MED-D002' }, { role: 'inventory_officer' }));
  assert.equal(req.qty, D.itemRop(it()) + it().dailyDemand * 30 - D.available(it()));
  ok(S.act('inv_dispatch', { reqId: req.id }, { role: 'inventory_officer' }));
  ok(S.act('inv_receive', { reqId: req.id }, { role: 'inventory_officer' }));
  assert.equal(D.stockStatus(it()), 'ok');
  assert.ok(S.st.alerts.filter(a => a.code === 'MED-D002').every(a => a.status === 'closed'));
});

test('delivery backoff doubles from 2 s, then dead-letters after 5 attempts', () => {
  fresh();
  let t = Date.now();
  S.clock = () => t;
  ok(S.act('adapter_toggle', { id: 'dhis2', up: false }, { role: 'system_admin' }));
  ok(S.act('prepare_dhis2', {}, { role: 'dghs_analyst' }));
  const d = () => S.st.deliveries.find(x => x.adapter === 'dhis2');
  S.tick(); assert.equal(d().attempts, 1); assert.equal(d().nextAttemptAt, t + 2000);
  t += 1999; S.tick(); assert.equal(d().attempts, 1);
  t += 1; S.tick(); assert.equal(d().attempts, 2); assert.equal(d().nextAttemptAt, t + 4000);
  for (const wait of [4000, 8000, 16000]) { t += wait; S.tick(); }
  assert.equal(d().status, 'dead_letter'); assert.equal(d().attempts, 5);
  S.clock = () => Date.now();
});

test('prototype makes no network requests and loads nothing external', () => {
  const root = path.join(__dirname, '..');
  // js/live.js is the one file allowed to call fetch: only server/app.js's rewritten copy of index.html loads it (tests/live-tests.js)
  const LIVE = 'js/live.js', index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(index, /live\.js/, 'the on-disk demo must never load the live client');
  assert.match(index, /connect-src 'none'/);
  const files = ['index.html', ...fs.readdirSync(path.join(root, 'js')).map(f => 'js/' + f).filter(f => f !== LIVE), ...(fs.existsSync(path.join(root, 'css')) ? fs.readdirSync(path.join(root, 'css')).map(f => 'css/' + f) : [])];
  for (const f of files) {
    const p = path.join(root, f);
    if (!fs.existsSync(p)) continue;
    const src = fs.readFileSync(p, 'utf8');
    // SpeechRecognition is banned too: browser speech-to-text sends the patient's audio to a cloud service
    assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts|\bimport\s*\(|SpeechRecognition/, f);
    assert.doesNotMatch(src, /(src|href)\s*=\s*["']?(https?:)?\/\//i, f + ' loads an external resource');
    assert.doesNotMatch(src, /@import\s+url\(\s*["']?https?:/i, f);
  }
});

test('persisted demo data stays usable days later (rolling roster window)', () => {
  fresh();
  const later = Date.now() + 5 * S.DAY;
  S.clock = () => later;
  S.init(); // reloads the saved state, then tops up slots
  assert.ok(Object.values(S.st.slots).some(x => x.status === 'free' && x.start > later));
  assert.ok(!Object.values(S.st.slots).some(x => x.prId === 'PR-1004'), 'no slots for a doctor on leave');
  const r = S.runJourneyTo(15);
  assert.ok(r.ok, JSON.stringify(r));
  S.clock = () => Date.now();
});

test('only the treating clinician signs, with their own key; the audit names the same person', () => {
  fresh();
  S.runJourneyTo(8);
  const e = Object.values(S.st.encounters).find(x => x.patientId === 'DEMO-001');
  ok(S.act('write_notes', { encId: e.id, notes: { assessment: 'Demo assessment' } }, { role: 'doctor', actorId: 'PR-1001' }));
  const wrong = S.act('sign_rx', { encId: e.id, pin: S.DEMO_PIN, ackAlerts: true }, { role: 'doctor', actorId: 'PR-1002' });
  assert.match(wrong.error, /treating clinician/);
  ok(S.act('draft_rx', { encId: e.id, items: [{ code: 'MED-D005', dose: '1', unit: 'tablet', route: 'oral', frequency: 'x', durationDays: 30, quantity: 30 }] }, { role: 'doctor', actorId: 'PR-1001' }));
  const out = ok(S.act('sign_rx', { encId: e.id, pin: S.DEMO_PIN, ackAlerts: true }, { role: 'doctor', actorId: 'PR-1001' }));
  assert.equal(S.st.prescriptions[out.rxId].signed.keyId, 'KEY-PR-1001');
  assert.equal(S.st.audit.filter(a => a.action === 'sign_rx' && a.outcome === 'success').pop().actor, 'PR-1001');
});
