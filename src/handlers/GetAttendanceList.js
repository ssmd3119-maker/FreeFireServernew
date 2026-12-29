'use strict';

const { requireAccount } = require('./_shared');
const events = require('../events');

module.exports = {
  endpoint: 'GetAttendanceList',
  reqType: null,
  resType: 'CSGetAttendanceListRes',
  handler(req, ctx) {
    const account = requireAccount(ctx);
    return account ? events.attendance(account) : {};
  }
};
