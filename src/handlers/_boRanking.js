'use strict';

/**
 * BO (CS Ranking) — separate from ordinary CLASH SQUAD.
 *
 * Client contract from proto.proto:
 *   CSPlayerCSRankingInfoRes
 *   CSRankingInfo
 *   CSRankingSeasonInfoDesc
 *   CSRankDesc / CSRankAwardsDesc
 *
 * This project exposes CS RANKING as:
 *   game_mode = 15
 *   match_mode = 6
 *
 * Ladder (see utils/csrank.js): the client's own ranks 1..19, start at rank 5 with 0 stars, +1 star
 * per victory, a defeat never removes a star, Heroic (19) has no star limit.
 *
 * Ordinary CS (match_mode=1), BR, Training and other modes never touch this state.
 */

const {
  CS_SEASON_ID: SEASON_ID, BO_RANK_MIN: MIN_RANK, BO_START_RANK: START_RANK, BO_RANK_MAX: MAX_RANK,
  CS_TIER_NAMES, normalizeBORank, normalizeBOStars, boRankingPoints, advanceBORank,
  csLowerBound, getStarsToRankUp
} = require('../utils/csrank');

const SEASON_START = Math.floor(new Date('2026-09-12T00:00:00Z').getTime() / 1000);
const SEASON_END = Math.floor(new Date('2027-05-20T23:59:59Z').getTime() / 1000);
const RANK_UP_GEMS = 15000; // shown in the rank rewards and paid by the settlement on promotion

function n(v, fallback = 0) {
  const x = Number(v);
  return Number.isFinite(x) ? Math.max(0, Math.trunc(x)) : fallback;
}

function defaultState() {
  return {
    season_id: SEASON_ID,
    ranking_points: boRankingPoints(START_RANK, 0),
    rank: START_RANK,
    star: 0,
    max_rank: START_RANK,
    peak_rank_pos: 0,
    games_played: 0,
    wins: 0,
    kills: 0,
    deaths: 0,
    damage: 0,
    hang_ups: 0,
    is_hang_up_ban: false,
    star_protect_points: 0,
    cs_ranking_bot_points: 0
  };
}

// Copies used by profile, friends, lobby and clan code.
function mirror(account, s) {
  account.bo_rank = account.cs_rank = s.rank;
  account.bo_star = account.cs_star = s.star;
  account.bo_ranking_points = account.cs_ranking_points = s.ranking_points;
  account.cs_max_rank = s.max_rank;
}

function normalize(account) {
  if (!account) return defaultState();

  const raw = account.bo_ranking && typeof account.bo_ranking === 'object'
    ? account.bo_ranking
    : {};

  // `cs_ranking` was used by earlier builds of this custom mode; migrate it
  // only when the explicit BO state is absent, never from BR account.rank.
  const legacy = account.cs_ranking && typeof account.cs_ranking === 'object' ? account.cs_ranking : {};
  const hasBO = account.bo_ranking && typeof account.bo_ranking === 'object';
  let rank = normalizeBORank(raw.rank ?? (hasBO ? account.bo_rank : legacy.rank) ?? account.bo_rank ?? START_RANK);
  let star = normalizeBOStars(raw.star ?? (hasBO ? account.bo_star : legacy.star) ?? account.bo_star ?? 0, rank);

  const state = {
    ...defaultState(),
    ...raw,
    season_id: SEASON_ID,
    rank,
    star,
    max_rank: Math.min(MAX_RANK, Math.max(rank, n(raw.max_rank, rank))),
    ranking_points: boRankingPoints(rank, star),
    games_played: n(raw.games_played),
    wins: n(raw.wins),
    kills: n(raw.kills),
    deaths: n(raw.deaths),
    damage: n(raw.damage),
    hang_ups: n(raw.hang_ups),
    peak_rank_pos: n(raw.peak_rank_pos),
    star_protect_points: n(raw.star_protect_points),
    cs_ranking_bot_points: n(raw.cs_ranking_bot_points),
    is_hang_up_ban: !!raw.is_hang_up_ban
  };

  account.bo_ranking = state;
  // Compatibility mirrors used by existing account/profile code.
  mirror(account, state);
  return state;
}

