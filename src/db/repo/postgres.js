'use strict';

// PostgreSQL account repository — the async mirror of src/db/player.js. The rich
// player document lives in accounts.state (JSONB); the indexed columns are kept
// in sync on write. Behaviour matches player.js exactly (same getters, same
// createFromLogin insert-then-fill, same denormalised columns) so the two stores
// can run side by side for parity before the cutover.
//
// NOTE (Phase 1): DEFAULT_PLAYER / deriveOpenId are borrowed from player.js, which
// pulls in the SQLite module. Step 3 extracts them to a store-agnostic accountDoc
// module so the Postgres path no longer depends on better-sqlite3.
const { Pool } = require('pg');

const { DEFAULT_PLAYER, deriveOpenId } = require('../player');
const logger = require('../../logger');
const { state: brRankState, rankFromPoints, isBRRanked } = require('../../handlers/_brRanking');
const { normalize: normalizeBORanking, applyResult: applyBOResult, RANK_UP_GEMS } = require('../../handlers/_boRanking');
const { isEligibleMatch, matchProgress, applyProgress, collect: collectEPMissions } = require('../../ep/missions');
const { applyMatch, collect: collectMissions } = require('../../events');

// Turn an accounts row into the rich player document. `state` (JSONB) is already
// a parsed object from node-postgres; overlay the authoritative index columns.
function rowToAccount(row) {
  if (!row) return null;
  const hasState = row.state && typeof row.state === 'object' && Object.keys(row.state).length > 0;
  const acc = hasState ? row.state : DEFAULT_PLAYER();
  acc.uid = Number(row.account_id);
  acc.account_id = Number(row.account_id);
  // The relational PostgreSQL clan_id column is authoritative for membership
  // lookups. Do not synthesize or write state.clan here; this is read-only.
  if (row.clan_id != null) {
    acc.clan_id = Number(row.clan_id);
    // Kicked, or the guild was dismissed: forget the copy kept in the profile.
    if (acc.clan && Number(acc.clan.id || 0) !== acc.clan_id) { acc.clan = null; acc.clan_name = ''; acc.member_type = 0; }
  }
  if (row.open_id != null) acc.open_id = row.open_id;
  if (row.token != null) acc.token = row.token;
  if (row.token_created_at != null) acc.token_created_at = Number(row.token_created_at);
  return acc;
}

// The denormalised columns extracted from the account doc, kept in sync on save.
function denorm(account) {
  return {
    open_id_type: account.open_id_type ?? null,
    nickname: account.nickname ?? null,
    region: account.region ?? null,
    language: account.language ?? null,
    device_id: account.device_id ?? null,
    client_version: account.client_version ?? null,
    level: account.level ?? 1,
    clan_id: Number(account.clan_id != null ? account.clan_id : (account.clan && account.clan.id)) || 0,
    token: account.token ?? null,
    token_created_at: account.token_created_at ?? 0
  };
}

class PostgresRepo {
  // pool is injectable for testing (pg-mem); otherwise built from the URL.
  constructor(url, pool) {
    this.pool = pool || new Pool({ connectionString: url });
    if (this.pool.on) this.pool.on('error', (err) => logger.error(`[repo:pg] pool: ${err.message}`));
  }

  async getByToken(token) {
    if (!token) return null;
    const { rows } = await this.pool.query('SELECT * FROM accounts WHERE token = $1', [token]);
    return rowToAccount(rows[0]);
  }

  async getById(uid) {
    if (!uid) return null;
    const { rows } = await this.pool.query('SELECT * FROM accounts WHERE account_id = $1', [uid]);
    return rowToAccount(rows[0]);
  }

  async getByOpenId(openId) {
    if (!openId) return null;
    const { rows } = await this.pool.query('SELECT * FROM accounts WHERE open_id = $1', [openId]);
    if (rows[0]) return rowToAccount(rows[0]);
    // A login that the player linked to an account (MajorGuestBind, MajorSecondaryAccountBind).
    const linked = await this.pool.query(
      `SELECT a.* FROM accounts a JOIN account_identities i ON i.account_id = a.account_id
        WHERE i.open_id = $1 ORDER BY i.updated_at DESC LIMIT 1`, [openId]);
    return rowToAccount(linked.rows[0]);
  }

  /** Link another login (open_id) to an account. One login belongs to one account only. */
  async bindIdentity(accountId, kind, openId, platformType, accessToken) {
    const now = Math.floor(Date.now() / 1000);
    const { rowCount } = await this.pool.query(
      `INSERT INTO account_identities(account_id, identity_kind, open_id, platform_type, access_token, created_at, updated_at)
       SELECT $1::bigint, $2::text, $3::text, $4::int, $5::text, $6::bigint, $6::bigint
        WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE open_id = $3::text AND account_id <> $1::bigint)
          AND NOT EXISTS (SELECT 1 FROM account_identities WHERE open_id = $3::text AND account_id <> $1::bigint)
       ON CONFLICT (account_id, identity_kind) DO UPDATE
         SET open_id = EXCLUDED.open_id, platform_type = EXCLUDED.platform_type,
             access_token = EXCLUDED.access_token, updated_at = EXCLUDED.updated_at`,
      [accountId, kind, openId, platformType || 0, accessToken, now]
    );
    return rowCount ? { ok: true } : { ok: false, reason: 'IDENTITY_ALREADY_BOUND' };
  }

  /** Soft delete: the account is marked and signed out, its data stays so that a new login brings it back. */
  async deleteAccount(accountId) {
    const { rowCount } = await this.pool.query(
      'UPDATE accounts SET deleted_at = $2, token = NULL WHERE account_id = $1',
      [accountId, Math.floor(Date.now() / 1000)]
    );
    return rowCount > 0;
  }

