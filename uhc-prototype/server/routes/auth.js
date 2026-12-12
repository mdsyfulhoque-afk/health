const express = require('express');
const D = require('../../js/domain.js');
const pool = require('../db/pool');
const { audit } = require('../audit');
const { createSession } = require('../lib-auth');

const router = express.Router();
const MAX_ATTEMPTS = 5, RATE_LIMIT = 3;

function genOtp() {
  return String(100000 + (Array.from(D.rnd(3)).reduce((a, b) => a * 256 + b, 0) % 900000));
}

// shortcut: no real SMS gateway yet (BACKEND_INTEGRATION_PLAN.md sections 4/11) - the code is logged, and echoed in the
// response only under NODE_ENV=test or an explicit UHC_SIM_SMS=1 (so the demo's simulated SMS inbox can show it).
// With echo on, anyone who knows a phone number can log in as it: never set UHC_SIM_SMS outside a local demo. Upgrade: plug a gateway in here.
const ECHO_OTP = process.env.NODE_ENV === 'test' || process.env.UHC_SIM_SMS === '1';
const echo = code => (ECHO_OTP ? code : undefined);
async function sendOtp(client, patientId) {
  // Per-code attempts reset with each new code; cap wrong guesses per account per day so a phone number alone can't be brute-forced.
  // shortcut: this lets an attacker lock a known phone out for up to 24 h; upgrade with device binding or CAPTCHA before real users.
  const f = await client.query(`SELECT coalesce(sum(attempts),0)::int AS n FROM otp_codes WHERE patient_id=$1 AND consumed_at IS NULL AND created_at > now() - interval '24 hours'`, [patientId]);
  if (f.rows[0].n >= 3 * MAX_ATTEMPTS) { const e = new Error('Too many failed OTP attempts - try again tomorrow or contact the operator'); e.status = 429; throw e; }
  const { rows } = await client.query(`SELECT count(*) FROM otp_codes WHERE patient_id=$1 AND created_at > now() - interval '10 minutes'`, [patientId]);
  if (+rows[0].count >= RATE_LIMIT) { const e = new Error('OTP rate limit reached - try again in 10 minutes'); e.status = 429; throw e; }
  const code = genOtp();
  await client.query(`INSERT INTO otp_codes (patient_id, code_hash, expires_at) VALUES ($1,$2, now() + interval '5 minutes')`, [patientId, D.sha256('OTP|' + code)]);
  console.log(`[SIM-SMS] OTP for ${patientId}: ${code}`);
  return code;
}

router.post('/register', async (req, res) => {
  const { phone, nameBn, nameEn, sex, dob } = req.body || {};
  if (!String(phone || '').trim() || !String(nameBn || '').trim()) return res.status(400).json({ ok: false, error: 'phone and nameBn are required' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM patients WHERE phone=$1', [phone]);
    let pt = existing.rows[0];
    if (pt && pt.otp_verified) { // a returning patient: same OTP step, but it logs in instead of registering again
      const devOtp = await sendOtp(client, pt.id);
      await audit(client, { role: 'patient', actor: pt.id, action: 'login_otp', entity: pt.id, outcome: 'success', reason: 'Login OTP sent' });
      await client.query('COMMIT');
      return res.json({ ok: true, patientId: pt.id, mode: 'login', devOtp: echo(devOtp) });
    }
    if (!pt) {
      const id = D.uid('PT');
      await client.query('INSERT INTO patients (id, name_bn, name_en, sex, dob, phone) VALUES ($1,$2,$3,$4,$5,$6)', [id, nameBn, nameEn || nameBn, sex || 'U', dob || null, phone]);
      pt = { id };
    }
    const devOtp = await sendOtp(client, pt.id);
    await audit(client, { role: 'patient', actor: pt.id, action: 'register_self', entity: pt.id, outcome: 'success', reason: 'OTP sent' });
    await client.query('COMMIT');
    res.json({ ok: true, patientId: pt.id, mode: 'register', devOtp: echo(devOtp) });
  } catch (e) { await client.query('ROLLBACK'); res.status(e.status || 500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

router.post('/otp/resend', async (req, res) => {
  const { patientId } = req.body || {};
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT id FROM patients WHERE id=$1', [patientId]);
    if (!rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ ok: false, error: 'Unknown patient' }); }
    const devOtp = await sendOtp(client, patientId);
    await audit(client, { role: 'patient', actor: patientId, action: 'resend_otp', entity: patientId, outcome: 'success', reason: 'OTP resent' });
    await client.query('COMMIT');
    res.json({ ok: true, devOtp: echo(devOtp) });
  } catch (e) { await client.query('ROLLBACK'); res.status(e.status || 500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

router.post('/otp/verify', async (req, res) => {
  const { patientId, code } = req.body || {};
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT * FROM otp_codes WHERE patient_id=$1 AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [patientId]);
    const o = rows[0];
    if (!o) { await client.query('ROLLBACK'); return res.status(400).json({ ok: false, error: 'No OTP pending - request a new one' }); }
    if (new Date(o.expires_at) < new Date()) { await client.query('ROLLBACK'); return res.status(400).json({ ok: false, error: 'OTP expired - request a new one' }); }
    if (o.attempts >= MAX_ATTEMPTS) { await client.query('ROLLBACK'); return res.status(400).json({ ok: false, error: 'Too many attempts - request a new OTP' }); }
    const attempts = o.attempts + 1;
    if (D.sha256('OTP|' + String(code || '').trim()) !== o.code_hash) {
      await client.query('UPDATE otp_codes SET attempts=$1 WHERE id=$2', [attempts, o.id]);
      await audit(client, { role: 'patient', actor: patientId, action: 'verify_otp', entity: patientId, outcome: 'error', reason: `Wrong OTP (${MAX_ATTEMPTS - attempts} left)` });
      await client.query('COMMIT');
      return res.status(400).json({ ok: false, error: `Wrong OTP (${MAX_ATTEMPTS - attempts} attempts left)` });
    }
    await client.query('UPDATE otp_codes SET consumed_at=now(), attempts=$1 WHERE id=$2', [attempts, o.id]);
    await client.query('UPDATE patients SET otp_verified=true WHERE id=$1', [patientId]);
    const token = await createSession(client, patientId, 'otp');
    await audit(client, { role: 'patient', actor: patientId, action: 'verify_otp', entity: patientId, outcome: 'success', reason: 'Mobile number verified' });
    await client.query('COMMIT');
    res.json({ ok: true, token });
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

module.exports = router;
