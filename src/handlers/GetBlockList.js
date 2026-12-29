'use strict';

const { getRepo } = require('../db/repo');
const { requireAccount, buildAccountInfoBasic } = require('./_shared');

async function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { infos: [] };

  const ids = Array.isArray(account.blocked_ids)
    ? account.blocked_ids.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0)
    : [];
  if (!ids.length) return { infos: [] };

  const infos = (await getRepo().getByIds(ids)).map((other) => buildAccountInfoBasic(other));
  ctx.logger.info(`[social] GetBlockList uid=${account.uid} count=${infos.length}`);
  return { infos };
}

module.exports = {
  endpoint: 'GetBlockList',
  reqType: null,
  resType: 'AccountInfoBasicBundleRes',
  handler
};
