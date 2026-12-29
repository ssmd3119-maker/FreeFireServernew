'use strict';

// Single place that changes a player's balance in the game store
// (public.accounts.state). Callers pass a pool or a transaction client and must
// check the returned row count: 0 means the player has no game account yet.
// open_id wins when present: auth uids and game account_ids are separate number
// sequences, so matching by number could credit a different player.
// The notify reaches the game connection (src/tcp/dbevents.js), which updates the lobby wallet at once.
const FIELDS = new Set(['gems', 'coins']);
const MAX_BALANCE = 2147483647;

async function changeBalance(db, { openId = null, uid = null, field, amount, mode = 'add' }) {
  if (!FIELDS.has(field)) throw new Error(`unknown currency: ${field}`);
  const n = Number(amount);
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_BALANCE) throw new Error('invalid amount');
  const current = (path) => `COALESCE((state#>>'${path}')::numeric, 0)`;
  const next = (path) => {
    if (mode === 'set') return '$1::numeric';
    if (mode === 'remove') return `GREATEST(0, ${current(path)} - $1::numeric)`;
    if (mode === 'add') return `LEAST(${MAX_BALANCE}, ${current(path)} + $1::numeric)`;
    throw new Error(`unknown mode: ${mode}`);
  };
  const { rowCount } = await db.query(
    `WITH changed AS (UPDATE public.accounts
        SET state = CASE WHEN jsonb_typeof(state->'wallet') = 'object'
              THEN jsonb_set(jsonb_set(state, '{${field}}', to_jsonb(${next(`{${field}}`)})),
                             '{wallet,${field}}', to_jsonb(${next(`{wallet,${field}}`)}))
              ELSE jsonb_set(COALESCE(state, '{}'::jsonb), '{${field}}', to_jsonb(${next(`{${field}}`)}))
            END
      WHERE CASE WHEN $2::text IS NOT NULL THEN open_id = $2::text
                 ELSE account_id = $3::bigint END
      RETURNING account_id)
     SELECT pg_notify('player_updated', account_id::text) FROM changed`,
    [n, openId, uid == null || uid === '' ? null : String(uid)]
  );
  return rowCount;
}

module.exports = { changeBalance };
