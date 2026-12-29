'use strict';

const { getMasterLevel, csLowerBound, BO_RANK_MAX } = require('../utils/csrank');

/**
 * The ranked part of proto.MatchIncome: what the result screen needs to animate the points or stars.
 * `ladder` = { points_before, points_after, rank_before, rank_after }, or null for an unranked match.
 */
function ladderIncome(ladder, isCS) {
  if (!ladder) return {};
  const delta = ladder.points_after - ladder.points_before;
  const out = {
    rank_points: Math.max(0, delta),
    ranking_points_delta: delta,
    ranking_points_before: ladder.points_before,
    ranking_points_after: ladder.points_after,
    rank_before: ladder.rank_before,
    rank_after: ladder.rank_after,
    is_rank: true
  };
  if (isCS) {
    const heroic = (rank, points) => getMasterLevel(rank, points - csLowerBound(BO_RANK_MAX));
    out.is_cs_rank = true;
    out.pre_cs_heroic_count = heroic(ladder.rank_before, ladder.points_before);
    out.after_cs_heroic_count = heroic(ladder.rank_after, ladder.points_after);
  }
  return out;
}

module.exports = { ladderIncome };
