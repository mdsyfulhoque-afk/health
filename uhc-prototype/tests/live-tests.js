// Run (from server/): npm test - drives the real js/live.js handlers, in Node, against the real server and Postgres.
// Shares the dev database with api-tests.js and truncates it: never run the two files concurrently (npm test serialises them).
'use strict';
process.env.NODE_ENV = 'test'; // the server echoes OTPs so the simulated SMS inbox can show them
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../server/db/pool');
const { seed } = require('../server/db/seed');
const { ensureSchema } = require('../server/index.js');
const createApp = require('../server/app');
const V = require('../js/views-common.js');
for (const m of ['patient', 'care', 'ecosystem', 'govern']) require(path.join(__dirname, '..', 'js', 'views-' + m + '.js'));
const live = require('../js/live.js');
const { S } = V, A = V.act, PID = 'DEMO-001';

let server, BASE, fetchCount = 0;
const realFetch = global.fetch;
global.fetch = (...a) => { fetchCount++; return realFetch(...a); };

function render(view, patch) { // same "never" rules as render-tests.js
  const out = String(V.shell(Object.assign(V.newUi(), { view }, patch || {})));
  assert.equal(out.indexOf('View error'), -1, `${view} crashed: ${out.slice(out.indexOf('View error'), out.indexOf('View error') + 600)}`);
  const bad = out.match(/.{0,80}(undefined|NaN|\[object Object\]).{0,20}/);
  assert.equal(bad, null, `${view} renders a missing value: …${bad && bad[0]}`);
  return out;
}
const lastOtp = () => [...S.st.sms].reverse().find(m => m.live).textEn.match(/(\d{6})/)[1];
const toastOk = ui => assert.notEqual(ui.toast && ui.toast.kind, 'bad', JSON.stringify(ui.toast));
async function onboard(ui) {
  await A['p.register'](ui, {}); toastOk(ui);
  await A['p.otp'](ui, { code: lastOtp() }); toastOk(ui);
}

test.before(async () => {
  await ensureSchema();
  await pool.query('TRUNCATE patients, otp_codes, sessions, consents, nid_log, appointments, slots RESTART IDENTITY CASCADE');
  await seed(pool);
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  live.cfg.base = BASE;
  S.clock = () => Date.now();
  S.reset();
});
test.after(async () => { await new Promise(r => server.close(r)); await pool.end(); });

test('live mode off: the demo behaves exactly as before and makes zero network requests', () => {
  const ui = V.newUi(), before = fetchCount;
  const r = A['p.register'](ui, {});
  assert.equal(r && typeof r.then, undefined, 'demo handlers stay synchronous');
  assert.ok(S.st.auth.pendingOtp && !S.st.auth.pendingOtp.live);
  assert.equal(fetchCount, before);
  S.reset();
});

test('the server hands out an allowlisted, CSP-relaxed copy of the app; the on-disk demo keeps connect-src none', async () => {
  const html = await (await fetch(BASE + '/')).text();
  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/)[1]; // the policy the browser enforces, not a comment
  assert.match(csp, /connect-src 'self'/); assert.doesNotMatch(csp, /'none'.*connect|connect-src 'none'/);
  assert.match(html, /<script src="js\/live\.js"><\/script>\s*<script src="js\/ui\.js">/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), /connect-src 'none'/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), /live\.js/);
  for (const p of ['/server/db/pool.js', '/server/docker-compose.yml', '/tests/api-tests.js', '/README.md']) assert.equal((await fetch(BASE + p)).status, 404, p);
  assert.equal((await fetch(BASE + '/js/live.js')).status, 200);
  assert.equal((await fetch(BASE + '/smoke/')).status, 200);
});

