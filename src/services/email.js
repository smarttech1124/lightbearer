'use strict';

const config = require('../config');
const notifications = require('./notifications');
const barcode = require('./barcode');
const { escapeHtml } = require('../utils/helpers');

/* Transport: Resend → console (dev fallback) */
async function deliverResend({ from, to, subject, html, attachments }) {
  const body = { from, to: [to], subject, html };
  if (attachments && attachments.length) {
    body.attachments = attachments.map((a) => ({ filename: a.filename, content: a.buffer.toString('base64') }));
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.mail.resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`Resend ${res.status}: ${t.slice(0, 300)}`);
  }
  return res.json().catch(() => ({}));
}

async function deliver(msg) {
  if (config.mail.provider === 'resend') return deliverResend(msg);
  console.log(`[email:console] -> ${msg.to} :: ${msg.subject} (not sent; set RESEND_API_KEY to deliver)`);
  return { id: 'console' };
}

const BRAND = { navy: '#0b1437', navy2: '#16205a', gold: '#e7b43b', cream: '#f7f3ea', ink: '#1c2340', muted: '#6b7280' };

function shell(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;padding:0;background:${BRAND.cream};">
  <div style="max-width:600px;margin:0 auto;padding:24px 16px;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:${BRAND.ink};">
    <div style="background:linear-gradient(135deg,${BRAND.navy},${BRAND.navy2});border-radius:18px 18px 0 0;padding:28px;text-align:center;">
      <div style="display:inline-block;width:46px;height:46px;border-radius:50%;background:${BRAND.gold};line-height:46px;font-size:22px;color:${BRAND.navy};font-weight:800;">&#10022;</div>
      <h1 style="color:#fff;font-size:20px;margin:14px 0 2px;">${escapeHtml(config.event.name)}</h1>
      <p style="color:${BRAND.gold};font-size:12px;margin:0;letter-spacing:2px;text-transform:uppercase;">Light Bearers</p>
    </div>
    <div style="background:#fff;border:1px solid #eadfbf;border-top:none;border-radius:0 0 18px 18px;padding:28px;">
      <h2 style="font-size:18px;margin:0 0 12px;color:${BRAND.navy};">${escapeHtml(title)}</h2>
      ${bodyHtml}
      <hr style="border:none;border-top:1px solid #eee;margin:24px 0 14px;">
      <p style="font-size:12px;color:${BRAND.muted};margin:0;">Automated message from the ${escapeHtml(config.event.name)} portal.</p>
    </div>
  </div></body></html>`;
}

function detailRow(label, value) {
  return `<tr><td style="padding:8px 0;color:${BRAND.muted};font-size:13px;width:45%;">${escapeHtml(label)}</td><td style="padding:8px 0;color:${BRAND.ink};font-size:14px;font-weight:600;">${value}</td></tr>`;
}

function qrUrl(p) {
  return `${config.publicBaseUrl}/api/qr/${p.verify_token}.png`;
}

async function send({ participant, to, subject, kind, html, attachQr = false }) {
  const notifId = await notifications.create({
    participantId: participant ? participant.id : null,
    channel: 'email',
    kind,
    recipient: to,
    payload: { subject, provider: config.mail.provider },
  });

  const attachments = [];
  if (attachQr && participant) {
    try {
      const png = await barcode.qrPngBuffer(participant);
      attachments.push({ filename: `ticket-${participant.reference}.png`, buffer: png, contentType: 'image/png' });
    } catch { /* non-fatal */ }
  }

  for (let i = 0; i < 3; i++) {
    try {
      const info = await deliver({ from: config.mail.from, to, subject, html, attachments });
      await notifications.markSent(notifId);
      console.log(`[email:${config.mail.provider}] sent -> ${to} :: ${subject} (${(info && (info.id || info.messageId)) || 'ok'})`);
      return { ok: true, notifId };
    } catch (err) {
      if (i === 2) {
        await notifications.markFailed(notifId, err);
        console.error(`[email] FAILED -> ${to} :: ${subject} :: ${err.message}`);
        return { ok: false, notifId, error: err };
      }
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
}

async function sendRegistrationEmail(participant) {
  const ticketUrl = `${config.publicBaseUrl}/ticket/${participant.verify_token}`;
  const body = `
    <p style="font-size:14px;line-height:1.6;">Dear ${escapeHtml(participant.first_name)}, your registration is confirmed. We can't wait to see you! &#127881;</p>
    <div style="background:${BRAND.cream};border:1px solid #eadfbf;border-radius:12px;padding:16px 18px;margin:16px 0;">
      <p style="margin:0 0 6px;color:${BRAND.muted};font-size:12px;text-transform:uppercase;letter-spacing:1px;">Your registration reference</p>
      <p style="margin:0;font-size:26px;font-weight:800;letter-spacing:2px;color:${BRAND.navy};">${escapeHtml(participant.reference)}</p>
    </div>
    <table style="width:100%;border-collapse:collapse;">
      ${detailRow('Name', escapeHtml(participant.first_name + ' ' + participant.last_name))}
      ${detailRow('Assigned Group', `<span style="color:${BRAND.gold};">${escapeHtml(participant.group_name)}</span>`)}
    </table>
    <div style="text-align:center;margin:20px 0 8px;">
      <p style="margin:0 0 10px;color:${BRAND.muted};font-size:13px;">Your event check-in code</p>
      <img src="${qrUrl(participant)}" alt="Check-in QR code" width="200" height="200" style="border:8px solid #fff;border-radius:12px;box-shadow:0 2px 10px rgba(0,0,0,.08);"/>
      <p style="margin:8px 0 0;color:${BRAND.muted};font-size:11px;">(also attached) — present this at the venue to check in.</p>
    </div>
    <div style="text-align:center;margin:18px 0 4px;">
      <a href="${escapeHtml(ticketUrl)}" style="display:inline-block;background:${BRAND.navy};color:#fff;text-decoration:none;padding:12px 26px;border-radius:999px;font-weight:600;font-size:14px;">View My Ticket &#8594;</a>
    </div>`;

  return send({
    participant,
    to: participant.email,
    subject: `✦ You're registered — ${participant.reference}`,
    kind: 'registration',
    html: shell('Registration Confirmed', body),
    attachQr: true,
  });
}

module.exports = { sendRegistrationEmail };
