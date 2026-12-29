'use strict';

const { requireAccount } = require('./_shared');
const { EP_EVENT_ID, EP_MISSIONS, WEEK_CRATES, ensureState, login, weekDone, currentWeek } = require('../ep/missions');
const push = require('../events/push');
const { CURRENT_BADGE_ID, ensureCurrentBadge, badgesBoughtToday,
  FIRST_REWARD_ID, REWARD_TIERS, hasReward, rewardMedals } = require('../ep/badges');

const STATUS = Object.freeze({ ONGOING: 0, REACHED: 1, CLAIMED: 2 });

function uint(v, fallback = 0) {
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 0 ? n : fallback;
}

function challengeState(account) {
  return ensureState(account);
}

function makeChallenge(state, mission, now) {
  const raw = state[mission.name] || {};
  const current = Math.min(mission.target, uint(raw.current, 0));
  const status = raw.status === STATUS.CLAIMED
    ? STATUS.CLAIMED
    : current >= mission.target ? STATUS.REACHED : STATUS.ONGOING;

  return {
    challenge_id: mission.id,
    status,
    update_time: uint(raw.update_time, now),
    role_condition: [],
    count_type: mission.condition,
    player_count: 0,
    conditions: [{
      condition_type: mission.condition,
      current_value: current,
      target_value: mission.target,
      sub_condition: []
    }],
    match_mode: 0,
    date: 0,
    challenge_type: 0,
    special_challenge: 0,
    daily_count: current,
    is_daily_quest: !!mission.daily,
    is_unfinished_daily_quest: status !== STATUS.CLAIMED && status !== STATUS.REACHED,
    max_daily_count: mission.target,
    week_id: mission.week || mission.dailyWeek || 1,
    game_modes: [1, 15]
  };
}

/** The bar and crates above each week's missions. */
function weeklyProcess(account) {
  const claimed = account.ep_week_crates || {};
  return Object.entries(WEEK_CRATES).map(([week, crates]) => {
    const done = weekDone(account, Number(week));
    return {
      week_id: Number(week),
      challenge_num: done,
      weekly_process_status: crates.map(({ node, need }) => ({
        node_id: node,
        status: claimed[`${week}:${node}`] ? STATUS.CLAIMED : done >= need ? STATUS.REACHED : STATUS.ONGOING
      }))
    };
  });
}

async function handleGetEPInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const now = Math.floor(Date.now() / 1000);
  const { changed: badgeChanged } = ensureCurrentBadge(account);
  // Opening the game is the login mission. Finished missions are collected here without a claim request.
  const collected = login(account);
  if (collected.ids.length) {
    ctx.logger.info(`[ep] uid=${account.uid} missions ${collected.ids.join(',')} collected: +${collected.badges} medals`);
    await push.balance(account, ctx.logger);
    await push.medals(account, ctx.logger);
    await push.items(account.uid, collected.items, ctx.logger);
  }
  const { currentCount: count } = ensureCurrentBadge(account);
  const epEventId = EP_EVENT_ID;
  account.ep_event_id = EP_EVENT_ID;
  const state = challengeState(account);

  const claimedRewards = account.ep_claimed_rewards && typeof account.ep_claimed_rewards === 'object'
    ? account.ep_claimed_rewards
    : {};
  const rewards = [];
  for (let id = FIRST_REWARD_ID; id < FIRST_REWARD_ID + REWARD_TIERS; id += 1) {
    const reached = count >= rewardMedals(id);
    for (const isEp of [0, 1]) {
      if (!hasReward(id, isEp)) continue;
      const open = reached && (!isEp || account.elite_pass);
      rewards.push({
        unlock_id: id,
        status: claimedRewards[`${id}:${isEp}`] ? STATUS.CLAIMED : open ? STATUS.REACHED : STATUS.ONGOING,
        is_ep: isEp
      });
    }
  }

  // Mission progress is persistent in account state and is updated by match settlement.
  // Clash Squad and Battle Royale count, Training does not.
  const challenges = EP_MISSIONS.map((mission) => makeChallenge(state, mission, now));

  const reached = challenges.filter((x) => x.status === STATUS.REACHED || x.status === STATUS.CLAIMED).length;
  // The mission counters carry their day, so they are saved every time.
  if (ctx && typeof ctx.savePlayer === 'function') ctx.savePlayer();
  const startTime = uint(account.ep_start_time, 0) || now;
  const endTime = uint(account.ep_end_time, 0) || (now + 30 * 86400);
  const dailyReset = Math.floor((now + 86400) / 86400) * 86400;
  const week = currentWeek(now);

  return {
    owned_pass: !!account.elite_pass,
    rewards,
    challenges,
    ep_event_id: epEventId,
    start_time: startTime,
    end_time: endTime,
    ep_badge: CURRENT_BADGE_ID,
    gold_limit_improved: count,
    fp_challenge_item: count,
    owned_fp_challenge: account.owned_fp_challenge != null ? !!account.owned_fp_challenge : true,
    purchase_badge_count_today: badgesBoughtToday(account),
    week,
    daily_reset_time: dailyReset,
    epid_preorder: uint(account.epid_preorder, 0),
    ep_preorder_start_time: uint(account.ep_preorder_start_time, 0),
    ep_preorder_end_time: uint(account.ep_preorder_end_time, 0),
    daily_challenge_completed_cnt: reached,
    elite_challenge_completed_cnt: reached,
    veteran_challenge_completed_cnt: reached,
    subscription_start_time: uint(account.subscription_start_time, 0),
    subscription_end_time: uint(account.subscription_end_time, 0),
    purchase_ep_count: uint(account.purchase_ep_count, 0),
    ep_max_reward_claimed_badge: uint(account.ep_max_reward_claimed_badge, 0),
    daily_rewards_status: Array.isArray(account.daily_rewards_status) ? account.daily_rewards_status : [],
    weekly_process: weeklyProcess(account)
  };
}

module.exports = {
  endpoint: 'GetEPInfo',
  reqType: 'Empty',
  resType: 'CSGetEPInfoRes',
  handler: handleGetEPInfo
};
