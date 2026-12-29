'use strict';

const { requireAccount } = require('./_shared');

const MAX_SETTINGS_BYTES = 128 * 1024; // 128 KB cap

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { transfer_status: 1 };

  const raw = reqObj && reqObj.settings ? Buffer.from(reqObj.settings) : Buffer.alloc(0);
  if (raw.length > MAX_SETTINGS_BYTES) {
    ctx.logger.warn(`[settings] QueryOrUploadSettingsInfo rejected uid=${account.uid} size=${raw.length}`);
    return { transfer_status: 0 };
  }

  account.cloud_settings = {
    data: raw.toString('base64'),
    version: String((reqObj && reqObj.version) || ''),
    updated_at: Math.floor(Date.now() / 1000)
  };
  ctx.savePlayer();

  ctx.logger.info(`[settings] Upload uid=${account.uid} bytes=${raw.length} version="${account.cloud_settings.version}"`);
  return { transfer_status: 3 }; // SettingsTransferStatus_FOUNDSAMEVERSION
}

module.exports = {
  endpoint: 'QueryOrUploadSettingsInfo',
  reqType: 'CSPlayerSettingsReq',
  resType: 'CSSettingsTransferRes',
  handler
};
