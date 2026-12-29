/**
 * [1.94.1] GetPlayerRankingInfo (CSPlayerRankingInfoReq -> CSPlayerRankingInfoRes) 0x82
 * GetPlayerRankingInfo  (CSPlayerRankingInfoReq -> CSPlayerRankingInfoRes)
 *
 * Ported from ported_1.js (handleGetPlayerRankingInfo).
 * reference: @4250 / build_player_ranking_info_protobuf @4196.
 */

'use strict';

const { requireAccount } = require('./_shared');
const { playerInfo } = require('./_brRanking');

// last_season_info is omitted on purpose: with a prior season the 1.70 client opens the "past season"
// dialog, whose particle animation crashes the game.
async function handleGetPlayerRankingInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const target = Number((reqObj && reqObj.account_id) || account.uid);
  const source = target === Number(account.uid)
    ? account : await require('../db/repo').getRepo().getById(target);
  if (!source) return {};
  const info = playerInfo(source);
  ctx.logger.info(`[BRRank] GetPlayerRankingInfo uid=${target} rank=${info.rank} points=${info.ranking_points}`);
  return info;
}

module.exports = {
  endpoint: 'GetPlayerRankingInfo',
  reqType: 'CSPlayerRankingInfoReq',
  resType: 'CSPlayerRankingInfoRes',
  handler: handleGetPlayerRankingInfo
};
