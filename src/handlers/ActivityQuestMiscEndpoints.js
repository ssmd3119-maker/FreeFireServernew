'use strict';

/**
 * Activity, Bingo, Quests, Treasure Box, Pool Leaderboard & Profile/Client Misc HTTP endpoints
 * (dump.cs ServiceMessageTypeHTTP). Schemas verified against protocol/protos/proto.proto.
 * NOTE: Reward/currency grants are kept safe (no unverified free item or currency minting).
 */

const { requireAccount } = require('./_shared');

function getBingoRewardsInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { rewards: [] };
}

function flipBingo(reqObj, ctx) {
  requireAccount(ctx);
  return { activity_id: Number((reqObj && reqObj.activity_id) || 0), rewards: [] };
}

function getBingoRewards(reqObj, ctx) {
  requireAccount(ctx);
  return { id: Number((reqObj && reqObj.id) || 0) };
}

function finishBingoActivity(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function activityTrigger(reqObj, ctx) {
  requireAccount(ctx);
  return reqObj || {};
}

function getTreasureBox(reqObj, ctx) {
  requireAccount(ctx);
  return { boxes: [], crates: [] };
}

function getTreasureBoxPR(reqObj, ctx) {
  requireAccount(ctx);
  return { rare_pr: [], item_pr: [], award_type_pr: [] };
}

function getDailyQuestRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getEPSubscriptionBonusStatus(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getWeeklyChallengeProcessRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getGiftRankRewardInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { receiver_rewarded_list: [], giver_rewarded_list: [] };
}

function getWinnerTakesAllInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  return {
    account_id: Number((account && account.uid) || 0),
    match_num: 0,
    last_update_at: 0,
    refresh_at: 0
  };
}

function getMysteryBonusProbability(reqObj, ctx) {
  requireAccount(ctx);
  return { mystery_bonus_prs: [] };
}

function getInGameBonusPR(reqObj, ctx) {
  requireAccount(ctx);
  return { rare_pr: [], item_pr: [], award_type_pr: [] };
}

function getBigEventTokenTipsDesc(reqObj, ctx) {
  requireAccount(ctx);
  return { descs: [] };
}

function newbieChoice(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  account.newbie_choice = Number((reqObj && reqObj.choice) || 0);
  ctx.savePlayer();
  return {};
}

function getFullscreenCg(reqObj, ctx) {
  requireAccount(ctx);
  return { fullscreen_cgs: [] };
}

function getMVPInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { process: [] };
}

function getWeaponSkinUpgrade(reqObj, ctx) {
  requireAccount(ctx);
  return { weapon_skin_upgrade_desc: [] };
}

