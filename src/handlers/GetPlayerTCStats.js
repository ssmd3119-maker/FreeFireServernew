
'use strict';
const { getRepo } = require('../db/repo');
const { requireAccount } = require('./_shared');
const { normalize } = require('./_boRanking');

// CSGetPlayerTCStatsReq carries game_mode + match_mode. BO-RATING is 15/6.
async function handler(req, ctx) {
  const requester = requireAccount(ctx);
  if (!requester) return {};

  const id = Number(req && req.account_id || requester.uid || 0);
  const target = id === Number(requester.uid) ? requester : await getRepo().getById(id);
  if (!target) return {};

  const gameMode = Number(req && req.game_mode || 15);
  const matchMode = Number(req && req.match_mode || 6);
  if (gameMode !== 15 || matchMode !== 6) {
    let r = {};
    try {
      r = await getRepo().getModeStats(id, gameMode, 0);
    } catch (e) {
      ctx.logger.warn(`[GetPlayerTCStats] uid=${id}: ${e.message}`);
    }
    return {
      cs_stats: {
        account_id: id, games_played: r.games || 0, wins: r.wins || 0, kills: r.kills || 0,
        detailed_stats: { damage: r.damage || 0, deaths: r.deaths || 0 }
      }
    };
  }

  const s = normalize(target);
  ctx.logger.info(`[BORank] GetPlayerTCStats target=${id} season=${s.season_id} rank=${s.rank} star=${s.star} games=${s.games_played}`);
  return {
    cs_stats: {
      account_id: id,
      games_played: s.games_played,
      wins: s.wins,
      kills: s.kills,
      detailed_stats: {
        mvp_count: Number(s.mvp_count || 0),
        double_kills: Number(s.double_kills || 0),
        triple_kills: Number(s.triple_kills || 0),
        four_kills: Number(s.four_kills || 0),
        damage: s.damage,
        head_shot_kills: Number(s.head_shot_kills || 0),
        knock_downs: Number(s.knock_downs || 0),
        revivals: Number(s.revivals || 0),
        assists: Number(s.assists || 0),
        deaths: s.deaths
      }
    }
  };
}

module.exports = { endpoint: 'GetPlayerTCStats', reqType: 'CSGetPlayerTCStatsReq', resType: 'CSGetPlayerTCStatsRes', handler };
