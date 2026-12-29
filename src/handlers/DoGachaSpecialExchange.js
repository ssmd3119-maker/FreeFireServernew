'use strict';
// Incubator: trades blueprints and evolution stones for a weapon skin.
const { requireAccount, nowSecs } = require('./_shared');
const { INCUBATOR_EXCHANGE, addItem } = require('./_gachaData');

const row = (id, cnt) => ({ id, cnt, expire_time: 0, left_use_times: -1, history_owned_cnt: cnt, left_expire_time: 0, item_status: 1 });

function handler(req, ctx) {
  const a = requireAccount(ctx);
  if (!a) return {};
  const wanted = INCUBATOR_EXCHANGE.find(
    (x) => x.id === Number(req && req.id) && x.forge_tab_id === Number(req && req.forge_tab_id));
  const done = Number(wanted && a.incubator_exchanged && a.incubator_exchanged[wanted.id] || 0);
  const items = (a.backpack && Array.isArray(a.backpack.items)) ? a.backpack.items : [];
  const owned = (id) => items.find((v) => Number(v && v.id) === id);
  const enough = wanted && wanted.cost.every(([id, n]) => Number(owned(id)?.cnt || 0) >= n);
  if (!enough || done >= wanted.limit) {
    ctx.ret = 1;
    ctx.logger.warn(`[incubator] refused uid=${a.uid} req=${JSON.stringify(req)} done=${done}`);
    return {};
  }

  for (const [id, n] of wanted.cost) {
    const have = owned(id);
    have.cnt = Number(have.cnt) - n;
    if (have.cnt <= 0) items.splice(items.indexOf(have), 1);
  }
  addItem(a, wanted.item_id);
  a.incubator_exchanged = { ...a.incubator_exchanged, [wanted.id]: done + 1 };
  ctx.savePlayer();
  ctx.logger.info(`[incubator] uid=${a.uid} got=${wanted.item_id}`);

  return {
    purchase_times: done + 1,
    data: {
      trans_id: nowSecs(),
      add_item_list: [row(wanted.item_id, 1)],
      del_item_list: wanted.cost.map(([id, n]) => row(id, n)),
      coins_delta: 0,
      gems_delta: 0,
      reason: 3,
      exchangeAward: [{
        origin_award_type: 1, origin_award_id: wanted.item_id, origin_award_num: 1,
        dest_award_type: 1, dest_award_id: wanted.item_id, dest_award_num: 1
      }]
    }
  };
}

module.exports = {
  endpoint: 'DoGachaSpecialExchange',
  reqType: 'CSDoGachaSpecialExchangeReq',
  resType: 'CSDoGachaSpecialExchangeRes',
  handler
};
