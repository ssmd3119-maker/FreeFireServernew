'use strict';

const { requireAccount } = require('./_shared');
const { handler: getFriend } = require('./GetFriend');

const MAX_STAR_FRIENDS = 20;

async function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { friends: [], star_friends: [], friends_alias_info: [] };

  const targetId = Number((reqObj && reqObj.addee) || 0);
  if (Number.isSafeInteger(targetId) && targetId > 0 && targetId !== Number(account.uid)) {
    const list = Array.isArray(account.star_friends)
      ? account.star_friends.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0)
      : [];
    if (!list.includes(targetId) && list.length < MAX_STAR_FRIENDS) {
      list.push(targetId);
      account.star_friends = list;
      ctx.savePlayer();
      ctx.logger.info(`[social] AddStarFriend uid=${account.uid} star=${targetId}`);
    }
  }
  return getFriend({}, ctx);
}

module.exports = {
  endpoint: 'AddStarFriend',
  reqType: 'CSAddStarFriendReq',
  resType: 'AccountFriendRes',
  handler
};
