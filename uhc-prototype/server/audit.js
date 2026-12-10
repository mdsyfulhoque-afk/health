const D = require('../js/domain.js');
const pool = require('./db/pool');

const CHAIN_LOCK_ID = 847362910; // arbitrary constant: serializes read-last-hash-then-insert across concurrent requests

// Mirrors store.js's audit() (same D.chainEntry hash chain), but against the DB-enforced append-only table.
// Must run inside the caller's transaction: the advisory xact lock is held until that transaction commits,
// so two concurrent requests can never both read the same prev_hash and fork the chain (a fork, once committed,
// cannot be repaired - the table is append-only).
async function audit(client, { role, actor, action, entity, outcome, reason }) {
  await client.query('SELECT pg_advisory_xact_lock($1)', [CHAIN_LOCK_ID]);
  const { rows } = await client.query('SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1');
  const prevHash = rows[0] ? rows[0].hash : 'GENESIS';
  const entry = D.chainEntry(prevHash, { role, actor, action, entity: String(entity), outcome, reason: String(reason || '').slice(0, 220) });
  await client.query(
    'INSERT INTO audit_log (role, actor, action, entity, outcome, reason, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [entry.role, entry.actor, entry.action, entry.entity, entry.outcome, entry.reason, entry.prevHash, entry.hash]
  );
}

async function verifyAuditChain() {
  const { rows } = await pool.query('SELECT role, actor, action, entity, outcome, reason, prev_hash AS "prevHash", hash FROM audit_log ORDER BY id ASC');
  return D.verifyChain(rows);
}

module.exports = { audit, verifyAuditChain };
