'use strict';

const { requireAccount, buildSelectedItems } = require('./_shared');

const MAX_CARDS = 4;

function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const cardId = Number(reqObj && reqObj.card_id);
  if (Number.isFinite(cardId) && cardId >= 0) {
    account.selected_items = account.selected_items || {};
    account.selected_items.ranking_cards = cardId > 0 ? [cardId].slice(0, MAX_CARDS) : [];
    ctx.savePlayer();
    ctx.logger.info(`[profile] ChooseRankingCards uid=${account.uid} card_id=${cardId}`);
  }
  return { items: buildSelectedItems(account) };
}

module.exports = {
  endpoint: 'ChooseRankingCards',
  reqType: 'CSChooseRankingCardsReq',
  resType: 'CSGetSelectedItemsRes',
  handler
};
