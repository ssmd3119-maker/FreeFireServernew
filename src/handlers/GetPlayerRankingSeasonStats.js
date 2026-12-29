/**
 * [1.94.1] GetPlayerRankingSeasonStats (CSPlayerRankingSeasonStatsReq -> CSPlayerRankingSeasonStatsRes) 0xdc
 * GetPlayerRankingSeasonStats  (CSPlayerRankingSeasonStatsReq -> CSPlayerRankingSeasonStatsRes)
 *
 * Returns the player's Ranked Battle Royale season stats shown in the profile tab.
 */

'use strict';

const { requireAccount } = require('./_shared');
const { getRepo } = require('../db/repo');
const { SEASON_ID, state } = require('./_brRanking');

async function handleGetPlayerRankingSeasonStats(reqObj, ctx) {
  const requester = requireAccount(ctx);
  if (!requester) return {};
  const repo = getRepo();
  const id = Number((reqObj && reqObj.account_id) || requester.uid);
  const account = id === Number(requester.uid) ? requester : await repo.getById(id);
  if (!account) return {};
  let stats = {};
  try {
    stats = await repo.getModeStats(id, 1, 2);
  } catch (e) {
    ctx.logger.warn(`[BRRank] season stats uid=${id}: ${e.message}`);
  }
  const s = state(account);
  return {
    account_id: id,
    season_id: SEASON_ID,
    games_played: stats.games || 0,
    max_rank: s.max_rank,
    max_ranking_points: s.max_ranking_points,
    wins: stats.wins || 0,
    top_10_percent_times: stats.top10 || 0,
    top_50_percent_times: stats.top50 || 0,
    survival_time: stats.survival || 0,
    kills: stats.kills || 0,
    damage: stats.damage || 0,
    one_game_most_kills: stats.max_kills || 0,
    one_game_most_damage: stats.max_damage || 0
  };
}

module.exports = {
  endpoint: 'GetPlayerRankingSeasonStats',
  reqType: 'CSPlayerRankingSeasonStatsReq',
  resType: 'CSPlayerRankingSeasonStatsRes',
  handler: handleGetPlayerRankingSeasonStats
};
