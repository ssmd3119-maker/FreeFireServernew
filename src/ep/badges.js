'use strict';

// EP history: 47 is the previous pass; 44 is the new/current pass.
const LEGACY_BADGE_ID = 1001000047;
const CURRENT_BADGE_ID = 1001000044;
const CURRENT_EP_EVENT_ID = 44;
const LEGACY_EP_EVENT_ID = 47;

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

/**
 * One-time migration to the new EP 44.
 * Existing badge count is preserved as legacy 47; the new 44 counter starts at 0.
 * All subsequent purchases/mission rewards affect only the new counter.
 */
function ensureCurrentBadge(account) {
  if (!account || typeof account !== 'object') {
    return { legacyCount: 0, currentCount: 0, changed: false };
  }

  let changed = false;
  const oldCount = num(account.ep_badge_count);

  // Preserve the pre-migration count exactly once. If an earlier 48 build
  // already created ep_legacy_badge_count, keep that value.
  if (account.ep_legacy_badge_count == null) {
    account.ep_legacy_badge_count = oldCount;
    changed = true;
  }

  // The new pass must start from zero for every account. This marker is
  // deliberately separate from the old v48 markers, so the broken 48 build
  // cannot make the duplicated count look like the new pass's progress.
  if (account.ep_migrated_to_ep44 !== true) {
    account.ep_current_badge_count = 0;
    account.ep_badge_count = 0;
    account.ep_badge_id = CURRENT_BADGE_ID;
    account.ep_event_id = CURRENT_EP_EVENT_ID;
    account.ep_migrated_to_ep44 = true;
    changed = true;
  } else {
    const current = num(account.ep_current_badge_count);
    if (num(account.ep_badge_count) !== current) {
      account.ep_badge_count = current;
      changed = true;
    }
    if (num(account.ep_badge_id) !== CURRENT_BADGE_ID) {
      account.ep_badge_id = CURRENT_BADGE_ID;
      changed = true;
    }
    if (num(account.ep_event_id) !== CURRENT_EP_EVENT_ID) {
      account.ep_event_id = CURRENT_EP_EVENT_ID;
      changed = true;
    }
  }

  return {
    legacyCount: num(account.ep_legacy_badge_count),
    currentCount: num(account.ep_current_badge_count),
    changed
  };
}

function addCurrentBadges(account, count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const s = ensureCurrentBadge(account);
  const total = s.currentCount + n;
  account.ep_current_badge_count = total;
  account.ep_badge_count = total;
  account.ep_badge_id = CURRENT_BADGE_ID;
  account.ep_event_id = CURRENT_EP_EVENT_ID;
  account.ep_migrated_to_ep44 = true;
  return total;
}

// Reward ids of pass 44 as the game's claim requests name them: 4400..4444, one per 5 medals. The
// paid track has a reward on every tier, the free track only on the tiers below. 4499 is the
// repeating crate past the last tier.
const FIRST_REWARD_ID = 4400;
const REWARD_TIERS = 45;
const MAX_REWARD_ID = 4499;
const FREE_REWARD_IDS = new Set([4400, 4401, 4402, 4404, 4406, 4408, 4410, 4412, 4414, 4416, 4417, 4418,
  4420, 4424, 4426, 4428, 4429, 4430, 4432, 4434, 4436, 4438, 4440, 4441, 4442, 4444]);
const rewardMedals = (id) => (id - FIRST_REWARD_ID + 1) * 5;
const hasReward = (id, isEp) => id >= FIRST_REWARD_ID && id < FIRST_REWARD_ID + REWARD_TIERS &&
  (isEp === 1 || FREE_REWARD_IDS.has(id));

// Medals beyond the last ordinary tier give bonus crates: one for every 25 medals after 225. (The
// game offered exactly 31 crates for 1000 medals.) `ep_max_reward_claimed_badge` is the medal count up
// to which the crates were claimed; the client reads it from GetEPInfo.
const BONUS_CRATE_START = 225;
const BONUS_CRATE_STEP = 25;

function bonusCrates(account) {
  const { currentCount } = ensureCurrentBadge(account);
  const claimedAt = Math.max(BONUS_CRATE_START, num(account.ep_max_reward_claimed_badge));
  return Math.max(0, Math.floor((currentCount - claimedAt) / BONUS_CRATE_STEP));
}

/** Marks every available bonus crate as claimed and returns how many there were. */
function claimBonusCrates(account) {
  const n = bonusCrates(account);
  if (n > 0) {
    account.ep_max_reward_claimed_badge =
      Math.max(BONUS_CRATE_START, num(account.ep_max_reward_claimed_badge)) + n * BONUS_CRATE_STEP;
  }
  return n;
}

const today = () => Math.floor(Date.now() / 86400000);

function badgesBoughtToday(account) {
  return account && account.purchase_badge_day === today() ? num(account.purchase_badge_count_today) : 0;
}

function noteBadgesBought(account, count) {
  account.purchase_badge_count_today = badgesBoughtToday(account) + num(count);
  account.purchase_badge_day = today();
}

module.exports = {
  FIRST_REWARD_ID,
  REWARD_TIERS,
  MAX_REWARD_ID,
  hasReward,
  rewardMedals,
  bonusCrates,
  claimBonusCrates,
  badgesBoughtToday,
  noteBadgesBought,
  LEGACY_BADGE_ID,
  CURRENT_BADGE_ID,
  CURRENT_EP_EVENT_ID,
  LEGACY_EP_EVENT_ID,
  ensureCurrentBadge,
  addCurrentBadges
};
