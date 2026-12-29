/**
 * [1.94.1] GetRankingSeasonInfo (CSGetRankingSeasonInfoReq -> CSGetRankingSeasonInfoRes) 0x18c
 * GetRankingSeasonInfo  (CSGetRankingSeasonInfoReq -> CSGetRankingSeasonInfoRes)
 *
 * Returns BR Ranking Season info.
 */

'use strict';

const { seasonInfo } = require('./_brRanking');

function handleGetRankingSeasonInfo(reqObj) {
  const info = seasonInfo();
  const asked = Number(reqObj && reqObj.season_id);
  return { season_info: asked && asked !== info.id ? { ...info, id: asked, season_name: `S${asked}` } : info };
}

module.exports = {
  endpoint: 'GetRankingSeasonInfo',
  reqType: 'CSGetRankingSeasonInfoReq',
  resType: 'CSGetRankingSeasonInfoRes',
  handler: handleGetRankingSeasonInfo
};
