'use strict';
const { CHESTS, descriptions } = require('./_gachaData');

function handler(req, ctx) {
  ctx.logger.info(`[gacha] GetGachaDesc chests=${CHESTS.map(x => x.chest_id).join(',')}`);
  return { gacha_desc_list: descriptions() };
}

module.exports = {
  endpoint: 'GetGachaDesc',
  reqType: null,
  resType: 'CSGetGachaDescRes',
  handler
};
