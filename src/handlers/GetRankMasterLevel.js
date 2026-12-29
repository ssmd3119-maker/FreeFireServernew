/**
 * [1.94.1] GetRankMasterLevel (None -> CSGetRankMasterLevelRes) 0x156
 * GetRankMasterLevel  (Empty -> CSGetRankMasterLevelRes)
 *
 * Returns Master / Grandmaster / Heroic levels for BR Ranked.
 */

'use strict';

const { masterLevels } = require('./_brRanking');

function handleGetRankMasterLevel() {
  return { levels: masterLevels() };
}

module.exports = {
  endpoint: 'GetRankMasterLevel',
  reqType: null,
  resType: 'CSGetRankMasterLevelRes',
  handler: handleGetRankMasterLevel
};
