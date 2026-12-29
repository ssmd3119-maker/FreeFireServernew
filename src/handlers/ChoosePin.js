'use strict';

const { requireAccount, buildSelectedItems } = require('./_shared');

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  if (reqObj && reqObj.pin_id != null) {
    account.selected_items = account.selected_items || {};
    account.selected_items.pin_id = Number(reqObj.pin_id) || 0;
    ctx.savePlayer();
    ctx.logger.info(`[profile] ChoosePin uid=${account.uid} pin_id=${account.selected_items.pin_id}`);
  }
  return { items: buildSelectedItems(account) };
}

module.exports = {
  endpoint: 'ChoosePin',
  reqType: 'CSChoosePinReq',
  resType: 'CSGetSelectedItemsRes',
  handler
};
