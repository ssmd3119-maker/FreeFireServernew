'use strict';
const { CHESTS, rarity } = require('./_gachaData');

// Chances out of 10000 per rarity, as the chest really draws.
function chances(chest) {
  const rest = chest.items.length - 1;
  const total = chest.weights && chest.weights.reduce((sum, w) => sum + w, 0);
  const each = chest.weights
    ? (i) => (10000 * chest.weights[i]) / total
    : !chest.odds
    ? (i) => (i === 0 ? 10 : 9990 / rest)
    : (i) => (i === 0 ? chest.odds.grand : i < 5 ? chest.odds.rare / 4 : chest.odds.common / (rest - 4));
  const sum = new Map();
  const rare = (i) => (chest.rarities ? chest.rarities[i] : rarity(i));
  chest.items.forEach((_, i) => sum.set(rare(i), (sum.get(rare(i)) || 0) + each(i)));
  return [...sum].map(([rare, p]) => ({ rare, probability: Math.round(p) })).sort((x, y) => x.rare - y.rare);
}

function handler(req, ctx) {
  const chest = CHESTS.find((c) => c.chest_id === Number(req && req.chest_id)) || CHESTS[0];
  ctx.logger.info(`[gacha] GetGachaProbability chest=${chest.chest_id}`);
  return { rare_pr: chances(chest), level_pr: [] };
}

module.exports = { endpoint: 'GetGachaProbability', reqType: 'CSGetLotteryProbabilityReq', resType: 'CSGetLotteryProbabilityRes', handler };
