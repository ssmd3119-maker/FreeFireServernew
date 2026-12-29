'use strict';

// Elite Pass missions, as the game's Missions screen words them. Progress is counted for Clash
// Squad and Battle Royale: normal, ranked and custom rooms. Training (game_mode=23) and the small
// modes are deliberately excluded.
const { addCurrentBadges } = require('./badges');
const { addItem, randomRewardItem } = require('./rewards');

// The mission screen promises medals, on some missions an item too, and no diamonds.
// Set EP_MISSION_DIAMONDS to pay diamonds as well.
const EP_MISSION_REWARD_GEMS = Math.max(0, Math.floor(Number(process.env.EP_MISSION_DIAMONDS) || 0));
const EP_EVENT_ID = 44;

const CONDITION = Object.freeze({
  KILL_WEAPON: 1,
  KILL: 3,
  MOVE: 9,
  HP_PKG: 11,
  MATCH: 14,
  MATCH_TIME: 18,
  REVIVAL: 31,
  ICE_WALL: 41,
  LOGIN: 70
});

/*
 * name   what the account's progress is saved under
 * id     the number the game knows the mission by, null while unknown (it then counts and pays, but
 *        the game cannot be told its progress). The ids were read off the game's own screen.
 *        The game takes the target shown in the mission text from the server too.
 * key    the counter in matchProgress() that moves it; `per` counter units make one step
 * item   the screen shows a second reward; which item it is only the game's table says, so a random one
 * daily  starts again at midnight UTC; the others last as long as the pass
 * week   the week tab the mission is on; it counts from the week that opens the tab
 * dailyWeek  the week whose daily list the mission is in; it counts only during that week
 */
const EP_MISSIONS = Object.freeze([
  { name: 'd_login', id: 44001, condition: CONDITION.LOGIN, target: 1, key: 'logins', daily: true, dailyWeek: 1, badges: 1, item: true },
  { name: 'd_play10', id: 44002, condition: CONDITION.MATCH_TIME, target: 10, key: 'play_seconds', per: 60, daily: true, dailyWeek: 1, badges: 1, item: true },
  { name: 'd_medkit', id: 44003, condition: CONDITION.HP_PKG, target: 3, key: 'br_medkits', daily: true, dailyWeek: 1, badges: 1, item: true },
  { name: 'd_gloo', id: 44004, condition: CONDITION.ICE_WALL, target: 2, key: 'br_gloo_walls', daily: true, dailyWeek: 1, badges: 1, item: true },
  { name: 'd_play40', id: 44005, condition: CONDITION.MATCH_TIME, target: 40, key: 'play_seconds', per: 60, daily: true, dailyWeek: 1, badges: 1, item: true },
  // Each week has its own daily list. Week 4's (the game words the texts, the targets are ours).
  { name: 'd4_login', id: 44019, condition: CONDITION.LOGIN, target: 1, key: 'logins', daily: true, dailyWeek: 4, badges: 1, item: true },
  { name: 'd4_play10', id: 44020, condition: CONDITION.MATCH_TIME, target: 10, key: 'play_seconds', per: 60, daily: true, dailyWeek: 4, badges: 1, item: true },
  { name: 'd4_cs_medkit', id: 44021, condition: CONDITION.HP_PKG, target: 3, key: 'cs_medkits', daily: true, dailyWeek: 4, badges: 1, item: true },
  { name: 'd4_kill', id: 44022, condition: CONDITION.KILL, target: 5, key: 'br_all_kills', daily: true, dailyWeek: 4, badges: 1, item: true },
  { name: 'd4_play40', id: 44023, condition: CONDITION.MATCH_TIME, target: 40, key: 'play_seconds', per: 60, daily: true, dailyWeek: 4, badges: 1, item: true },
  { name: 'w1_cs', week: 1, id: 44101, condition: CONDITION.MATCH, target: 15, key: 'cs_matches', badges: 16, epOnly: true },
  { name: 'w1_walk', week: 1, id: 44102, condition: CONDITION.MOVE, target: 20000, key: 'br_distance', badges: 16, epOnly: true },
  { name: 'w1_shotgun', week: 1, id: 44103, condition: CONDITION.KILL_WEAPON, target: 15, key: 'cs_shotgun_kills', badges: 10 },
  { name: 'w1_revive', week: 1, id: 44104, condition: CONDITION.REVIVAL, target: 5, key: 'br_revives', badges: 10, item: true },
  { name: 'w1_team_kill', week: 1, id: 44105, condition: CONDITION.KILL, target: 80, key: 'br_kills', badges: 8, item: true }
]);

// The crates above a week's missions open after this many finished missions. The counts are on the
// game's screen; the node numbers are NOT yet verified. So the server opens them itself.
const WEEK_CRATES = Object.freeze({
  1: [{ node: 1, need: 2 }, { node: 2, need: 4 }, { node: 3, need: 6 }]
});

// Pass 44 opens one week tab every seven days from this Monday.
const EP_WEEKS_START = Date.UTC(2026, 11, 28) / 1000;
const currentWeek = (now = Date.now() / 1000) =>
  Math.min(4, Math.max(1, Math.floor((now - EP_WEEKS_START) / (7 * 86400)) + 1));

/** How many of a week's missions the player has finished and been paid for. */
function weekDone(account, week) {
  const state = account.ep_challenges && account.ep_challenges[EP_MISSIONS[0].name]
    ? account.ep_challenges : ensureState(account);
  return EP_MISSIONS.filter((m) => m.week === week && state[m.name] && state[m.name].status === 2).length;
}

