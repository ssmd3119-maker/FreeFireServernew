'use strict';

const TS = (s) => Math.floor(new Date(s.replace(' ', 'T') + 'Z').getTime() / 1000);

// The client uses reward_level=0 for the single main/Grand Prize and
// reward_level=1 for the other displayed jackpot rewards.
// RareType of a royale prize by its place: orange grand prize, four purple, the rest blue.
const rarity = (i) => (i === 0 ? 5 : i < 5 ? 4 : 3);

function makeItems(ids, jackpot) {
  return ids.map((item_id, i) => ({
    item_id,
    repeated_item_id: 0,
    repeated_item_num: 0,
    item_type: 1,
    item_num: 1,
    reward_level: i === 0 ? 1 : 0,
    drop_up_ratio: i === 0 ? 1 : 2,
    is_drop_up_buffed: i === 0,
    id: i + 1,
    item_duration: 0,
    rare_item: i === 0 ? 1 : 5,
    is_show: true,
    jackpot
  }));
}

const CHESTS = [
  // Assassin's Creed / special Jackpot
  {
    chest_id: 16, priority: 912, coin_type: 2,
    start_time: '2026-10-07 00:00:00', end_time: '2028-12-31 23:59:59',
    chest_name: '', exchange_itemid: [0],
    once_price: 9999, ten_price: 99999, once_num: 1, ten_num: 5, color_id: 1,
    show_model_male: 102000019, show_model_female: 101000018,
    chest_sub_id: 4614, open_priority_switch: 715, forge_tab_id: 88555,
    drop_probability_switch: false, show_type: [0], multi_once_price: [0],
    price_one_type: [0], independent_entrance_type: 0,
    jackpot: 88555,
    items: [     
      204000103, 
      906032009, 
      905032006, 
      906032008, 
      905032005,
      203001310, 
      204000932, 
      205000849, 
      211001270,
      906000025, 
      906000044,      
      901000197, 
      901000198,
      904000024
    ]
  }
];

// The other Luck Royales. In each list the first item is the grand prize, the next four are rare and
// the rest common. All are in the shop catalogue; the weapon skins are ones the match server knows.
const COINS = 1;
const GEMS = 2;
const BLUEPRINT = 808000002; // Blueprint: Dino
const STONE = 808000001; // Evolution Stone
// Chance out of 10000 of each prize group of the chests below.
const ODDS = Object.freeze({ grand: 100, rare: 900, common: 9000 });

function royale(n, name, coinType, oncePrice, items) {
  return {
    chest_id: 20 + n, priority: 900 - n, coin_type: coinType,
    start_time: '2026-10-07 00:00:00', end_time: '2028-12-31 23:59:59',
    chest_name: name, exchange_itemid: [0],
    once_price: oncePrice, ten_price: oncePrice * 10, once_num: 1, ten_num: 11, color_id: 1,
    show_model_male: 102000019, show_model_female: 101000018,
    chest_sub_id: 4620 + n, open_priority_switch: 720 + n, forge_tab_id: 88600 + n,
    drop_probability_switch: true, show_type: [0], multi_once_price: [0],
    price_one_type: [0], independent_entrance_type: 0,
    jackpot: 88600 + n,
    odds: ODDS,
    items
  };
}

CHESTS.push(
  royale(1, 'Diamond Royale', GEMS, 60, [
    203000585, 203000933, 203046050, 203000865, 204000439, 204000849, 204034039,
    204000710, 205000413, 205033047, 205000516, 211000642, 211036083, 211000074
  ]),
  royale(2, 'Gold Royale', COINS, 600, [
    211000730, 211001190, 211001038, 211000256, 214000107, 214036006, 214000046,
    214000052, 902000273, 902035033, 902040014, 901000283, 901037021, 901029019
  ]),
  royale(3, 'Weapon Royale', GEMS, 40, [
    907102007, 907103709, 907202202, 907193105, 907292405, 907104322, 907001708,
    907102422, 907104018, 907201725, 907102203, 907201705, 907104112, 907102305
  ]),
  // The incubator: a spin gives a blueprint, evolution stones or a smaller prize; the two
  // materials are exchanged for the weapon skins in INCUBATOR_EXCHANGE.
  royale(4, 'Incubator', GEMS, 40, [
    BLUEPRINT, STONE, 907102310, 907103135, 907104030, 907102732, 203000832,
    203036025, 203000154, 203001163, 204000623, 204040014, 204037134, 204000939
  ]),
  royale(5, 'Emote Royale', GEMS, 50, [
    909000069, 909000116, 909000138, 909000037, 909000049, 909000040, 902026003,
    902040011, 902031003, 902000220, 901027015, 901041021, 901000206, 901000259
  ]),
  royale(6, 'Fashion Royale', GEMS, 80, [
    203000993, 203038019, 203000699, 203043037, 203044026, 204000749, 204042012,
    204000023, 204045022, 205000704, 205046024, 205036013, 214033013, 214000021
  ])
);

// Incubator: blueprint 4%, evolution stone 20%, the twelve other prizes share the rest.
Object.assign(CHESTS.find((c) => c.chest_id === 24), {
  exchange_itemid: [BLUEPRINT, STONE],
  weights: [48, 240, ...Array(12).fill(76)]
});

