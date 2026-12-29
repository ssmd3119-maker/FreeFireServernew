'use strict';

/**
 * Seasonal Mini-Game HTTP endpoints (Monopoly, Anniversary, Dispatch, Bounty, MegaPunch,
 * Bermuda, MVP, Booyahday21, Booyahgo, FourSymbols, Sutorito, MocoMonth, Jumpsuit).
 * Schemas verified verbatim against protocol/protos/proto.proto.
 * NOTE: Unverified reward/currency grants are intentionally kept safe (no free minting).
 */

const { requireAccount, nowSecs } = require('./_shared');

function ensureState(account, key, init) {
  if (!account[key] || typeof account[key] !== 'object') account[key] = { ...init };
  return account[key];
}

// --- Monopoly ---
function getMonopolyConfig(reqObj, ctx) { requireAccount(ctx); return { nodes: [], events: [] }; }
function getPlayerMonopolyInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const m = ensureState(account, 'monopoly', { dice: 0, idx: 0, cycles: 0 });
  return { account_id: Number(account.uid), dice_number: Number(m.dice || 0), player_status: 0, current_index: Number(m.idx || 0), total_cycles: Number(m.cycles || 0), monopoly_board: [], events: [], buff_remain_time: 0 };
}
function monopolyRoll(reqObj, ctx) { return getPlayerMonopolyInfo(reqObj, ctx); }
function monopolyEventChoose(reqObj, ctx) { requireAccount(ctx); return { type: 0, value: 0 }; }

// --- Anniversary ---
function getAnniversaryNodesInfo(reqObj, ctx) { requireAccount(ctx); return { nodes: [] }; }
function getAnniversarySetting(reqObj, ctx) { requireAccount(ctx); return {}; }
function claimAnniversaryRewards(reqObj, ctx) { requireAccount(ctx); return {}; }

// --- Dispatch ---
function getDispatchInfo(reqObj, ctx) { requireAccount(ctx); return { avatar_dispatch_status: [], avatar_dispatch_quest: [] }; }
function executeDispatchQuest(reqObj, ctx) { requireAccount(ctx); return {}; }
function claimDispatchQuestRewards(reqObj, ctx) { requireAccount(ctx); return { critical_times: 0, exchangedAwards: [] }; }

// --- Bounty ---
function getBountySetting(reqObj, ctx) { requireAccount(ctx); return { exchange_token_tips: [], player_ratings: [] }; }
function getBountyWarmUpStatus(reqObj, ctx) { requireAccount(ctx); return { percent: 0 }; }
function getBountyInfo(reqObj, ctx) { requireAccount(ctx); return { main_percent: 0, popularity: 0, bounty_tokens: 0 }; }

// --- MegaPunch / Bermuda / MVP ---
function getMegaPunchSetting(reqObj, ctx) { requireAccount(ctx); return { monster_descs: [] }; }
function getBermudaSettings(reqObj, ctx) { requireAccount(ctx); return { bermuda_awards: [] }; }
function getBermudaInfo(reqObj, ctx) { requireAccount(ctx); return { bermudaRewardInfo: [] }; }
function claimBermudaAward(reqObj, ctx) { requireAccount(ctx); return {}; }
function getMVPSetting(reqObj, ctx) { requireAccount(ctx); return { process_reward_info: [] }; }
function claimMVPProcessRewards(reqObj, ctx) { requireAccount(ctx); return {}; }

// --- Booyahday21 / Booyahgo ---
function getBooyahday21Setting(reqObj, ctx) { requireAccount(ctx); return { process_reward_info: [] }; }
function getBooyahday21Info(reqObj, ctx) { requireAccount(ctx); return { claimed_progress: [] }; }
function claimBooyahday21ProcessRewards(reqObj, ctx) { requireAccount(ctx); return {}; }
function getBooyahgoConfig(reqObj, ctx) { requireAccount(ctx); return { nodes: [], events: [], skull_kings: [] }; }
function getPlayerBooyahgoInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const b = ensureState(account, 'booyahgo', { idx: 0, cycles: 0, points: 0, dice: 0 });
  return { account_id: Number(account.uid), dice_number: Number(b.dice || 0), current_index: Number(b.idx || 0), total_cycles: Number(b.cycles || 0), booyahgo_board: [], events: [], buff_remain_time: 0, under_trap: false, points: Number(b.points || 0), dice_count: Number(b.dice || 0) };
}
function booyahgoRoll(reqObj, ctx) { return getPlayerBooyahgoInfo(reqObj, ctx); }

