'use strict';

/**
 * Stores, VIP Cards, Bundles & Gift Rank HTTP endpoints (dump.cs ServiceMessageTypeHTTP).
 * Schemas verified against protocol/protos/proto.proto.
 * NOTE: Real-money IAP and currency-minting grants are intentionally kept safe (no free gems/items).
 */

const { requireAccount } = require('./_shared');

function getCardsAndIAPInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { cards_res: { infos: [] }, iap_info_res: {} };
}

function getPayBundleWindowDesc(reqObj, ctx) {
  requireAccount(ctx);
  return { pay_bundle_windows: [], next_refresh_time: 0 };
}

function getDiscountStore(reqObj, ctx) {
  requireAccount(ctx);
  return { discountStores: [] };
}

function getExchangeStore(reqObj, ctx) {
  requireAccount(ctx);
  return { exchangeStores: [] };
}

function getInstallmentStore(reqObj, ctx) {
  requireAccount(ctx);
  return { installment_stores: [] };
}

function getSubscribeStore(reqObj, ctx) {
  requireAccount(ctx);
  return { items: [] };
}

function getVipCardDescs(reqObj, ctx) {
  requireAccount(ctx);
  return { daily_awards: [], init_awards: [], descs: [], show_awards: [], rebates: [] };
}

function getVipCardInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { infos: [], purchase_infos: [] };
  const infos = Array.isArray(account.vip_cards) ? account.vip_cards : [];
  return { infos, purchase_infos: [] };
}

function getVipCardStoreInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { infos: [] };
}

function getTopupEventInfo(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getGiftRankDesc(reqObj, ctx) {
  requireAccount(ctx);
  return { gift_reward_detail: [] };
}

function getRebateSubscriptionBonusStatus(reqObj, ctx) {
  requireAccount(ctx);
  return { is_got: false };
}

function openBundle(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { transfer_to_items: [] };
  const itemId = Number((reqObj && reqObj.item_id) || 0);
  if (!itemId) return { transfer_to_items: [] };

  const items = account.backpack && Array.isArray(account.backpack.items) ? account.backpack.items : [];
  const owned = items.find((it) => Number(it.id) === itemId && Number(it.cnt || 0) > 0);
  if (!owned) {
    ctx.logger.warn(`[bundle] OpenBundle rejected unowned item_id=${itemId} uid=${account.uid}`);
    return { transfer_to_items: [] };
  }
  ctx.logger.info(`[bundle] OpenBundle uid=${account.uid} item_id=${itemId}`);
  return { transfer_to_items: [] };
}

function openOptionalBundle(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { transfer_to_items: [] };
  const itemId = Number((reqObj && reqObj.item_id) || 0);
  const items = account.backpack && Array.isArray(account.backpack.items) ? account.backpack.items : [];
  const owned = items.find((it) => Number(it.id) === itemId && Number(it.cnt || 0) > 0);
  if (!owned) {
    ctx.logger.warn(`[bundle] OpenOptionalBundle rejected unowned item_id=${itemId} uid=${account.uid}`);
    return { transfer_to_items: [] };
  }
  ctx.logger.info(`[bundle] OpenOptionalBundle uid=${account.uid} item_id=${itemId} opt=${reqObj.option_order || 0}`);
  return { transfer_to_items: [] };
}

module.exports = {
  endpoints: [
    { endpoint: 'GetCardsAndIAPInfo', reqType: null, resType: 'GetCardsAndIAPInfoRes', handler: getCardsAndIAPInfo },
    { endpoint: 'GetPayBundleWindowDesc', reqType: null, resType: 'CSGetPayBundleWindowDescRes', handler: getPayBundleWindowDesc },
    { endpoint: 'GetDiscountStore', reqType: null, resType: 'CSGetDiscountStoreDescRes', handler: getDiscountStore },
    { endpoint: 'GetExchangeStore', reqType: 'CSGetExchangeStoreReq', resType: 'CSGetExchangeStoreRes', handler: getExchangeStore },
    { endpoint: 'GetInstallmentStore', reqType: 'CSGetInstallmentStoreDescReq', resType: 'CSGetInstallmentStoreDescRes', handler: getInstallmentStore },
    { endpoint: 'GetSubscribeStore', reqType: 'CSGetSubcribeStoreReq', resType: 'CSGetSubcribeStoreRes', handler: getSubscribeStore },
    { endpoint: 'GetVipCardDescs', reqType: null, resType: 'CSGetVipCardDescRes', handler: getVipCardDescs },
    { endpoint: 'GetVipCardInfo', reqType: null, resType: 'CSGetAccountVipCardInfosRes', handler: getVipCardInfo },
    { endpoint: 'GetVipCardStoreInfo', reqType: null, resType: 'CSGetVipCardStoreInfoRes', handler: getVipCardStoreInfo },
    { endpoint: 'GetTopupEventInfo', reqType: 'CSTopupEventInfoReq', resType: 'CSTopupEventInfoRes', handler: getTopupEventInfo },
    { endpoint: 'GetGiftRankDesc', reqType: null, resType: 'CSGetGiftRankDescRes', handler: getGiftRankDesc },
    { endpoint: 'GetRebateSubscriptionBonusStatus', reqType: 'CSGetRebateSubscriptionBonusStatusReq', resType: 'CSGetRebateSubscriptionBonusStatusRes', handler: getRebateSubscriptionBonusStatus },
    { endpoint: 'OpenBundle', reqType: 'CSOpenBundleReq', resType: 'CSOpenBundleRes', handler: openBundle },
    { endpoint: 'OpenOptionalBundle', reqType: 'CSOpenOptionalBundleReq', resType: 'CSOpenBundleRes', handler: openOptionalBundle }
  ]
};
