'use strict';

const { requireAccount } = require('./_shared');

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const targetId = Number(reqObj && reqObj.blocked_id);
  if (!Number.isSafeInteger(targetId) || targetId <= 0) return {};

  const prev = Array.isArray(account.blocked_ids) ? account.blocked_ids.map(Number) : [];
  const next = prev.filter((id) => id !== targetId);
  if (next.length !== prev.length) {
    account.blocked_ids = next;
    ctx.savePlayer();
    ctx.logger.info(`[social] CancelBlock uid=${account.uid} unblocked=${targetId}`);
  }
  return {};
}

module.exports = {
  endpoint: 'CancelBlock',
  reqType: 'CSDeleteBlockPlayerReq',
  resType: 'Empty',
  handler
};
