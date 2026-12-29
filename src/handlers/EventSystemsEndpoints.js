'use strict';

/**
 * Rampage, Goliath AFK Groups, Supercar, FFWS03, MusicFest & HurricaneB HTTP endpoints
 * (dump.cs ServiceMessageTypeHTTP 332-334, 370-376, 383-388, 428-437, 497-504, 538, 545).
 * Schemas verified verbatim against protocol/protos/proto.proto.
 */

const { requireAccount, nowSecs } = require('./_shared');

function ensureObj(account, key, init) {
  if (!account[key] || typeof account[key] !== 'object') {
    account[key] = typeof init === 'function' ? init() : { ...init };
  }
  return account[key];
}

// --- Rampage ---
function getPlayerRampageInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { account_id: 0, faction: 0, rampage_points: 0, rampage_rank: 0 };
  const r = ensureObj(account, 'rampage', { faction: 0, points: 0, rank: 0 });
  return {
    account_id: Number(account.uid),
    faction: Number(r.faction || 0),
    rampage_points: Number(r.points || 0),
    rampage_rank: Number(r.rank || 0)
  };
}

function getRampageConfig(reqObj, ctx) {
  requireAccount(ctx);
  return { process_rampage_points: 0, rampage_rank: 0 };
}

function chooseFaction(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { account_id: 0, faction: 0 };
  const faction = Number((reqObj && reqObj.faction) || 0);
  const r = ensureObj(account, 'rampage', { faction: 0, points: 0, rank: 0 });
  r.faction = faction;
  ctx.savePlayer();
  return { account_id: Number(account.uid), faction };
}

// --- Goliath ---
function getGoliathSetting(reqObj, ctx) {
  requireAccount(ctx);
  return { task_list: [] };
}

function getAccountGoliathInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { group_list: [], activity_id: 0 };
  const g = ensureObj(account, 'goliath', { activity_id: 0, groups: [] });
  return { group_list: Array.isArray(g.groups) ? g.groups : [], activity_id: Number(g.activity_id || 0) };
}