  // Batch fetch — replaces the N+1 per-id loops in the friend/clan fan-outs. Uses
  // a bound IN list (portable + plenty efficient for the bounded friend/clan sizes).
  async getByIds(ids) {
    if (!ids || !ids.length) return [];
    const placeholders = ids.map((_, i) => `$${i + 1}`).join(',');
    const { rows } = await this.pool.query(
      `SELECT * FROM accounts WHERE account_id IN (${placeholders})`,
      ids
    );
    return rows.map(rowToAccount);
  }

  async listAccounts(limit = 500) {
    const lim = Math.max(1, Math.min(1000, Number(limit) || 500));
    const { rows } = await this.pool.query('SELECT * FROM accounts ORDER BY account_id LIMIT $1', [lim]);
    return rows.map(rowToAccount);
  }

  // Resolve a published Workshop map by its share code without scanning only the
  // first N accounts. The map payload remains in the publisher's persisted JSON state.
  async findWorkshopByCode(code) {
    const wanted = String(code || '').trim().toUpperCase();
    if (!wanted) return null;
    const { rows } = await this.pool.query(
      `SELECT a.*
         FROM accounts a
        WHERE EXISTS (
          SELECT 1
            FROM jsonb_array_elements(
              CASE
                WHEN jsonb_typeof(a.state->'workshop'->'share_slots') = 'array'
                  THEN a.state->'workshop'->'share_slots'
                ELSE '[]'::jsonb
              END
            ) AS slots(slot)
           WHERE upper(COALESCE(slots.slot->>'workshop_code', '')) = $1
             AND COALESCE(slots.slot->>'slot_state', '0') = '1'
        )
        LIMIT 1`,
      [wanted]
    );
    return rowToAccount(rows[0]);
  }

  async searchByNickname(pattern) {
    const { rows } = await this.pool.query(
      'SELECT account_id FROM accounts WHERE nickname ILIKE $1 LIMIT 20',
      [`%${pattern}%`]
    );
    return rows.map((r) => Number(r.account_id));
  }

  // Fast autocomplete for the admin panel. UID and nickname are searched in one
  // query and prefix matches are returned before fuzzy contains matches.
  async searchAccounts(query, limit = 12) {
    const q = String(query || '').trim();
    if (!q) return [];
    const safeLimit = Math.max(1, Math.min(Number(limit) || 12, 50));
    const digits = q.replace(/[^0-9]/g, '');
    const uidPattern = digits ? `%${digits}%` : '';
    const namePattern = `%${q}%`;
    const prefixPattern = `${q}%`;
    const { rows } = await this.pool.query(
      `SELECT * FROM accounts
        WHERE nickname ILIKE $1
           OR CAST(account_id AS TEXT) LIKE $2
        ORDER BY
          CASE
            WHEN nickname ILIKE $3 THEN 0
            WHEN CAST(account_id AS TEXT) LIKE $4 THEN 1
            ELSE 2
          END,
          account_id ASC
        LIMIT $5`,
      [namePattern, uidPattern || namePattern, prefixPattern, digits ? `${digits}%` : namePattern, safeLimit]
    );
    return rows.map(rowToAccount);
  }

  // Patch only the requested account fields. This is intentionally narrower than
  // save(account): admin edits must never rewrite another player's wallet/state.
  async patchFields(account, fields) {
    if (!account) return account;
    const accountId = Number(account.uid || account.account_id);
    if (!accountId) throw new Error('repo.patchFields: account has no uid/account_id');
    const allowed = new Set(fields || []);
    const keys = [...allowed].filter(k => Object.prototype.hasOwnProperty.call(account, k));
    if (!keys.length) return account;
    const values = [accountId];
    const sets = [];
    for (const key of keys) {
      values.push(JSON.stringify(account[key]));
      sets.push(`state = jsonb_set(COALESCE(state, '{}'::jsonb), '{${key.replace(/[^a-zA-Z0-9_]/g, '')}}', $${values.length}::jsonb, true)`);
    }
    const d = denorm(account);
    values.push(d.nickname, d.region, d.language, d.device_id, d.level, d.clan_id, d.open_id_type, d.client_version);
    await this.pool.query(
      `UPDATE accounts SET ${sets.join(', ')},
         nickname=$${values.length-7}, region=$${values.length-6}, language=$${values.length-5},
         device_id=$${values.length-4}, level=$${values.length-3}, clan_id=$${values.length-2},
         open_id_type=$${values.length-1}, client_version=$${values.length}
       WHERE account_id=$1`,
      values
    );
    return account;
  }

  async save(account) {
    if (!account) return account;
    const accountId = account.uid || account.account_id;
    if (!accountId) throw new Error('repo.save: account has no uid/account_id');
    account.uid = accountId;
    account.account_id = accountId;
    account.last_login_at = account.last_login_at || Date.now();
    const d = denorm(account);
    await this.pool.query(
      `UPDATE accounts SET
         open_id_type=$2, nickname=$3, region=$4, language=$5, device_id=$6,
         client_version=$7, level=$8, clan_id=$9, last_login_at=$10,
         token=$11, token_created_at=$12, state=$13::jsonb
       WHERE account_id=$1`,
      [
        accountId, d.open_id_type, d.nickname, d.region, d.language, d.device_id,
        d.client_version, d.level, d.clan_id, account.last_login_at, d.token,
        d.token_created_at, JSON.stringify(account)
      ]
    );
    return account;
  }