// --- FourSymbols ---
function getFourSymbolsSetting(reqObj, ctx) { requireAccount(ctx); return { chat_descs: [], treasure_map_desc: [], sign_in_desc: [], road_desc: [] }; }
function getFourSymbolsSignInInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const s = account ? ensureState(account, 'four_symbols', { signed: false, days: 0 }) : {};
  return { id: 0, signed: Boolean(s.signed), symbol: 0, accumulated_days: Number(s.days || 0), accumulated_award_rewarded: [] };
}
function fourSymbolsSignIn(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { id: 0, signed: false, symbol: 0, accumulated_days: 0 };
  const s = ensureState(account, 'four_symbols', { signed: false, days: 0 });
  if (!s.signed) { s.signed = true; s.days = Number(s.days || 0) + 1; ctx.savePlayer(); }
  return { id: Number((reqObj && reqObj.id) || 0), signed: true, symbol: 0, accumulated_days: Number(s.days || 0) };
}
function claimFourSymbolsAccumulatedAwards(reqObj, ctx) { requireAccount(ctx); return {}; }
function getFourSymbolsRoadInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  return { account_id: Number((account && account.uid) || 0), azure_dragon_node: 0, white_tiger_node: 0, black_tortoise_node: 0, vermillion_bird_node: 0, big_prize_claimed: false };
}
function fourSymbolsRoadAdvance(reqObj, ctx) { requireAccount(ctx); return { symbol_id: Number((reqObj && reqObj.symbol_id) || 0), node_id: 0 }; }
function claimFourSymbolsRoadBigAward(reqObj, ctx) { requireAccount(ctx); return {}; }

// --- Sutorito ---
function getSutoritoSetting(reqObj, ctx) { requireAccount(ctx); return { boxing_descs: [], enemy_descs: [] }; }
function getAccountSutoritoInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const s = account ? ensureState(account, 'sutorito', { win_round: 0, enemy_stage: 1, character: 0 }) : {};
  return { win_round: Number(s.win_round || 0), enemy_stage: Number(s.enemy_stage || 1), player_health: 100, enemy_health: 100, character: Number(s.character || 0) };
}
function sutoritoAttack(reqObj, ctx) { requireAccount(ctx); return { player_damage: 0, enemy_manner: 0, enemy_damage: 0, result: 0, is_big_reward: false }; }
function sutoritoChoose(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const s = ensureState(account, 'sutorito', { win_round: 0, enemy_stage: 1, character: 0 });
  s.character = Number((reqObj && reqObj.character) || 0);
  ctx.savePlayer();
  return {};
}

// --- MocoMonth ---
function getMocoMonthSetting(reqObj, ctx) { requireAccount(ctx); return { chat_desc: [], level_desc: [], level_random_desc: [], enemy_desc: [], player_desc: [] }; }
function getMocoMonthGameInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const m = account ? ensureState(account, 'moco', { used: 0, last: 0, progress: 0 }) : {};
  return { free_times_used: Number(m.used || 0), last_free_play_time: Number(m.last || 0) };
}
function submitMocoHackGameData(reqObj, ctx) {
  const account = requireAccount(ctx);
  const m = account ? ensureState(account, 'moco', { used: 0, last: 0, progress: 0 }) : {};
  if (account) {
    m.last = nowSecs();
    m.progress = Math.max(Number(m.progress || 0), Number((reqObj && reqObj.score) || 0));
    ctx.savePlayer();
  }
  return { moco_coin_num: 0, free_times_used: Number(m.used || 0) };
}
function getMocoCurProcess(reqObj, ctx) {
  const account = requireAccount(ctx);
  const m = account ? ensureState(account, 'moco', { progress: 0 }) : {};
  return { cur_process: Number(m.progress || 0) };
}

// --- Jumpsuit ---
function getJumpsuitSetting(reqObj, ctx) { requireAccount(ctx); return { awards: [] }; }
function getJumpsuitInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { curr_amount: 0, curr_storage: 0, update_time: nowSecs(), next_reset_time: nowSecs() + 86400, rewarded_stages: [], rewarded_box_num: 0, helper_list: [], helped_list: [] };
}
function collectJumpsuitStorage(reqObj, ctx) { requireAccount(ctx); return { curr_amount: 0, curr_storage: 0, update_time: nowSecs() }; }
function claimJumpsuitStageAwards(reqObj, ctx) { requireAccount(ctx); return {}; }
function claimJumpsuitExtraBox(reqObj, ctx) { requireAccount(ctx); return {}; }
function helpJumpsuitFriend(reqObj, ctx) { requireAccount(ctx); return {}; }
function getJumpsuitFriendHelpToken(reqObj, ctx) { requireAccount(ctx); return {}; }
function putJumpsuitToken(reqObj, ctx) { requireAccount(ctx); return { curr_storage: 0, update_time: nowSecs(), put_num: 0 }; }