function isEligibleMatch(mode) {
  if (!mode) return false;
  const gm = Number(mode.game_mode || 0);
  const mm = Number(mode.match_mode || 0);
  // Clash Squad: 15/1 ordinary, 15/6 ranked, 15/3 custom room.
  if (gm === 15) return mm === 1 || mm === 3 || mm === 6;
  // Battle Royale: 1/1 classic, 1/2 ranked, 1/3 custom room.
  return gm === 1 && (mm === 1 || mm === 2 || mm === 3);
}

/** What one finished match adds to each mission counter. `detail` comes from the match server. */
function matchProgress(result, detail, mode) {
  const n = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const br = Number(mode && mode.game_mode) === 1;
  const cs = Number(mode && mode.game_mode) === 15;
  const classicOrRanked = br && [1, 2].includes(Number(mode.match_mode));
  const d = detail || {};
  return {
    play_seconds: n(d.duration_seconds),
    cs_matches: cs ? 1 : 0,
    cs_shotgun_kills: cs ? n(d.shotgun_kills) : 0,
    br_medkits: br ? n(d.medkits) : 0,
    br_gloo_walls: br ? n(d.gloo_walls) : 0,
    br_distance: br ? n(d.distance_m) : 0,
    br_revives: br ? n(d.revives) : 0,
    br_kills: classicOrRanked ? n(result && result.kills) : 0,
    br_all_kills: br ? n(result && result.kills) : 0,
    cs_medkits: cs ? n(d.medkits) : 0
  };
}

/** Whether a mission can be worked on in this week of the pass. */
const isActive = (mission, week = currentWeek()) =>
  (mission.daily ? mission.dailyWeek === week : mission.week <= week);

const dayOf = (seconds) => Math.floor(seconds / 86400);

function ensureState(account) {
  const saved = account.ep_challenges && typeof account.ep_challenges === 'object' ? account.ep_challenges : {};
  const now = Math.floor(Date.now() / 1000);
  const state = {};
  for (const mission of EP_MISSIONS) {
    let old = saved[mission.name] && typeof saved[mission.name] === 'object' ? saved[mission.name] : {};
    const then = Number(old.update_time || now);
    const over = mission.daily ? dayOf(then) < dayOf(now) : Number(old.event || EP_EVENT_ID) !== EP_EVENT_ID;
    if (over) old = {};
    const per = mission.per || 1;
    const raw = Math.max(0, Math.min(mission.target * per, Number(old.raw || 0)));
    const current = Math.floor(raw / per);
    state[mission.name] = {
      raw,
      current,
      target: mission.target,
      status: old.status === 2 ? 2 : (current >= mission.target ? 1 : 0),
      update_time: Number(old.update_time || now),
      event: EP_EVENT_ID
    };
  }
  account.ep_challenges = state;
  return state;
}

/** Adds counters to the missions. Returns the names of those whose saved progress changed. */
function applyProgress(account, progress) {
  const state = ensureState(account);
  const changed = [];
  for (const mission of EP_MISSIONS) {
    const item = state[mission.name];
    if (item.status === 2 || !isActive(mission)) continue;
    const add = Math.max(0, Number(progress && progress[mission.key] || 0));
    if (!add) continue;
    const per = mission.per || 1;
    const before = item.raw;
    item.raw = Math.min(mission.target * per, item.raw + add);
    item.current = Math.floor(item.raw / per);
    item.status = item.current >= mission.target ? 1 : 0;
    item.update_time = Math.floor(Date.now() / 1000);
    if (item.raw !== before) changed.push(mission.name);
  }
  return changed;
}

/**
 * Gives the reward of every completed mission (or only those with a game id in `ids`) and marks it
 * claimed, then opens the week crates this reaches. Missions for pass owners wait until the player
 * has the pass. `items` lists [item id, how many the player now has].
 */
function collect(account, ids) {
  const state = ensureState(account);
  const done = EP_MISSIONS.filter((m) => state[m.name].status === 1 && isActive(m) &&
    (!ids || ids.includes(m.id)) && (!m.epOnly || account.elite_pass));
  const items = new Map();
  const give = () => {
    const id = randomRewardItem();
    items.set(id, addItem(account, id).cnt);
  };
  for (const mission of done) {
    state[mission.name].status = 2;
    state[mission.name].update_time = Math.floor(Date.now() / 1000);
    if (mission.item) give();
  }
  let crates = 0;
  for (const [week, list] of Object.entries(WEEK_CRATES)) {
    const finished = weekDone(account, Number(week));
    for (const { node, need } of list) {
      const key = `${week}:${node}`;
      if (finished < need || (account.ep_week_crates && account.ep_week_crates[key])) continue;
      if (!account.ep_week_crates || typeof account.ep_week_crates !== 'object') account.ep_week_crates = {};
      account.ep_week_crates[key] = Math.floor(Date.now() / 1000);
      crates += 1;
      give();
    }
  }
  const badges = done.reduce((sum, m) => sum + m.badges, 0);
  const gems = done.length * EP_MISSION_REWARD_GEMS;
  if (done.length) addCurrentBadges(account, badges);
  if (gems) {
    account.gems = Math.max(0, Number(account.gems ?? account.wallet?.gems ?? 0)) + gems;
    if (!account.wallet || typeof account.wallet !== 'object') account.wallet = {};
    account.wallet.gems = account.gems;
  }
  return { ids: done.map((m) => m.name), badges, gems, crates, items: [...items] };
}

/** The player is in the game today: that is the "Login to game" mission. */
function login(account) {
  applyProgress(account, { logins: 1 });
  return collect(account);
}

module.exports = {
  isActive,
  WEEK_CRATES,
  weekDone,
  currentWeek,
  collect,
  login,
  matchProgress,
  EP_MISSION_REWARD_GEMS,
  EP_EVENT_ID,
  CONDITION,
  EP_MISSIONS,
  isEligibleMatch,
  ensureState,
  applyProgress
};
