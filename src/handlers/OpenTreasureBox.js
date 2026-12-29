/**
 * OpenTreasureBox (CSOpenTreasureBoxReq -> CSOpenTreasureBoxRes)
 *
 * Proto-confirmed request fields:
 *   treasure_id, trans_id, box_type, can_get_unique, item_cnt,
 *   is_crate_treasure, is_auto_open.
 *
 * For the private server the chest reward is fixed: 10,000 diamonds.
 * A chest must exist and is used up: either the Elite Pass bonus crates (medals after 225), or a crate
 * in the player's backpack.
 * Diamonds are persisted in both the account headline and wallet state.
 */
'use strict';

const { requireAccount } = require('./_shared');
const { claimBonusCrates } = require('../ep/badges');

const TREASURE_GEMS_REWARD = 10000;

/** Removes up to `want` crates `id` from the backpack; returns how many were there and how many remain. */
function takeCrates(account, id, want) {
  const items = account.backpack && Array.isArray(account.backpack.items) ? account.backpack.items : [];
  const i = items.findIndex((x) => Number(x && x.id) === id);
  const have = i < 0 ? 0 : Math.max(0, Math.floor(Number(items[i].cnt) || 0));
  const taken = Math.min(have, want);
  if (taken > 0 && taken === have) items.splice(i, 1);
  else if (taken > 0) items[i].cnt = have - taken;
  return { taken, left: have - taken };
}

function handleOpenTreasureBox(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const treasureId = Number(reqObj && reqObj.treasure_id || 0);
  const want = Math.max(1, Math.floor(Number(reqObj && reqObj.item_cnt) || 1));
  let { taken, left } = takeCrates(account, treasureId, want);
  // The Elite Pass opens its bonus crates directly: they are never in the backpack.
  if (!taken && Number(reqObj && reqObj.box_type) === 1) taken = claimBonusCrates(account);
  if (!taken) {
    ctx.ret = 1;
    ctx.logger.warn(`[treasure] uid=${account.uid} has no crate ${treasureId} to open`);
    return { awards: { items: [], coins: 0, gems: 0, exps: 0, activeness: 0, accelerators: 0 }, left_box_num: 0, exchangedAwards: [] };
  }

  const before = Math.max(0, Number(account.gems || (account.wallet && account.wallet.gems) || 0));
  const after = before + TREASURE_GEMS_REWARD;

  account.gems = after;
  if (!account.wallet || typeof account.wallet !== 'object') account.wallet = {};
  account.wallet.gems = after;
  account.wallet.coins = Number(account.coins || account.wallet.coins || 0);

  ctx.savePlayer();

  ctx.logger.info(
    `[treasure] OpenTreasureBox uid=${account.uid} treasure_id=${treasureId} opened=${taken} left=${left} ` +
    `box_type=${Number(reqObj && reqObj.box_type || 0)} item_cnt=${Number(reqObj && reqObj.item_cnt || 0)} ` +
    `gems=${before}->${after} reward=${TREASURE_GEMS_REWARD}`
  );

  return {
    awards: {
      items: [],
      coins: 0,
      gems: TREASURE_GEMS_REWARD,
      exps: 0,
      activeness: 0,
      accelerators: 0
    },
    left_box_num: left,
    exchangedAwards: []
  };
}

module.exports = {
  endpoint: 'OpenTreasureBox',
  reqType: 'CSOpenTreasureBoxReq',
  resType: 'CSOpenTreasureBoxRes',
  handler: handleOpenTreasureBox
};
