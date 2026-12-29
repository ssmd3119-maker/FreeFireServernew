'use strict';

/**
 * Periodic Ranking, Workshop Report, Fresh Account, Anti-Addiction & Leaderboard Misc endpoints
 * (dump.cs ServiceMessageTypeHTTP). Schemas verified against protocol/protos/proto.proto.
 */

const { getRepo } = require('../db/repo');
const { requireAccount, nowSecs } = require('./_shared');

function periodicInfo(acc) {
  const p = (acc && acc.periodic_ranking) || {};
  return {
    account_id: Number((acc && acc.uid) || 0),
    season_id: Number(p.season_id || 1),
    rank: Number(p.rank || 1),
    max_rank: Number(p.max_rank || 1),
    ranking_points: Number(p.ranking_points || 0),
    cur_rank_points: Number(p.cur_rank_points || 0),
    ranking_protect_points: Number(p.ranking_protect_points || 0),
    games_played: Number(p.games_played || 0),
    game_round_played: Number(p.game_round_played || 0),
    wins: Number(p.wins || 0),
    kills: Number(p.kills || 0),
    damage: Number(p.damage || 0),
    head_shot_kills: Number(p.head_shot_kills || 0),
    assists: Number(p.assists || 0),
    deaths: Number(p.deaths || 0),
    double_kills: Number(p.double_kills || 0),
    four_kills: Number(p.four_kills || 0)
  };
}

function reportWorkshopCode(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return reqObj || {};
  ctx.logger.info(`[workshop] ReportWorkshopCode uid=${account.uid} code="${(reqObj && reqObj.workshop_code) || ''}"`);
  return reqObj || {};
}

function getAccountFreshInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { day: 1, expire_time: 0, reward_items: [], activitys: [] };
  const t = nowSecs();
  return {
    day: Number(account.fresh_day || 1),
    expire_time: t + 86400 * 30,
    reward_items: [],
    activitys: []
  };
}

function setAntiAddictionAgeState(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return reqObj || {};
  account.age_state = Number((reqObj && reqObj.age_state) || 0);
  if (reqObj && reqObj.country_code) account.country_code = String(reqObj.country_code).slice(0, 8);
  ctx.savePlayer();
  return reqObj || {};
}

function getAccountLifeSeasonStats(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getGameBonusEventDesc(reqObj, ctx) {
  requireAccount(ctx);
  return { game_bonus_events: [] };
}

function getLadderMatchLeaderBoardRank(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getLeaderBoardThresholdScore(reqObj, ctx) {
  requireAccount(ctx);
  return { score: 0 };
}

function getPlayerPeriodicRankingInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  return periodicInfo(account);
}

function initPlayerPeriodicRankingInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (account && !account.periodic_ranking) {
    account.periodic_ranking = { season_id: 1, rank: 1, max_rank: 1, ranking_points: 0 };
    ctx.savePlayer();
  }
  return periodicInfo(account);
}

async function getPlayerPeriodicRankingInfoByAccountID(reqObj, ctx) {
  const self = requireAccount(ctx);
  const id = Number((reqObj && reqObj.account_id) || (self && self.uid) || 0);
  const acc = self && id === Number(self.uid) ? self : await getRepo().getById(id);
  return periodicInfo(acc || { uid: id });
}

function getCurOrRecentPeriodicRankingConfig(reqObj, ctx) {
  requireAccount(ctx);
  return { awards: [], openingState: true };
}

function getReturnPlayerDesc(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

module.exports = {
  endpoints: [
    { endpoint: 'ReportWorkshopCode', reqType: 'CSReportWorkshopCodeReq', resType: 'CSReportWorkshopCodeReq', handler: reportWorkshopCode },
    { endpoint: 'GetAccountFreshInfo', reqType: null, resType: 'CSGetAccountFreshInfoRes', handler: getAccountFreshInfo },
    { endpoint: 'SetAntiAddictionAgeState', reqType: 'CSSetAntiAddictionAgeStateReq', resType: 'CSSetAntiAddictionAgeStateReq', handler: setAntiAddictionAgeState },
    { endpoint: 'GetAccountLifeSeasonStats', reqType: 'CSAccountLifeSeasonStatsReq', resType: 'CSAccountLifeSeasonStats', handler: getAccountLifeSeasonStats },
    { endpoint: 'GetGameBonusEventDesc', reqType: null, resType: 'CSGetGameBonusEventDescRes', handler: getGameBonusEventDesc },
    { endpoint: 'GetLadderMatchLeaderBoardRank', reqType: null, resType: 'Empty', handler: getLadderMatchLeaderBoardRank },
    { endpoint: 'GetLeaderBoardThresholdScore', reqType: 'CSLeaderboardReq', resType: 'CSGetLeaderBoardThresholdScoreRes', handler: getLeaderBoardThresholdScore },
    { endpoint: 'GetPlayerPeriodicRankingInfo', reqType: null, resType: 'CSPlayerPeriodicRankingInfoRes', handler: getPlayerPeriodicRankingInfo },
    { endpoint: 'InitPlayerPeriodicRankingInfo', reqType: null, resType: 'CSPlayerPeriodicRankingInfoRes', handler: initPlayerPeriodicRankingInfo },
    { endpoint: 'GetPlayerPeriodicRankingInfoByAccountID', reqType: 'CSGetPlayerPeriodicRankingInfoByAccountIDReq', resType: 'CSPlayerPeriodicRankingInfoRes', handler: getPlayerPeriodicRankingInfoByAccountID },
    { endpoint: 'GetCurOrRecentPeriodicRankingConfig', reqType: 'Empty', resType: 'CSGetCurOrRecentPeriodicRankingConfigRes', handler: getCurOrRecentPeriodicRankingConfig },
    { endpoint: 'GetReturnPlayerDesc', reqType: null, resType: 'CSGetReturnPlayerSettingDescRes', handler: getReturnPlayerDesc }
  ]
};
