'use strict';

// Faded Wheel state of one account. Slots are numbered like the chest's prizes (1..10) and kept as bit
// masks, which is how the client stores them. A new wheel starts every Monday (UTC).

const week = (now = Date.now()) => Math.floor((Math.floor(now / 86400000) + 3) / 7);

function fadedState(account) {
  let s = account.faded_wheel;
  if (!s || typeof s !== 'object' || s.week !== week()) s = account.faded_wheel = { week: week(), removed: 0, drawn: 0 };
  return s;
}

const slots = (mask) => Array.from({ length: 32 }, (_, i) => i).filter((i) => mask & (1 << i));

module.exports = { fadedState, slots, week };
