
'use strict';
const { getRepo } = require('../db/repo');
const { requireAccount } = require('./_shared');

function empty(id) {
  return { account_id: Number(id), games_played: 0, wins: 0, kills: 0,
    detailed_stats: { deaths: 0, top10_times: 0, top_n_times: 0, distance_travelled: 0,
      survival_time: 0, revives: 0, highest_kills: 0, damage: 0, road_kills: 0,
      headshots: 0, headshot_kills: 0, knock_down: 0, pick_ups: 0 } };
}

function copy(s) { return { ...s, detailed_stats: { ...s.detailed_stats } }; }

async function handler(req, ctx) {
  const account = requireAccount(ctx); if (!account) return {};
  const id = Number(req && req.account_id || account.uid);
  try {
    const repo = getRepo();
    // solo/duo/quad are the Battle Royale tabs: classic (match_mode 1) or ranked (2). match_mode 6 is CS ranked.
    const matchMode = Number(req && req.match_mode || 1);
    const r = matchMode === 6 ? await repo.getModeStats(id, 15, 6) : await repo.getModeStats(id, 1, matchMode === 2 ? 2 : 0);
    const s = empty(id);
    s.games_played = Number(r.games || 0); s.wins = Number(r.wins || 0); s.kills = Number(r.kills || 0);
    s.detailed_stats.deaths = Number(r.deaths || 0); s.detailed_stats.highest_kills = Number(r.max_kills || 0);
    s.detailed_stats.damage = Number(r.damage || 0); s.detailed_stats.survival_time = Number(r.survival || 0);
    ctx.logger.info(`[GetPlayerStats] uid=${id} match_mode=${matchMode} games=${s.games_played} wins=${s.wins} kills=${s.kills}`);
    return { solo_stats: copy(s), duo_stats: copy(s), quad_stats: copy(s) };
  } catch (e) {
    ctx.logger.error(`[GetPlayerStats] ${e.message}`);
    return { solo_stats: empty(id), duo_stats: empty(id), quad_stats: empty(id) };
  }
}
module.exports = { endpoint: 'GetPlayerStats', reqType: 'CSGetPlayerStatsReq', resType: 'CSGetPlayerStatsRes', handler };
