'use strict';

/**
 * RECONNECTION (EProtocol.RECONNECTION = 17)
 * Subcommands from tcp.proto EReconnection.Proto:
 *   CHECK    = 1  — check if the player has an active match/room to reconnect to
 *   CLEAR    = 2  — clear stale reconnect state (cancels pending queue entry)
 *   GAMEINFO = 3  — active game session info (empty when no active game)
 *   ROOMINFO = 4  — active custom room info (returns tcp.RoomInfo if in a room)
 */

const { EProtocol, EReconnection } = require('../protocol');
const matchmaker = require('../matchmaker');
const rooms = require('../rooms');

function uidOf(ctx) {
  return Number((ctx && ctx.account && (ctx.account.uid || ctx.account.account_id)) || 0);
}

async function handleCheck(reqObj, ctx) {
  const uid = uidOf(ctx);
  if (ctx && ctx.logger) {
    ctx.logger.info(`[tcp] Reconnection CHECK uid=${uid}`);
  }
  return {};
}

async function handleClear(reqObj, ctx) {
  const uid = uidOf(ctx);
  if (uid > 0) {
    try { matchmaker.cancel(uid); } catch (_) {}
  }
  if (ctx && ctx.logger) {
    ctx.logger.info(`[tcp] Reconnection CLEAR uid=${uid}`);
  }
  return {};
}

async function handleGameInfo(reqObj, ctx) {
  const uid = uidOf(ctx);
  if (ctx && ctx.logger) {
    ctx.logger.info(`[tcp] Reconnection GAMEINFO uid=${uid}`);
  }
  return {};
}

async function handleRoomInfo(reqObj, ctx) {
  const uid = uidOf(ctx);
  if (!uid) return {};
  try {
    const roomId = await rooms.roomIdOf(uid);
    if (!roomId) return {};
    const room = await rooms.get(roomId);
    if (!room) return {};
    return rooms.toRoomInfo(room);
  } catch (err) {
    if (ctx && ctx.logger) {
      ctx.logger.warn(`[tcp] Reconnection ROOMINFO uid=${uid}: ${err.message}`);
    }
    return {};
  }
}

module.exports = [
  {
    protocol: EProtocol.RECONNECTION,   // 17
    subcmd: EReconnection.CHECK,        // 1
    reqType: null,
    resType: null,
    handler: handleCheck
  },
  {
    protocol: EProtocol.RECONNECTION,   // 17
    subcmd: EReconnection.CLEAR,        // 2
    reqType: null,
    resType: null,
    handler: handleClear
  },
  {
    protocol: EProtocol.RECONNECTION,   // 17
    subcmd: EReconnection.GAMEINFO,     // 3
    reqType: null,
    resType: null,
    handler: handleGameInfo
  },
  {
    protocol: EProtocol.RECONNECTION,   // 17
    subcmd: EReconnection.ROOMINFO,     // 4
    reqType: null,
    resType: 'tcp.RoomInfo',
    handler: handleRoomInfo
  }
];
