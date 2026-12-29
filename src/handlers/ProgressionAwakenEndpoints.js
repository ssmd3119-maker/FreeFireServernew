'use strict';

/**
 * Weapon Skin Upgrade, Avatar Awaken, Daily Bonus, Match Like & EP Debris endpoints
 * (dump.cs ServiceMessageTypeHTTP). Schemas verified against protocol/protos/proto.proto.
 */

const { getRepo } = require('../db/repo');
const { requireAccount, buildSelectedItems } = require('./_shared');

function getWeaponSkinOpenTime(reqObj, ctx) {
  requireAccount(ctx);
  return { weapon_skin_open_time_desc: [] };
}

function upgradeWeaponSkin(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { next_weapon_skin: 0, reward_item: 0 };
  const skinId = Number((reqObj && reqObj.weapon_skin) || 0);
  if (!skinId) return { next_weapon_skin: 0, reward_item: 0 };
  ctx.logger.info(`[weapon] UpgradeWeaponSkin uid=${account.uid} skin=${skinId} weapon=${reqObj.weapon_id || 0}`);
  return { next_weapon_skin: skinId, reward_item: 0 };
}

function getAvatarAwakenTaskInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { awaken_task_info: [], refresh_count: [] };
  const awaken = account.avatar_awaken && typeof account.avatar_awaken === 'object' ? account.avatar_awaken : {};
  return {
    awaken_task_info: Array.isArray(awaken.tasks) ? awaken.tasks : [],
    refresh_count: Array.isArray(awaken.refresh_count) ? awaken.refresh_count : []
  };
}

function refreshAvatarAwakenTaskInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { awaken_task_info: [], refresh_count: [] };
  const awaken = account.avatar_awaken && typeof account.avatar_awaken === 'object' ? account.avatar_awaken : {};
  return {
    awaken_task_info: Array.isArray(awaken.tasks) ? awaken.tasks : [],
    refresh_count: Array.isArray(awaken.refresh_count) ? awaken.refresh_count : []
  };
}

function getAvatarAwakenComicInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { awaken_comic_info: [] };
  const awaken = account.avatar_awaken && typeof account.avatar_awaken === 'object' ? account.avatar_awaken : {};
  return { awaken_comic_info: Array.isArray(awaken.comics) ? awaken.comics : [] };
}

function unlockAvatarAwakenComic(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const comicId = Number((reqObj && reqObj.comic_id) || 0);
  if (comicId > 0) {
    account.avatar_awaken = account.avatar_awaken && typeof account.avatar_awaken === 'object'
      ? account.avatar_awaken
      : { tasks: [], comics: [], refresh_count: [] };
    if (!Array.isArray(account.avatar_awaken.comics)) account.avatar_awaken.comics = [];
    if (!account.avatar_awaken.comics.some((c) => Number(c.comic_id || c.id || 0) === comicId)) {
      account.avatar_awaken.comics.push({ comic_id: comicId, unlocked: true });
      ctx.savePlayer();
    }
  }
  return {};
}

