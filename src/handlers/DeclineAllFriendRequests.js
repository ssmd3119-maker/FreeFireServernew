'use strict';

const { requireAccount } = require('./_shared');
const { getRepo } = require('../db/repo');

async function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const repo = getRepo();
  const reqUids = await repo.getRequestIds(account.uid);
  for (const adder of reqUids) {
    await repo.removeRequest(account.uid, Number(adder));
  }
  ctx.logger.info(`[social] DeclineAllFriendRequests uid=${account.uid} cleared=${reqUids.length}`);
  return {};
}

module.exports = {
  endpoint: 'DeclineAllFriendRequests',
  reqType: null,
  resType: 'Empty',
  handler
};