module.exports = {
  endpoints: [
    { endpoint: 'GetMonopolyConfig', reqType: null, resType: 'CSGetMonopolyConfigRes', handler: getMonopolyConfig },
    { endpoint: 'GetPlayerMonopolyInfo', reqType: null, resType: 'CSPlayerMonopolyInfo', handler: getPlayerMonopolyInfo },
    { endpoint: 'MonopolyRoll', reqType: 'CSMonopolyRollReq', resType: 'CSPlayerMonopolyInfo', handler: monopolyRoll },
    { endpoint: 'MonopolyEventChoose', reqType: 'CSMonopolyEventChooseReq', resType: 'CSMonopolyEventChooseRes', handler: monopolyEventChoose },
    { endpoint: 'GetAnniversaryNodesInfo', reqType: 'CSGetAnniversaryNodesInfoReq', resType: 'CSGetAnniversaryNodesInfoRes', handler: getAnniversaryNodesInfo },
    { endpoint: 'GetAnniversarySetting', reqType: null, resType: 'CSGetAnniversarySettingRes', handler: getAnniversarySetting },
    { endpoint: 'ClaimAnniversaryRewards', reqType: 'CSClaimAnniversaryRewardsReq', resType: 'CSClaimAnniversaryRewardsRes', handler: claimAnniversaryRewards },
    { endpoint: 'GetDispatchInfo', reqType: 'CSGetDispatchInfoReq', resType: 'CSGetDispatchInfoRes', handler: getDispatchInfo },
    { endpoint: 'ExecuteDispatchQuest', reqType: 'CSExecuteDispatchQuestReq', resType: 'CSExecuteDispatchQuestRes', handler: executeDispatchQuest },
    { endpoint: 'ClaimDispatchQuestRewards', reqType: 'CSClaimDispatchQuestRewardsReq', resType: 'CSClaimDispatchQuestRewardsRes', handler: claimDispatchQuestRewards },
    { endpoint: 'GetBountySetting', reqType: null, resType: 'CSGetBountySettingRes', handler: getBountySetting },
    { endpoint: 'GetBountyWarmUpStatus', reqType: null, resType: 'CSGetBountyWarmUpStatusRes', handler: getBountyWarmUpStatus },
    { endpoint: 'GetBountyInfo', reqType: null, resType: 'CSGetBountyInfoRes', handler: getBountyInfo },
    { endpoint: 'GetMegaPunchSetting', reqType: null, resType: 'CSGetMegaPunchSettingRes', handler: getMegaPunchSetting },
    { endpoint: 'GetBermudaSettings', reqType: null, resType: 'CSGetBermudaSettingsRes', handler: getBermudaSettings },
    { endpoint: 'GetBermudaInfo', reqType: null, resType: 'CSGetBermudaInfoRes', handler: getBermudaInfo },
    { endpoint: 'ClaimBermudaAward', reqType: 'CSClaimBermudaAwardReq', resType: 'CSClaimBermudaAwardRes', handler: claimBermudaAward },
    { endpoint: 'GetMVPSetting', reqType: null, resType: 'CSGetMVPSettingRes', handler: getMVPSetting },
    { endpoint: 'ClaimMVPProcessRewards', reqType: 'CSClaimMVPProcessRewardsReq', resType: 'CSClaimMVPProcessRewardsRes', handler: claimMVPProcessRewards },
    { endpoint: 'GetBooyahday21Setting', reqType: null, resType: 'CSGetBooyahday21SettingRes', handler: getBooyahday21Setting },
    { endpoint: 'GetBooyahday21Info', reqType: null, resType: 'CSGetBooyahday21InfoRes', handler: getBooyahday21Info },
    { endpoint: 'ClaimBooyahday21ProcessRewards', reqType: 'CSClaimBooyahday21ProcessRewardsReq', resType: 'CSClaimBooyahday21ProcessRewardsRes', handler: claimBooyahday21ProcessRewards },
    { endpoint: 'GetBooyahgoConfig', reqType: null, resType: 'CSGetBooyahgoConfigRes', handler: getBooyahgoConfig },
    { endpoint: 'GetPlayerBooyahgoInfo', reqType: null, resType: 'CSPlayerBooyahgoInfo', handler: getPlayerBooyahgoInfo },
    { endpoint: 'BooyahgoRoll', reqType: 'CSBooyahgoRollReq', resType: 'CSPlayerBooyahgoInfo', handler: booyahgoRoll },
    { endpoint: 'GetFourSymbolsSetting', reqType: null, resType: 'CSGetFourSymbolsSettingRes', handler: getFourSymbolsSetting },
    { endpoint: 'GetFourSymbolsSignInInfo', reqType: null, resType: 'CSGetFourSymbolsSignInfoRes', handler: getFourSymbolsSignInInfo },
    { endpoint: 'FourSymbolsSignIn', reqType: 'CSFourSymbolsSignInReq', resType: 'CSFourSymbolsSignInRes', handler: fourSymbolsSignIn },
    { endpoint: 'ClaimFourSymbolsAccumulatedAwards', reqType: null, resType: 'Empty', handler: claimFourSymbolsAccumulatedAwards },
    { endpoint: 'GetFourSymbolsRoadInfo', reqType: null, resType: 'CSGetFourSymbolsRoadInfoRes', handler: getFourSymbolsRoadInfo },
    { endpoint: 'FourSymbolsRoadAdvance', reqType: 'CSFourSymbolsRoadAdvanceReq', resType: 'CSFourSymbolsRoadAdvanceRes', handler: fourSymbolsRoadAdvance },
    { endpoint: 'ClaimFourSymbolsRoadBigAward', reqType: null, resType: 'Empty', handler: claimFourSymbolsRoadBigAward },
    { endpoint: 'GetSutoritoSetting', reqType: null, resType: 'CSGetSutoritoSettingRes', handler: getSutoritoSetting },
    { endpoint: 'GetAccountSutoritoInfo', reqType: null, resType: 'CSAccountSutoritoInfo', handler: getAccountSutoritoInfo },
    { endpoint: 'SutoritoAttack', reqType: 'CSSutoritoAttackReq', resType: 'CSSutoritoAttackRes', handler: sutoritoAttack },
    { endpoint: 'SutoritoChoose', reqType: 'CSSutoritoChooseReq', resType: 'Empty', handler: sutoritoChoose },
    { endpoint: 'GetMocoMonthSetting', reqType: null, resType: 'CSGetMocoMonthSettingRes', handler: getMocoMonthSetting },
    { endpoint: 'GetMocoMonthGameInfo', reqType: null, resType: 'CSGetMocoMonthGameInfoRes', handler: getMocoMonthGameInfo },
    { endpoint: 'SubmitMocoHackGameData', reqType: 'CSSubmitMocoHackGameDataReq', resType: 'CSSubmitMocoHackGameDataRes', handler: submitMocoHackGameData },
    { endpoint: 'GetMocoCurProcess', reqType: null, resType: 'CSGetMocoCurProcessRes', handler: getMocoCurProcess },
    { endpoint: 'GetJumpsuitSetting', reqType: null, resType: 'CSGetJumpsuitSettingRes', handler: getJumpsuitSetting },
    { endpoint: 'GetJumpsuitInfo', reqType: null, resType: 'CSGetJumpsuitInfoRes', handler: getJumpsuitInfo },
    { endpoint: 'CollectJumpsuitStorage', reqType: null, resType: 'CSCollectJumpsuitStorageRes', handler: collectJumpsuitStorage },
    { endpoint: 'ClaimJumpsuitStageAwards', reqType: 'CSClaimJumpsuitStageAwardsReq', resType: 'CSClaimJumpsuitStageAwardsRes', handler: claimJumpsuitStageAwards },
    { endpoint: 'ClaimJumpsuitExtraBox', reqType: null, resType: 'CSClaimJumpsuitExtraBoxRes', handler: claimJumpsuitExtraBox },
    { endpoint: 'HelpJumpsuitFriend', reqType: 'CSHelpJumpsuitFriendReq', resType: 'CSHelpJumpsuitFriendRes', handler: helpJumpsuitFriend },
    { endpoint: 'GetJumpsuitFriendHelpToken', reqType: 'CSGetJumpsuitFriendHelpTokenReq', resType: 'Empty', handler: getJumpsuitFriendHelpToken },
    { endpoint: 'PutJumpsuitToken', reqType: null, resType: 'CSPutJumpsuitTokenRes', handler: putJumpsuitToken }
  ]
};
