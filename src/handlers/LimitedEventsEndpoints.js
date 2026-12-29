'use strict';

/**
 * Limited Events (EP, Inventory, Store read-only, Chest), Custom Event Process,
 * Completion Lottery, Manual Rewards, Festival Attendance & Misc Account Info endpoints
 * (dump.cs ServiceMessageTypeHTTP). Schemas verified against protocol/protos/proto.proto.
 * NOTE: Paid purchases and unverified reward minting are intentionally kept safe.
 */

const { requireAccount, nowSecs } = require('./_shared');

function getLimitedEventEPSetting(reqObj, ctx) {
  requireAccount(ctx);
  return { reward_descs: [] };
}

function getLimitedEventEPInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { is_purchase_ep: false, progress: 0, rewards: [], exchange_progress: 0 };
}

function claimLimitedEventEPReward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function exchangeLimitedEventEPProgress(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getLimitedEventInventorySetting(reqObj, ctx) {
  requireAccount(ctx);
  return { badge_descs: [] };
}

function getLimitedEventInventoryInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { badges: [] };
}

function claimLimitedEventSettleRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getLimitedEventStore(reqObj, ctx) {
  requireAccount(ctx);
  return { limited_event_stores: [] };
}

function getLimitedChestInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { limited_chest_info_list: [] };
}

function selectLimitedChestPrize(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { id: 0 };
  const rareId = Number((reqObj && reqObj.rare_prize_id) || 0);
  const superId = Number((reqObj && reqObj.super_rare_prize_id) || 0);
  account.limited_chest_prizes = {
    chest_id: Number((reqObj && reqObj.chest_id) || 0),
    chest_sub_id: Number((reqObj && reqObj.chest_sub_id) || 0),
    rare_prize_id: rareId,
    super_rare_prize_id: superId
  };
  ctx.savePlayer();
  return { id: rareId };
}

function getLimitedChestProbability(reqObj, ctx) {
  requireAccount(ctx);
  return { rare_pr: [], level_pr: [] };
}

function getCustomEventProcessSetting(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getCustomEventProcessInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { process: [] };
}

function getCustomEventCurrentProcess(reqObj, ctx) {
  requireAccount(ctx);
  return { cur_process: 0 };
}

function claimCustomEventProcessRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function reRandomCompletionLottery(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function completionLotteryGainItems(reqObj, ctx) {
  requireAccount(ctx);
  return { exchanged_awards: [] };
}

function getManualWeaponReward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getManualMapReward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function festivalAttendanceSignin(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (account) {
    account.festival_signin_at = nowSecs();
    ctx.savePlayer();
  }
  return { act_text1: '' };
}

function getFestivalItemInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { festival_item_id: 0, act_text1: '', act_text2: '', act_text3: '' };
}

function festivalGetRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getPBWSpecialStoreDesc(reqObj, ctx) {
  requireAccount(ctx);
  return { special_stores: [] };
}

function getActGachaInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { unlocked_pools: [], act_ids: [], act_progress: [], exchanged_reward_list: [] };
}

function getEPTreasureBoxReward(reqObj, ctx) {
  requireAccount(ctx);
  return { treasurebox_id: 0 };
}

function getGoogleRewardsDesc(reqObj, ctx) {
  requireAccount(ctx);
  return { reward_desc: [] };
}

function getNewPlayerLevelUpTaskInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { tasks: [] };
}

