'use strict';

// Settlement worker — consumes the durable `match.result` Stream the Go match server
// publishes at match end and persists each player's result to Postgres. This is the
// path (Phase 3) that stops match rewards/stats from evaporating: the Go server has no
// DB, so it emits results on the bus and this worker records + credits them,
// idempotently — at-least-once Stream delivery can't double-credit (see the ledger PK).
// Requires DATABASE_URL (it writes the match_results ledger and credits accounts).
const config = require('../../config/default');
require('dotenv').config();
const logger = require('../logger');
const { Bus } = require('../bus');
const { getRepo } = require('../db/repo');
const eventPush = require('../events/push');
const { EProtocol, EStats } = require('../tcp/protocol');
const { buildStatsRes } = require('../tcp/matchstats');

const GROUP = 'settlement';
const { isBORating } = require('../handlers/_boRanking');

async function getMatchMode(bus, matchId) {
  try {
    const raw = await bus.getKey(`match:${matchId}:mode`);
    if (!raw) return null;
    const mode = JSON.parse(raw);
    return {
      game_mode: Number(mode.game_mode || 0),
      match_mode: Number(mode.match_mode || 0),
      map_id: Number(mode.map_id || 0)
    };
  } catch (e) {
    logger.warn(`[settlement] mode lookup match=${matchId}: ${e.message}`);
    return null;
  }
}

// Per-player counters the match server stores next to the result (see publishDetail in results.go).
async function getDetail(bus, matchId, accountId) {
  try {
    return JSON.parse(await bus.getKey(`epmatch:${matchId}:${accountId}`)) || {};
  } catch (e) {
    logger.warn(`[settlement] detail match=${matchId} uid=${accountId}: ${e.message}`);
    return {};
  }
}

async function handleMatchResult(env, repo, bus) {
  const mr = Bus.payload(env, 'MatchResult');
  if (!mr.match_id || !Array.isArray(mr.players)) {
    logger.warn('[settlement] match.result missing match_id/players — dropping');
    return;
  }
  const mode = await getMatchMode(bus, mr.match_id);
  let credited = 0;
  let ranked = 0;
  const results = {}; // account_id -> { detail, ladder } for the result screen
  for (const pr of mr.players) {
    if (!pr.account_id) continue;
    const uid = Number(pr.account_id);
    const detail = await getDetail(bus, mr.match_id, uid);
    const r = await repo.settleMatchResult(mr.match_id, pr, mode, detail);
    if (r.credited) credited++;

    let ladder = r.br;
    if (isBORating(mode)) {
      const rr = await repo.settleBORanking(mr.match_id, pr);
      if (rr.fresh) ladder = rr;
      if (rr.diamond_reward) {
        logger.info(`[settlement] CS rank-up reward uid=${uid} rank=${rr.rank_before}->${rr.rank_after} diamonds=+${rr.diamond_reward} total=${rr.gems_after}`);
      }
    }
    if (ladder) {
      ranked++;
      logger.info(`[settlement] ranked uid=${uid} points=${ladder.points_before}->${ladder.points_after} rank=${ladder.rank_before}->${ladder.rank_after}`);
    }
    results[uid] = { detail, ladder };

    // Elite Pass medals from missions finished by this match.
    if (r.medalsNow) {
      await eventPush.medals(r.medalsNow, logger, bus);
      await eventPush.items(uid, r.medalsNow.missionItems, logger, bus);
      await eventPush.wallet(r.medalsNow, logger);
    }

    // Rewards of daily and weekly missions finished by this match.
    if (r.rewarded) {
      await eventPush.wallet(r.rewarded, logger);
      await eventPush.items(uid, r.rewarded.items, logger, bus);
    }

    // Live progress for the daily mission screen.
    if (r.missions && r.missions.length) {
      try { await eventPush.activities(uid, r.missions, bus); } catch (e) { logger.warn(`[settlement] mission push: ${e.message}`); }
    }

    // Refresh the gateway's in-memory player so coins, missions and rank show without a relog.
    if (r.fresh || ladder) {
      try { await bus.publishPS('player.updated', 'PlayerUpdated', { account_id: uid }); } catch (_) { /* best effort */ }
    }
  }
  if (!mode) logger.warn(`[settlement] match=${mr.match_id}: mode metadata missing; ranked settlement skipped`);
  logger.info(`[settlement] match=${mr.match_id} players=${mr.players.length} credited=${credited} ranked=${ranked}`);
  // Post-match lobby scoreboard: push MATCHSTATS_NTF to each ONLINE player with their
  // rewards (MatchIncome) + the full scoreboard (MatchStats.teammates). Best-effort —
  // the settled ledger is the source of truth; this is just the UI push.
  try { await pushMatchStats(mr, repo, bus, mode, results); } catch (e) { logger.warn(`[settlement] match-stats push: ${e.message}`); }
}

// Push the post-match result UI to each connected player (protocol STATS /
// MATCHSTATS_NTF) via the gw.push relay, built from the same settled data.
async function pushMatchStats(mr, repo, bus, mode, results) {
  const accts = {};
  await Promise.all(mr.players.map(async (pr) => {
    const acc = await repo.getById(pr.account_id).catch(() => null);
    if (acc && acc.clan_id && repo.getClanById) {
      try {
        const clan = await repo.getClanById(Number(acc.clan_id));
        if (clan) { acc.clan = { id: Number(clan.clan_id), name: String(clan.name || '') }; acc.clan_name = String(clan.name || ''); }
      } catch (err) { logger.warn(`[settlement] clan lookup uid=${pr.account_id}: ${err.message}`); }
    }
    accts[pr.account_id] = acc;
  }));
  let pushed = 0;
  for (const pr of mr.players) {
    if (!accts[pr.account_id]) continue;
    const content = buildStatsRes(pr, mr.players, accts, mr.match_id, mode, results);
    if (!content) continue;
    await bus.publishPS('gw.push', 'GatewayPush', {
      target_account_id: pr.account_id,
      protocol: EProtocol.STATS,
      cmd: EStats.MATCHSTATS_NTF,
      content
    });
    pushed++; // the gateway keeps it for a player who is reconnecting
  }
  if (pushed) logger.info(`[settlement] pushed match-stats for ${pushed} player(s) for match=${mr.match_id}`);
}

async function main() {
  if (!config.postgres.url) {
    logger.error('[settlement] DATABASE_URL is required — settlement writes the Postgres ledger. Exiting.');
    process.exit(1);
  }
  const repo = getRepo();
  const bus = new Bus({ url: config.redis.url, source: 'settlement', node: config.nodeId });
  const consumer = config.nodeId;
  // A handler throw (e.g. a DB blip) leaves the message PENDING for redelivery — safe
  // because settleMatchResult is idempotent on (match_id, account_id).
  bus.subscribeStream('match.result', GROUP, consumer, (env) => handleMatchResult(env, repo, bus));
  logger.info(`[settlement] up — consuming stream:match.result as ${GROUP}/${consumer}`);

  const shutdown = async (sig) => {
    logger.info(`[settlement] ${sig} — shutting down`);
    try { await bus.close(); } catch (_) { /* ignore */ }
    try { if (repo.close) await repo.close(); } catch (_) { /* ignore */ }
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => { logger.error(`[settlement] fatal: ${err.message}`); process.exit(1); });
