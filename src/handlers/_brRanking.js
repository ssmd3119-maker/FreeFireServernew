'use strict';

// Battle Royale ranked (Bermuda) state. The account already has the generic
// BR rank fields `rank` / `ranking_points`; this helper keeps those fields
// authoritative instead of mixing them with the separate BO/CS ladder.

// Must equal ranking_res.season_info.id in the login description, otherwise the
// client is told the current season and the player's season are different.
const SEASON_ID = 7;
const SEASON_START = Math.floor(new Date('2024-11-01T09:00:00Z').getTime() / 1000);
const SEASON_END = Math.floor(new Date('2027-05-20T23:59:59Z').getTime() / 1000);
const BR_GAME_MODE = 1;
const BR_RANKED_MATCH_MODE = 2;
const BR_MAP_ID = 1; // Bermuda

// First points of each rank: Bronze 1-3, Silver 4-6, Gold 7-10, Platinum 11-14, Diamond 15-18, Heroic 19.
const RANK_POINTS = [0, 0, 1100, 1200, 1300, 1400, 1500, 1600, 1725, 1850, 1975,
  2100, 2225, 2350, 2475, 2600, 2750, 2900, 3050, 3200];
const START_POINTS = 1000;

function rankFromPoints(points) {
  const p = Number(points) || 0;
  let rank = 1;
  while (rank + 1 < RANK_POINTS.length && p >= RANK_POINTS[rank + 1]) rank += 1;
  return rank;
}

function n(v, fallback = 0) {
  const x = Number(v);
  return Number.isFinite(x) ? Math.max(0, Math.trunc(x)) : fallback;
}

function state(account) {
  const points = n(account && account.ranking_points, START_POINTS) || START_POINTS;
  const rank = rankFromPoints(points); // the points decide the tier, a stored rank can be stale
  return {
    season_id: SEASON_ID,
    rank,
    ranking_points: points,
    max_rank: Math.max(rank, n(account && account.max_rank, rank)),
    max_ranking_points: Math.max(points, n(account && account.max_ranking_points, points)),
    peak_rank_pos: n(account && account.peak_rank_pos, 0),
    show_rank: !account || account.show_rank !== false,
    match_token_num: n(account && account.match_token_num, 0),
    ranking_bot_points: n(account && account.ranking_bot_points, 0)
  };
}

function playerInfo(account) {
  const s = state(account);
  return {
    account_id: Number(account && (account.uid || account.account_id) || 0),
    season_id: s.season_id,
    rank: s.rank,
    max_rank: s.max_rank,
    ranking_points: s.ranking_points,
    show_rank: s.show_rank,
    match_token_num: s.match_token_num,
    ranking_bot_points: s.ranking_bot_points,
    peak_rank_pos: s.peak_rank_pos
  };
}

function seasonInfo() {
  return {
    id: SEASON_ID,
    open_time: SEASON_START,
    end_time: SEASON_END,
    season_name: `S${SEASON_ID}`,
    starting_ranking_points: START_POINTS,
    map_id: String(BR_MAP_ID),
    season_award_id: 0,
    season_award_rank: 0,
    season_award_url: '',
    season_bg_url: 'https://images.hdqwalls.com/download/garena-free-fire-2020-4k-rx-2048x2048.jpg',
    season_peak_award_id: 0,
    season_peak_award_rank: 0,
    heroic_mark_switch: false
  };
}

function rankAwards() {
  return [];
}

function masterLevels() {
  const steps = [3200, 4001, 5001, 6501, 8001, 10001, 100000];
  return steps.slice(0, -1).map((from, i) => ({
    rank_master_level: i + 1,
    lower_bound: from,
    upper_bound: steps[i + 1] - 1,
    season_id: SEASON_ID
  }));
}

function isBRRanked(mode) {
  return !!mode && Number(mode.game_mode) === BR_GAME_MODE && Number(mode.match_mode) === BR_RANKED_MATCH_MODE;
}

module.exports = {
  SEASON_ID,
  SEASON_START,
  SEASON_END,
  BR_GAME_MODE,
  BR_RANKED_MATCH_MODE,
  BR_MAP_ID,
  START_POINTS,
  RANK_POINTS,
  rankFromPoints,
  state,
  playerInfo,
  seasonInfo,
  rankAwards,
  masterLevels,
  isBRRanked
};
