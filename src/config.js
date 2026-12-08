'use strict';

const path = require('path');
const crypto = require('crypto');
require('dotenv').config();

function int(v, def) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : def;
}

const ROOT = path.resolve(__dirname, '..');

// Prefer an explicit PUBLIC_BASE_URL, then platform-provided URLs (Render, Vercel), then localhost.
const vercelUrl = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '';
const baseUrl = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || vercelUrl || 'http://localhost:4000';

const config = {
  env: process.env.NODE_ENV || 'development',
  isProd: (process.env.NODE_ENV || 'development') === 'production',
  port: int(process.env.PORT, 4000),
  publicBaseUrl: baseUrl.replace(/\/+$/, ''),

  paths: {
    root: ROOT,
    public: path.join(ROOT, 'public'),
  },

  security: {
    jwtSecret: process.env.JWT_SECRET && process.env.JWT_SECRET !== 'change-me-to-a-long-random-string'
      ? process.env.JWT_SECRET
      : crypto.randomBytes(48).toString('hex'), // ephemeral fallback (dev only)
    jwtSecretIsEphemeral: !process.env.JWT_SECRET || process.env.JWT_SECRET === 'change-me-to-a-long-random-string',
    sessionHours: int(process.env.ADMIN_SESSION_HOURS, 12),
  },

  bootstrapAdmin: {
    email: (process.env.ADMIN_EMAIL || 'admin@lightbearers.org').toLowerCase().trim(),
    password: process.env.ADMIN_PASSWORD || 'ChangeMe!2026',
    name: process.env.ADMIN_NAME || 'Lead Administrator',
  },

  event: {
    name: process.env.EVENT_NAME || 'Light Bearers Picnic Hangout',
    groups: (process.env.GROUPS || 'Lighters,Bearers,Anchors,Trailblazers')
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean),
  },

  mail: {
    // Resend. Set RESEND_API_KEY to send real email; otherwise console mode.
    resendKey: process.env.RESEND_API_KEY || '',
    from: process.env.MAIL_FROM || 'Light Bearers Picnic <onboarding@resend.dev>',
    get provider() {
      return this.resendKey ? 'resend' : 'console';
    },
    get enabled() {
      return this.provider !== 'console';
    },
  },
};

module.exports = config;
