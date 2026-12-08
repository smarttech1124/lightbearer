'use strict';

const express = require('express');
const config = require('../config');
const { validateRegistration, DEPARTMENTS, GENDERS } = require('../middleware/validate');
const { registerLimiter } = require('../middleware/security');
const { register, RegistrationError } = require('../services/registration');
const participantsSvc = require('../services/participants');
const statsSvc = require('../services/stats');
const settingsSvc = require('../services/settings');
const barcode = require('../services/barcode');
const email = require('../services/email');

const router = express.Router();

function fireAndForget(promiseFactory, label) {
  Promise.resolve().then(promiseFactory).catch((err) => console.error(`[async:${label}] ${err && err.message}`));
}

function publicParticipant(p) {
  return {
    reference: p.reference,
    first_name: p.first_name,
    last_name: p.last_name,
    email: p.email,
    phone: p.phone,
    gender: p.gender,
    is_worker: !!p.is_worker,
    department: p.department,
    group_name: p.group_name,
    checked_in: !!p.checked_in,
    created_at: p.created_at,
    verify_token: p.verify_token,
  };
}

// --- Public configuration ---
router.get('/config', async (req, res) => {
  const [counters, open] = await Promise.all([statsSvc.publicCounters(), settingsSvc.registrationOpen()]);
  res.json({
    event: { name: config.event.name, groups: config.event.groups },
    departments: DEPARTMENTS,
    genders: GENDERS,
    registrationOpen: open,
    counters,
  });
});

router.get('/counters', async (req, res) => {
  res.json(await statsSvc.publicCounters());
});

// --- Registration (free) ---
router.post('/register', registerLimiter, async (req, res) => {
  const v = validateRegistration(req.body);
  if (!v.ok) return res.status(422).json({ error: 'Please correct the highlighted fields.', fields: v.errors });

  let participant;
  try {
    participant = await register(v.data);
  } catch (err) {
    if (err instanceof RegistrationError) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error('[register] unexpected', err);
    return res.status(500).json({ error: 'Something went wrong creating your registration. Please try again.' });
  }

  let qr = null;
  try { qr = await barcode.qrDataUrl(participant); } catch (e) { console.error('[register] qr', e.message); }

  fireAndForget(() => email.sendRegistrationEmail(participant), 'registration-email');

  res.status(201).json({
    participant: publicParticipant(participant),
    qr,
    ticketUrl: `${config.publicBaseUrl}/ticket/${participant.verify_token}`,
  });
});

// --- Find my ticket ---
router.post('/lookup', async (req, res) => {
  const ref = String(req.body.reference || '').trim().toUpperCase();
  const mail = String(req.body.email || '').trim().toLowerCase();
  if (!ref || !mail) return res.status(400).json({ error: 'Enter both your reference and email.' });
  const p = await participantsSvc.byReference(ref);
  if (!p || p.email.toLowerCase() !== mail) {
    return res.status(404).json({ error: 'No matching registration found. Check your reference and email.' });
  }
  res.json({ token: p.verify_token, ticketUrl: `${config.publicBaseUrl}/ticket/${p.verify_token}` });
});

// --- Ticket / confirmation data ---
router.get('/ticket/:token', async (req, res) => {
  const p = await participantsSvc.byToken(req.params.token);
  if (!p) return res.status(404).json({ error: 'Ticket not found.' });
  let qr = null;
  try { qr = await barcode.qrDataUrl(p); } catch { /* ignore */ }
  res.json({ participant: publicParticipant(p), qr, event: { name: config.event.name } });
});

// --- QR image by token ---
router.get('/qr/:token.png', async (req, res) => {
  const p = await participantsSvc.byToken(req.params.token);
  if (!p) return res.status(404).send('Not found');
  try {
    const png = await barcode.qrPngBuffer(p);
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(png);
  } catch (e) {
    res.status(500).send('QR error');
  }
});

module.exports = router;