test('registration -> OTP -> consent -> NID -> passport -> hold -> book, through the real handlers, mirrored into local state', async () => {
  const ui = V.newUi();
  await A['live.toggle'](ui); assert.ok(live.on());
  await onboard(ui);
  assert.ok(S.st.live.token && S.st.auth.session.live);
  await A['p.consent'](ui, { pharmacy: 'on', lab: 'on', sms: 'on' }); toastOk(ui);
  assert.ok(S.st.consents.some(c => c.patientId === PID && c.status === 'active' && c.serverId));

  await A['p.nid'](ui, { nid: 'demo-nid-7099', dob: '1968-03-12' }); // not in the registry
  assert.equal(ui.toast.kind, 'bad');
  await A['p.nid'](ui, { nid: 'DEMO-NID-7001', dob: '1968-03-12' }); toastOk(ui);
  await A['p.activate'](ui, {}); toastOk(ui);
  const pt = S.st.patients[PID];
  const { rows: [db] } = await pool.query('SELECT health_id, id_status, passport_active FROM patients WHERE id=$1', [S.st.live.patientId]);
  assert.equal(pt.healthId, db.health_id); assert.equal(pt.idStatus, 'verified'); assert.ok(pt.passportActive && db.passport_active);
  render('patient', { p: Object.assign(V.newUi().p, { passkeyAsked: true }) });

  ui.p.passkeyAsked = true;
  await A['p.bookFrom'](ui, { mode: 'video' }); toastOk(ui);
  const sl = Object.values(S.st.slots).find(s => s.status === 'free' && s.mode === 'video' && s.start > Date.now());
  await A['p.hold'](ui, { slot: sl.id }); toastOk(ui);
  assert.equal(S.st.slots[sl.id].status, 'held');
  render('patient', { p: Object.assign(V.newUi().p, { passkeyAsked: true, screen: 'book', hold: ui.p.hold }) });
  await A['p.confirm'](ui, {}); toastOk(ui);
  assert.equal(ui.p.screen, 'token');
  const a = S.st.appointments[ui.p.lastAppt];
  assert.ok(a && a.live && a.status === 'confirmed' && /-TM-\d{3}$/.test(a.token), JSON.stringify(a));
  assert.equal(S.st.slots[sl.id].status, 'booked');

  await A['p.retryBook'](ui, {});
  assert.match(ui.toast.msg, /idempotency/);
  const { rows: [n] } = await pool.query('SELECT count(*)::int AS n FROM appointments WHERE patient_id=$1', [S.st.live.patientId]);
  assert.equal(n.n, 1, 'two confirms with one idemKey must create one booking');

  for (const patch of [{ screen: 'token', lastAppt: a.id }, { tab: 'appts' }, { tab: 'passport' }, { tab: 'home' }]) render('patient', { p: Object.assign(V.newUi().p, { passkeyAsked: true }, patch) });
  for (const view of Object.keys(V.routes)) render(view); // staff views see the mirrored live booking without crashing
});

test('withdrawing a consent scope in live mode reaches the server and survives the next pull; a live booking cannot be cancelled locally', async () => {
  const ui = V.newUi();
  await A['p.revoke'](ui, { scope: 'sms' }); toastOk(ui);
  const { rows: [c] } = await pool.query(`SELECT scopes FROM consents WHERE patient_id=$1 AND status='active'`, [S.st.live.patientId]);
  assert.equal(c.scopes.sms, false);
  await A['p.activate'](ui, {}); // any later pull
  assert.equal(S.st.consents.filter(x => x.patientId === PID && x.status === 'active').pop().scopes.sms, false, 'the revocation must not be undone');
  const appt = Object.values(S.st.appointments).find(a => a.live);
  const r = S.act('cancel_booking', { apptId: appt.id }, { role: 'operator' }); // the USSD/IVR/operator path, not just the app button
  assert.equal(r.ok, false); assert.match(r.error || '', /live \(server\) booking/, JSON.stringify(r)); // refused by the guard, not by RBAC
  assert.equal(S.st.appointments[appt.id].status, 'confirmed');
});

test('foreign Host headers are refused (DNS-rebinding guard); OTP guessing is capped per account per day', async () => {
  const status = await new Promise((resolve, reject) => require('node:http').get(BASE + '/api/slots', { headers: { Host: 'evil.example' } }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject));
  assert.equal(status, 421);
  const id = S.st.live.patientId;
  await pool.query(`INSERT INTO otp_codes (patient_id, code_hash, expires_at, attempts, created_at) VALUES ($1,'x',now() - interval '1 hour',15, now() - interval '1 hour')`, [id]);
  const r = await fetch(BASE + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: S.PERSONAS[PID].phone, nameBn: 'x' }) });
  assert.equal(r.status, 429); assert.match((await r.json()).error, /Too many failed/);
  await pool.query(`DELETE FROM otp_codes WHERE patient_id=$1 AND code_hash='x'`, [id]);
});

