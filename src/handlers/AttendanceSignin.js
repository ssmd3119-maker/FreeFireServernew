'use strict';

const { requireAccount } = require('./_shared');
const events = require('../events');
const push = require('../events/push');

module.exports = {
  endpoint: 'AttendanceSignin',
  reqType: 'CSAttendanceSigninReq',
  resType: 'CSAttendanceSigninRes',
  async handler(req, ctx) {
    const account = requireAccount(ctx);
    if (!account) return {};
    const signed = events.signIn(account);
    if (!signed) return { sign_id: 0 };
    ctx.savePlayer();
    await push.wallet(account, ctx.logger);
    ctx.logger.info(`[events] uid=${account.uid} signed day ${signed.day}: ${JSON.stringify(signed.rewards)}`);
    return { sign_id: signed.day };
  }
};
