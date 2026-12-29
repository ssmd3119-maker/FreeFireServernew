'use strict';

const { requireAccount } = require('./_shared');

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const vehicleId = Number(reqObj && reqObj.vehicle_display_id) || 0;
  const autoRotate = Number(reqObj && reqObj.auto_rotate) || 0;
  account.vehicle_display = vehicleId;
  account.vehicle_display_auto_rotate = autoRotate;
  ctx.savePlayer();
  ctx.logger.info(`[profile] SetVehicleDisplay uid=${account.uid} vehicle=${vehicleId} auto_rotate=${autoRotate}`);
  return {};
}

module.exports = {
  endpoint: 'SetVehicleDisplay',
  reqType: 'CSSetVehicleDisplayReq',
  resType: 'Empty',
  handler
};
