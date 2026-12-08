'use strict';

const config = require('./src/config');
const { prisma } = require('./src/db');
const { app, ready } = require('./src/app');

function banner() {
  console.log([
    '',
    '  ✦  LIGHT BEARERS — Picnic Registration Portal',
    '  ' + '─'.repeat(46),
    `     Event        : ${config.event.name}`,
    `     URL          : ${config.publicBaseUrl}`,
    `     Admin portal : ${config.publicBaseUrl}/admin`,
    `     Registration : FREE (no payment)`,
    `     Database     : PostgreSQL (Prisma)`,
    `     Email         : ${config.mail.provider === 'resend' ? 'Resend' : 'console mode (not delivering)'}`,
    '',
  ].join('\n'));
}

async function main() {
  try {
    await prisma.$connect();
  } catch (err) {
    console.error('\n  [fatal] Could not connect to the database (DATABASE_URL).');
    console.error('  ' + err.message + '\n');
    process.exit(1);
  }

  await ready(); // default settings + bootstrap admin

  if (config.security.jwtSecretIsEphemeral) {
    console.warn('  [warn] JWT_SECRET is not set — using an ephemeral secret. Admin sessions reset on restart. Set JWT_SECRET for production.');
  }

  const server = app.listen(config.port, () => {
    banner();
    console.log(`  Server listening on port ${config.port}\n`);
  });

  const shutdown = (sig) => {
    console.log(`\n  ${sig} received — shutting down...`);
    server.close(async () => {
      await prisma.$disconnect().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[startup] fatal', err);
  process.exit(1);
});
