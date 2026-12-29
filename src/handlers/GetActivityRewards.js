'use strict';

// The "Claim" button of a finished mission.

const { requireAccount } = require('./_shared');
const events = require('../events');
const push = require('../events/push');

module.exports = {
  endpoint: 'GetActivityRewards',
  reqType: 'CSGetActivityRewardsReq',
  resType: 'CSGetActivityRewardsRes',
  async handler(req, ctx) {
    const account = requireAccount(ctx);
    if (!account) return {};
    const awards = events.claim(account, req && req.activity_ids);
    ctx.savePlayer();
    if (awards.coins || awards.gems || awards.items.length) {
      await push.wallet(account, ctx.logger);
      try {
        await push.activities(account.uid, events.activityInfos(account));
      } catch (e) {
        ctx.logger.warn(`[events] progress push failed: ${e.message}`);
      }
    }
    ctx.logger.info(`[events] uid=${account.uid} claim ${JSON.stringify(req && req.activity_ids)} -> ${JSON.stringify(awards)}`);
    return { awards };
  }
};
