'use strict';

/**
 * Live player status for friends and lobby: one place that knows who is offline, online, in a team, in a
 * room, in a match or on the training island, and that tells the friends the moment it changes.
 *
 * Sources: presence:<uid> (gateway, connected), ingame:<uid> (match server, refreshed during a match),
 * plus the teams and rooms. The client also asks on its own (PresenceList), so a lost push only delays it.
 */
const logger = require('../logger');
const { getRepo } = require('../db/repo');
const { getBus } = require('../bus/instance');
const { lookup } = require('../protocol/protos');
const { EProtocol, EPresence } = require('./protocol');
const groups = require('./groups');
const { DEFAULT_REGION } = require('../handlers/_shared');

// tcp AccountPresence
const STATE = Object.freeze({ OFFLINE: 0, ONLINE: 1, IN_GROUP: 2, IN_GAME: 3, IN_ROOM: 4, IN_TRAINING: 5 });
const TRAINING_MODE = 23;

/** { uid: PresenceInfo } for the given accounts. */
async function lookupMany(ids) {
  const bus = getBus();
  const [online, ingame, rooms] = bus && ids.length
    ? await Promise.all([bus.getNodes(ids), bus.getMany('ingame:', ids), bus.hgetall('room:members')])
    : [{}, {}, {}];
  const now = Math.floor(Date.now() / 1000);
  return ids.map((id) => {
    const info = { i: id, r: DEFAULT_REGION, p: STATE.OFFLINE, update_time: now };
    const group = groups.getGroupForAccount(id);
    if (ingame[id]) info.p = Number(ingame[id]) === TRAINING_MODE ? STATE.IN_TRAINING : STATE.IN_GAME;
    else if (!online[id]) return info;
    else if (rooms[id]) info.p = STATE.IN_ROOM;
    else if (group && group.members.length > 1) info.p = STATE.IN_GROUP;
    else info.p = STATE.ONLINE;
    return info;
  });
}

const waiting = new Map(); // uid -> timer; a burst of changes becomes one push

/** Tell the connected friends of `uid` about a new status. `gateway` is the module that owns the sockets. */
function changed(uid, gateway) {
  const id = Number(uid);
  if (!id || waiting.has(id)) return;
  const timer = setTimeout(() => {
    waiting.delete(id);
    pushToFriends(id, gateway).catch((e) => logger.warn(`[presence] push for uid=${id}: ${e.message}`));
  }, 300);
  if (timer.unref) timer.unref();
  waiting.set(id, timer);
}

async function pushToFriends(uid, gateway) {
  const repo = getRepo();
  if (!repo.getFriendIds) return;
  const friends = (await repo.getFriendIds(uid)).filter((f) => gateway.isConnected(f));
  const Res = lookup('PresenceListRes');
  for (const friend of friends) {
    // Always the friend's complete list: a client that replaces its list must not lose the others.
    const presences = await lookupMany(await repo.getFriendIds(friend));
    const content = Buffer.from(Res.encode(Res.fromObject({ presences, account_list_type: 1 })).finish());
    gateway.notifyRaw(friend, EProtocol.PRESENCE, EPresence.PRESENCELIST, content);
  }
  if (friends.length) logger.info(`[presence] uid=${uid} changed -> ${friends.length} friend(s)`);
}

module.exports = { STATE, lookupMany, changed };
