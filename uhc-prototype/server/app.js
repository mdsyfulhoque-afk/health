const express = require('express');
const fs = require('fs');
const path = require('path');
const authRoutes = require('./routes/auth');
const identityRoutes = require('./routes/identity'); // also serves /api/bootstrap
const bookingRoutes = require('./routes/booking');
const { verifyAuditChain } = require('./audit');

const ROOT = path.join(__dirname, '..');
// Matches inside the CSP <meta> itself: a comment above it also says connect-src 'none', and rewriting that one instead was a real bug.
const CSP_META = /(<meta http-equiv="Content-Security-Policy" content="[^"]*)connect-src 'none'/, UI_TAG = '<script src="js/ui.js"></script>';

// The on-disk index.html stays the zero-network demo. Only the copy this server hands out may talk to it:
// connect-src becomes 'self' (this origin only), and js/live.js is loaded before ui.js.
function liveIndexHtml() {
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  if (!CSP_META.test(src) || !src.includes(UI_TAG)) throw new Error('index.html no longer has the CSP/script markers live mode rewrites');
  return src.replace(CSP_META, "$1connect-src 'self'").replace(UI_TAG, '<script src="js/live.js"></script>\n' + UI_TAG);
}

function createApp() {
  const app = express();
  const indexHtml = liveIndexHtml(); // throws at boot, not on first request
  // DNS-rebinding guard: we only ever listen on loopback, so any other Host is a foreign page reaching in (with OTP echo on, that is a login)
  app.use((req, res, next) => (['127.0.0.1', 'localhost'].includes(req.hostname) ? next() : res.status(421).json({ ok: false, error: 'Misdirected request' })));
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  app.use('/api', identityRoutes);
  app.use('/api', bookingRoutes);
  app.get('/api/audit/verify', async (req, res) => { res.json(await verifyAuditChain()); });
  // Allowlist, not the prototype root: server/ (DB password, compose file, node_modules) and tests/ must not be served.
  app.get(['/', '/index.html'], (req, res) => res.type('html').send(indexHtml));
  app.use('/js', express.static(path.join(ROOT, 'js')));
  app.use('/css', express.static(path.join(ROOT, 'css')));
  app.use('/smoke', express.static(path.join(__dirname, 'public')));
  app.use((err, req, res, next) => { console.error(err); res.status(500).json({ ok: false, error: 'Internal error' }); }); // eslint-disable-line no-unused-vars
  return app;
}

module.exports = createApp;