  async createFromLogin(loginReqObj) {
    const req = loginReqObj || {};
    const openId = deriveOpenId(req);
    const now = Date.now();

    const existing = await this.getByOpenId(openId);
    if (existing) {
      if (req.open_id_type != null) existing.open_id_type = String(req.open_id_type);
      if (req.nickname) existing.nickname = String(req.nickname);
      if (req.region) existing.region = String(req.region);
      if (req.language) existing.language = String(req.language);
      if (req.device_id) existing.device_id = String(req.device_id);
      if (req.client_version) existing.client_version = String(req.client_version);
      return this.save(existing);
    }

    // Insert a placeholder to obtain the identity account_id, then persist the doc.
    const { rows } = await this.pool.query(
      `INSERT INTO accounts
         (open_id, open_id_type, nickname, region, language, device_id,
          client_version, level, clan_id, created_at, last_login_at,
          token, token_created_at, raw_login, state)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb)
       RETURNING account_id`,
      [
        openId,
        req.open_id_type != null ? String(req.open_id_type) : null,
        req.nickname ? String(req.nickname) : 'Player',
        req.region ? String(req.region) : null,
        req.language ? String(req.language) : null,
        req.device_id ? String(req.device_id) : null,
        req.client_version ? String(req.client_version) : null,
        100, 0, now, now, null, 0, JSON.stringify(req), '{}'
      ]
    );

    const acc = DEFAULT_PLAYER();
    acc.uid = Number(rows[0].account_id);
    acc.account_id = acc.uid;
    acc.open_id = openId;
    acc.open_id_type = req.open_id_type != null ? String(req.open_id_type) : null;
    if (req.nickname) acc.nickname = String(req.nickname);
    acc.region = req.region ? String(req.region) : null;
    acc.language = req.language ? String(req.language) : null;
    acc.device_id = req.device_id ? String(req.device_id) : null;
    acc.client_version = req.client_version ? String(req.client_version) : null;
    acc.created_at = now;
    acc.last_login_at = now;

    logger.info(`[repo:pg] created account uid=${acc.uid} open_id=${openId}`);
    return this.save(acc);
  }

  // Phase 3 settlement: idempotently record ONE player's match result and, only on a
  // FRESH insert, credit their persistent coins (accounts.state.coins — what
  // GetLoginData reads). The (match_id, account_id) PK + single transaction make
  // at-least-once Stream redelivery safe: a redelivery hits the conflict and credits
  // nothing. Returns { fresh, credited }.
  async ensureMatchResultsTable() {
    await this.pool.query(`CREATE TABLE IF NOT EXISTS match_results (
      match_id TEXT NOT NULL, account_id BIGINT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
      coins INTEGER NOT NULL DEFAULT 0, kills INTEGER NOT NULL DEFAULT 0, deaths INTEGER NOT NULL DEFAULT 0,
      win BOOLEAN NOT NULL DEFAULT FALSE, rank_points INTEGER NOT NULL DEFAULT 0, xp INTEGER NOT NULL DEFAULT 0,
      damage INTEGER NOT NULL DEFAULT 0, settled_at BIGINT, PRIMARY KEY (match_id, account_id)
    )`);
    await this.pool.query(`ALTER TABLE match_results ADD COLUMN IF NOT EXISTS damage INTEGER NOT NULL DEFAULT 0`);
    await this.pool.query(`ALTER TABLE match_results ADD COLUMN IF NOT EXISTS game_mode INTEGER NOT NULL DEFAULT 15`);
    await this.pool.query(`ALTER TABLE match_results ADD COLUMN IF NOT EXISTS match_mode INTEGER NOT NULL DEFAULT 1`);
    await this.pool.query(`ALTER TABLE match_results ADD COLUMN IF NOT EXISTS map_id INTEGER NOT NULL DEFAULT 1`);
    // Battle Royale: final place, participants, seconds survived, ranked points around the match.
    for (const col of ['placement', 'participants', 'survival', 'points_before', 'points_after']) {
      await this.pool.query(`ALTER TABLE match_results ADD COLUMN IF NOT EXISTS ${col} INTEGER NOT NULL DEFAULT 0`);
    }
  }

  async applyEPMissionProgress(client, accountId, progress, mode) {
    if (!isEligibleMatch(mode)) return [];

    const { rows } = await client.query(
      'SELECT state FROM accounts WHERE account_id = $1 FOR UPDATE',
      [accountId]
    );
    if (!rows.length) return [];

    const account = rows[0].state && typeof rows[0].state === 'object' ? rows[0].state : {};
    const changed = applyProgress(account, progress);
    const collected = collectEPMissions(account);
    if (!changed.length && !collected.ids.length) return [];
    if (collected.ids.length) {
      logger.info(`[ep] uid=${accountId} missions ${collected.ids.join(',')} collected: +${collected.badges} medals +${collected.gems} diamonds`);
    }

    await client.query(
      'UPDATE accounts SET state = $2::jsonb WHERE account_id = $1',
      [accountId, JSON.stringify(account)]
    );
    return collected.ids.length ? Object.assign(changed, { wallet: account, items: collected.items }) : changed;
  }

  // Daily and weekly missions (src/events): one more match, its kills, win, mode and time played.
  async applyDailyMissions(client, accountId, pr, mode, detail) {
    const { rows } = await client.query('SELECT state FROM accounts WHERE account_id = $1 FOR UPDATE', [accountId]);
    if (!rows.length) return [];
    const account = rows[0].state && typeof rows[0].state === 'object' ? rows[0].state : {};
    const gameMode = Number(mode && mode.game_mode || 0);
    const changed = applyMatch(account, {
      kills: pr.kills,
      win: !!pr.win,
      br: gameMode === 1 || gameMode === 2,
      cs: gameMode === 15,
      seconds: detail && detail.duration_seconds
    });
    const done = collectMissions(account);
    const keys = ['daily_events', 'weekly_events'];
    if (done.ids.length) keys.push('coins', 'gems', 'wallet', 'backpack');
    await client.query(
      "UPDATE accounts SET state = COALESCE(state, '{}'::jsonb) || $2::jsonb WHERE account_id = $1",
      [accountId, JSON.stringify(Object.fromEntries(keys.map((k) => [k, account[k]])))]
    );
    const list = [...changed.filter((m) => !done.ids.includes(m.id)), ...done.infos];
    if (!done.ids.length) return list;
    logger.info(`[events] uid=${accountId} missions ${done.ids.join(',')} collected`);
    const items = done.awards.items.map((i) => [i.id, account.backpack.items.find((v) => Number(v.id) === i.id).cnt]);
    return Object.assign(list, { wallet: account, items });
  }

