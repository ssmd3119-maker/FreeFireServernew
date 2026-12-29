'use strict';

const { requireAccount } = require('./_shared');
const { handler: getFriend } = require('./GetFriend');

async function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { friends: [], star_friends: [], friends_alias_info: [] };

  const friendId = Number(reqObj && reqObj.friend_id);
  if (Number.isSafeInteger(friendId) && friendId > 0 && account.friend_aliases && account.friend_aliases[String(friendId)] != null) {
    delete account.friend_aliases[String(friendId)];
    ctx.savePlayer();
    ctx.logger.info(`[social] RemoveFriendAlias uid=${account.uid} friend=${friendId}`);
  }
  return getFriend({}, ctx);
}

module.exports = {
  endpoint: 'RemoveFriendAlias',
  reqType: 'CSRemoveFriendAliasReq',
  resType: 'AccountFriendRes',
  handler
};
