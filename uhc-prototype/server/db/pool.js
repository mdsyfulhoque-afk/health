const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.PGHOST || '127.0.0.1',
  port: +(process.env.PGPORT || 55433),
  user: process.env.PGUSER || 'uhc',
  password: process.env.PGPASSWORD || 'uhc_dev_only',
  database: process.env.PGDATABASE || 'uhc',
});

module.exports = pool;