  /**
   * Award persistent guild/clan experience for player kills.
   *
   * Clan membership is relationally authoritative.  The clan EXP/level lives
   * in clans.meta so this feature works with the existing schema and remains
   * backwards compatible with old clan rows. 10 clan EXP is awarded per kill.
   * Level progression is cumulative: level N -> N+1 requires N*1000 total
   * EXP, with a hard cap at level 7 (the 1.69.x guild level range).
   *
   * The caller passes its already-open settlement transaction client, so clan
   * EXP and the match ledger/account reward are committed atomically.
   */
  async applyClanKillExperience(client, accountId, kills) {
    const uid = Number(accountId || 0);
    const count = Math.max(0, Math.floor(Number(kills || 0)));
    if (!client || !uid || !count) return { clanId: 0, expAdded: 0, level: 0, levelUps: 0 };

    const member = await client.query(
      `SELECT cm.clan_id
         FROM clan_members cm
        WHERE cm.account_id = $1
        ORDER BY cm.joined_at ASC NULLS LAST, cm.clan_id ASC
        LIMIT 1`,
      [uid]
    );
    if (!member.rows.length) return { clanId: 0, expAdded: 0, level: 0, levelUps: 0 };

    const clanId = Number(member.rows[0].clan_id || 0);
    if (!clanId) return { clanId: 0, expAdded: 0, level: 0, levelUps: 0 };

    const clan = await client.query(
      `SELECT clan_id, meta
         FROM clans
        WHERE clan_id = $1
        FOR UPDATE`,
      [clanId]
    );
    if (!clan.rows.length) return { clanId: 0, expAdded: 0, level: 0, levelUps: 0 };

    const meta = clan.rows[0].meta && typeof clan.rows[0].meta === 'object'
      ? clan.rows[0].meta
      : {};
    const beforeExp = Math.max(0, Math.floor(Number(meta.clan_exp ?? 0)));
    const beforeLevel = Math.max(1, Math.min(7, Math.floor(Number(meta.clan_level ?? meta.level ?? 1))));
    const expAdded = count * 10;
    const afterExp = beforeExp + expAdded;
    let afterLevel = beforeLevel;
    while (afterLevel < 7 && afterExp >= afterLevel * 1000) afterLevel++;

    const next = {
      ...meta,
      clan_exp: afterExp,
      clan_level: afterLevel
    };
    await client.query(
      `UPDATE clans SET meta = $2::jsonb WHERE clan_id = $1`,
      [clanId, JSON.stringify(next)]
    );

    return {
      clanId,
      expAdded,
      level: afterLevel,
      levelUps: Math.max(0, afterLevel - beforeLevel)
    };
  }

  // Adds the points of one ranked Battle Royale match; the tier follows from the points.
  async applyBRRankPoints(client, accountId, delta) {
    const { rows } = await client.query('SELECT state FROM accounts WHERE account_id = $1 FOR UPDATE', [accountId]);
    if (!rows.length) return null;
    const before = brRankState(rows[0].state || {});
    const points = Math.max(0, before.ranking_points + delta);
    const rank = rankFromPoints(points);
    await client.query(
      `UPDATE accounts SET state = COALESCE(state, '{}'::jsonb) || $2::jsonb WHERE account_id = $1`,
      [accountId, JSON.stringify({
        ranking_points: points,
        rank,
        max_rank: Math.max(before.max_rank, rank),
        max_ranking_points: Math.max(before.max_ranking_points, points)
      })]
    );
    return { points_before: before.ranking_points, points_after: points, rank_before: before.rank, rank_after: rank };
  }

