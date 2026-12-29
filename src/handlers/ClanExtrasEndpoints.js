'use strict';

/**
 * Clan Race, Lucky Bag, News, Deputy Captain, Badge & Social/Auth misc HTTP endpoints
 * (dump.cs ServiceMessageTypeHTTP 30, 203-204, 244-246, 249, 303, 356-357, 382).
 * Schemas verified against protocol/protos/proto.proto.
 */

const { requireAccount } = require('./_shared');

function getClanRaceInfo(reqObj, ctx) {
  requireAccount(ctx);
  return {
    stage: 0,
    is_open: false,
    rewards: [],
    race_point: 0,
    latest_race_week_id: 0,
    exchange_info: []
  };
}

function claimClanRaceAward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getClanLuckyBagsInfo(reqObj, ctx) {
  requireAccount(ctx);
  return {
    lucky_bags: [],
    draws: [],
    big_lucky_bags: [],
    drew_big_lucky_bags: [],
    total_points: 0,
    countdown_to_this_cycle: 0,
    is_reach_max_draw_num: false,
    batch_draw_lucky_bag_max_counts: 0
  };
}

function drawClanLuckyBag(reqObj, ctx) {
  const account = requireAccount(ctx);
  return {
    account_id: Number((account && account.uid) || 0),
    bag_id: Number((reqObj && reqObj.bag_id) || 0),
    awarded_points: 0,
    total_points: 0,
    is_double: false
  };
}

function batchDrawClanLuckyBag(reqObj, ctx) {
  requireAccount(ctx);
  return {
    result_infos: [],
    awarded_points: 0,
    total_points: 0,
    is_double: false,
    is_reach_max_draw_num: false,
    batch_draw_lucky_bag_max_counts: 0,
    is_reach_batch_draw_lucky_bag_max_counts: false
  };
}

function getClanNews(reqObj, ctx) {
  requireAccount(ctx);
  return { news: [] };
}

function applyForDeputyCaptain(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  ctx.logger.info(`[clan] ApplyForDeputyCaptain uid=${account.uid}`);
  return {};
}

function exchangeClanBadge(reqObj, ctx) {
  requireAccount(ctx);
  return { exchange_badge_id: 0, expire_time: 0 };
}

function getRecommendedPlayersByCondition(reqObj, ctx) {
  requireAccount(ctx);
  return { recommend_player_list: [], is_search_result: false };
}

function updateAuthInspect(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  account.inspect_visible = Boolean(reqObj && reqObj.is_visible);
  ctx.savePlayer();
  return {};
}

function activateAccount(reqObj, ctx) {
  requireAccount(ctx);
  return reqObj || {};
}

module.exports = {
  endpoints: [
    { endpoint: 'GetClanRaceInfo', reqType: 'CSClanIDReq', resType: 'CSGetClanRaceInfoRes', handler: getClanRaceInfo },
    { endpoint: 'ClaimClanRaceAward', reqType: 'CSClanIDReq', resType: 'Empty', handler: claimClanRaceAward },
    { endpoint: 'GetClanLuckyBagsInfo', reqType: 'CSClanIDReq', resType: 'CSGetClanLuckyBagInfoRes', handler: getClanLuckyBagsInfo },
    { endpoint: 'DrawClanLuckyBag', reqType: 'CSDrawClanLuckyBagReq', resType: 'CSDrawClanLuckyBagRes', handler: drawClanLuckyBag },
    { endpoint: 'BatchDrawClanLuckyBag', reqType: 'CSBatchDrawClanLuckyBagReq', resType: 'CSBatchDrawClanLuckyBagRes', handler: batchDrawClanLuckyBag },
    { endpoint: 'GetClanNews', reqType: 'CSGetClanNewsReq', resType: 'CSClanNewsRes', handler: getClanNews },
    { endpoint: 'ApplyForDeputyCaptain', reqType: null, resType: 'Empty', handler: applyForDeputyCaptain },
    { endpoint: 'ExchangeClanBadge', reqType: 'CSExchangeClanBadgeReq', resType: 'CSExchangeClanBadgeRes', handler: exchangeClanBadge },
    { endpoint: 'GetRecommendedPlayersByCondition', reqType: 'CSGetRecommandedFriendsByCdtReq', resType: 'CSGetRecommendedFriendsByCdtRes', handler: getRecommendedPlayersByCondition },
    { endpoint: 'UpdateAuthInspect', reqType: 'CSUpdateAuthOfInspectReq', resType: 'Empty', handler: updateAuthInspect },
    { endpoint: 'ActivateAccount', reqType: 'CSActivateAccountReq', resType: 'CSActivateAccountReq', handler: activateAccount }
  ]
};
