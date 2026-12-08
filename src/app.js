'use strict';

require('express-async-errors'); // route handler rejections flow to the error middleware
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const config = require('./config');
const { ensureDefaults } = require('./db');
const admins = require('./services/admins');
const { helmetMw, apiLimiter } = require('./middleware/security');

const publicRoutes = require('./routes/public');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');

// Memoized one-time init (default settings + bootstrap admin). Safe to call on
// every request — it runs once per process, which is what serverless needs.
let _ready;
function ready() {
  if (!_ready) {
    _ready = (async () => {
      await ensureDefaults();
      const boot = await admins.ensureBootstrapAdmin();
      if (boot.created) {
        console.log(`  [setup] Bootstrap admin created: ${boot.admin.email} — change the password after first login.`);
      }
    })().catch((err) => {
      _ready = null; // allow a later request to retry init
      throw err;
    });
  }
  return _ready;
}

function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Ensure one-time init has completed before handling any request (serverless-safe).
  app.use((req, res, next) => {
    ready().then(() => next()).catch(next);
  });

  app.use(helmetMw);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  app.use('/css', express.static(path.join(config.paths.public, 'css'), { maxAge: 0, etag: true }));
  app.use('/js', express.static(path.join(config.paths.public, 'js'), { maxAge: 0, etag: true }));
  app.use('/assets', express.static(path.join(config.paths.public, 'assets'), { maxAge: '30d' }));

  app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

  app.use('/api', apiLimiter, publicRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);

  const page = (file) => (req, res) => res.sendFile(path.join(config.paths.public, file));
  app.get('/', page('index.html'));
  app.get('/ticket/:token', page('ticket.html'));
  app.get('/verify/:token', page('verify.html'));
  app.get('/find', page('find.html'));
  app.get('/admin', page('admin/index.html'));
  app.get('/admin/*', page('admin/index.html'));

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found.' });
    res.status(404).sendFile(path.join(config.paths.public, '404.html'), (err) => {
      if (err) res.status(404).send('Not found');
    });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error('[error]', err);
    if (res.headersSent) return;
    res.status(err.status || 500).json({ error: config.isProd ? 'Server error.' : err.message });
  });

  return app;
}

// A shared singleton app, used both by the long-running server and the
// serverless handler (api/index.js).
const app = createApp();

// IMPORTANT: export the Express app itself as the default export (module.exports
// is a function / request handler). Some hosts (e.g. Vercel) build this file
// directly as a serverless function and require the default export to be a
// function or server. Named helpers are attached as properties for the rest of
// the codebase (server.js, api/index.js).
module.exports = app;
module.exports.app = app;
module.exports.createApp = createApp;
module.exports.ready = ready;
