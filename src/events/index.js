'use strict';

// Daily login rewards and the daily and weekly missions: matches, Battle Royale, Clash Squad, time
// played, kills, wins and Luck Royale spins. The catalogue below is the whole event: edit
// it to change what players see and receive. Days roll over at 00:00 UTC, weeks on Monday.

const AWARD = Object.freeze({ ITEM: 1, COINS: 2, GEMS: 3 });
const coins = (n) => ({ award_type: AWARD.COINS, award_id: 0, award_num: n });
const gems = (n) => ({ award_type: AWARD.GEMS, award_id: 0, award_num: n });
const item = (id, n = 1) => ({ award_type: AWARD.ITEM, award_id: id, award_num: n });

const START = 1767225600; // 2026-01-01
const END = 1861919999; // 2028-12-31
const PERIODS = Object.freeze({
  daily: { field: 'daily_events', group: 9000100, circle: 1 },
  weekly: { field: 'weekly_events', group: 9000200, circle: 2 }
});

const MISSIONS = Object.freeze([
  { id: 90001001, key: 'login', target: 1, title: 'Daily Check-in', text: 'Log in today.', awards: [coins(500)] },
  { id: 90001002, key: 'play', target: 1, title: 'Warm Up', text: 'Play 1 match today.', awards: [coins(300)] },
  { id: 90001003, key: 'play', target: 3, title: 'Keep Going', text: 'Play 3 matches today.', awards: [coins(1000)] },
  { id: 90001004, key: 'kill', target: 5, title: 'Sharpshooter', text: 'Get 5 kills today.', awards: [gems(30)] },
  { id: 90001005, key: 'kill', target: 15, title: 'Unstoppable', text: 'Get 15 kills today.', awards: [gems(80)] },
  { id: 90001006, key: 'win', target: 1, title: 'Booyah!', text: 'Win 1 match today.', awards: [gems(50)] },
  // Battle Royale, Clash Squad and time played
  { id: 90001007, key: 'br', target: 1, title: 'Royale Drop', text: 'Play 1 Battle Royale match today.', awards: [coins(500)] },
  { id: 90001008, key: 'br', target: 3, title: 'Royale Veteran', text: 'Play 3 Battle Royale matches today.', awards: [coins(1500)] },
  { id: 90001009, key: 'brwin', target: 1, title: 'Royale Booyah', text: 'Win 1 Battle Royale match today.', awards: [gems(60)] },
  { id: 90001010, key: 'cs', target: 1, title: 'Squad Entry', text: 'Play 1 Clash Squad match today.', awards: [coins(500)] },
  { id: 90001011, key: 'cs', target: 3, title: 'Squad Veteran', text: 'Play 3 Clash Squad matches today.', awards: [coins(1500)] },
  { id: 90001012, key: 'cswin', target: 1, title: 'Squad Booyah', text: 'Win 1 Clash Squad match today.', awards: [gems(60)] },
  { id: 90001013, key: 'minutes', target: 10, title: '10 Minutes In', text: 'Play for 10 minutes today.', awards: [coins(500)] },
  { id: 90001014, key: 'minutes', target: 30, title: 'Half an Hour', text: 'Play for 30 minutes today.', awards: [gems(40)] },
  { id: 90001015, key: 'minutes', target: 60, title: 'Full Hour', text: 'Play for 60 minutes today.', awards: [gems(100)] },
  { id: 90001016, key: 'spin', target: 1, title: 'Lucky Try', text: 'Spin any Luck Royale once today.', awards: [coins(500)] },
  { id: 90002001, weekly: true, key: 'play', target: 15, title: 'Weekly Regular', text: 'Play 15 matches this week.', awards: [coins(5000)] },
  { id: 90002002, weekly: true, key: 'kill', target: 50, title: 'Weekly Hunter', text: 'Get 50 kills this week.', awards: [gems(200)] },
  { id: 90002003, weekly: true, key: 'win', target: 5, title: 'Weekly Champion', text: 'Win 5 matches this week.', awards: [item(204000103), gems(150)] },
  { id: 90002004, weekly: true, key: 'br', target: 10, title: 'Royale Week', text: 'Play 10 Battle Royale matches this week.', awards: [gems(150)] },
  { id: 90002005, weekly: true, key: 'brwin', target: 3, title: 'Royale Champion', text: 'Win 3 Battle Royale matches this week.', awards: [gems(200)] },
  { id: 90002006, weekly: true, key: 'cs', target: 10, title: 'Squad Week', text: 'Play 10 Clash Squad matches this week.', awards: [gems(150)] },
  { id: 90002007, weekly: true, key: 'cswin', target: 3, title: 'Squad Champion', text: 'Win 3 Clash Squad matches this week.', awards: [gems(200)] },
  { id: 90002008, weekly: true, key: 'minutes', target: 180, title: 'Three Hours', text: 'Play for 3 hours this week.', awards: [gems(200)] },
  { id: 90002009, weekly: true, key: 'minutes', target: 300, title: 'Five Hours', text: 'Play for 5 hours this week.', awards: [gems(300), coins(5000)] },
  { id: 90002010, weekly: true, key: 'spin', target: 20, title: 'Lucky Week', text: 'Spin Luck Royale 20 times this week.', awards: [gems(100)] },
  { id: 90002011, weekly: true, key: 'spent', target: 500, title: 'Big Spender', text: 'Spend 500 diamonds in Luck Royale this week.', awards: [coins(10000)] }
]);

