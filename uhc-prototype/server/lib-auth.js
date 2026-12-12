const crypto = require('crypto');
const pool = require('./db/pool');

const SESSION_MS = 24 * 3600e3;

async function createSession(client, patientId, method) {
  const token = crypto.randomBytes(32).toString('hex'); // a bearer credential, unlike D.uid's 40-bit entity ids - needs real entropy
  await client.query('INSERT INTO sessions (token, patient_id, method, expires_at) VALUES ($1,$2,$3, now() + interval \'24 hours\')', [token, patientId, method]);
  return token;
}

// Express middleware: resolves the session from Authorization: Bearer <token> and sets req.patientId.
// The patient id NEVER comes from the request body — this is the real ABAC boundary the client-only demo could not enforce.
async function requireSession(req, res, next) {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ ok: false, error: 'Missing session token' });
  const { rows } = await pool.query('SELECT patient_id, expires_at FROM sessions WHERE token = $1', [token]);
  const s = rows[0];
  if (!s || new Date(s.expires_at) < new Date()) return res.status(401).json({ ok: false, error: 'Session expired or unknown — log in again' });
  req.patientId = s.patient_id;
  next();
}

module.exports = { createSession, requireSession, SESSION_MS };
