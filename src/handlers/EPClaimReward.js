'use strict';

const { requireAccount, nowSecs } = require('./_shared');
const { ensureCurrentBadge, claimBonusCrates, FIRST_REWARD_ID, REWARD_TIERS, MAX_REWARD_ID, hasReward, rewardMedals } = require('../ep/badges');
const push = require('../events/push');
const { addItem, randomRewardItem } = require('../ep/rewards');

function validUnlock(id, isEp, count, ownedPass) {
  if (!Number.isSafeInteger(id) || (isEp !== 0 && isEp !== 1)) return false;
  if (!hasReward(id, isEp)) return false;
  if (isEp === 1 && !ownedPass) return false;
  return count >= rewardMedals(id);
}

async function handler(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};

  const { currentCount: badgeCount } = ensureCurrentBadge(account);
  if (!account.ep_claimed_rewards || typeof account.ep_claimed_rewards !== 'object') account.ep_claimed_rewards = {};

  const requested = Array.isArray(reqObj && reqObj.unlock_reward) ? reqObj.unlock_reward : [];
  const unlocks = reqObj && reqObj.claim_max_reward
    ? Array.from({ length: REWARD_TIERS }, (_, i) => FIRST_REWARD_ID + i)
        .flatMap(id => [{ id, is_ep: 0 }, { id, is_ep: 1 }])
    : requested.map(x => ({ id: Number(x && x.id), is_ep: Number(x && x.is_ep) ? 1 : 0 }));

  const claimed = [];
  const changed = new Map();
  for (const reward of unlocks) {
    const id = reward.id;
    const isEp = reward.is_ep;
    const key = `${id}:${isEp}`;
    if (!validUnlock(id, isEp, badgeCount, !!account.elite_pass) || account.ep_claimed_rewards[key]) continue;

    // Every EP reward is represented by one box/item on this private server.
    // Exactly one random item is selected and immediately persisted.
    const itemId = randomRewardItem();
    changed.set(itemId, addItem(account, itemId, 1).cnt);
    account.ep_claimed_rewards[key] = nowSecs();
    claimed.push({ id, is_ep: isEp, item_id: itemId });
  }

  // "Claim all" and the crate's own button open the crates earned past the last tier.
  const wantsCrates = (reqObj && reqObj.claim_max_reward) || unlocks.some((r) => r.id === MAX_REWARD_ID);
  const crates = wantsCrates ? claimBonusCrates(account) : 0;
  for (let i = 0; i < crates; i += 1) {
    const itemId = randomRewardItem();
    changed.set(itemId, addItem(account, itemId, 1).cnt);
  }

  if (claimed.length || crates) {
    ctx.savePlayer();
    await push.items(account.uid, [...changed], ctx.logger);
  }
  ctx.logger.info(`[EPClaimReward] uid=${account.uid} badge44=${badgeCount} claimed=${claimed.length} crates=${crates}`);
  return {};
}

module.exports = { endpoint: 'EPClaimReward', reqType: 'CSEPClaimRewardReq', resType: 'CSEPClaimRewardRes', handler };
