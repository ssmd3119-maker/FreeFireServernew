'use strict';

const { requireAccount } = require('./_shared');

const MAX_BLOCKED = 200;

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const targetId = Number(reqObj && reqObj.blocked_id);
  if (!Number.isSafeInteger(targetId) || targetId <= 0 || targetId === Number(account.uid)) {
    return {};
  }

  const list = Array.isArray(account.blocked_ids)
    ? account.blocked_ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0)
    : [];
  if (!list.includes(targetId) && list.length < MAX_BLOCKED) {
    list.push(targetId);
    account.blocked_ids = list;
    ctx.savePlayer();
    ctx.logger.info(`[social] BlockPlayer uid=${account.uid} blocked=${targetId}`);
  }
  return {};
}

module.exports = {
  endpoint: 'BlockPlayer',
  reqType: 'CSBlockPlayerReq',
  resType: 'Empty',
  handler
};