const INCUBATOR_EXCHANGE = [
  { id: 1, item_id: 907001417, blueprints: 3, stones: 5 }, // AK47 - Unicorn's Rage (Lava)
  { id: 2, item_id: 907002004, blueprints: 2, stones: 4 }, // MP40 - Dreamy Club
  { id: 3, item_id: 907002614, blueprints: 1, stones: 3 }, // M4A1 - Glacier Netherworld
  { id: 4, item_id: 907002712, blueprints: 1, stones: 2 }  // M1887 - Hand of Hope
].map((x) => ({
  ...x, forge_tab_id: 88604, limit: 1,
  cost: [[BLUEPRINT, x.blueprints], [STONE, x.stones]]
}));

// Faded Wheel (the client's "limit pool" chest): the player removes two of the ten prizes, then every
// spin gives one of those left, never the same twice, and costs more than the one before.
const FADED_ID = 31;
const FADED_PRICES = [9, 19, 39, 69, 99, 149, 199, 499];
if (process.env.FADED_WHEEL !== '0') {
  CHESTS.push({
    chest_id: FADED_ID, priority: 920, coin_type: GEMS,
    start_time: '2026-10-07 00:00:00', end_time: '2028-12-31 23:59:59',
    chest_name: 'Faded Wheel', exchange_itemid: [0],
    once_price: FADED_PRICES[0], ten_price: FADED_PRICES[0], once_num: 1, ten_num: 1, color_id: 1,
    show_model_male: 102000019, show_model_female: 101000018,
    chest_sub_id: 4631, open_priority_switch: 731, forge_tab_id: 88631,
    drop_probability_switch: true, show_type: [0],
    type: 4, // ELottery.Type LIMIT_POOL
    multi_once_price: FADED_PRICES, price_one_type: FADED_PRICES.map(() => 0),
    limit_price_one: FADED_PRICES, limit_num: FADED_PRICES.length,
    independent_entrance_type: 0,
    jackpot: 88631,
    weights: [2, 3, 10, 10, 10, 10, 20, 20, 20, 20],
    rarities: [5, 5, 4, 4, 4, 4, 3, 3, 3, 3],
    items: [
      907092401, 907092501, // AK47 - Blue Flame Draco, SCAR - Megalodon Alpha
      907001615, 907002001, 907002105, 907002607, // FAMAS, MP40, M1014, Katana
      203001163, 204000939, STONE, BLUEPRINT
    ]
  });
}

for (const c of CHESTS) {
  c.start_time_stamp = TS(c.start_time);
  c.end_time_stamp = TS(c.end_time);
  const shown = makeItems(c.items, c.jackpot);
  if (c.odds || c.rarities) {
    shown.forEach((x, i) => {
      x.rare_item = c.rarities ? c.rarities[i] : rarity(i);
      x.drop_up_ratio = 1;
      x.is_drop_up_buffed = false;
    });
  }
  c.item_list_with_jackpot = [{
    items: shown,
    jackpot: c.jackpot
  }];
}

/** The description the lobby gets: the chest without the server's own fields. */
const descriptions = () => CHESTS.map((c) => {
  const { items, jackpot, odds, weights, rarities, item_list_with_jackpot, ...chest } = c;
  return { chest_id: c.chest_id, chest_type: chest, item_list_with_jackpot };
});

/** Index into `list` chosen by the weights. */
function weighted(list, weights, random) {
  const total = list.reduce((sum, i) => sum + weights[i], 0);
  let roll = random() * total;
  for (const i of list) {
    roll -= weights[i];
    if (roll < 0) return i;
  }
  return list[list.length - 1];
}

/** One prize of a chest. */
function pick(chest, random = Math.random) {
  if (chest.weights) return chest.items[weighted(chest.items.map((_, i) => i), chest.weights, random)];
  const [grand, ...rest] = chest.items;
  const any = (list) => list[Math.floor(random() * list.length)];
  if (!chest.odds) return random() < 0.001 ? grand : any(rest);
  const roll = random() * 10000;
  if (roll < chest.odds.grand) return grand;
  return any(roll < chest.odds.grand + chest.odds.rare ? rest.slice(0, 4) : rest.slice(4));
}

/** Puts one more of an item into the account's backpack. */
function addItem(account, id) {
  account.backpack = account.backpack || { items: [] };
  if (!Array.isArray(account.backpack.items)) account.backpack.items = [];
  let row = account.backpack.items.find((v) => Number(v && v.id) === id);
  if (!row) {
    row = { id, cnt: 0, expire_time: 0, left_use_times: -1, history_owned_cnt: 0, left_expire_time: 0, item_status: 1 };
    account.backpack.items.push(row);
  }
  row.cnt = Number(row.cnt || 0) + 1;
  row.history_owned_cnt = Number(row.history_owned_cnt || 0) + 1;
  return row;
}

module.exports = {
  CHESTS, INCUBATOR_EXCHANGE, FADED_ID, FADED_PRICES, descriptions, pick, weighted, rarity, addItem
};
