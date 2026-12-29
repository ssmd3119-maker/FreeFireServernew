'use strict';
const { requireAccount } = require('./_shared');
const { CHESTS, FADED_ID } = require('./_gachaData');
const { fadedState } = require('./_faded');

function handler(req, ctx) {
  const a = requireAccount(ctx);
  if (!a) return {};
  ctx.logger.info(`[gacha] GetGachaInfo uid=${a.uid} chests=${CHESTS.map(x => x.chest_id).join(',')}`);
  const wheel = fadedState(a);
  const mask = (c, value) => (c.chest_id === FADED_ID ? value : 0);
  return {
    gacha_info_list: CHESTS.map(c => ({
      chest_id: c.chest_id,
      lottery_count_weekly: 0,
      exchanged_reward_list: [],
      next_free_time: 0,
      not_got_num: mask(c, wheel.removed),
      limit_purchase_count_one: 999999,
      limit_purchase_count_ten: 999999,
      first_draw_reward_num: mask(c, wheel.removed | wheel.drawn)
    })),
    completion_backpack_list: []
  };
}

module.exports = {
  endpoint: 'GetGachaInfo',
  reqType: null,
  resType: 'CSGetGachaInfoRes',
  handler
};