function claimAwakenTaskRewards(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getAwakenAvatarByAwakenComic(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function getLegendClothesDesc(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function choosePVEPrimaryWeapon(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const weaponId = Number((reqObj && reqObj.primary_weapon_id) || 0);
  account.selected_items = account.selected_items || {};
  account.selected_items.pve_primary_weapon_skin = weaponId;
  ctx.savePlayer();
  ctx.logger.info(`[profile] ChoosePVEPrimaryWeapon uid=${account.uid} weapon=${weaponId}`);
  return { items: buildSelectedItems(account) };
}

function getMatchDailyBonus(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { has_exp_achieved: false, exp_bonus: 0, has_gold_achieved: false, gold_bonus: 0 };
  const daily = account.match_daily_bonus || {};
  return {
    has_exp_achieved: Boolean(daily.has_exp_achieved),
    exp_bonus: Number(daily.exp_bonus || 0),
    has_gold_achieved: Boolean(daily.has_gold_achieved),
    gold_bonus: Number(daily.gold_bonus || 0)
  };
}

const MAX_LIKED_MATCHES = 50;

async function sendMatchLikeInfo(reqObj, ctx) {
  const self = requireAccount(ctx);
  if (!self) return reqObj || {};

  const matchId = String((reqObj && reqObj.match_id) || '');
  const receivers = reqObj && Array.isArray(reqObj.like_receiver_list) ? reqObj.like_receiver_list : [];
  const likedLog = self.liked_matches && typeof self.liked_matches === 'object' ? { ...self.liked_matches } : {};
  const already = new Set(Array.isArray(likedLog[matchId]) ? likedLog[matchId].map(Number) : []);

  const repo = getRepo();
  let changed = false;
  for (const r of receivers.slice(0, 8)) {
    const targetId = Number(r && r.account_id);
    if (!Number.isSafeInteger(targetId) || targetId <= 0 || targetId === Number(self.uid)) continue;
    if (matchId && already.has(targetId)) continue;
    const target = await repo.getById(targetId);
    if (target) {
      target.liked = Number(target.liked || 0) + 1;
      await repo.save(target);
      if (matchId) already.add(targetId);
      changed = true;
    }
  }
  if (matchId && changed) {
    likedLog[matchId] = [...already];
    const keys = Object.keys(likedLog);
    if (keys.length > MAX_LIKED_MATCHES) delete likedLog[keys[0]];
    self.liked_matches = likedLog;
    ctx.savePlayer();
  }
  return reqObj || {};
}

function resetNeedLastSeasonInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  account.last_season_info_seen = Number((reqObj && reqObj.season_id) || 0);
  ctx.savePlayer();
  return {};
}

function getEPDebrisIngame(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { ep_debris_id: 0, gained_game_ep_debris: 0, gained_daily_ep_debris: 0 };
  const d = account.ep_debris || {};
  return {
    ep_debris_id: Number(d.id || 0),
    gained_game_ep_debris: Number(d.gained_game || 0),
    gained_daily_ep_debris: Number(d.gained_daily || 0)
  };
}

module.exports = {
  endpoints: [
    { endpoint: 'GetWeaponSkinOpenTime', reqType: null, resType: 'CSGetWeaponSkinOpenTimeRes', handler: getWeaponSkinOpenTime },
    { endpoint: 'UpgradeWeaponSkin', reqType: 'CSUpgradeWeaponSkinReq', resType: 'CSUpgradeWeaponSkinRes', handler: upgradeWeaponSkin },
    { endpoint: 'GetAvatarAwakenTaskInfo', reqType: null, resType: 'CSGetAvatarAwakenTaskInfoRes', handler: getAvatarAwakenTaskInfo },
    { endpoint: 'RefreshAvatarAwakenTaskInfo', reqType: 'CSRefreshAvatarAwakenTaskInfoReq', resType: 'CSRefreshAvatarAwakenTaskInfoRes', handler: refreshAvatarAwakenTaskInfo },
    { endpoint: 'GetAvatarAwakenComicInfo', reqType: null, resType: 'CSGetAvatarAwakenComicInfoRes', handler: getAvatarAwakenComicInfo },
    { endpoint: 'UnlockAvatarAwakenComic', reqType: 'CSUnlockAvatarAwakenComicReq', resType: 'Empty', handler: unlockAvatarAwakenComic },
    { endpoint: 'ClaimAwakenTaskRewards', reqType: 'CSClaimAwakenTaskRewardsReq', resType: 'CSClaimAwakenTaskRewardsRes', handler: claimAwakenTaskRewards },
    { endpoint: 'GetAwakenAvatarByAwakenComic', reqType: 'CSGetAwakenAvatarByAwakenComicReq', resType: 'CSGetAwakenAvatarByAwakenComicRes', handler: getAwakenAvatarByAwakenComic },
    { endpoint: 'GetLegendClothesDesc', reqType: 'CSGetLegendClothesDescReq', resType: 'CSGetLegendClothesDescRes', handler: getLegendClothesDesc },
    { endpoint: 'ChoosePVEPrimaryWeapon', reqType: 'CSChoosePVEPrimaryWeaponReq', resType: 'CSGetSelectedItemsRes', handler: choosePVEPrimaryWeapon },
    { endpoint: 'GetMatchDailyBonus', reqType: null, resType: 'CSMatchDailyBonusRes', handler: getMatchDailyBonus },
    { endpoint: 'SendMatchLikeInfo', reqType: 'CSSendMatchLikeInfoReq', resType: 'CSSendMatchLikeInfoReq', handler: sendMatchLikeInfo },
    { endpoint: 'ResetNeedLastSeasonInfo', reqType: 'CSResetNeedLastSeasonInfoReq', resType: 'Empty', handler: resetNeedLastSeasonInfo },
    { endpoint: 'GetEPDebrisIngame', reqType: null, resType: 'CSGetEPDebrisIngameRes', handler: getEPDebrisIngame }
  ]
};
