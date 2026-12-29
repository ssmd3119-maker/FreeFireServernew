/** EPPurchaseBadge (CSEPPurchaseBadgeReq -> CSEPPurchaseBadgeRes) */
'use strict';

const { requireAccount } = require('./_shared');
const push = require('../events/push');
const { ensureCurrentBadge, CURRENT_BADGE_ID, CURRENT_EP_EVENT_ID, addCurrentBadges, noteBadgesBought } = require('../ep/badges');

// Diamonds per medal. The game shows its own price from a table that the server does not have, so the
// price is a setting (EP_BADGE_PRICE in .env, 10 if unset).
const PRICE = Math.max(0, Math.floor(Number(process.env.EP_BADGE_PRICE ?? 10) || 0));
const MAX_PER_PURCHASE = 1000;

async function handleEPPurchaseBadge(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const requested = Number(reqObj && reqObj.count || 0);
  const count = Number.isSafeInteger(requested) && requested > 0 ? requested : 0;
  if (count > MAX_PER_PURCHASE) {
    ctx.ret = 1;
    return {};
  }
  if (count > 0) {
    const cost = count * PRICE;
    const gems = Math.max(0, Number(account.gems || 0));
    if (gems < cost) {
      ctx.ret = 1;
      ctx.logger.warn(`[EPPurchaseBadge] uid=${account.uid} count=${count} refused: ${gems} of ${cost} diamonds`);
      return {};
    }
    if (cost > 0) {
      account.gems = gems - cost;
      if (!account.wallet || typeof account.wallet !== 'object') account.wallet = {};
      account.wallet.gems = account.gems;
    }
    noteBadgesBought(account, count);
    const total = addCurrentBadges(account, count);
    account.ep_badge_id = CURRENT_BADGE_ID;
    account.ep_event_id = CURRENT_EP_EVENT_ID;
    ctx.savePlayer();
    await push.balance(account, ctx.logger);
    await push.medals(account, ctx.logger);
    ctx.logger.info(`[EPPurchaseBadge] uid=${account.uid} count=${count} cost=${cost} total=${total} badge=${CURRENT_BADGE_ID}`);
  } else {
    const s = ensureCurrentBadge(account);
    if (s.changed) ctx.savePlayer();
  }
  return {};
}

module.exports = {
  endpoint: 'EPPurchaseBadge',
  reqType: 'CSEPPurchaseBadgeReq',
  resType: 'CSEPPurchaseBadgeRes',
  handler: handleEPPurchaseBadge
};
