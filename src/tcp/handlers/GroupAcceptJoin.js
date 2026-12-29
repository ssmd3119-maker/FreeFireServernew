'use strict';

/**
 * GROUP / ACCEPTJOIN (GroupAcceptJoinReq -> GroupInfo).
 * Subcmd = 38.
 * Called when a join request or recruitment application is accepted into the group.
 */

const { EProtocol, EGroup, EGroupErr } = require('../protocol');
const groups = require('../groups');

async function handler(reqObj, ctx) {
  const me = Number(ctx.account.uid || ctx.account.account_id);
  const joinerId = Number(reqObj && reqObj.joiner_account_id || 0);
  const mine = groups.getGroupForAccount(me);

  let result;
  if (mine && joinerId && joinerId !== me) {
    // Somebody asked to join this team and a member accepts: the other player joins, not this one.
    const joiner = ctx.gateway && ctx.gateway.sessions.get(joinerId);
    if (!joiner) { ctx.ret = EGroupErr.NOGROUP || 2; return {}; }
    result = groups.join(joiner.account, mine.group_id, ctx.gateway);
  } else {
    result = groups.join(ctx.account, (reqObj && reqObj.group_id) || joinerId || 0, ctx.gateway);
  }
  if (!result || result.error || !result.info) {
    ctx.ret = (result && result.error) || EGroupErr.NOGROUP || 2;
    return {};
  }

  const group = result.group;
  if (group && ctx.gateway) {
    groups.broadcastGroupInfo(group, ctx.gateway);
  }

  return result.info;
}

module.exports = {
  protocol: EProtocol.GROUP,        // 5
  subcmd: EGroup.ACCEPTJOIN,        // 38
  reqType: 'tcp.GroupAcceptJoinReq',
  resType: 'tcp.GroupInfo',
  resCmd: EGroup.ACCEPTJOIN,        // 38
  handler
};
