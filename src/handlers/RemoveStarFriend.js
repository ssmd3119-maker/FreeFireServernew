'use strict';

const { requireAccount } = require('./_shared');
const { handler: getFriend } = require('./GetFriend');

async function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { friends: [], star_friends: [], friends_alias_info: [] };

  const targetId = Number((reqObj && reqObj.removee) || 0);
  if (Number.isSafeInteger(targetId) && targetId > 0) {
    const prev = Array.isArray(account.star_friends) ? account.star_friends.map(Number) : [];
    const next = prev.filter((id) => id !== targetId);
    if (next.length !== prev.length) {
      account.star_friends = next;
      ctx.savePlayer();
      ctx.logger.info(`[social] RemoveStarFriend uid=${account.uid} unstar=${targetId}`);
    }
  }
  return getFriend({}, ctx);
}

module.exports = {
  endpoint: 'RemoveStarFriend',
  reqType: 'CSRemoveStarFriendReq',
  resType: 'AccountFriendRes',
  handler
};
