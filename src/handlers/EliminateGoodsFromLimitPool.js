'use strict';
// Faded Wheel: the two prizes the player does not want.
const { requireAccount } = require('./_shared');
const { CHESTS, FADED_ID } = require('./_gachaData');
const { fadedState } = require('./_faded');

const REMOVE = 2;

function handler(req, ctx) {
  const a = requireAccount(ctx);
  if (!a) return {};
  const chest = CHESTS.find((c) => c.chest_id === FADED_ID);
  const state = fadedState(a);
  // The client may name a prize by its slot number or by its item id.
  const picked = new Set();
  for (const value of (req && req.eliminated_goods) || []) {
    const n = Number(value);
    const slot = n >= 1 && n <= (chest ? chest.items.length : 0) ? n - 1 : (chest ? chest.items.indexOf(n) : -1);
    if (slot >= 0) picked.add(slot);
  }
  if (!chest || Number(req && req.lottery_id) !== FADED_ID || picked.size !== REMOVE || state.drawn) {
    ctx.ret = 1;
    ctx.logger.warn(`[faded] remove refused uid=${a.uid} req=${JSON.stringify(req)} drawn=${state.drawn}`);
    return { after_eliminate: state.removed };
  }
  state.removed = [...picked].reduce((m, i) => m | (1 << i), 0);
  ctx.savePlayer();
  ctx.logger.info(`[faded] uid=${a.uid} removed=${state.removed} req=${JSON.stringify(req.eliminated_goods)}`);
  return { after_eliminate: state.removed };
}

module.exports = {
  endpoint: 'EliminateGoodsFromLimitPool',
  reqType: 'CSEliminateGoodsFromLimitPoolReq',
  resType: 'CSEliminateGoodsFromLimitPoolRes',
  handler
};
