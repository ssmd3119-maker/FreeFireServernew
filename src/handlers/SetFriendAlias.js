'use strict';

const { requireAccount } = require('./_shared');
const { handler: getFriend } = require('./GetFriend');

const MAX_ALIASES = 200;
const MAX_ALIAS_LEN = 32;

async function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { friends: [], star_friends: [], friends_alias_info: [] };

  const friendId = Number(reqObj && reqObj.friend_id);
  const alias = String((reqObj && reqObj.alias) || '').trim().slice(0, MAX_ALIAS_LEN);
  if (Number.isSafeInteger(friendId) && friendId > 0 && friendId !== Number(account.uid)) {
    account.friend_aliases = account.friend_aliases && typeof account.friend_aliases === 'object'
      ? { ...account.friend_aliases }
      : {};
    if (!alias) {
      delete account.friend_aliases[String(friendId)];
    } else if (account.friend_aliases[String(friendId)] != null || Object.keys(account.friend_aliases).length < MAX_ALIASES) {
      account.friend_aliases[String(friendId)] = alias;
    }
    ctx.savePlayer();
    ctx.logger.info(`[social] SetFriendAlias uid=${account.uid} friend=${friendId}`);
  }
  return getFriend({}, ctx);
}

module.exports = {
  endpoint: 'SetFriendAlias',
  reqType: 'CSSetFriendAliasReq',
  resType: 'AccountFriendRes',
  handler
};
