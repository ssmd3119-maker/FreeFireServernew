'use strict';

// Crates and reward cards of the Elite Pass. The game's reward tables are not available to the
// server, so each one gives a single random item.
const path = require('path');

const ITEMS = require(path.join(__dirname, '..', '..', 'config', 'items.json')).items || [];
const MEDAL_IDS = new Set([1001000044, 1001000047]);

function addItem(account, id, amount = 1) {
  if (!account.backpack || typeof account.backpack !== 'object') account.backpack = {};
  if (!Array.isArray(account.backpack.items)) account.backpack.items = [];
  let row = account.backpack.items.find((x) => Number(x && x.id) === id);
  if (!row) {
    row = { id, cnt: 0, expire_time: 0, left_use_times: -1, history_owned_cnt: 0, left_expire_time: 0, item_status: 1 };
    account.backpack.items.push(row);
  }
  row.cnt = Math.max(0, Number(row.cnt || 0)) + amount;
  row.history_owned_cnt = Math.max(0, Number(row.history_owned_cnt || 0)) + amount;
  row.item_status = 1;
  return row;
}

function randomRewardItem() {
  const pool = ITEMS.map((x) => Number(x && x.id))
    .filter((id) => Number.isSafeInteger(id) && id > 0 && !MEDAL_IDS.has(id));
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : 1001000001;
}

module.exports = { addItem, randomRewardItem };