function isBORating(match) {
  if (!match) return false;
  return Number(match.game_mode) === 15 && Number(match.match_mode) === 6;
}

/**
 * Apply one already-validated BO-RATING result to an account object.
 * This function is intentionally idempotency-free; the DB ledger must guard it.
 */
function applyResult(account, result) {
  const s = normalize(account);
  const win = !!result.win;

  const next = advanceBORank(s.rank, s.star, win);
  s.games_played += 1;
  if (win) s.wins += 1;
  s.kills += n(result.kills);
  s.deaths += n(result.deaths);
  s.damage += n(result.damage);
  s.rank = next.rank;
  s.star = next.star;
  s.ranking_points = next.ranking_points;
  s.max_rank = Math.max(n(s.max_rank, next.rank), next.rank);
  account.bo_ranking = s;
  mirror(account, s);
  return s;
}

function playerInfo(account) {
  const s = normalize(account);
  return {
    account_id: Number(account.uid || account.account_id || 0),
    season_id: SEASON_ID,
    rank: s.rank,
    max_rank: s.max_rank,
    ranking_points: s.ranking_points,
    show_rank: account.show_rank !== false,
    star: s.star,
    hang_ups: s.hang_ups,
    is_hang_up_ban: !!s.is_hang_up_ban,
    star_protect_points: s.star_protect_points,
    games_played: s.games_played,
    peak_rank_pos: s.peak_rank_pos,
    cs_ranking_bot_points: s.cs_ranking_bot_points
  };
}

function seasonInfo() {
  return {
    id: SEASON_ID,
    open_time: SEASON_START,
    end_time: SEASON_END,
    season_name: `S${SEASON_ID}`,
    starting_ranking_point: boRankingPoints(START_RANK, 0),
    map_id: '1',
    season_award_id: 0,
    season_award_rank: MAX_RANK,
    season_award_url: '',
    season_bg_url: '',
    season_peak_award_id: 0,
    season_peak_award_rank: MAX_RANK,
    heroic_mark_switch: false
  };
}

function rankDescriptions() {
  const out = [];
  for (let rank = MIN_RANK; rank <= MAX_RANK; rank += 1) {
    const stars = getStarsToRankUp(rank);
    out.push({
      rank,
      rank_desc: CS_TIER_NAMES[rank],
      rank_name: CS_TIER_NAMES[rank],
      rank_up_star: stars,
      lower_bound: csLowerBound(rank),
      upper_bound: csLowerBound(rank) + stars - 1,
      is_streak_bonus: false,
      is_rank_protect: false,
      achieve_protection_score: 0,
      heroic_mark_switch: false
    });
  }
  return out;
}

function rankAwards() {
  const out = [];
  for (let rank = START_RANK + 1; rank <= MAX_RANK; rank += 1) {
    out.push({
      rank,
      // AwardType_GEMS is enum value 3.
      level_awards: [{ award_type: 3, award_id: 0, award_num: RANK_UP_GEMS, award_max_num: RANK_UP_GEMS, award_expire_time: 0 }],
      season_awards: []
    });
  }
  return out;
}

// Heroic emblem levels, by total stars (ranking_points). Same steps as getMasterLevel.
function masterLevels() {
  const heroic = csLowerBound(MAX_RANK);
  const steps = [0, 6, 21, 51, 101, 201, 100000];
  return steps.slice(0, -1).map((from, i) => ({
    rank_master_level: i + 1,
    lower_bound: heroic + from,
    upper_bound: heroic + steps[i + 1] - 1,
    season_id: SEASON_ID
  }));
}

module.exports = {
  SEASON_ID,
  SEASON_START,
  SEASON_END,
  MIN_RANK,
  MAX_RANK,
  RANK_UP_GEMS,
  isBORating,
  normalize,
  applyResult,
  playerInfo,
  seasonInfo,
  rankDescriptions,
  rankAwards,
  masterLevels
};