// Seven days of login rewards, then the cycle starts again.
const SIGNIN_DAYS = Object.freeze([
  [coins(500)],
  [gems(20)],
  [item(203001310)],
  [coins(1500)],
  [item(204000103)],
  [gems(60)],
  [item(906032009), gems(100)]
]);

const dayKey = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);

/** The Monday a moment's week starts on. */
const weekKey = (ms = Date.now()) => dayKey(ms - ((new Date(ms).getUTCDay() + 6) % 7) * 86400000);

/** An account's mission state for this day or week, starting afresh when the period has changed. */
function periodState(account, period, now = Date.now()) {
  const { field } = PERIODS[period];
  const key = period === 'weekly' ? weekKey(now) : dayKey(now);
  let s = account[field];
  if (!s || s.day !== key) {
    s = { day: key, progress: {}, claimed: [] };
    account[field] = s;
  }
  if (!s.progress) s.progress = {};
  if (!Array.isArray(s.claimed)) s.claimed = [];
  return s;
}

const periodOf = (mission) => (mission.weekly ? 'weekly' : 'daily');
const stateFor = (account, mission, now) => periodState(account, periodOf(mission), now);

function progressOf(state, mission) {
  const p = state.progress;
  let have = Number(p[mission.key] || 0);
  if (mission.key === 'login') have = 1;
  if (mission.key === 'minutes') have = Math.floor(Number(p.seconds || 0) / 60);
  return Math.min(have, mission.target);
}

// state: 0 = running, 1 = reward taken.
function info(state, mission) {
  return { id: mission.id, data: progressOf(state, mission), state: state.claimed.includes(mission.id) ? 1 : 0 };
}

const activityInfos = (account, now) => MISSIONS.map((m) => info(stateFor(account, m, now), m));

/** Adds to today's and this week's counters. Returns the missions whose progress changed. */
function add(account, amounts, now) {
  const before = MISSIONS.map((m) => progressOf(stateFor(account, m, now), m));
  for (const period of Object.keys(PERIODS)) {
    const s = periodState(account, period, now);
    for (const [key, n] of Object.entries(amounts)) {
      const by = Math.max(0, Math.floor(Number(n) || 0));
      if (by) s.progress[key] = Number(s.progress[key] || 0) + by;
    }
  }
  return MISSIONS.filter((m, i) => progressOf(stateFor(account, m, now), m) !== before[i])
    .map((m) => info(stateFor(account, m, now), m));
}

// One match counts at most an hour of play time.
const MAX_MATCH_SECONDS = 3600;

function applyMatch(account, { kills = 0, win = false, br = false, cs = false, seconds = 0 } = {}, now = Date.now()) {
  return add(account, {
    play: 1,
    kill: kills,
    win: win ? 1 : 0,
    br: br ? 1 : 0,
    brwin: br && win ? 1 : 0,
    cs: cs ? 1 : 0,
    cswin: cs && win ? 1 : 0,
    seconds: Math.min(MAX_MATCH_SECONDS, Math.max(0, Number(seconds) || 0))
  }, now);
}

/** Luck Royale spins and the diamonds they cost. */
const applySpin = (account, { spins = 0, gems: spent = 0 } = {}, now = Date.now()) =>
  add(account, { spin: spins, spent }, now);

