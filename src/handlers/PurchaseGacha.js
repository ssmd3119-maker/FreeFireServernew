'use strict';

const { requireAccount } = require('./_shared');
const { CHESTS, FADED_ID, FADED_PRICES, pick, weighted, addItem } = require('./_gachaData');
const { fadedState, slots } = require('./_faded');
const events = require('../events');
const eventPush = require('../events/push');
const { getBus } = require('../bus/instance');
const { lookup } = require('../protocol/protos');
const { EProtocol } = require('../tcp/protocol');

function balance(a, coinType) {
  const direct = coinType === 1 ? a.coins : a.gems;
  const nested = a.wallet && (coinType === 1 ? a.wallet.coins : a.wallet.gems);
  const value = direct != null ? Number(direct) : Number(nested || 0);
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function sync(a) {
  if (!a.wallet || typeof a.wallet !== 'object') a.wallet = {};
  a.wallet.gems = Math.max(0, Number(a.gems || 0));
  a.wallet.coins = Math.max(0, Number(a.coins || 0));
}

// Push the authoritative wallet balance to the live lobby client. CSLotteryRes
// has no currency fields, so the client otherwise keeps showing its old balance
// until it requests wallet/login data again.
async function pushWallet(a, ctx) {
  try {
    const bus = getBus();
    const T = lookup('tcp.InventoryWalletUpdateNtf');
    if (!bus || !T) return;
    const content = Buffer.from(T.encode(T.fromObject({
      coins: Math.max(0, Number(a.coins || 0)),
      gems: Math.max(0, Number(a.gems || 0))
    })).finish());
    await bus.publishPS('gw.push', 'GatewayPush', {
      target_account_id: Number(a.uid),
      protocol: EProtocol.INVENTORY,
      cmd: 2,
      content
    });
  } catch (e) {
    ctx.logger.warn(`[gacha] wallet realtime push failed uid=${a.uid}: ${e.message}`);
  }
}

async function handler(req, ctx) {
  const a = requireAccount(ctx);
  if (!a) return {};

  const chestId = Number(req && req.chest_id) || 16;
  const chest = CHESTS.find(x => x.chest_id === chestId);
  if (!chest) {
    ctx.logger.warn(`[gacha] unknown chest ${chestId} uid=${a.uid}`);
    return {};
  }
  let draw = Number(req && req.gacha_type) === 2 ? chest.ten_num : chest.once_num;
  let price = Number(req && req.gacha_type) === 2 ? chest.ten_price : chest.once_price;
  const before = balance(a, chest.coin_type);

  // Faded Wheel: one prize a spin, from those not removed and not won yet, at a rising price.
  const wheel = chest.chest_id === FADED_ID ? fadedState(a) : null;
  let left = [];
  let ready = true;
  if (wheel) {
    left = chest.items.map((_, i) => i).filter((i) => !((wheel.removed | wheel.drawn) & (1 << i)));
    ready = slots(wheel.removed).length === 2 && slots(wheel.drawn).length < FADED_PRICES.length;
    draw = 1;
    price = FADED_PRICES[slots(wheel.drawn).length] || 0;
  }

  if (!ready || before < price) {
    ctx.logger.warn(`[gacha] denied uid=${a.uid} chest=${chest.chest_id} price=${price} balance=${before} ready=${ready}`);
    return {
      lottery_goods: [], reward_goods: [], extra_one_goods: [], lottery_count_weekly: 0,
      next_free_time: 0, limit_purchase_count_one: 999999, limit_purchase_count_ten: 999999,
      not_got_num: 0, first_draw_reward_num: 0, exchange_item_num: [], has_big_reward: false,
      act_goods_ids: [], act_progress: 0
    };
  }

  if (chest.coin_type === 1) a.coins = before - price;
  else a.gems = before - price;
  sync(a);

  const goods = [];
  let big = false;
  for (let i = 0; i < draw; i++) {
    let id;
    if (wheel) {
      const slot = weighted(left, chest.weights, Math.random);
      wheel.drawn |= 1 << slot;
      id = chest.items[slot];
    } else {
      id = pick(chest);
    }
    addItem(a, id);
    if (id === chest.items[0]) big = true;
    goods.push({
      origin_award_type: 1,
      origin_award_id: id,
      origin_award_num: 1,
      dest_award_type: 1,
      dest_award_id: id,
      dest_award_num: 1
    });
  }

  const missions = events.applySpin(a, { spins: draw, gems: chest.coin_type === 2 ? price : 0 });
  // Missions this spin finished pay out now; their entries replace the unclaimed ones.
  const done = events.collect(a);
  const changedMissions = [...missions.filter((m) => !done.ids.includes(m.id)), ...done.infos];

  // Router persists this account before sending the response; pushWallet updates
  // the currency display immediately without requiring a relogin.
  ctx.savePlayer();
  await pushWallet(a, ctx);
  const won = [...new Set([...goods.map((g) => g.origin_award_id), ...done.awards.items.map((i) => i.id)])];
  await eventPush.items(a.uid, won.map((id) => [id, a.backpack.items.find((v) => Number(v.id) === id).cnt]), ctx.logger);
  try {
    if (changedMissions.length) await eventPush.activities(a.uid, changedMissions);
  } catch (e) {
    ctx.logger.warn(`[gacha] mission push failed uid=${a.uid}: ${e.message}`);
  }
  ctx.logger.info(`[gacha] draw uid=${a.uid} chest=${chest.chest_id} count=${draw} price=${price} coinType=${chest.coin_type} gems=${a.gems} coins=${a.coins} big=${big}`);

  return {
    lottery_goods: goods,
    reward_goods: [],
    extra_one_goods: [],
    lottery_count_weekly: draw,
    next_free_time: 0,
    limit_purchase_count_one: 999999,
    limit_purchase_count_ten: 999999,
    not_got_num: wheel ? wheel.removed : 0,
    first_draw_reward_num: wheel ? wheel.removed | wheel.drawn : 0,
    exchange_item_num: [],
    has_big_reward: big,
    act_goods_ids: [],
    act_progress: 0
  };
}

module.exports = {
  endpoint: 'PurchaseGacha',
  reqType: 'CSLotteryReq',
  resType: 'CSLotteryRes',
  handler
};
