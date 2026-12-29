'use strict';

const { requireAccount } = require('./_shared');

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { avatar_id: [], ip_expired_avatar_id: [] };

  const hidden = Array.isArray(account.hidden_avatars)
    ? account.hidden_avatars.map(Number).filter((id) => Number.isFinite(id) && id > 0)
    : [];
  return { avatar_id: hidden, ip_expired_avatar_id: [] };
}

module.exports = {
  endpoint: 'GetHideAvatar',
  reqType: null,
  resType: 'CSGetHideAvatarRes',
  handler
};
