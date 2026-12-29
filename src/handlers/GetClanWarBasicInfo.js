'use strict';

// Clan war is not run on this server. The game asks at login; an empty answer is accepted where
// "not found" is an error.

module.exports = {
  endpoint: 'GetClanWarBasicInfo',
  reqType: null,
  resType: 'Empty',
  handler: () => ({})
};
