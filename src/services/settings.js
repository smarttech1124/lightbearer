'use strict';

const { getSetting, setSetting } = require('../db');

/** Runtime settings stored in the DB. */
async function registrationOpen() {
  return (await getSetting('registration_open', 'true')) === 'true';
}

async function setRegistrationOpen(open) {
  await setSetting('registration_open', open ? 'true' : 'false');
  return registrationOpen();
}

module.exports = { registrationOpen, setRegistrationOpen };
