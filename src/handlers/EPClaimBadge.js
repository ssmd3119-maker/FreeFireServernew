'use strict';

const { requireAccount } = require('./_shared');
const { collect } = require('../ep/missions');
const push = require('../events/push');

async function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const ids = Array.isArray(reqObj && reqObj.challenge_ids)
    ? reqObj.challenge_ids.map(Number).filter((x) => Number.isSafeInteger(x) && x > 0)
    : [];

  const collected = collect(account, ids);
  if (collected.ids.length) {
    ctx.savePlayer();
    await push.balance(account, ctx.logger);
    await push.medals(account, ctx.logger);
    await push.items(account.uid, collected.items, ctx.logger);
  }

  ctx.logger.info(`[EPClaimBadge] uid=${account.uid} challenges=${ids.join(',')} reward=${collected.badges} total=${Number(account.ep_badge_count || 0)} badge44`);
  return {};
}

module.exports = {
  endpoint: 'EPClaimBadge',
  reqType: 'CSEPClaimBadgeReq',
  resType: 'CSEPClaimBadgeRes',
  handler
};
