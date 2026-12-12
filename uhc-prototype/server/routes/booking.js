const express = require('express');
const D = require('../../js/domain.js');
const pool = require('../db/pool');
const { audit } = require('../audit');
const { requireSession } = require('../lib-auth');

const router = express.Router();
const pad = n => String(n).padStart(2, '0');

// Mirrors store.js's ensureSlots(): generates the next 3 days of slots for on-duty practitioners, idempotently.
async function ensureSlots(client) {
  const { rows: prs } = await client.query(`SELECT * FROM practitioners WHERE roster='on_duty'`);
  const base = new Date();
  for (const p of prs) {
    const modes = p.modes;
    for (const off of [0, 1, 2]) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + off);
      const add = async (h, m, mode) => {
        const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0, 0);
        const id = `SL-${p.id.slice(3)}-${start.getFullYear()}${pad(start.getMonth() + 1)}${pad(start.getDate())}-${pad(h)}${pad(m)}`;
        await client.query('INSERT INTO slots (id, pr_id, facility_id, start, mode) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING', [id, p.id, p.facility_id, start.toISOString(), mode]);
      };
      if (modes.includes('in_person')) for (const [h, m] of [[9, 0], [9, 30], [10, 0], [10, 30], [11, 0]]) await add(h, m, 'in_person');
      if (modes.includes('video')) for (const [h, m] of [[14, 0], [14, 30], [15, 0], [15, 30], [16, 0]]) await add(h, m, 'video');
    }
  }
}

router.get('/doctors', async (req, res) => {
  const { rows } = await pool.query(`SELECT p.*, f.name_bn AS facility_name_bn, f.name_en AS facility_name_en FROM practitioners p JOIN facilities f ON f.id=p.facility_id WHERE p.roster='on_duty' ORDER BY p.id`);
  res.json({ ok: true, doctors: rows });
});

router.get('/slots', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query(`UPDATE slots SET status='free', hold_key=NULL, hold_by=NULL, hold_until=NULL WHERE status='held' AND hold_until < now()`);
    await ensureSlots(client);
    const { prId } = req.query;
    const { rows } = await client.query(`SELECT * FROM slots WHERE status='free' AND start > now() AND ($1::text IS NULL OR pr_id=$1) ORDER BY start`, [prId || null]);
    res.json({ ok: true, slots: rows });
  } finally { client.release(); }
});

router.post('/slots/:id/hold', requireSession, async (req, res) => {
  const { holdKey } = req.body || {};
  if (!holdKey) return res.status(400).json({ ok: false, error: 'holdKey required' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE slots SET status='free', hold_key=NULL, hold_by=NULL, hold_until=NULL WHERE status='held' AND hold_until < now()`);
    const { rows } = await client.query(
      `UPDATE slots SET status='held', hold_key=$1, hold_by=$2, hold_until=now() + interval '5 minutes'
       WHERE id=$3 AND start > now() AND (status='free' OR (status='held' AND hold_key=$1)) RETURNING *`,
      [holdKey, req.patientId, req.params.id]);
    if (!rows[0]) { await client.query('ROLLBACK'); return res.status(409).json({ ok: false, error: 'Slot no longer available', conflict: 'booking_collision' }); }
    await audit(client, { role: 'patient', actor: req.patientId, action: 'hold_slot', entity: req.params.id, outcome: 'success', reason: 'held' });
    await client.query('COMMIT');
    res.json({ ok: true, slot: rows[0] });
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

router.post('/appointments', requireSession, async (req, res) => {
  const { slotId, holdKey, idemKey } = req.body || {};
  if (!idemKey) return res.status(400).json({ ok: false, error: 'Idempotency key required' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const dup = await client.query('SELECT * FROM appointments WHERE idem_key=$1', [idemKey]);
    if (dup.rows[0]) { await client.query('COMMIT'); return res.json({ ok: true, duplicate: true, appointment: dup.rows[0] }); }
    await client.query(`UPDATE slots SET status='free', hold_key=NULL, hold_by=NULL, hold_until=NULL WHERE status='held' AND hold_until < now()`);
    const { rows: sr } = await client.query('SELECT * FROM slots WHERE id=$1 FOR UPDATE', [slotId]);
    const sl = sr[0];
    if (!sl) { await client.query('ROLLBACK'); return res.status(404).json({ ok: false, error: 'Unknown slot' }); }
    const mine = !!(holdKey && sl.status === 'held' && sl.hold_key === holdKey);
    if (!mine) {
      if (sl.status !== 'free') { await client.query('ROLLBACK'); return res.status(409).json({ ok: false, error: 'Slot was taken - authoritative slot transaction rejected this booking', conflict: 'booking_collision' }); }
      if (holdKey) { await client.query('ROLLBACK'); return res.status(409).json({ ok: false, error: 'Slot hold expired - choose again' }); }
    }
    const { rows: fr } = await client.query('SELECT * FROM facilities WHERE id=$1', [sl.facility_id]);
    const fac = fr[0];
    const tokenKey = fac.code + sl.start.toISOString().slice(0, 10) + sl.mode;
    const { rows: tsr } = await client.query(`INSERT INTO token_seq (key, seq) VALUES ($1,1) ON CONFLICT (key) DO UPDATE SET seq = token_seq.seq+1 RETURNING seq`, [tokenKey]);
    const token = `${fac.code}-${sl.mode === 'video' ? 'TM' : 'OPD'}-${String(tsr[0].seq).padStart(3, '0')}`;
    const id = D.uid('APT');
    try {
      await client.query('INSERT INTO appointments (id, patient_id, pr_id, facility_id, slot_id, start, mode, idem_key, token) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, req.patientId, sl.pr_id, sl.facility_id, sl.id, sl.start, sl.mode, idemKey, token]);
    } catch (e) {
      if (e.code === '23505') { // unique_violation on idem_key: a concurrent duplicate request won the race
        const again = await client.query('SELECT * FROM appointments WHERE idem_key=$1', [idemKey]);
        await client.query('COMMIT');
        return res.json({ ok: true, duplicate: true, appointment: again.rows[0] });
      }
      throw e;
    }
    await client.query(`UPDATE slots SET status='booked', hold_key=NULL, hold_by=NULL, hold_until=NULL, appt_id=$1 WHERE id=$2`, [id, sl.id]);
    await audit(client, { role: 'patient', actor: req.patientId, action: 'book', entity: id, outcome: 'success', reason: 'Appointment confirmed' });
    await client.query('COMMIT');
    res.json({ ok: true, appointment: { id, prId: sl.pr_id, facilityId: sl.facility_id, start: sl.start, mode: sl.mode, token } });
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ ok: false, error: e.message }); }
  finally { client.release(); }
});

module.exports = router;
