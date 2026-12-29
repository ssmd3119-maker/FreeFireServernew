
'use strict';
const { getRepo } = require('../db/repo');
const { requireAccount } = require('./_shared');
const { ensureCurrentBadge, CURRENT_BADGE_ID } = require('../ep/badges');
const { ladderIncome } = require('./_ladderIncome');
const { boRankingPoints } = require('../utils/csrank');
const { state: brState, rankFromPoints } = require('./_brRanking');
const { normalize: csState } = require('./_boRanking');

function build(r, a, bo) {
  const si = a.selected_items || {};
  const p = a.profile && Array.isArray(a.profile.profiles)
    ? (a.profile.profiles.find((x) => x && x.is_selected) || a.profile.profiles[0]) : null;
  const isBR = [1, 2].includes(Number(r.game_mode));
  let ladder = null;
  if (bo) {
    const after = boRankingPoints(bo.rank_after, bo.star_after);
    ladder = { points_before: after - Number(bo.ranking_delta || 0), points_after: after, rank_before: Number(bo.rank_before), rank_after: Number(bo.rank_after) };
  } else if (Number(r.points_after) > 0) {
    ladder = {
      points_before: Number(r.points_before), points_after: Number(r.points_after),
      rank_before: rankFromPoints(r.points_before), rank_after: rankFromPoints(r.points_after)
    };
  }
  const seasonRank = ladder ? ladder.rank_after : (isBR ? brState(a) : csState({ ...a })).rank;
  const place = Number(r.placement) || (r.win ? 1 : 2);
  return {
    income: {
      exp: Number(r.xp || 0), coins: Number(r.coins || 0),
      ...ladderIncome(ladder, !isBR),
      level_before: Number(r.level_before || a.level || 1),
      level_after: Number(r.level_after || a.level || 1),
      exp_before: Number(r.exp_before || 0),
      exp_after: Number(r.exp_after || a.exp || 0),
      coins_before: Number(r.coins_before || 0),
      coins_after: Number(r.coins_after || a.coins || 0)
    },
    stats: {
      account_id: Number(r.account_id || a.uid), group_id: Number(r.group_id || 0),
      rank: place, kills: Number(r.kills || 0),
      deaths: Number(r.deaths || 0), damage: Number(r.damage || 0),
      ranking_points: ladder ? ladder.points_after : 0,
      survival_time: Number(r.survival || 0),
      match_mode: Number(r.match_mode || 1), group_mode: Number(r.group_mode || 1),
      game_mode: Number(r.game_mode || 15), map_id: Number(r.map_id || 1),
      player_count: Number(r.participants || 1), real_player_count: Number(r.real_player_count || 1),
      level: Number(a.level || 1), avatar_id: Number((p && p.avatar_id) || si.avatar_id || 0),
      banner_id: Number(si.banner_id || 0), head_pic: Number(si.head_pic || 0),
      badge_id: CURRENT_BADGE_ID, badge_cnt: Number(a.ep_current_badge_count ?? a.ep_badge_count ?? 0),
      clothes_id: Array.isArray(p && p.clothes) ? p.clothes : [],
      clan_name: (a.clan && a.clan.name) || a.clan_name || '',
      show_rank: true, season_rank: seasonRank
    }
  };
}

async function handler(req, ctx) {
  const a = requireAccount(ctx); if (!a) return { income: {}, stats: {} };
  const mid = String(req && req.match_id != null ? req.match_id : '');
  if (!mid || mid === '0') return { income: {}, stats: {} };
  try {
    const repo = getRepo();
    const r = await repo.getMatchStats(a.uid, mid);
    if (!r) return { income: {}, stats: {} };
    let bo = null;
    if (Number(r.game_mode) === 15 && Number(r.match_mode) === 6 && repo.getBORankingMatchStats) {
      bo = await repo.getBORankingMatchStats(a.uid, mid).catch(() => null);
    }
    return build(r, a, bo);
  } catch (e) {
    ctx.logger.warn(`[AccountMatchStats] ${e.message}`);
    return { income: {}, stats: {} };
  }
}

module.exports = { endpoint: 'AccountMatchStats', reqType: 'CSGetAccountMatchStatsReq', resType: 'CSGetAccountMatchStatsRes', handler };
