const express = require('express');
const D = require('../../js/domain.js');
const pool = require('../db/pool');
const { audit } = require('../audit');
const { requireSession } = require('../lib-auth');

const router = express.Router();
const CONSENT_VERSION = 'CONSENT-DEMO-v1.2';
const digits = n => Array.from(D.rnd(n), b => b % 10).join('');

// requireSession is applied per-route (not router.use), because this router shares the /api prefix with
// booking.js's public routes (/doctors, /slots) - a blanket router.use() here would 401 those too, since
// Express runs it for every request entering this router before checking whether a route even matches.

router.post('/consent', requireSession, async (req, res) => {
  const scopes = Object.assign({ care: true, pharmacy: true, lab: true, referral: true, sms: true, research: false }, (req.body && req.body.scopes) || {});
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE consents SET status='superseded' WHERE patient_id=$1 AND status='active'`, [req.patientId]);
    const id = D.uid('CON');
    const receiptHash = D.hashOf({ id, patientId: req.patientId, version: CONSENT_VERSION, scopes });
    await client.query('INSERT INTO consents (id, patient_id, version, scopes, receipt_hash, method) VALUES ($1,$2,$3,$4,$5,$6)', [id, req.patientId, CONSENT_VERSION, scopes, receiptHash, 'app']);
    await audit(client, { role: 'patient', actor: req.patientId, action: 'give_consent', entity: req.patientId, outcome: 'success', reason: 'Consent recorded' });
    await client.query('COMMIT');
    res.json({ ok: true, consentId: id, receiptHash });
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

router.post('/nid/verify', requireSession, async (req, res) => {
  const { nid, dob } = req.body || {};
  if (!/^DEMO-NID-\d{4}$/.test(nid || '')) return res.status(400).json({ ok: false, error: 'Synthetic NID only in this prototype (format DEMO-NID-0000)' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM patients WHERE id=$1 FOR UPDATE', [req.patientId]);
    // dob::text avoids pg's date->Date parsing, which re-renders at local midnight and can shift the calendar day under toISOString()
    const { rows: nr } = await client.query('SELECT nid, dob::text AS dob, name_bn FROM nid_registry WHERE nid=$1', [nid]);
    const rec = nr[0];
    let status;
    if (!rec || rec.dob !== String(dob || '').trim()) {
      status = 'not_matched';
    } else {
      const token = D.sha256('DEMO-KEYED-TOKEN|' + nid);
      const { rows: dup } = await client.query('SELECT id FROM patients WHERE nid_token=$1 AND id<>$2', [token, req.patientId]);
      if (dup[0]) status = 'duplicate';
      else { await client.query(`UPDATE patients SET nid_token=$1, nid_masked=$2, id_status='verified', version=version+1 WHERE id=$3`, [token, '••••••' + nid.slice(-4), req.patientId]); status = 'verified'; }
    }
    await client.query('INSERT INTO nid_log (id, patient_id, status) VALUES ($1,$2,$3)', [D.uid('NIDREQ'), req.patientId, status]);
    await audit(client, { role: 'patient', actor: req.patientId, action: 'verify_nid', entity: req.patientId, outcome: status === 'verified' ? 'success' : 'error', reason: status });
    await client.query('COMMIT');
    if (status === 'not_matched') return res.status(400).json({ ok: false, error: 'NID attributes did not match - manual verification', status });
    if (status === 'duplicate') return res.status(409).json({ ok: false, error: 'Possible duplicate identity - sent to MPI review', status });
    res.json({ ok: true, status });
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

router.post('/passport/activate', requireSession, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM patients WHERE id=$1 FOR UPDATE', [req.patientId]);
    const pt = rows[0];
    if (!['verified', 'provisional'].includes(pt.id_status)) { await client.query('ROLLBACK'); return res.status(400).json({ ok: false, error: 'Identity must be verified (or provisional) first' }); }
    const healthId = pt.health_id || (pt.id_status === 'provisional' ? 'PHID-DEMO-' : 'HID-DEMO-') + digits(4) + '-' + digits(4);
    await client.query('UPDATE patients SET health_id=$1, passport_active=true WHERE id=$2', [healthId, req.patientId]);
    await audit(client, { role: 'patient', actor: req.patientId, action: 'activate_passport', entity: req.patientId, outcome: 'success', reason: healthId });
    await client.query('COMMIT');
    res.json({ ok: true, healthId });
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

router.get('/bootstrap', requireSession, async (req, res) => {
  const pt = await pool.query('SELECT id, name_bn, name_en, sex, dob::text AS dob, phone, health_id, id_status, nid_masked, passport_active, version FROM patients WHERE id=$1', [req.patientId]);
  const consent = await pool.query(`SELECT * FROM consents WHERE patient_id=$1 AND status='active'`, [req.patientId]);
  const appts = await pool.query('SELECT id, pr_id, facility_id, slot_id, start, mode, status, idem_key, token, created_at FROM appointments WHERE patient_id=$1 ORDER BY start DESC', [req.patientId]);
  res.json({ ok: true, patient: pt.rows[0], consent: consent.rows[0] || null, appointments: appts.rows });
});

module.exports = router;
