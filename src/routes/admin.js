'use strict';

const express = require('express');
const config = require('../config');
const { requireAuth, requireRole } = require('../middleware/auth');
const { prisma } = require('../db');
const participantsSvc = require('../services/participants');
const statsSvc = require('../services/stats');
const { groupStats } = require('../services/groups');
const notifications = require('../services/notifications');
const audit = require('../services/audit');
const exporter = require('../services/export');
const admins = require('../services/admins');
const email = require('../services/email');
const settingsSvc = require('../services/settings');
const { isEmail } = require('../utils/helpers');

const router = express.Router();
router.use(requireAuth);

function fireAndForget(fn, label) {
  Promise.resolve().then(fn).catch((e) => console.error(`[async:${label}] ${e && e.message}`));
}

function searchOpts(q) {
  return {
    q: q.q, gender: q.gender, worker: q.worker, department: q.department,
    group: q.group, checkedIn: q.checkedIn, sort: q.sort, dir: q.dir, page: q.page, pageSize: q.pageSize,
  };
}

// ---------- Dashboard ----------
router.get('/stats', async (req, res) => {
  res.json(await statsSvc.dashboard());
});

// ---------- Participants ----------
router.get('/participants', async (req, res) => {
  res.json(await participantsSvc.search(searchOpts(req.query)));
});

router.get('/participants/:id', async (req, res) => {
  const p = await participantsSvc.byId(req.params.id);
  if (!p) return res.status(404).json({ error: 'Participant not found.' });
  const checker = p.checked_in_by ? admins.publicView(await admins.byId(p.checked_in_by)) : null;
  res.json({ participant: p, checker });
});

router.patch('/participants/:id', requireRole('admin', 'superadmin'), async (req, res) => {
  const p = await participantsSvc.byId(req.params.id);
  if (!p) return res.status(404).json({ error: 'Participant not found.' });
  const fields = req.body || {};
  if (fields.group_name && !config.event.groups.includes(fields.group_name)) {
    return res.status(422).json({ error: 'Invalid group.' });
  }
  if (fields.gender && !['Male', 'Female'].includes(fields.gender)) {
    return res.status(422).json({ error: 'Invalid gender.' });
  }
  const updated = await participantsSvc.update(p.id, fields);
  await audit.log({ admin: req.admin, action: 'edit_participant', entity: 'participant', entityId: p.id, details: fields, ip: req.ip });
  res.json({ participant: updated });
});

router.post('/participants/:id/checkin', async (req, res) => {
  const result = await participantsSvc.checkIn(req.params.id, req.admin.id);
  if (!result.ok) {
    const msg = { not_found: 'Participant not found.', already: 'Already checked in.' }[result.reason] || 'Check-in failed.';
    return res.status(result.reason === 'not_found' ? 404 : 409).json({ error: msg, participant: result.participant });
  }
  await audit.log({ admin: req.admin, action: 'check_in', entity: 'participant', entityId: req.params.id, ip: req.ip });
  res.json({ ok: true, participant: result.participant });
});

router.post('/participants/:id/undo-checkin', requireRole('admin', 'superadmin'), async (req, res) => {
  const updated = await participantsSvc.undoCheckIn(req.params.id);
  await audit.log({ admin: req.admin, action: 'undo_check_in', entity: 'participant', entityId: req.params.id, ip: req.ip });
  res.json({ participant: updated });
});

// ---------- Verify / check-in by token (QR scan) ----------
router.get('/verify/:token', async (req, res) => {
  const p = await participantsSvc.byToken(req.params.token);
  if (!p) return res.status(404).json({ error: 'Invalid or unknown code.' });
  res.json({ participant: p, eligible: !p.checked_in, alreadyCheckedIn: !!p.checked_in });
});

router.post('/verify/:token/checkin', async (req, res) => {
  const p = await participantsSvc.byToken(req.params.token);
  if (!p) return res.status(404).json({ error: 'Invalid or unknown code.' });
  const result = await participantsSvc.checkIn(p.id, req.admin.id);
  if (!result.ok) {
    const msg = { already: 'This participant is already checked in.' }[result.reason] || 'Check-in failed.';
    return res.status(409).json({ error: msg, participant: result.participant });
  }
  await audit.log({ admin: req.admin, action: 'check_in_qr', entity: 'participant', entityId: p.id, ip: req.ip });
  res.json({ ok: true, participant: result.participant });
});

// ---------- Groups ----------
router.get('/groups', async (req, res) => {
  const stats = await groupStats();
  let members = null;
  if (req.query.group && config.event.groups.includes(req.query.group)) {
    members = (await participantsSvc.search({ group: req.query.group, pageSize: 200, sort: 'name', dir: 'asc' })).rows;
  }
  res.json({ groups: stats, members });
});