test('a slot taken on the server is never offered here; turning live mode off restores the local demo slots', async () => {
  const ui = V.newUi();
  const sl = Object.values(S.st.slots).find(s => s.status === 'free' && s.start > Date.now());
  await pool.query(`UPDATE slots SET status='booked' WHERE id=$1`, [sl.id]);
  await live.refreshSlots();
  assert.equal(S.st.slots[sl.id].status, 'booked'); assert.equal(S.st.slots[sl.id].apptId, live.TAKEN);
  const ownBooked = Object.values(S.st.slots).filter(s => s.apptId && s.apptId !== live.TAKEN).map(s => s.id);
  await A['live.toggle'](ui); assert.ok(!live.on());
  assert.equal(S.st.slots[sl.id].status, 'free');
  for (const id of ownBooked) assert.equal(S.st.slots[id].status, 'booked', 'a real booking is never flipped back to free');
  await A['live.toggle'](ui);
});

test('after "Reset demo", the same phone logs back in and the server state is mirrored again, idempotently', async () => {
  const healthId = S.st.patients[PID].healthId;
  S.reset();
  const ui = V.newUi();
  await A['live.toggle'](ui);
  await onboard(ui);
  const pt = S.st.patients[PID];
  assert.equal(pt.healthId, healthId); assert.ok(pt.passportActive);
  await A['p.activate'](ui, {}); // a second pull must not duplicate anything
  assert.equal(Object.values(S.st.appointments).filter(a => a.live).length, 1);
  assert.equal(S.st.consents.filter(c => c.patientId === PID && c.status === 'active').length, 1);
});

test('an unknown session token logs the patient out locally; simulated offline pauses live calls', async () => {
  const ui = V.newUi();
  S.st.prefs.lang = 'en'; // toasts default to Bangla
  S.st.live.token = 'not-a-real-token';
  await A['p.consent'](ui, { sms: 'on' });
  assert.match(ui.toast.msg, /log in again/i);
  assert.equal(S.st.auth.session, null); assert.equal(S.st.live.token, null);

  S.st.net = 'offline';
  const before = fetchCount;
  await A['p.hold'](ui, { slot: 'SL-1001-00000000-0900' });
  assert.equal(ui.toast.kind, 'warn'); assert.match(ui.toast.msg, /offline/i);
  assert.equal(fetchCount, before);
  S.st.net = 'online';
});

test('turning live on over a used demo (journey run to the end) replaces DEMO-001 with the server record; every view still renders, on and off', async () => {
  await pool.query('TRUNCATE patients, otp_codes, sessions, consents, nid_log, appointments, slots RESTART IDENTITY CASCADE');
  await seed(pool);
  S.reset(); assert.ok(S.runJourneyTo(15).ok);
  const localHid = S.st.patients[PID].healthId;
  const ui = V.newUi();
  await A['live.toggle'](ui); toastOk(ui);
  assert.equal(S.st.auth.session, null, 'a local-only session must not survive into live mode');
  await A['p.resend'](ui, {}); toastOk(ui); // "Log in with OTP" on the login screen
  await A['p.otp'](ui, { code: lastOtp() }); toastOk(ui);
  const pt = S.st.patients[PID];
  assert.equal(pt.passportActive, false); assert.equal(pt.healthId, null); assert.notEqual(localHid, null);
  assert.equal((S.st.passport[PID] || []).filter(r => r.kind === 'identity').length, 0, 'the stale local identity record is dropped');
  assert.equal(S.st.consents.filter(c => c.patientId === PID && c.status === 'active').length, 0, 'server has no consent yet');
  for (const view of Object.keys(V.routes)) render(view);
  render('patient', { p: Object.assign(V.newUi().p, { screen: 'register' }) });
  await A['live.toggle'](ui);
  for (const view of Object.keys(V.routes)) render(view);
});
