if (require.main === module && process.argv.includes('--sim-sms')) process.env.UHC_SIM_SMS = '1'; // before routes read it (see routes/auth.js)
const fs = require('fs');
const path = require('path');
const pool = require('./db/pool');
const { seed } = require('./db/seed');
const createApp = require('./app');

async function ensureSchema() {
  const sql = fs.readFileSync(path.join(__dirname, 'db/schema.sql'), 'utf8');
  await pool.query(sql);
}

async function main() {
  await ensureSchema();
  await seed(pool);
  const app = createApp();
  const port = +(process.env.PORT || 8766);
  app.listen(port, '127.0.0.1', () => console.log(`uhc-prototype backend listening on 127.0.0.1:${port}${process.env.UHC_SIM_SMS === '1' ? ' (OTP echo ON: local demo only)' : ''}`));
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });

module.exports = { main, ensureSchema };