// ---------- Notifications ----------
router.get('/notifications', async (req, res) => {
  const [recent, stats] = await Promise.all([notifications.recent(150), notifications.stats()]);
  res.json({ recent, stats });
});

router.post('/notifications/:id/retry', requireRole('admin', 'superadmin'), async (req, res) => {
  const n = await prisma.notification.findUnique({ where: { id: Number(req.params.id) } });
  if (!n) return res.status(404).json({ error: 'Notification not found.' });
  const p = n.participant_id ? await participantsSvc.byId(n.participant_id) : null;
  if (!p) return res.status(400).json({ error: 'Cannot retry: participant missing.' });
  if (n.kind !== 'registration') return res.status(400).json({ error: 'This notification type cannot be retried.' });

  fireAndForget(() => email.sendRegistrationEmail(p), 'notif-retry');
  await audit.log({ admin: req.admin, action: 'retry_notification', entity: 'notification', entityId: n.id, ip: req.ip });
  res.json({ ok: true, message: 'Retry triggered.' });
});

// ---------- Audit ----------
router.get('/audit', requireRole('superadmin'), async (req, res) => {
  res.json({ logs: await audit.recent(300) });
});

// ---------- Exports ----------
router.get('/export', requireRole('admin', 'superadmin'), async (req, res) => {
  const format = String(req.query.format || 'xlsx').toLowerCase();
  const baseOpts = { ...searchOpts(req.query), sort: req.query.sort || 'created_at', dir: req.query.dir || 'asc', pageSize: 200 };
  const first = await participantsSvc.search({ ...baseOpts, page: 1 });
  const rows = first.rows;
  for (let pg = 2; pg <= first.pages; pg++) {
    rows.push(...(await participantsSvc.search({ ...baseOpts, page: pg })).rows);
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const base = `light-bearers-registrations-${stamp}`;
  await audit.log({ admin: req.admin, action: 'export', details: { format, count: rows.length }, ip: req.ip });

  try {
    if (format === 'csv') {
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="${base}.csv"`);
      return res.send(exporter.toCsv(rows));
    }
    if (format === 'pdf') {
      const buf = await exporter.toPdf(rows, { title: req.query.group ? `Group: ${req.query.group}` : 'All participants' });
      res.set('Content-Type', 'application/pdf');
      res.set('Content-Disposition', `attachment; filename="${base}.pdf"`);
      return res.send(buf);
    }
    const buf = await exporter.toXlsx(rows);
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.set('Content-Disposition', `attachment; filename="${base}.xlsx"`);
    return res.send(Buffer.from(buf));
  } catch (e) {
    console.error('[export]', e);
    res.status(500).json({ error: 'Export failed.' });
  }
});

// ---------- Settings ----------
router.get('/settings', async (req, res) => {
  res.json({
    registrationOpen: await settingsSvc.registrationOpen(),
    event: config.event,
    mailProvider: config.mail.provider,
    mailEnabled: config.mail.enabled,
  });
});

router.post('/settings', requireRole('superadmin'), async (req, res) => {
  if ('registrationOpen' in req.body) {
    await settingsSvc.setRegistrationOpen(!!req.body.registrationOpen);
    await audit.log({ admin: req.admin, action: 'toggle_registration', details: { open: !!req.body.registrationOpen }, ip: req.ip });
  }
  res.json({ registrationOpen: await settingsSvc.registrationOpen() });
});

// ---------- Admin management ----------
router.get('/admins', requireRole('superadmin'), async (req, res) => {
  res.json({ admins: await admins.list() });
});

router.post('/admins', requireRole('superadmin'), async (req, res) => {
  const email_ = String(req.body.email || '').toLowerCase().trim();
  const name = String(req.body.name || '').trim();
  const password = String(req.body.password || '');
  const role = req.body.role || 'admin';
  if (!isEmail(email_) || !name || password.length < 8) {
    return res.status(422).json({ error: 'Provide a valid email, name, and a password of at least 8 characters.' });
  }
  if (await admins.byEmail(email_)) return res.status(409).json({ error: 'An admin with that email already exists.' });
  const a = await admins.create({ email: email_, name, password, role });
  await audit.log({ admin: req.admin, action: 'create_admin', entity: 'admin', entityId: a.id, details: { email: email_, role }, ip: req.ip });
  res.status(201).json({ admin: admins.publicView(a) });
});

router.post('/admins/:id/active', requireRole('superadmin'), async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.admin.id) return res.status(400).json({ error: 'You cannot deactivate your own account.' });
  const updated = await admins.setActive(id, !!req.body.active);
  await audit.log({ admin: req.admin, action: 'set_admin_active', entity: 'admin', entityId: id, details: { active: !!req.body.active }, ip: req.ip });
  res.json({ admin: updated });
});

module.exports = router;
