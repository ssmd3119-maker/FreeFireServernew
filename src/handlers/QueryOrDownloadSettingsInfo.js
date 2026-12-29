'use strict';

const { requireAccount } = require('./_shared');

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { settings: Buffer.alloc(0), version: '', transfer_status: 1, is_compressed: false };

  const saved = account.cloud_settings;
  if (!saved || !saved.data) {
    return { settings: Buffer.alloc(0), version: '', transfer_status: 1, is_compressed: false }; // NOTFOUNDBYACCOUNT
  }

  const reqVer = String((reqObj && reqObj.version) || '');
  const savedVer = String(saved.version || '');
  const status = (!reqVer || reqVer === savedVer) ? 3 : 2; // FOUNDSAMEVERSION : NOTEXISTSAMEVERSION
  const settings = Buffer.from(saved.data, 'base64');

  ctx.logger.info(`[settings] Download uid=${account.uid} bytes=${settings.length} status=${status}`);
  return {
    settings,
    version: savedVer,
    transfer_status: status,
    is_compressed: false
  };
}

module.exports = {
  endpoint: 'QueryOrDownloadSettingsInfo',
  reqType: 'CSDownloadPlayerSettingsReq',
  resType: 'CSPlayerSettingsRes',
  handler
};
