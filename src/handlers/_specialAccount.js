'use strict';

// Fixed owner/admin account requested for client-side UI verification.
const SPECIAL_UID = 10000001;
const SPECIAL_NICKNAME = '[b][FF0000]OWNER [0000FF]KyzeDev';
const GRANDMASTER_RANK = 25;
const GRANDMASTER_STAR = 4;
const GRANDMASTER_POINTS = 104;
const BR_GRANDMASTER_POINTS = 6500;

function isSpecial(account) {
  if (!account) return false;
  const uid = Number(account.uid || account.account_id);
  return (
    uid === SPECIAL_UID ||
    account.role === 1023 ||
    account.role === 100 ||
    account.is_admin === true
  );
}

function applySpecialAccount(account) {
  if (!isSpecial(account)) return false;

  let changed = false;
  const set = (key, value) => {
    if (account[key] !== value) {
      account[key] = value;
      changed = true;
    }
  };

  set('role', 1023);
  set('level', 80);
  set('exp', 99999999);
  set('gems', 999999);
  set('coins', 999999);
  set('gold', 999999);
  if (!account.wallet || typeof account.wallet !== 'object') {
    account.wallet = { coins: 999999, gems: 999999, gold: 999999 };
    changed = true;
  } else {
    account.wallet.coins = 999999;
    account.wallet.gems = 999999;
    account.wallet.gold = 999999;
  }

  // Preserve the player's original nickname instead of overwriting it.

  set('ep_badge_id', 1001000044);
  set('ep_event_id', 44);
  set('ep_migrated_to_ep44', true);

  // Keep player's original BR and CS/BO ranks instead of forcing Grandmaster/Heroic.
  return true;
}

module.exports = {
  SPECIAL_UID,
  SPECIAL_NICKNAME,
  GRANDMASTER_RANK,
  GRANDMASTER_STAR,
  GRANDMASTER_POINTS,
  isSpecial,
  applySpecialAccount
};
