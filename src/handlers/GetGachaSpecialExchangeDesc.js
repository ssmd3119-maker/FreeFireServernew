'use strict';
// The incubator's exchange list: what each weapon skin costs in blueprints and evolution stones.
const { requireAccount } = require('./_shared');
const { INCUBATOR_EXCHANGE } = require('./_gachaData');

function handler(req, ctx) {
  const a = requireAccount(ctx);
  if (!a) return {};
  const done = a.incubator_exchanged || {};
  ctx.logger.info(`[gacha] GetGachaSpecialExchangeDesc uid=${a.uid}`);
  return {
    chest_special_exchange_descs: INCUBATOR_EXCHANGE.map((x) => ({
      id: x.id,
      forge_tab_id: x.forge_tab_id,
      tab_name: 'Incubator',
      item_id: x.item_id,
      item_num: 1,
      sort_id: x.id,
      added_time: '2026-10-07 00:00:00',
      expire_time: '2028-12-31 23:59:59',
      limited_purchase_times: x.limit,
      purchase_times: Number(done[x.id] || 0),
      language: String((req && req.language) || 'en'),
      is_show: true,
      reward_level: x.id === 1 ? 1 : 0,
      exchange_items: x.cost.map(([award_id, award_num]) => ({ award_type: 1, award_id, award_num }))
    }))
  };
}

module.exports = {
  endpoint: 'GetGachaSpecialExchangeDesc',
  reqType: 'CSGetGachaSpecialExchangeDescReq',
  resType: 'CSGetGachaSpecialExchangeDescRes',
  handler
};
