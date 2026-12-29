'use strict';

// Builds the tcp.MatchStatsRes the lobby shows after a match, from the settlement
// worker's per-player MatchResult data.
//
// RE (client COW::UIModelMatch::UnpackMatchResult + UIProfileCSMatchResultController):
// MatchStatsRes.match_stats / .income are NOT arrays — they are `bytes` holding NESTED
// SERIALIZED protos. match_stats -> proto.MatchStats, income -> proto.MatchIncome. The
// CS result UI reads TWO player lists from MatchStats: `teammates` (the LOCAL player's
// team) and `opponents` (the enemy team) — NOT one combined list — plus per-team scores
// in `teams_game_point` and the win/lose from `rank` (1 = win). Pushed as protocol
// STATS / MATCHSTATS_NTF.
const { lookup } = require('../protocol/protos');
const { ladderIncome } = require('../handlers/_ladderIncome');
const { state: brState } = require('../handlers/_brRanking');
const { normalize: csState } = require('../handlers/_boRanking');

// JOKABEAPNPP_EGAMEMODE_CS (message.proto). The client casts MatchStats.game_mode to
// this enum and ONLY fills the MVP screen's stat labels/values when it == CS — otherwise
// UIHudMatchResultMVPShowController.SetData returns early and the labels stay at their
// prefab placeholders ("DSDSA"/0). So only Battle Royale is reported as something else.
const EGAMEMODE_CS = 15;
const EGAMEMODE_BR = 1;

// One proto.TeammateStats scoreboard row. `deads` = deaths; `score` is a simple
// kills+damage proxy until a real scoring model exists.
function teammateRow(pr, acct, rank, seasonRank) {
  const a = acct || {};
  const si = a.selected_items || {};
  return {
    account_id: pr.account_id,
    nickname: a.nickname || '',
    kills: pr.kills | 0,
    deads: pr.deaths | 0,
    assists: 0,
    damage: pr.damage | 0,
    score: (pr.kills | 0) * 100 + (pr.damage | 0),
    rank,
    season_rank: seasonRank,
    level: a.level || 1,
    role: a.role,
    avatar_id: si.avatar_id || 0,
    banner_id: si.banner_id || 0,
    head_pic: si.head_pic || 0,
    clan_name: (a.clan && a.clan.name) || '',
    show_rank: true
  };
}

// The "Rank Score / Battle Score" lines of the result screen. Sent only when they add up to the change
// of the points, so a player who walked out (no points) does not see points listed.
function scoreDetail(ladder, detail) {
  const rank = detail.rank_score | 0;
  const battle = detail.battle_score | 0;
  if (!ladder || rank + battle !== ladder.points_after - ladder.points_before) return {};
  return { ranking_points_detail: { ranking_score: rank, battle_score: battle, scale_ranking_score: rank, scale_battle_score: battle } };
}

// The tcp.MatchStatsRes CONTENT bytes for ONE player (pr). Splits ALL players into
// `teammates` (same win outcome as pr = pr's team, self included) and `opponents` (the
// other team) — this is a team-based mode (CS), so a shared win/lose IS the team.
// `results[uid]` = { detail, ladder } from the settlement: match counters and the ranked change.
function buildStatsRes(pr, players, accts, matchId, mode = null, results = {}) {
  const MatchStatsRes = lookup('MatchStatsRes');
  const MatchStats = lookup('MatchStats');
  const MatchIncome = lookup('MatchIncome');
  if (!MatchStatsRes || !MatchStats || !MatchIncome) return null;

  const acctOf = (id) => (accts || {})[id] || {};
  const a = acctOf(pr.account_id);
  const role = a.role || 0;
  const si = a.selected_items || {};
  const pve_primary_weapon_skin = Array.isArray(si.slots) ? si.slots[0] : 0;
  const level = a.level || 1;
  const coinsAfter = a.coins || 0;

  const isBR = !!mode && [1, 2].includes(Number(mode.game_mode));
  const detailOf = (x) => (results[Number(x.account_id)] || {}).detail || {};
  const { ladder } = results[Number(pr.account_id)] || {};
  const place = (x) => (isBR && detailOf(x).placement) || (x.win ? 1 : 2);
  const seasonRank = (x) => (isBR ? brState(acctOf(x.account_id)) : csState({ ...acctOf(x.account_id) })).rank;
  const row = (x) => teammateRow(x, acctOf(x.account_id), place(x), seasonRank(x));

  const sameTeam = (x) => (detailOf(x).team && detailOf(pr).team
    ? detailOf(x).team === detailOf(pr).team : (!!x.win) === (!!pr.win));
  const teammates = players.filter(sameTeam).map(row);
  // The Battle Royale result has no enemy list.
  const opponents = isBR ? [] : players.filter((x) => !sameTeam(x)).map(row);
  // teams_game_point[0] = LEFT grid (teammates) score, [1] = RIGHT (opponents) — the
  // client maps left=teammates / right=opponents, so this is viewer-relative kill totals.
  const teamKills = (pred) => players.filter(pred).reduce((s, x) => s + (x.kills | 0), 0);

  const matchStats = Buffer.from(MatchStats.encode(MatchStats.fromObject({
    account_id: pr.account_id,
    kills: pr.kills | 0,
    deaths: pr.deaths | 0,
    damage: pr.damage | 0,
    rank: place(pr),
    ranking_points: ladder ? ladder.points_after : 0,
    season_rank: seasonRank(pr),
    match_mode: (mode && Number(mode.match_mode)) || 1,
    game_mode: isBR ? EGAMEMODE_BR : EGAMEMODE_CS, // gates the MVP screen (SetData) — 0 => placeholder labels
    map_id: (mode && Number(mode.map_id)) || 1,
    group_mode: 1,
    survival_time: detailOf(pr).survival_seconds || 0,
    is_survive: isBR && !!pr.win,
    player_count: Math.max(players.length, detailOf(pr).participants || 0),
    real_player_count: players.length,
    level,
    role: pr.role,
    pve_primary_weapon_skin: pve_primary_weapon_skin,
    avatar_id: si.avatar_id || 0,
    banner_id: si.banner_id || 0,
    head_pic: si.head_pic || 0,
    show_rank: true,
    teams_game_point: [teamKills(sameTeam), teamKills((x) => !sameTeam(x))],
    teammates,
    opponents
  })).finish());

  const income = Buffer.from(MatchIncome.encode(MatchIncome.fromObject({
    exp: pr.xp | 0,
    coins: pr.coins | 0,
    ...ladderIncome(ladder, !isBR),
    ...scoreDetail(ladder, isBR ? detailOf(pr) : {}),
    level_before: level,
    level_after: level,
    coins_before: Math.max(0, coinsAfter - (pr.coins | 0)),
    coins_after: coinsAfter
  })).finish());

  return Buffer.from(MatchStatsRes.encode(MatchStatsRes.fromObject({
    account_id: pr.account_id,
    match_id: Number(matchId) || 0, // uint64; synthetic (non-numeric) match ids -> 0
    level_before: level,
    level_after: level,
    income,
    match_stats: matchStats
  })).finish());
}

module.exports = { buildStatsRes };