/** Puts the awards into the account and returns them in the AwardData shape. */
function grant(account, awards) {
  const got = { items: [], coins: 0, gems: 0, exps: 0, activeness: 0, accelerators: 0 };
  for (const a of awards) {
    const n = Number(a.award_num) || 0;
    if (a.award_type === AWARD.COINS) got.coins += n;
    else if (a.award_type === AWARD.GEMS) got.gems += n;
    else if (a.award_type === AWARD.ITEM) {
      if (!account.backpack || typeof account.backpack !== 'object') account.backpack = { items: [] };
      if (!Array.isArray(account.backpack.items)) account.backpack.items = [];
      let owned = account.backpack.items.find((x) => Number(x && x.id) === a.award_id);
      if (!owned) {
        owned = { id: a.award_id, cnt: 0, expire_time: 0, left_use_times: -1, history_owned_cnt: 0, left_expire_time: 0, item_status: 1 };
        account.backpack.items.push(owned);
      }
      owned.cnt = Number(owned.cnt || 0) + n;
      owned.history_owned_cnt = Number(owned.history_owned_cnt || 0) + n;
      got.items.push({ id: a.award_id, cnt: n, expire_time: 0, left_use_times: -1, item_status: 1 });
    }
  }
  account.coins = Math.max(0, Number(account.coins || 0)) + got.coins;
  account.gems = Math.max(0, Number(account.gems || 0)) + got.gems;
  if (!account.wallet || typeof account.wallet !== 'object') account.wallet = {};
  account.wallet.coins = account.coins;
  account.wallet.gems = account.gems;
  return got;
}

/** Takes the rewards of finished missions. Unfinished, unknown and already taken ids give nothing. */
function claim(account, ids, now = Date.now()) {
  const awards = [];
  for (const id of new Set((ids || []).map(Number))) {
    const m = MISSIONS.find((x) => x.id === id);
    if (!m) continue;
    const s = stateFor(account, m, now);
    if (s.claimed.includes(id) || progressOf(s, m) < m.target) continue;
    s.claimed.push(id);
    awards.push(...m.awards);
  }
  return grant(account, awards);
}

/**
 * Gives the reward of every finished mission not taken yet. The game never sends a claim request by
 * itself, so the server collects for the player. Returns the missions taken and what they gave.
 */
function collect(account, now = Date.now()) {
  const done = MISSIONS.filter((m) => {
    const s = stateFor(account, m, now);
    return !s.claimed.includes(m.id) && progressOf(s, m) >= m.target;
  });
  const awards = claim(account, done.map((m) => m.id), now);
  return { ids: done.map((m) => m.id), infos: done.map((m) => info(stateFor(account, m, now), m)), awards };
}

function signinState(account, now = Date.now()) {
  const s = account.daily_signin || { last: '', count: 0 };
  const signedToday = s.last === dayKey(now);
  let done = Number(s.count || 0) % SIGNIN_DAYS.length;
  if (signedToday && done === 0) done = SIGNIN_DAYS.length; // the cycle was finished today
  return { signedToday, done, count: Number(s.count || 0) };
}

/** The attendance calendar in the CSGetAttendanceListRes shape. */
function attendance(account, now = Date.now()) {
  const { signedToday, done } = signinState(account, now);
  return {
    attendance_list: [{
      attendance: SIGNIN_DAYS.map((awards, i) => ({
        id: i + 1, signed: i < done ? 1 : 0, awards, is_big_prize: i === SIGNIN_DAYS.length - 1
      })),
      start_time: START,
      end_time: END,
      url: '',
      loc_key: 'Attendance',
      is_signed_today: signedToday,
      attendance_type: 0,
      attendance_config_id: 1
    }]
  };
}

/** Signs today. Returns the day signed and its rewards, or null when today is already signed. */
function signIn(account, now = Date.now()) {
  const { signedToday, count } = signinState(account, now);
  if (signedToday) return null;
  const index = count % SIGNIN_DAYS.length;
  account.daily_signin = { last: dayKey(now), count: count + 1 };
  return { day: index + 1, rewards: grant(account, SIGNIN_DAYS[index]) };
}

const stamp = (t) => new Date(t * 1000).toISOString().slice(0, 19).replace('T', ' ');

/** The missions in the ClientActivityDesc shape the event screen lists. */
function activityDescs() {
  return MISSIONS.map((m, i) => ({
    group_id: PERIODS[periodOf(m)].group,
    activity_id: m.id,
    act_title: m.title,
    act_text: m.text,
    sort_id: i + 1,
    is_process_show: 1,
    start_time: START,
    end_time: END,
    original_start_time: stamp(START),
    original_end_time: stamp(END),
    cdt_value: m.target,
    awards: m.awards,
    table_type: 2,
    circle_type: PERIODS[periodOf(m)].circle
  }));
}

module.exports = {
  AWARD, MISSIONS, SIGNIN_DAYS, START, END,
  PERIODS, periodState, activityInfos, activityDescs, applyMatch, applySpin, grant, claim, collect, attendance, signIn
};
