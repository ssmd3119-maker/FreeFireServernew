'use strict';

// Live lobby updates for the event screens.

const { getBus } = require('../bus/instance');
const { lookup } = require('../protocol/protos');
const { EProtocol } = require('../tcp/protocol');
const { CURRENT_BADGE_ID } = require('../ep/badges');

async function send(accountId, protocol, cmd, type, body, bus = getBus()) {
  const T = lookup(type);
  if (!bus || !T) return;
  await bus.publishPS('gw.push', 'GatewayPush', {
    target_account_id: Number(accountId),
    protocol,
    cmd,
    content: Buffer.from(T.encode(T.fromObject(body)).finish())
  });
}

const activities = (accountId, infos, bus) =>
  send(accountId, EProtocol.ACTIVITY, 1, 'tcp.ActivityUpdateNtf', { activitys: infos }, bus);

/**
 * Changes the items the game has on screen (INVENTORY / ITEM_CHANGE, InventoryChangeMessage). Each
 * entry is [item id, how many the player now has].
 */
async function items(accountId, counts, logger, bus) {
  if (!counts.length) return;
  try {
    await send(accountId, EProtocol.INVENTORY, 6, 'proto.InventoryChangeMessage', {
      items: counts.map(([id, cnt]) => ({
        id, cnt, expire_time: 0, left_use_times: -1, history_owned_cnt: cnt, left_expire_time: 0, item_status: 1
      }))
    }, bus);
  } catch (e) {
    if (logger) logger.warn(`[events] item push failed: ${e.message}`);
  }
}

/** New Elite Pass medal count on screen; the game counts medals as an inventory item. */
const medals = (account, logger, bus) =>
  items(account.uid, [[CURRENT_BADGE_ID, Number(account.ep_current_badge_count || 0)]], logger, bus);

/** New balance on screen. For request handlers: the router saves and announces the account itself. */
async function balance(account, logger) {
  try {
    await send(account.uid, EProtocol.INVENTORY, 2, 'tcp.InventoryWalletUpdateNtf',
      { coins: Number(account.coins || 0), gems: Number(account.gems || 0) });
  } catch (e) {
    if (logger) logger.warn(`[events] wallet push failed: ${e.message}`);
  }
}

/** New balance on screen after a reward; other processes reload the account. */
async function wallet(account, logger) {
  try {
    const bus = getBus();
    await send(account.uid, EProtocol.INVENTORY, 2, 'tcp.InventoryWalletUpdateNtf',
      { coins: Number(account.coins || 0), gems: Number(account.gems || 0) }, bus);
    await bus?.publishPS?.('player.updated', 'PlayerUpdated', { account_id: Number(account.uid) });
  } catch (e) {
    if (logger) logger.warn(`[events] wallet push failed: ${e.message}`);
  }
}

module.exports = { activities, wallet, balance, items, medals };
