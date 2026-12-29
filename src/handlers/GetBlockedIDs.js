'use strict';

const { requireAccount } = require('./_shared');

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { blocked_list: [] };

  const blocked_list = Array.isArray(account.blocked_ids)
    ? account.blocked_ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0)
    : [];
  return { blocked_list };
}

module.exports = {
  endpoint: 'GetBlockedIDs',
  reqType: 'Empty',
  resType: 'CSGetBlockedPlayerRes',
  handler
};