  // detail: the counters of the match server that PlayerResult has no field for (settlement.js reads them).
  async settleMatchResult(matchId, pr, mode = null, detail = {}) {
    await this.ensureMatchResultsTable();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const settledAt = Date.now();
      const ins = await client.query(
        `INSERT INTO match_results
           (match_id, account_id, coins, kills, deaths, win, rank_points, xp, damage,
            settled_at, game_mode, match_mode, map_id, placement, participants, survival)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         ON CONFLICT (match_id, account_id) DO NOTHING
         RETURNING account_id`,
        [String(matchId), pr.account_id, pr.coins | 0, pr.kills | 0, pr.deaths | 0,
          !!pr.win, pr.rank_points | 0, pr.xp | 0, pr.damage | 0, settledAt,
          mode ? Number(mode.game_mode || 15) : 15,
          mode ? Number(mode.match_mode || 1) : 1,
          mode ? Number(mode.map_id || 1) : 1,
          Number(detail.placement || 0), Number(detail.participants || 0), Number(detail.survival_seconds || 0)]
      );
      const fresh = ins.rows.length === 1; // 0 rows on conflict = already settled
      let credited = false;
      let br = null;
      let missions = [];
      let medalsNow = null;
      if (fresh) {
        // Guild EXP is earned from kills in every settled match except Training.
        // Battle Royale is intentionally allowed here as long as it reaches the
        // normal match.result settlement path.
        const training = mode && Number(mode.game_mode) === 23;
        if (!training) {
          const clanAward = await this.applyClanKillExperience(client, pr.account_id, pr.kills);
          if (clanAward.expAdded) {
            logger.info(`[clan] uid=${pr.account_id} clan=${clanAward.clanId} +${clanAward.expAdded} XP level=${clanAward.level}`);
          }
        }

        // EP missions count Clash Squad and Battle Royale (see isEligibleMatch), never Training.
        const epProgress = matchProgress(pr, detail, mode);
        const ep = await this.applyEPMissionProgress(client, pr.account_id, epProgress, mode);
        if (ep.wallet) medalsNow = { ...ep.wallet, uid: Number(pr.account_id), missionItems: ep.items };
        if (!training) missions = await this.applyDailyMissions(client, pr.account_id, pr, mode, detail);

        if (isBRRanked(mode)) {
          br = await this.applyBRRankPoints(client, pr.account_id, pr.rank_points | 0);
          if (br) {
            await client.query(
              'UPDATE match_results SET points_before = $3, points_after = $4 WHERE match_id = $1 AND account_id = $2',
              [String(matchId), pr.account_id, br.points_before, br.points_after]
            );
          }
        }

        const history = JSON.stringify({
          match_id: String(matchId), account_id: Number(pr.account_id), coins: pr.coins | 0,
          kills: pr.kills | 0, deaths: pr.deaths | 0, win: !!pr.win, rank_points: pr.rank_points | 0,
          xp: pr.xp | 0, damage: pr.damage | 0, settled_at: settledAt,
          match_mode: mode ? Number(mode.match_mode || 1) : 1,
          group_mode: 1,
          game_mode: mode ? Number(mode.game_mode || 15) : 15,
          map_id: mode ? Number(mode.map_id || 1) : 1,
          placement: Number(detail.placement || 0), player_count: Number(detail.participants || 0)
        });
        await client.query(
          `UPDATE accounts
              SET state = jsonb_set(
                jsonb_set(COALESCE(state, '{}'::jsonb), '{coins}',
                  to_jsonb(COALESCE((state->>'coins')::bigint, 0) + $2::bigint)),
                '{match_history}',
                  COALESCE(state->'match_history', '[]'::jsonb) || $3::jsonb)
            WHERE account_id = $1`,
          [pr.account_id, pr.coins | 0, history]
        );
        credited = (pr.coins | 0) > 0;
      }
      await client.query('COMMIT');
      // Mission rewards to show at once; the match coins were added after the missions were read.
      let rewarded = null;
      if (missions.wallet) {
        const w = missions.wallet;
        rewarded = { uid: Number(pr.account_id), coins: Number(w.coins || 0) + (pr.coins | 0), gems: Number(w.gems || 0), items: missions.items };
      }
      return { fresh, credited, br, missions, medalsNow, rewarded };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  // --- friends / friend-requests (relational; canonical over the state blob) --------
  // Friendships are stored BOTH ways ((a,b) and (b,a)) so "friends of X" is a single
  // indexed lookup, and adding/removing is atomic → the two sides can never desync
  // (the old blob mirrored two docs by hand and could).

  async getFriendIds(uid) {
    if (!uid) return [];
    const { rows } = await this.pool.query(
      'SELECT b FROM friendships WHERE a = $1 AND b <> $1',
      [uid]
    );
    return rows.map((r) => Number(r.b)).filter((id) => Number.isSafeInteger(id) && id > 0);
  }

  async getRequestIds(uid) {
    if (!uid) return [];
    const { rows } = await this.pool.query('SELECT from_id FROM friend_requests WHERE target_id = $1', [uid]);
    return rows.map((r) => Number(r.from_id));
  }

  async addRequest(targetId, fromId) {
    if (!targetId || !fromId || Number(targetId) === Number(fromId)) return;
    await this.pool.query(
      'INSERT INTO friend_requests (target_id, from_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [targetId, fromId, Date.now()]
    );
  }

  async removeRequest(targetId, fromId) {
    if (!targetId || !fromId) return;
    await this.pool.query('DELETE FROM friend_requests WHERE target_id = $1 AND from_id = $2', [targetId, fromId]);
  }

  // Establish a mutual friendship and clear any pending request between the two, atomically.
  async addFriendship(a, b) {
    if (!a || !b || Number(a) === Number(b)) return;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO friendships (a,b,created_at) VALUES ($1,$2,$3),($2,$1,$3) ON CONFLICT DO NOTHING',
        [a, b, Date.now()]
      );
      await client.query(
        'DELETE FROM friend_requests WHERE (target_id=$1 AND from_id=$2) OR (target_id=$2 AND from_id=$1)',
        [a, b]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async removeFriendship(a, b) {
    if (!a || !b) return;
    await this.pool.query('DELETE FROM friendships WHERE (a=$1 AND b=$2) OR (a=$2 AND b=$1)', [a, b]);
  }
  
  /**
   * Get recommended friends based on rank and region.
   * Simple mode: returns any players from the database except the current user.
   */
  async getRecommendedFriends({ currentUid, limit = 20 }) {
    // Use parameterized query for safety
    const query = `
      SELECT * FROM accounts 
      WHERE account_id != $1 
      ORDER BY random() 
      LIMIT $2
    `;

    const values = [currentUid, limit];

    try {
      const { rows } = await this.pool.query(query, values);
      return rows.map(rowToAccount);
    } catch (err) {
      logger.error(`[repo:pg] getRecommendedFriends error: ${err.message}`);
      throw err;
    }
  }


  // -------------------------------------------------------------------------
  // Relational clan reads. These methods are deliberately READ-ONLY: they do
  // not touch accounts.state and do not create/update accounts.

  async getClanIdByAccountId(accountId) {
    if (!accountId) return 0;
    const { rows } = await this.pool.query(
      `SELECT clan_id FROM clan_members WHERE account_id = $1 ORDER BY joined_at ASC NULLS LAST LIMIT 1`,
      [accountId]
    );
    if (rows[0]) return Number(rows[0].clan_id);

    // Owner may exist before/without a member row in older data.
    const owner = await this.pool.query(
      `SELECT clan_id FROM clans WHERE owner_id = $1 ORDER BY clan_id LIMIT 1`,
      [accountId]
    );
    return owner.rows[0] ? Number(owner.rows[0].clan_id) : 0;
  }

  async createClan({ name, ownerId, createdAt, meta = {} }) {
    const safeName = String(name || '').trim();
    const oid = Number(ownerId || 0);
    if (!safeName || !oid) return null;
    const { rows } = await this.pool.query(
      `INSERT INTO clans (name, owner_id, created_at, meta)
       VALUES ($1, $2, $3, $4::jsonb)
       RETURNING clan_id, name, owner_id, created_at, meta`,
      [safeName, oid, Number(createdAt || Math.floor(Date.now() / 1000)), JSON.stringify(meta || {})]
    );
    return rows[0] || null;
  }

  async addClanMember(clanId, accountId, role = 0, joinedAt = Math.floor(Date.now() / 1000)) {
    if (!clanId || !accountId) return false;
    await this.pool.query(
      `INSERT INTO clan_members (clan_id, account_id, role, joined_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (clan_id, account_id) DO UPDATE SET role = EXCLUDED.role`,
      [Number(clanId), Number(accountId), Number(role || 0), Number(joinedAt)]
    );
    await this.pool.query(`UPDATE accounts SET clan_id = $2 WHERE account_id = $1`, [Number(accountId), Number(clanId)]);
    return true;
  }

  async removeClanMember(clanId, accountId) {
    if (!clanId || !accountId) return false;
    await this.pool.query(`DELETE FROM clan_members WHERE clan_id = $1 AND account_id = $2`, [Number(clanId), Number(accountId)]);
    await this.pool.query(`UPDATE accounts SET clan_id = 0 WHERE account_id = $1 AND clan_id = $2`, [Number(accountId), Number(clanId)]);
    return true;
  }

  async deleteClan(clanId) {
    if (!clanId) return false;
    await this.pool.query(`UPDATE accounts SET clan_id = 0 WHERE clan_id = $1`, [Number(clanId)]);
    await this.pool.query(`DELETE FROM clans WHERE clan_id = $1`, [Number(clanId)]);
    return true;
  }

  async addClanApplication(clanId, accountId) {
    await this.pool.query(`INSERT INTO clan_applications (clan_id, account_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [Number(clanId), Number(accountId), Math.floor(Date.now()/1000)]);
  }

  async getClanApplications(clanId) {
    const { rows } = await this.pool.query(`SELECT ca.account_id,ca.clan_id,ca.created_at,a.nickname,a.region,a.level,a.state FROM clan_applications ca JOIN accounts a ON a.account_id=ca.account_id WHERE ca.clan_id=$1 ORDER BY ca.created_at ASC`, [Number(clanId)]);
    return rows;
  }

  async removeClanApplication(clanId, accountId) {
    await this.pool.query(`DELETE FROM clan_applications WHERE clan_id=$1 AND account_id=$2`, [Number(clanId), Number(accountId)]);
  }

  async getClanById(clanId) {
    if (!clanId) return null;
    const { rows } = await this.pool.query(
      `SELECT c.clan_id, c.name, c.owner_id, c.created_at, c.meta,
              COUNT(cm.account_id)::int AS member_num
         FROM clans c
         LEFT JOIN clan_members cm ON cm.clan_id = c.clan_id
        WHERE c.clan_id = $1
        GROUP BY c.clan_id, c.name, c.owner_id, c.created_at, c.meta`,
      [clanId]
    );
    return rows[0] || null;
  }

  async updateClanMeta(clanId, patch) {
    if (!clanId || !patch || typeof patch !== 'object') return null;
    const { rows } = await this.pool.query(
      `UPDATE clans
          SET meta = COALESCE(meta, '{}'::jsonb) || $2::jsonb
        WHERE clan_id = $1
      RETURNING clan_id, name, owner_id, created_at, meta`,
      [clanId, JSON.stringify(patch)]
    );
    return rows[0] || null;
  }

  async updateClanName(clanId, name) {
    if (!clanId || !name) return null;
    const { rows } = await this.pool.query(
      `UPDATE clans SET name = $2 WHERE clan_id = $1
       RETURNING clan_id, name, owner_id, created_at, meta`,
      [clanId, String(name)]
    );
    return rows[0] || null;
  }

  async repairLegacyClan(account) {
    if (!account) return null;
    const clanId = Number(account.clan_id || (account.clan && account.clan.id) || 0);
    if (!clanId) return account;
    const row = await this.getClanById(clanId);
    if (!row) return account;

    const meta = row.meta && typeof row.meta === 'object' ? row.meta : {};
    account.clan_id = clanId;
    account.clan = {
      ...(account.clan && typeof account.clan === 'object' ? account.clan : {}),
      id: clanId,
      name: String(row.name || ''),
      role: Number(account.member_type || (Number(row.owner_id) === Number(account.uid) ? 1 : 0)),
      rank: Number(account.clan_rank || 0),
      points: Number(meta.honor_point || 0),
      members: Array.isArray(account.clan && account.clan.members) ? account.clan.members : []
    };
    return account;
  }

  async getClanCaptainByClanId(clanId) {
    const clan = await this.getClanById(clanId);
    if (!clan) return null;
    const ownerId = Number(clan.owner_id || 0);
    if (!ownerId) return null;
    const { rows } = await this.pool.query(
      `SELECT * FROM accounts WHERE account_id = $1 LIMIT 1`,
      [ownerId]
    );
    return rowToAccount(rows[0]);
  }

  async getClanMembersWithAccounts(clanId) {
    if (!clanId) return [];
    const { rows } = await this.pool.query(
      `SELECT cm.clan_id, cm.account_id, cm.role, cm.joined_at,
              a.nickname, a.region, a.level, a.state
         FROM clan_members cm
         JOIN accounts a ON a.account_id = cm.account_id
        WHERE cm.clan_id = $1
        ORDER BY cm.joined_at ASC NULLS LAST, cm.account_id ASC`,
      [clanId]
    );
    return rows;
  }

  async extendClanScale(clanId, actorId) {
    if (!clanId || !actorId) return null;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const q = await client.query(
        `SELECT clan_id, owner_id, meta FROM clans WHERE clan_id = $1 FOR UPDATE`,
        [Number(clanId)]
      );
      const row = q.rows[0];
      if (!row || Number(row.owner_id) !== Number(actorId)) {
        await client.query('ROLLBACK');
        return null;
      }

      const meta = row.meta && typeof row.meta === 'object' ? row.meta : {};
      const oldCapacity = Math.max(40, Number(meta.capacity || 40));
      const oldTimes = Math.max(0, Number(meta.extended_times || 0));
      const capacity = Math.min(60, oldCapacity + 5);
      const extendedTimes = oldCapacity >= 60 ? oldTimes : oldTimes + 1;

      const updated = await client.query(
        `UPDATE clans
            SET meta = COALESCE(meta, '{}'::jsonb) || $2::jsonb
          WHERE clan_id = $1
        RETURNING clan_id, meta`,
        [Number(clanId), JSON.stringify({ capacity, extended_times: extendedTimes })]
      );
      await client.query('COMMIT');

      return {
        clan_id: Number(clanId),
        capacity,
        extended_times: extendedTimes
      };
    } catch (e) {
      try { await client.query('ROLLBACK'); } catch (_) {}
      throw e;
    } finally {
      client.release();
    }
  }

  async changeClanMemberRole(clanId, accountId, targetType) {
    if (!clanId || !accountId) return false;
    const role = Number(targetType) === 2 || Number(targetType) === 4 ? 2 : 0;
    const result = await this.pool.query(
      `UPDATE clan_members SET role = $3 WHERE clan_id = $1 AND account_id = $2`,
      [Number(clanId), Number(accountId), role]
    );
    return result.rowCount > 0;
  }

  async reassignClanCaptain(clanId, oldCaptainId, newCaptainId) {
    if (!clanId || !oldCaptainId || !newCaptainId) return false;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const clanQ = await client.query(
        `SELECT owner_id FROM clans WHERE clan_id = $1 FOR UPDATE`,
        [Number(clanId)]
      );
      const clan = clanQ.rows[0];
      if (!clan || Number(clan.owner_id) !== Number(oldCaptainId)) {
        await client.query('ROLLBACK');
        return false;
      }

      const memberQ = await client.query(
        `SELECT 1 FROM clan_members WHERE clan_id = $1 AND account_id = $2`,
        [Number(clanId), Number(newCaptainId)]
      );
      if (!memberQ.rows[0]) {
        await client.query('ROLLBACK');
        return false;
      }

      await client.query(`UPDATE clans SET owner_id = $2 WHERE clan_id = $1`, [Number(clanId), Number(newCaptainId)]);
      await client.query(`UPDATE clan_members SET role = 0 WHERE clan_id = $1`, [Number(clanId)]);
      await client.query(`UPDATE clan_members SET role = 1 WHERE clan_id = $1 AND account_id = $2`, [Number(clanId), Number(newCaptainId)]);
      await client.query('COMMIT');
      return true;
    } catch (e) {
      try { await client.query('ROLLBACK'); } catch (_) {}
      throw e;
    } finally {
      client.release();
    }
  }

  async getClanByName(name) {
    if (!name) return null;
    const { rows } = await this.pool.query(
      `SELECT clan_id, name, owner_id, created_at, meta
         FROM clans
        WHERE name ILIKE $1
        ORDER BY clan_id
        LIMIT 1`,
      [String(name)]
    );
    return rows[0] || null;
  }

  async searchClansByName(name, limit = 20) {
    const q = String(name || '').trim();
    if (!q) return [];
    const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
    const { rows } = await this.pool.query(
      `SELECT c.clan_id,c.name,c.owner_id,c.created_at,c.meta,
              COUNT(cm.account_id)::int AS member_num
         FROM clans c
         LEFT JOIN clan_members cm ON cm.clan_id=c.clan_id
        WHERE c.name ILIKE $1
        GROUP BY c.clan_id,c.name,c.owner_id,c.created_at,c.meta
        ORDER BY c.clan_id DESC
        LIMIT $2`,
      [`%${q}%`, safeLimit]
    );
    return rows;
  }

  async getAllClans(limit = 20) {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 20, 100));
    const { rows } = await this.pool.query(
      `SELECT c.clan_id, c.name, c.owner_id, c.created_at, c.meta,
              COUNT(cm.account_id)::int AS member_num
         FROM clans c
         LEFT JOIN clan_members cm ON cm.clan_id = c.clan_id
        GROUP BY c.clan_id, c.name, c.owner_id, c.created_at, c.meta
        ORDER BY c.clan_id DESC
        LIMIT $1`,
      [safeLimit]
    );
    return rows;
  }

  async countClanMembers(clanId) {
    if (!clanId) return 0;
    const { rows } = await this.pool.query(
      `SELECT COUNT(*)::int AS count FROM clan_members WHERE clan_id = $1`,
      [clanId]
    );
    return Number(rows[0]?.count || 0);
  }

  
  /**
   * Adds mail to all players in the database.
   */
  async giveMailToAll(mailData) {
    const query = `
      UPDATE accounts 
      SET state = jsonb_set(
          state, 
          '{mails}', 
          (COALESCE(state->'mails', '[]') || $1::jsonb)::jsonb,
          true
        )
      WHERE 1=1; -- Update all players
    `;
    
    // Convert mail object to JSON string for SQL
    const mailJson = JSON.stringify([mailData]);

    await this.pool.query(query, [mailJson]);
    console.log(`[Repo] Successfully gave mail to all accounts.`);
  }

  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

  // -------------------------------------------------------------------------
  // Match history. The match server writes one durable row per player to
  // match_results at settlement. These reads are intentionally scoped to the
  // requested account so the history/detail endpoints cannot expose another
  // player's results.
  async getMatchStatsHistory(accountId, limit = 50) {
    await this.ensureMatchResultsTable();
    const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 100));
    const { rows } = await this.pool.query(
      `SELECT match_id, account_id, coins, kills, deaths, win,
              rank_points, xp, damage, settled_at, game_mode, match_mode, map_id,
              placement, participants, survival, points_before, points_after
         FROM match_results
        WHERE account_id = $1
        ORDER BY settled_at DESC NULLS LAST, match_id DESC
        LIMIT $2`,
      [Number(accountId), safeLimit]
    );
    return rows;
  }

  async getMatchStats(accountId, matchId) {
    await this.ensureMatchResultsTable();
    const { rows } = await this.pool.query(
      `SELECT match_id, account_id, coins, kills, deaths, win,
              rank_points, xp, damage, settled_at, game_mode, match_mode, map_id,
              placement, participants, survival, points_before, points_after
         FROM match_results
        WHERE account_id = $1 AND match_id = $2
        LIMIT 1`,
      [Number(accountId), String(matchId)]
    );
    return rows[0] || null;
  }

  // Totals of one player in one mode. matchMode 0 = every match_mode except CS ranked (6).
  async getModeStats(accountId, gameMode, matchMode) {
    await this.ensureMatchResultsTable();
    const { rows } = await this.pool.query(
      `SELECT COUNT(*)::int AS games, COUNT(*) FILTER (WHERE win)::int AS wins,
              COALESCE(SUM(kills),0)::int AS kills, COALESCE(SUM(deaths),0)::int AS deaths,
              COALESCE(SUM(damage),0)::int AS damage, COALESCE(SUM(survival),0)::int AS survival,
              COALESCE(MAX(kills),0)::int AS max_kills, COALESCE(MAX(damage),0)::int AS max_damage,
              COUNT(*) FILTER (WHERE placement > 0 AND placement <= CEIL(participants * 0.1))::int AS top10,
              COUNT(*) FILTER (WHERE placement > 0 AND placement <= CEIL(participants * 0.5))::int AS top50
         FROM match_results
        WHERE account_id = $1 AND game_mode = $2
          AND (match_mode = $3 OR ($3 = 0 AND match_mode <> 6))`,
      [Number(accountId), Number(gameMode), Number(matchMode)]
    );
    return rows[0];
  }

  // --- BO / CS-RATING settlement -------------------------------------------
  // Separate ledger from ordinary CS and BR. Called only when the authoritative
  // match metadata says game_mode=15 + match_mode=6.
  async settleBORanking(matchId, pr) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      await client.query(`
        CREATE TABLE IF NOT EXISTS bo_rating_match_results (
          match_id TEXT NOT NULL,
          account_id BIGINT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
          kills INTEGER NOT NULL DEFAULT 0,
          deaths INTEGER NOT NULL DEFAULT 0,
          win BOOLEAN NOT NULL DEFAULT FALSE,
          damage INTEGER NOT NULL DEFAULT 0,
          ranking_delta INTEGER NOT NULL DEFAULT 0,
          rank_before INTEGER NOT NULL DEFAULT 5,
          rank_after INTEGER NOT NULL DEFAULT 5,
          star_before INTEGER NOT NULL DEFAULT 0,
          star_after INTEGER NOT NULL DEFAULT 0,
          settled_at BIGINT NOT NULL,
          PRIMARY KEY (match_id, account_id)
        )
      `);

      const accountId = Number(pr.account_id);
      const row = await client.query(
        `SELECT state FROM accounts WHERE account_id = $1 FOR UPDATE`,
        [accountId]
      );
      if (!row.rows.length) {
        await client.query('ROLLBACK');
        return { fresh: false, updated: false };
      }

      const state = (row.rows[0].state && typeof row.rows[0].state === 'object')
        ? row.rows[0].state : {};
      const before = { ...normalizeBORanking(state) };
      const cs = applyBOResult(state, pr);
      const win = !!pr.win;
      const delta = cs.ranking_points - before.ranking_points;
      const reward = cs.rank > before.rank ? RANK_UP_GEMS * (cs.rank - before.rank) : 0;
      const gemsAfter = Math.max(0, Number(state.gems) || 0) + reward;

      const inserted = await client.query(
        `INSERT INTO bo_rating_match_results
           (match_id, account_id, kills, deaths, win, damage, ranking_delta,
            rank_before, rank_after, star_before, star_after, settled_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (match_id, account_id) DO NOTHING
         RETURNING account_id`,
        [String(matchId), accountId, Number(pr.kills || 0), Number(pr.deaths || 0),
          win, Number(pr.damage || 0), delta, before.rank, cs.rank, before.star, cs.star, Date.now()]
      );

      // Idempotency: only the first delivery changes the account.
      if (!inserted.rows.length) {
        await client.query('COMMIT');
        return { fresh: false, updated: false };
      }

      await client.query(
        `UPDATE accounts SET state = COALESCE(state, '{}'::jsonb) || $2::jsonb WHERE account_id = $1`,
        [accountId, JSON.stringify({
          bo_ranking: cs, bo_rank: cs.rank, bo_star: cs.star, bo_ranking_points: cs.ranking_points,
          cs_rank: cs.rank, cs_star: cs.star, cs_ranking_points: cs.ranking_points, cs_max_rank: cs.max_rank,
          ...(reward ? { gems: gemsAfter } : {})
        })]
      );

      await client.query('COMMIT');
      return {
        fresh: true,
        updated: true,
        rank_before: before.rank,
        rank_after: cs.rank,
        star_before: before.star,
        star_after: cs.star,
        points_before: before.ranking_points,
        points_after: cs.ranking_points,
        ranking_delta: delta,
        diamond_reward: reward,
        gems_after: gemsAfter
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }



  async getBORankingMatchStats(accountId, matchId) {
    const { rows } = await this.pool.query(
      `SELECT match_id, account_id, kills, deaths, win, damage,
              ranking_delta, rank_before, rank_after, star_before, star_after, settled_at
         FROM bo_rating_match_results
        WHERE account_id = $1 AND match_id = $2
        LIMIT 1`,
      [Number(accountId), String(matchId)]
    );
    return rows[0] || null;
  }

  async close() {
    if (this.pool.end) await this.pool.end();
  }
}


module.exports = { PostgresRepo, rowToAccount, denorm };
