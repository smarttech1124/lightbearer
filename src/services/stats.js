'use strict';

const { prisma } = require('../db');
const config = require('../config');
const { groupStats } = require('./groups');
const notifications = require('./notifications');

const P = prisma.participant;

async function dashboard() {
  const [total, checkedIn, male, female, workers, byDeptRaw, groups, notifStats] = await Promise.all([
    P.count(),
    P.count({ where: { checked_in: true } }),
    P.count({ where: { gender: 'Male' } }),
    P.count({ where: { gender: 'Female' } }),
    P.count({ where: { is_worker: true } }),
    P.groupBy({ by: ['department'], where: { is_worker: true }, _count: { _all: true } }),
    groupStats(),
    notifications.stats(),
  ]);

  const departments = byDeptRaw
    .map((d) => ({ department: d.department || '(none)', n: d._count._all }))
    .sort((a, b) => b.n - a.n);

  return { total, checkedIn, male, female, workers, groups, departments, notifications: notifStats };
}

async function publicCounters() {
  return { registered: await P.count() };
}

module.exports = { dashboard, publicCounters };
