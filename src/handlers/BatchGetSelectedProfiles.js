'use strict';

const { getRepo } = require('../db/repo');
const { requireAccount, buildAvatarProfile } = require('./_shared');

const MAX_BATCH = 50;

async function handler(reqObj, ctx) {
  const self = requireAccount(ctx);
  if (!self) return { profiles: [] };

  const rawIds = reqObj && Array.isArray(reqObj.account_ids) ? reqObj.account_ids : [];
  const ids = [...new Set(rawIds.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))].slice(0, MAX_BATCH);
  if (!ids.length) return { profiles: [] };

  const accts = await getRepo().getByIds(ids);
  const profiles = accts.map((acc) => {
    const selectedId = Number((acc.selected_items && acc.selected_items.avatar_id) || 0);
    const list = Array.isArray(acc.profiles) ? acc.profiles : [];
    const chosen = list.find((p) => Number(p.avatar_id) === selectedId) || list[0] || { avatar_id: selectedId };
    return {
      account_id: Number(acc.uid),
      avatar_profile: buildAvatarProfile(chosen)
    };
  });

  ctx.logger.info(`[profile] BatchGetSelectedProfiles uid=${self.uid} req=${ids.length} res=${profiles.length}`);
  return { profiles };
}

module.exports = {
  endpoint: 'BatchGetSelectedProfiles',
  reqType: 'CSBatchGetProfileReq',
  resType: 'CSBatchGetProfileRes',
  handler
};
