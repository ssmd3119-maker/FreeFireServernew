'use strict';

/**
 * PRESENCE / PRESENCELIST  (PresenceListReq -> PresenceListRes)
 *
 * The client periodically asks for the online status of a set of account_ids (its
 * friends / clan) to draw the online dots — this is the ACTUAL source of friend
 * status, not GetFriend. We answer from the cross-layer presence keys the gateways
 * write to Redis, so a friend connected to ANY gateway node reads as online. Changes are
 * also pushed to friends (see ../presence.js). reference: handle_presence @ tcpp.py:4090.
 */

const { EProtocol, EPresence } = require('../protocol');
const { lookupMany } = require('../presence');

async function handler(reqObj, ctx) {
  const ids = (Array.isArray(reqObj.account_ids) ? reqObj.account_ids : []).map(Number).filter(Boolean);
  let presences = [];
  try {
    presences = await lookupMany(ids);
  } catch (e) {
    ctx.logger.warn(`[tcp] PresenceList lookup failed: ${e.message}`);
  }
  ctx.logger.info(`[tcp] PresenceList uid=${ctx.account.uid} queried=${ids.length} online=${presences.filter((x) => x.p).length}`);
  return { presences, account_list_type: reqObj.account_list_type || 0 };
}

module.exports = {
  protocol: EProtocol.PRESENCE,     // 15
  subcmd: EPresence.PRESENCELIST,   // 1
  reqType: 'PresenceListReq',
  resType: 'PresenceListRes',
  handler
};