function initPoolLeaderboard(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function poolLeaderboardClaimReward(reqObj, ctx) {
  requireAccount(ctx);
  return { position: 0 };
}

function dailyCheckInInfo(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function playerClaimRetentionReward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function exchangeAwardWithRP(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getGiftRankReward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function mysteryBonusSpin(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

module.exports = {
  endpoints: [
    { endpoint: 'GetLimitedEventEPSetting', reqType: 'CSGetLimitedEventEPSettingReq', resType: 'CSGetLimitedEventEPSettingRes', handler: getLimitedEventEPSetting },
    { endpoint: 'GetLimitedEventEPInfo', reqType: 'CSGetLimitedEventEPInfoReq', resType: 'CSGetLimitedEventEPInfoRes', handler: getLimitedEventEPInfo },
    { endpoint: 'ClaimLimitedEventEPReward', reqType: 'CSClaimLimitedEventEPRewardReq', resType: 'Empty', handler: claimLimitedEventEPReward },
    { endpoint: 'ExchangeLimitedEventEPProgress', reqType: 'CSExchangeLimitedEventEPProgressReq', resType: 'Empty', handler: exchangeLimitedEventEPProgress },
    { endpoint: 'GetLimitedEventInventorySetting', reqType: 'CSGetLimitedEventInventorySettingReq', resType: 'CSGetLimitedEventInventorySettingRes', handler: getLimitedEventInventorySetting },
    { endpoint: 'GetLimitedEventInventoryInfo', reqType: 'CSGetLimitedEventInventoryInfoReq', resType: 'CSGetLimitedEventInventoryInfoRes', handler: getLimitedEventInventoryInfo },
    { endpoint: 'ClaimLimitedEventSettleRewards', reqType: 'CSClaimLimitedEventSettleRewardsReq', resType: 'Empty', handler: claimLimitedEventSettleRewards },
    { endpoint: 'GetLimitedEventStore', reqType: 'CSGetLimitedEventStoreReq', resType: 'CSGetLimitedEventStoreRes', handler: getLimitedEventStore },
    { endpoint: 'GetLimitedChestInfo', reqType: null, resType: 'CSGetLimitedChestInfoRes', handler: getLimitedChestInfo },
    { endpoint: 'SelectLimitedChestPrize', reqType: 'CSSelectLimitedChestPrizeReq', resType: 'CSSelectLimitedChestPrizeRes', handler: selectLimitedChestPrize },
    { endpoint: 'GetLimitedChestProbability', reqType: 'CSGetLimitedChestProbabilityReq', resType: 'CSGetLimitedChestProbabilityRes', handler: getLimitedChestProbability },
    { endpoint: 'GetCustomEventProcessSetting', reqType: 'CSGetCustomEventProcessSettingReq', resType: 'CSGetCustomEventProcessSettingRes', handler: getCustomEventProcessSetting },
    { endpoint: 'GetCustomEventProcessInfo', reqType: 'CSGetCustomEventProcessInfoReq', resType: 'CSGetCustomEventProcessInfoRes', handler: getCustomEventProcessInfo },
    { endpoint: 'GetCustomEventCurrentProcess', reqType: 'CSGetCustomEventCurrentProcessReq', resType: 'CSGetCustomEventCurrentProcessRes', handler: getCustomEventCurrentProcess },
    { endpoint: 'ClaimCustomEventProcessRewards', reqType: 'CSClaimCustomEventProcessRewardsReq', resType: 'CSClaimCustomEventProcessRewardsRes', handler: claimCustomEventProcessRewards },
    { endpoint: 'ReRandomCompletionLottery', reqType: 'CSReRandomCompletionLotteryReq', resType: 'CSLotteryRes', handler: reRandomCompletionLottery },
    { endpoint: 'CompletionLotteryGainItems', reqType: 'CSCompletionLotteryGainItemsReq', resType: 'CSCompletionLotteryGainItemsRes', handler: completionLotteryGainItems },
    { endpoint: 'GetManualWeaponReward', reqType: 'CSGetManualWeaponRewardReq', resType: 'CSGetManualWeaponRewardRes', handler: getManualWeaponReward },
    { endpoint: 'GetManualMapReward', reqType: 'CSGetManualMapRewardReq', resType: 'CSGetManualMapRewardRes', handler: getManualMapReward },
    { endpoint: 'FestivalAttendanceSignin', reqType: null, resType: 'CSFestivalAttendanceSigninRes', handler: festivalAttendanceSignin },
    { endpoint: 'GetFestivalItemInfo', reqType: null, resType: 'CSGetFestivalItemInfoRes', handler: getFestivalItemInfo },
    { endpoint: 'FestivalGetRewards', reqType: null, resType: 'Empty', handler: festivalGetRewards },
    { endpoint: 'GetPBWSpecialStoreDesc', reqType: null, resType: 'CSGetPBWSpecialStoreRes', handler: getPBWSpecialStoreDesc },
    { endpoint: 'GetActGachaInfo', reqType: 'CSGetActGachaInfoReq', resType: 'CSGetActGachaInfoRes', handler: getActGachaInfo },
    { endpoint: 'GetEPTreasureBoxReward', reqType: null, resType: 'CSGetEPTreasureBoxRewardRes', handler: getEPTreasureBoxReward },
    { endpoint: 'GetGoogleRewardsDesc', reqType: null, resType: 'CSGetGoogleRewardsDescRes', handler: getGoogleRewardsDesc },
    { endpoint: 'GetNewPlayerLevelUpTaskInfo', reqType: null, resType: 'CSGetNewPlayerLevelUpTaskInfoRes', handler: getNewPlayerLevelUpTaskInfo },
    { endpoint: 'InitPoolLeaderboard', reqType: 'CSInitPoolLeaderboardReq', resType: 'Empty', handler: initPoolLeaderboard },
    { endpoint: 'PoolLeaderboardClaimReward', reqType: 'CSPoolLeaderboardClaimRewardReq', resType: 'CSPoolLeaderboardClaimRewardRes', handler: poolLeaderboardClaimReward },
    { endpoint: 'DailyCheckInInfo', reqType: null, resType: 'CSDailyCheckInInfoRes', handler: dailyCheckInInfo },
    { endpoint: 'PlayerClaimRetentionReward', reqType: null, resType: 'Empty', handler: playerClaimRetentionReward },
    { endpoint: 'ExchangeAwardWithRP', reqType: 'CSExchangeAwardWithRPReq', resType: 'Empty', handler: exchangeAwardWithRP },
    { endpoint: 'GetGiftRankReward', reqType: 'CSGetGiftRankRewardReq', resType: 'CSGetGiftRankRewardRes', handler: getGiftRankReward },
    { endpoint: 'MysteryBonusSpin', reqType: null, resType: 'CSMysteryBonusSpinRes', handler: mysteryBonusSpin }
  ]
};
