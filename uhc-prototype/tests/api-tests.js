/* Phase 1 gate (see ../server and ../BACKEND_INTEGRATION_PLAN.md section 9): the registration -> booking
 * flow exercised over real HTTP against a real Postgres instance, not in-memory state.
 * Requires Postgres running: `docker compose -f ../server/docker-compose.yml up -d` first. */
'use strict';
process.env.NODE_ENV = 'test'; // lets /api/auth/* return devOtp instead of needing a real SMS gateway

const test = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../server/db/pool');
const { seed } = require('../server/db/seed');
const { ensureSchema } = require('../server/index.js');
const createApp = require('../server/app');

let server, BASE;

test.before(async () => {
  await ensureSchema();
  await pool.query('TRUNCATE patients, otp_codes, sessions, consents, nid_log, appointments, slots RESTART IDENTITY CASCADE');
  await seed(pool);
  server = createApp().listen(0);
  await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { await new Promise(r => server.close(r)); await pool.end(); });

const call = (method, path, body, token) => fetch(BASE + path, {
  method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
  body: body !== undefined ? JSON.stringify(body) : undefined,
}).then(async r => ({ status: r.status, body: await r.json() }));

test('registration -> OTP -> consent -> NID -> passport -> booking, end to end over real HTTP', async () => {
  const phone = 'DEMO-01700000199';
  const reg = await call('POST', '/api/auth/register', { phone, nameBn: 'টেস্ট রোগী' });
  assert.equal(reg.status, 200);
  assert.ok(reg.body.patientId);
  assert.ok(/^\d{6}$/.test(reg.body.devOtp));
  const patientId = reg.body.patientId;

  const badOtp = await call('POST', '/api/auth/otp/verify', { patientId, code: '000000' });
  assert.equal(badOtp.status, 400, 'wrong OTP must be rejected');

  const ver = await call('POST', '/api/auth/otp/verify', { patientId, code: reg.body.devOtp });
  assert.equal(ver.status, 200);
  const token = ver.body.token;
  assert.ok(token);

  const noAuth = await call('GET', '/api/bootstrap');
  assert.equal(noAuth.status, 401, 'bootstrap must require a session');

  const consent = await call('POST', '/api/consent', { scopes: { sms: true } }, token);
  assert.equal(consent.status, 200);
  assert.ok(consent.body.receiptHash);

  const badNid = await call('POST', '/api/nid/verify', { nid: 'DEMO-NID-0000', dob: '2000-01-01' }, token);
  assert.equal(badNid.status, 400);
  assert.equal(badNid.body.status, 'not_matched');

  const nid = await call('POST', '/api/nid/verify', { nid: 'DEMO-NID-7001', dob: '1968-03-12' }, token);
  assert.equal(nid.status, 200, JSON.stringify(nid.body));
  assert.equal(nid.body.status, 'verified');

  const activate = await call('POST', '/api/passport/activate', undefined, token);
  assert.equal(activate.status, 200);
  assert.match(activate.body.healthId, /^HID-DEMO-\d{4}-\d{4}$/);

  const boot = await call('GET', '/api/bootstrap', undefined, token);
  assert.equal(boot.body.patient.id_status, 'verified');
  assert.equal(boot.body.patient.dob, null); // not collected at registration in this flow
  assert.equal(boot.body.consent.scopes.sms, true);

  const doctors = (await call('GET', '/api/doctors')).body.doctors;
  assert.ok(doctors.length > 0);
  assert.ok(!doctors.some(d => d.id === 'PR-1004'), 'on_leave practitioner must not be bookable');

  const slots = (await call('GET', '/api/slots?prId=PR-1001')).body.slots;
  assert.ok(slots.length > 0);
  const slotId = slots[0].id;

  const holdKey = 'HOLD-' + patientId;
  const hold = await call('POST', `/api/slots/${slotId}/hold`, { holdKey }, token);
  assert.equal(hold.status, 200);
  assert.equal(hold.body.slot.status, 'held');

  const idemKey = 'IDEM-' + patientId;
  const booked = await call('POST', '/api/appointments', { slotId, holdKey, idemKey }, token);
  assert.equal(booked.status, 200, JSON.stringify(booked.body));
  assert.ok(booked.body.appointment.token);
  assert.ok(!booked.body.duplicate);

  const again = await call('POST', '/api/appointments', { slotId, holdKey, idemKey }, token);
  assert.equal(again.status, 200);
  assert.equal(again.body.duplicate, true, 'resubmitting the same idemKey must not create a second appointment');
  assert.equal(again.body.appointment.id, booked.body.appointment.id);

  const { rows: apptRows } = await pool.query('SELECT count(*) FROM appointments WHERE idem_key=$1', [idemKey]);
  assert.equal(+apptRows[0].count, 1, 'exactly one row in Postgres despite two book requests');

  const finalBoot = await call('GET', '/api/bootstrap', undefined, token);
  assert.equal(finalBoot.body.appointments.length, 1);
});

test('a session can only ever act as its own patient - a body-supplied patientId is ignored', async () => {
  const a = await call('POST', '/api/auth/register', { phone: 'DEMO-01700000201', nameBn: 'রোগী এ' });
  const b = await call('POST', '/api/auth/register', { phone: 'DEMO-01700000202', nameBn: 'রোগী বি' });
  const tokenA = (await call('POST', '/api/auth/otp/verify', { patientId: a.body.patientId, code: a.body.devOtp })).body.token;
  await call('POST', '/api/auth/otp/verify', { patientId: b.body.patientId, code: b.body.devOtp });

  // forged body: patientId of B, but authenticated as A - the server must use the session's own identity
  // (a different seeded NID than the first test's, or this patient would be flagged as a genuine duplicate identity)
  const forged = await call('POST', '/api/nid/verify', { patientId: b.body.patientId, nid: 'DEMO-NID-7002', dob: '1958-04-02' }, tokenA);
  assert.equal(forged.status, 200);
  const bootA = await call('GET', '/api/bootstrap', undefined, tokenA);
  assert.equal(bootA.body.patient.id_status, 'verified', 'the NID verify applied to A (the session owner), not B');
  const { rows } = await pool.query('SELECT id_status FROM patients WHERE id=$1', [b.body.patientId]);
  assert.equal(rows[0].id_status, 'unverified', 'B must be untouched by a request authenticated as A');
});

test('booking the same slot twice (different idemKeys) is rejected as a collision, not a duplicate', async () => {
  const reg = await call('POST', '/api/auth/register', { phone: 'DEMO-01700000210', nameBn: 'রোগী সি' });
  const reg2 = await call('POST', '/api/auth/register', { phone: 'DEMO-01700000211', nameBn: 'রোগী ডি' });
  const t1 = (await call('POST', '/api/auth/otp/verify', { patientId: reg.body.patientId, code: reg.body.devOtp })).body.token;
  const t2 = (await call('POST', '/api/auth/otp/verify', { patientId: reg2.body.patientId, code: reg2.body.devOtp })).body.token;

  const slots = (await call('GET', '/api/slots?prId=PR-1002')).body.slots;
  const slotId = slots[0].id;
  await call('POST', '/api/appointments', { slotId, idemKey: 'IDEM-C-' + slotId }, t1); // no hold: books the free slot directly
  const collide = await call('POST', '/api/appointments', { slotId, idemKey: 'IDEM-D-' + slotId }, t2);
  assert.equal(collide.status, 409);
  assert.equal(collide.body.conflict, 'booking_collision');
});

test('concurrent requests cannot fork the audit chain (pg_advisory_xact_lock serializes append)', async () => {
  const regs = await Promise.all(Array.from({ length: 10 }, (_, i) => call('POST', '/api/auth/register', { phone: `DEMO-0170000022${i}`, nameBn: 'সমান্তরাল' + i })));
  assert.ok(regs.every(r => r.status === 200), JSON.stringify(regs.map(r => r.status)));
  const r = await call('GET', '/api/audit/verify');
  assert.equal(r.body.ok, true, 'chain must stay a single unbroken sequence under concurrent writers: ' + JSON.stringify(r.body));
});

test('the audit hash chain stays verifiable after this run, including denied and error outcomes', async () => {
  const r = await call('GET', '/api/audit/verify');
  assert.equal(r.body.ok, true, JSON.stringify(r.body));
  const { rows } = await pool.query(`SELECT outcome FROM audit_log WHERE action IN ('verify_otp','verify_nid') AND outcome IN ('error')`);
  assert.ok(rows.length > 0, 'the wrong-OTP and non-matching-NID attempts above must be in the audit trail');
});

test('audit_log truly cannot be altered, even by TRUNCATE', async () => {
  await assert.rejects(() => pool.query(`UPDATE audit_log SET outcome='success' WHERE outcome='error'`), /append-only/);
  await assert.rejects(() => pool.query('TRUNCATE audit_log'), /append-only/);
});