function getLinkEquipSet(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getPoolLeaderboard(reqObj, ctx) {
  requireAccount(ctx);
  return { players_info: [] };
}

function getPoolLeaderboardSetting(reqObj, ctx) {
  requireAccount(ctx);
  return { reward: [] };
}

function getPoolLeaderboardClaimedReward(reqObj, ctx) {
  requireAccount(ctx);
  return { claimed: false };
}

function networkLogEvent(reqObj, ctx) {
  return {};
}

function settingsEndpoint(reqObj, ctx) {
  return {};
}

function uploadEndpoint(reqObj, ctx) {
  return {};
}

module.exports = {
  endpoints: [
    { endpoint: 'GetBingoRewardsInfo', reqType: null, resType: 'CSGetBingoRewardsInfoRes', handler: getBingoRewardsInfo },
    { endpoint: 'FlipBingo', reqType: 'CSFlipBingoReq', resType: 'CSFlipBingoRes', handler: flipBingo },
    { endpoint: 'GetBingoRewards', reqType: 'CSGetBingoRewardsReq', resType: 'CSGetBingoRewardsRes', handler: getBingoRewards },
    { endpoint: 'FinishBingoActivity', reqType: 'CSFinishBingoActivityReq', resType: 'Empty', handler: finishBingoActivity },
    { endpoint: 'ActivityTrigger', reqType: 'CSActivityTriggerReq', resType: 'CSActivityTriggerReq', handler: activityTrigger },
    { endpoint: 'GetTreasureBox', reqType: null, resType: 'CSGetTreasureBoxRes', handler: getTreasureBox },
    { endpoint: 'GetTreasureBoxPR', reqType: 'CSGetTreasureBoxPRReq', resType: 'CSGetTreasureBoxPRRes', handler: getTreasureBoxPR },
    { endpoint: 'GetDailyQuestRewards', reqType: 'CSGetDailyQuestRewardsReq', resType: 'CSGetDailyQuestRewardsRes', handler: getDailyQuestRewards },
    { endpoint: 'GetEPSubscriptionBonusStatus', reqType: null, resType: null, handler: getEPSubscriptionBonusStatus },
    { endpoint: 'GetWeeklyChallengeProcessRewards', reqType: 'CSGetWeeklyProcessRewardsReq', resType: 'CSGetWeeklyProcessRewardsRes', handler: getWeeklyChallengeProcessRewards },
    { endpoint: 'GetGiftRankRewardInfo', reqType: 'CSGetGiftRankRewardInfoReq', resType: 'CSGetGiftRankRewardInfoRes', handler: getGiftRankRewardInfo },
    { endpoint: 'GetWinnerTakesAllInfo', reqType: null, resType: 'CSGetWinnerTakesAllInfoRes', handler: getWinnerTakesAllInfo },
    { endpoint: 'GetMysteryBonusProbability', reqType: null, resType: 'CSGetMysteryBonusProbabilityRes', handler: getMysteryBonusProbability },
    { endpoint: 'GetInGameBonusPR', reqType: 'CSGetInGameBonusPRReq', resType: 'CSGetInGameBonusPRRes', handler: getInGameBonusPR },
    { endpoint: 'GetBigEventTokenTipsDesc', reqType: 'CSGetBigEventTokenTipsDescReq', resType: 'CSGetBigEventTokenTipsDescRes', handler: getBigEventTokenTipsDesc },
    { endpoint: 'NewbieChoice', reqType: 'CSNewbieChoiceReq', resType: 'Empty', handler: newbieChoice },
    { endpoint: 'GetFullscreenCg', reqType: null, resType: 'CSGetFullscreenCgRes', handler: getFullscreenCg },
    { endpoint: 'GetMVPInfo', reqType: null, resType: 'CSGetMVPInfoRes', handler: getMVPInfo },
    { endpoint: 'GetWeaponSkinUpgrade', reqType: 'CSGetWeaponSkinUpgradeReq', resType: 'CSGetWeaponSkinUpgradeRes', handler: getWeaponSkinUpgrade },
    { endpoint: 'GetLinkEquipSet', reqType: null, resType: 'CSGetLinkEquipSetRes', handler: getLinkEquipSet },
    { endpoint: 'GetPoolLeaderboard', reqType: 'CSGetPoolLeaderboardReq', resType: 'CSGetPoolLeaderboardRes', handler: getPoolLeaderboard },
    { endpoint: 'GetPoolLeaderboardSetting', reqType: 'CSGetPoolLeaderboardSettingReq', resType: 'CSGetPoolLeaderboardSettingRes', handler: getPoolLeaderboardSetting },
    { endpoint: 'GetPoolLeaderboardClaimedReward', reqType: 'CSGetPoolLeaderboardClaimedRewardReq', resType: 'CSGetPoolLeaderboardClaimedRewardRes', handler: getPoolLeaderboardClaimedReward },
    { endpoint: 'NetworkLogEvent', reqType: null, resType: 'Empty', handler: networkLogEvent },
    { endpoint: 'Settings', reqType: null, resType: null, handler: settingsEndpoint },
    { endpoint: 'Upload', reqType: null, resType: 'Empty', handler: uploadEndpoint }
  ]
};
