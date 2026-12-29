'use strict';

/**
 * Special Friends & Mentor HTTP endpoints (dump.cs ServiceMessageTypeHTTP 206, 389-404).
 * Schemas verified against protocol/protos/proto.proto.
 */

const { requireAccount } = require('./_shared');

function getSpecialFriendsState(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { intimacy_state: [] };
  const list = Array.isArray(account.special_friends) ? account.special_friends : [];
  return { intimacy_state: list };
}

function getSpecialFriendList(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { intimacy_state: [] };
  const list = Array.isArray(account.special_friends) ? account.special_friends : [];
  return { intimacy_state: list };
}

function getAccountSpecialFriendApps(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { special_friend_request: [] };
  const reqs = Array.isArray(account.special_friend_requests) ? account.special_friend_requests : [];
  return { special_friend_request: reqs };
}

function declineSpecialFriendRequest(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const target = Number((reqObj && reqObj.friend_id) || 0);
  if (target > 0 && Array.isArray(account.special_friend_requests)) {
    account.special_friend_requests = account.special_friend_requests.filter(
      (r) => Number(r.account_id || r.applicant_id || r.friend_id || 0) !== target
    );
    ctx.savePlayer();
  }
  return {};
}

function callbackDismissSpecialFriendRequest(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const target = Number((reqObj && reqObj.friend_id) || 0);
  if (target > 0 && Array.isArray(account.special_friends)) {
    account.special_friends = account.special_friends.filter(
      (s) => Number(s.account_id || s.friend_id || 0) !== target
    );
    ctx.savePlayer();
  }
  return {};
}

function registerAsMentor(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  account.is_mentor = true;
  ctx.savePlayer();
  ctx.logger.info(`[social] RegisterAsMentor uid=${account.uid}`);
  return {};
}

function friendInvite(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  ctx.logger.info(`[social] FriendInvite uid=${account.uid}`);
  return {};
}

module.exports = {
  endpoints: [
    { endpoint: 'GetSpecialFriendsState', reqType: 'CSGetSpecialFriendsStateReq', resType: 'CSGetSpecialFriendsStateRes', handler: getSpecialFriendsState },
    { endpoint: 'GetSpecialFriendList', reqType: 'CSGetSpecialFriendListReq', resType: 'CSGetSpecialFriendListRes', handler: getSpecialFriendList },
    { endpoint: 'GetAccountSpecialFriendApps', reqType: null, resType: 'CSGetAccountSpecialFriendAppsRes', handler: getAccountSpecialFriendApps },
    { endpoint: 'DeclineSpecialFriendRequest', reqType: 'CSDeclineSpecialFriendReq', resType: 'Empty', handler: declineSpecialFriendRequest },
    { endpoint: 'CallbackDismissSpecialFriendRequest', reqType: 'CSCallbackDismissReq', resType: 'Empty', handler: callbackDismissSpecialFriendRequest },
    { endpoint: 'RegisterAsMentor', reqType: null, resType: 'Empty', handler: registerAsMentor },
    { endpoint: 'FriendInvite', reqType: 'CSFriendInviteReq', resType: 'Empty', handler: friendInvite }
  ]
};
