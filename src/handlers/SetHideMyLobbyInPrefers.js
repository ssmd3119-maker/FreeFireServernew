'use strict';

const { requireAccount } = require('./_shared');

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  account.hide_my_lobby = Boolean(reqObj && reqObj.hide_my_lobby);
  ctx.savePlayer();
  ctx.logger.info(`[settings] SetHideMyLobbyInPrefers uid=${account.uid} hide=${account.hide_my_lobby}`);
  return {};
}

module.exports = {
  endpoint: 'SetHideMyLobbyInPrefers',
  reqType: 'CSSetHideMyLobbyInPrefersReq',
  resType: 'Empty',
  handler
};
