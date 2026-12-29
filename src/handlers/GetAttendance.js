'use strict';

// The daily login reward calendar the lobby asks for at every login. The game does not send a
// sign-in or claim request here, so logging in signs the day and takes the finished missions.

const { requireAccount } = require('./_shared');
const events = require('../events');
const ep = require('../ep/missions');
const push = require('../events/push');

module.exports = {
  endpoint: 'GetAttendance',
  reqType: 'CSGetAttendanceReq',
  resType: 'GetAttendanceRes',
  async handler(req, ctx) {
    const account = requireAccount(ctx);
    if (!account) return {};
    const signed = events.signIn(account);
    const done = events.collect(account);
    const pass = ep.login(account);
    if (signed || done.ids.length || pass.ids.length) {
      ctx.savePlayer();
      if (pass.ids.length) {
        await push.medals(account, ctx.logger);
        await push.items(account.uid, pass.items, ctx.logger);
      }
      await push.balance(account, ctx.logger);
      const won = [...((signed && signed.rewards.items) || []), ...done.awards.items].map((i) => i.id);
      await push.items(account.uid, [...new Set(won)].map((id) =>
        [id, account.backpack.items.find((v) => Number(v.id) === id).cnt]), ctx.logger);
      try {
        if (done.infos.length) await push.activities(account.uid, done.infos);
      } catch (e) {
        ctx.logger.warn(`[events] progress push failed: ${e.message}`);
      }
      ctx.logger.info(`[events] uid=${account.uid} login: day ${signed ? signed.day : '-'} signed, missions ${done.ids.join(',') || '-'} collected, pass missions ${pass.ids.join(',') || '-'}`);
    }
    return { attendance_res: events.attendance(account) };
  }
};
