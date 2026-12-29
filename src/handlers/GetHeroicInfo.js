'use strict';

const { getRepo } = require('../db/repo');
const { requireAccount } = require('./_shared');
const { state: brState, SEASON_ID: BR_SEASON_ID, RANK_POINTS: BR_RANK_POINTS } = require('./_brRanking');
const { normalize: csState, SEASON_ID: CS_SEASON_ID, MAX_RANK: CS_MAX_RANK } = require('./_boRanking');

const BR_HEROIC_RANK = Array.isArray(BR_RANK_POINTS) && BR_RANK_POINTS.length ? BR_RANK_POINTS.length - 1 : 19;
const CS_HEROIC_RANK = Number(CS_MAX_RANK) || 19;

async function handler(reqObj, ctx) {
  const self = requireAccount(ctx);
  if (!self) return { br_reached_season: [], cs_reached_season: [] };

  const targetId = Number((reqObj && reqObj.account_id) || self.uid);
  const acc = targetId === Number(self.uid) ? self : await getRepo().getById(targetId);
  if (!acc) return { br_reached_season: [], cs_reached_season: [] };

  const br = brState(acc);
  const cs = csState({ ...acc });

  const brSeasons = Array.isArray(acc.br_heroic_seasons)
    ? acc.br_heroic_seasons.map(Number).filter((n) => n > 0)
    : (Number(br.max_rank || 0) >= BR_HEROIC_RANK ? [Number(br.season_id || BR_SEASON_ID || 1)] : []);
  const csSeasons = Array.isArray(acc.cs_heroic_seasons)
    ? acc.cs_heroic_seasons.map(Number).filter((n) => n > 0)
    : (Number(cs.max_rank || 0) >= CS_HEROIC_RANK ? [Number(cs.season_id || CS_SEASON_ID || 1)] : []);

  return {
    br_reached_season: brSeasons,
    cs_reached_season: csSeasons
  };
}

module.exports = {
  endpoint: 'GetHeroicInfo',
  reqType: 'AccountIDReq',
  resType: 'CSGetHeroicInfoRes',
  handler
};