function getGoliathAFKGroupInfo(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function createGoliathAFKGroup(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const g = ensureObj(account, 'goliath', { activity_id: 1, groups: [] });
  ctx.savePlayer();
  return {};
}

function joinGoliathAFKGroup(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function claimGoliathAFKGroupAwards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function openGoliathAFKGroupActivity(reqObj, ctx) {
  const account = requireAccount(ctx);
  const g = account ? ensureObj(account, 'goliath', { activity_id: 1, groups: [] }) : null;
  return { activity_id: Number((g && g.activity_id) || 0) };
}

// --- Supercar ---
function getSupercarSetting(reqObj, ctx) {
  requireAccount(ctx);
  return { cars: [], awards: [] };
}

function getSupercarInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const s = ensureObj(account, 'supercar', { car_id: 1, exchange_tokens: 0, rewarded_to: 0, drive_sum: 0 });
  return {
    car_id: Number(s.car_id || 1),
    exchange_tokens: Number(s.exchange_tokens || 0),
    rewarded_to: Number(s.rewarded_to || 0),
    helpers: [],
    drive_sum: Number(s.drive_sum || 0),
    update_time: nowSecs(),
    next_reset_time: nowSecs() + 86400
  };
}

function helpToAccelerateSupercar(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function tokenToAccelerateSupercar(reqObj, ctx) {
  const account = requireAccount(ctx);
  const s = account ? ensureObj(account, 'supercar', { car_id: 1, exchange_tokens: 0, drive_sum: 0 }) : {};
  return { drive_sum: Number(s.drive_sum || 0), cur_exchange_tokens: Number(s.exchange_tokens || 0), speed_change_time: nowSecs() };
}

function claimSupercarRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function supercarChangeCar(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { drive_sum: 0, speed_change_time: 0 };
  const s = ensureObj(account, 'supercar', { car_id: 1, exchange_tokens: 0, drive_sum: 0 });
  s.car_id = Number((reqObj && reqObj.car_id) || s.car_id || 1);
  ctx.savePlayer();
  return { drive_sum: Number(s.drive_sum || 0), speed_change_time: nowSecs() };
}

// --- FFWS03 ---
function getFFWS03Setting(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getFFWS03GuessingInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const f = account ? ensureObj(account, 'ffws03', { guess_entries: [], cards: [] }) : {};
  return {
    team_infos: [],
    awards: [],
    team_results: [],
    weapon_results: [],
    guess_entries: Array.isArray(f.guess_entries) ? f.guess_entries : []
  };
}

function startFFWS03Guessing(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const entryId = Number((reqObj && reqObj.entry_id) || 0);
  const guessId = Number((reqObj && reqObj.guess_id) || 0);
  const f = ensureObj(account, 'ffws03', { guess_entries: [], cards: [] });
  if (!Array.isArray(f.guess_entries)) f.guess_entries = [];
  if (entryId > 0) {
    f.guess_entries = f.guess_entries.filter((e) => Number(e.entry_id || 0) !== entryId);
    f.guess_entries.push({ entry_id: entryId, guess_id: guessId });
    ctx.savePlayer();
  }
  return {};
}

function claimFFWS03GuessingAward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function ffws03GetManagerInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const f = account ? ensureObj(account, 'ffws03', { guess_entries: [], cards: [], match_score: 0, kills: 0, booyah: 0 }) : {};
  return {
    team_cards_info: [],
    check_in_today: Boolean(f.check_in_today),
    match_score: Number(f.match_score || 0),
    team_kills_count: Number(f.kills || 0),
    booyah_count: Number(f.booyah || 0)
  };
}

function ffws03ChooseTeamCards(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const f = ensureObj(account, 'ffws03', { guess_entries: [], cards: [] });
  f.cards = Array.isArray(reqObj && reqObj.choose_card_ids) ? reqObj.choose_card_ids.map(Number).slice(0, 12) : [];
  ctx.savePlayer();
  return {};
}

function ffws03ChangeTeamCardsSequence(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const f = ensureObj(account, 'ffws03', { guess_entries: [], cards: [] });
  f.cards = Array.isArray(reqObj && reqObj.card_ids) ? reqObj.card_ids.map(Number).slice(0, 12) : [];
  ctx.savePlayer();
  return {};
}

function ffws03SingleTrain(reqObj, ctx) {
  requireAccount(ctx);
  return { level: 1, experiences: 0 };
}

function ffws03Milestone(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function ffws03StartMatch(reqObj, ctx) {
  requireAccount(ctx);
  return { match_id: Number((reqObj && reqObj.match_id) || 0), team_kills_count: 0, rank: 1 };
}

// --- MusicFest ---
function getMusicFestSetting(reqObj, ctx) {
  requireAccount(ctx);
  return {
    music_fest_card_desc_list: [],
    music_fest_card_reward_desc_list: [],
    sign_in_desc_list: [],
    puzzle_desc_list: [],
    puzzle_progress_desc_list: [],
    gacha_condition_desc_list: []
  };
}

function getMusicFestInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const m = account ? ensureObj(account, 'music_fest', { puzzles: [], send_cnt: 0 }) : {};
  return {
    puzzles: Array.isArray(m.puzzles) ? m.puzzles : [],
    unreceived_tokens: [],
    rewards_info: [],
    send_cnt: Number(m.send_cnt || 0)
  };
}

function musicFestUsePuzzleToken(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function musicFestSendPuzzleToken(reqObj, ctx) {
  requireAccount(ctx);
  return { puzzles: [] };
}

function musicFestReceivePuzzleToken(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function claimMusicFestPuzzleProgressRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function claimMusicFestPuzzleBlockRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function claimMusicFestCardReward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

// --- HurricaneB ---
function getHurricaneBAccountInfo(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getHurricaneBTeamInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { members: [], member_count: 0, team_process: 0, claimed_process: [] };
}

module.exports = {
  endpoints: [
    { endpoint: 'GetPlayerRampageInfo', reqType: null, resType: 'CSGetPlayerRampageInfoRes', handler: getPlayerRampageInfo },
    { endpoint: 'GetRampageConfig', reqType: null, resType: 'CSGetRampageConfigRes', handler: getRampageConfig },
    { endpoint: 'ChooseFaction', reqType: 'CSChooseFactionReq', resType: 'CSChooseFactionRes', handler: chooseFaction },
    { endpoint: 'GetGoliathSetting', reqType: null, resType: 'CSGetGoliathSettingRes', handler: getGoliathSetting },
    { endpoint: 'GetAccountGoliathInfo', reqType: null, resType: 'CSGetAccountGoliathInfo', handler: getAccountGoliathInfo },
    { endpoint: 'GetGoliathAFKGroupInfo', reqType: 'CSGetGoliathAFKGroupInfoReq', resType: 'CSGetGoliathAFKGroupInfoRes', handler: getGoliathAFKGroupInfo },
    { endpoint: 'CreateGoliathAFKGroup', reqType: null, resType: 'CSCreateGoliathAFKGroupRes', handler: createGoliathAFKGroup },
    { endpoint: 'JoinGoliathAFKGroup', reqType: 'CSJoinGoliathAFKGroupReq', resType: 'CSJoinGoliathAFKGroupRes', handler: joinGoliathAFKGroup },
    { endpoint: 'ClaimGoliathAFKGroupAwards', reqType: 'CSClaimGoliathAFKGroupAwardsReq', resType: 'CSClaimGoliathAFKGroupAwardsRes', handler: claimGoliathAFKGroupAwards },
    { endpoint: 'OpenGoliathAFKGroupActivity', reqType: 'CSOpenGoliathAFKGroupActivityReq', resType: 'CSOpenGoliathAFKGroupActivityRes', handler: openGoliathAFKGroupActivity },
    { endpoint: 'GetSupercarSetting', reqType: null, resType: 'CSGetSupercarSettingRes', handler: getSupercarSetting },
    { endpoint: 'GetSupercarInfo', reqType: null, resType: 'CSGetSupercarInfoRes', handler: getSupercarInfo },
    { endpoint: 'HelpToAccelerateSupercar', reqType: 'CSHelpToAccelerateSupercarReq', resType: 'Empty', handler: helpToAccelerateSupercar },
    { endpoint: 'TokenToAccelerateSupercar', reqType: 'CSTokenToAccelerateSupercarReq', resType: 'CSTokenToAccelerateSupercarRes', handler: tokenToAccelerateSupercar },
    { endpoint: 'ClaimSupercarRewards', reqType: 'CSClaimSupercarRewardsReq', resType: 'CSClaimSupercarRewardsRes', handler: claimSupercarRewards },
    { endpoint: 'SupercarChangeCar', reqType: 'CSSupercarChangeCarReq', resType: 'CSSupercarChangeCarRes', handler: supercarChangeCar },
    { endpoint: 'GetFFWS03Setting', reqType: null, resType: 'CSGetFFWS03MiscSettingRes', handler: getFFWS03Setting },
    { endpoint: 'GetFFWS03GuessingInfo', reqType: null, resType: 'CSGetFFWS03GuessingInfoRes', handler: getFFWS03GuessingInfo },
    { endpoint: 'StartFFWS03Guessing', reqType: 'CSStartFFWS03GuessingReq', resType: 'CSStartFFWS03GuessingRes', handler: startFFWS03Guessing },
    { endpoint: 'ClaimFFWS03GuessingAward', reqType: 'CSClaimFFWS03GuessingAwardReq', resType: 'CSClaimFFWS03GuessingAwardRes', handler: claimFFWS03GuessingAward },
    { endpoint: 'FFWS03GetManagerInfo', reqType: null, resType: 'CSFFWS03GetManagerInfoRes', handler: ffws03GetManagerInfo },
    { endpoint: 'FFWS03ChooseTeamCards', reqType: 'CSFFWS03ChooseTeamCardsReq', resType: 'Empty', handler: ffws03ChooseTeamCards },
    { endpoint: 'FFWS03ChangeTeamCardsSequence', reqType: 'CSFFWS03ChangeTeamCardsSequenceReq', resType: 'Empty', handler: ffws03ChangeTeamCardsSequence },
    { endpoint: 'FFWS03SingleTrain', reqType: 'CSFFWS03SingleTrainReq', resType: 'CSFFWS03SingleTrainRes', handler: ffws03SingleTrain },
    { endpoint: 'FFWS03Milestone', reqType: 'CSFFWS03MilestoneReq', resType: 'Empty', handler: ffws03Milestone },
    { endpoint: 'FFWS03StartMatch', reqType: 'CSFFWS03StartMatchReq', resType: 'CSFFWS03StartMatchRes', handler: ffws03StartMatch },
    { endpoint: 'GetMusicFestSetting', reqType: null, resType: 'CSGetMusicFestSettingRes', handler: getMusicFestSetting },
    { endpoint: 'GetMusicFestInfo', reqType: null, resType: 'CSGetMusicFestInfoRes', handler: getMusicFestInfo },
    { endpoint: 'MusicFestUsePuzzleToken', reqType: 'CSMusicFestUsePuzzleTokenReq', resType: 'Empty', handler: musicFestUsePuzzleToken },
    { endpoint: 'MusicFestSendPuzzleToken', reqType: 'CSMusicFestSendPuzzleTokenReq', resType: 'CSMusicFestUsePuzzleTokenRes', handler: musicFestSendPuzzleToken },
    { endpoint: 'MusicFestReceivePuzzleToken', reqType: 'CSMusicFestReceivePuzzleTokenReq', resType: 'Empty', handler: musicFestReceivePuzzleToken },
    { endpoint: 'ClaimMusicFestPuzzleProgressRewards', reqType: 'CSClaimMusicFestPuzzleProgressRewardsReq', resType: 'CSClaimMusicFestPuzzleProgressRewardsRes', handler: claimMusicFestPuzzleProgressRewards },
    { endpoint: 'ClaimMusicFestPuzzleBlockRewards', reqType: 'CSClaimMusicFestPuzzleBlockRewardsReq', resType: 'CSClaimMusicFestPuzzleBlockRewardsRes', handler: claimMusicFestPuzzleBlockRewards },
    { endpoint: 'ClaimMusicFestCardReward', reqType: 'CSClaimMusicFestCardRewardReq', resType: 'CSClaimMusicFestCardRewardRes', handler: claimMusicFestCardReward },
    { endpoint: 'GetHurricaneBAccountInfo', reqType: null, resType: 'CSHurricaneBAccountInfoRes', handler: getHurricaneBAccountInfo },
    { endpoint: 'GetHurricaneBTeamInfo', reqType: null, resType: 'CSGetHurricaneBTeamInfoRes', handler: getHurricaneBTeamInfo }
  ]
};
