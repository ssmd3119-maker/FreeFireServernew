'use strict';

/**
 * Clan War (Guild War) HTTP endpoints (dump.cs ServiceMessageTypeHTTP 90-105).
 * Uses Redis-backed hash storage (ff:clan_war_teams) with in-memory fallback.
 * Schemas verified verbatim against protocol/protos/proto.proto.
 * NOTE: Award claims are kept safe (no unverified currency/item minting).
 */

const { getRepo } = require('../db/repo');
const { getBus } = require('../bus/instance');
const { requireAccount } = require('./_shared');

const CW_HASH = 'ff:clan_war_teams';
const memCW = new Map();
let cwSeq = 800000;

async function readCW(clanId) {
  const key = String(clanId);
  try {
    const bus = getBus();
    if (bus && bus.hget) {
      const raw = await bus.hget(CW_HASH, key);
      if (raw) return JSON.parse(raw);
    }
  } catch (_) {}
  return memCW.get(key) || null;
}

async function writeCW(clanId, obj) {
  const key = String(clanId);
  memCW.set(key, obj);
  try {
    const bus = getBus();
    if (bus && bus.hset) {
      await bus.hset(CW_HASH, key, JSON.stringify(obj));
    }
  } catch (_) {}
}

async function deleteCW(clanId) {
  const key = String(clanId);
  memCW.delete(key);
  try {
    const bus = getBus();
    if (bus && bus.hdel) {
      await bus.hdel(CW_HASH, key);
    }
  } catch (_) {}
}

function clanIdOf(reqObj, account) {
  return Number((reqObj && reqObj.clan_id) || (account && account.clan_id) || 0);
}

function toMembersProto(cw) {
  if (!cw || !Array.isArray(cw.members)) return [];
  return cw.members.map((m) => ({
    member_id: Number(m.member_id),
    member_type: Number(m.member_id) === Number(cw.captain_id) ? 2 : 1,
    has_prepared: Boolean(m.has_prepared)
  }));
}

async function getClanWarTeamMemberStatus(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { clan_war_member_status: [] };
  const cw = await readCW(clanIdOf(reqObj, account));
  if (!cw) return { clan_war_member_status: [] };
  return {
    clan_war_member_status: cw.members.map((m) => ({
      account_id: Number(m.member_id),
      personal_arms: Number(m.personal_arms || 0),
      kills: Number(m.kills || 0)
    }))
  };
}

async function getClanWarTeamInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { members_info: [], team_id: 0 };
  const cw = await readCW(clanIdOf(reqObj, account));
  if (!cw) return { members_info: [], team_id: 0 };
  return {
    members_info: toMembersProto(cw),
    team_id: Number(cw.team_id || 0)
  };
}

async function getClanWarRecruitInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const cw = account ? await readCW(clanIdOf(reqObj, account)) : null;
  return {
    entry_rank: Number((cw && cw.entry_rank) || 1),
    entry_cs_rank: Number((cw && cw.entry_cs_rank) || 1)
  };
}

async function modifyClanWarRecruitInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const cid = clanIdOf(reqObj, account);
  if (!cid) return {};
  const cw = await readCW(cid);
  if (!cw || Number(cw.captain_id) !== Number(account.uid)) return {};
  cw.entry_rank = Number((reqObj && reqObj.entry_rank) || cw.entry_rank || 1);
  cw.entry_cs_rank = Number((reqObj && reqObj.entry_cs_rank) || cw.entry_cs_rank || 1);
  await writeCW(cid, cw);
  return {};
}

async function createClanWarTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { captain_id: 0 };
  const cid = clanIdOf(reqObj, account);
  if (!cid) return { captain_id: 0 };
  const uid = Number(account.uid);
  const existing = await readCW(cid);
  if (existing) return { captain_id: Number(existing.captain_id) };
  const cw = {
    team_id: ++cwSeq,
    clan_id: cid,
    captain_id: uid,
    entry_rank: 1,
    entry_cs_rank: 1,
    members: [{ member_id: uid, has_prepared: false, personal_arms: 0, kills: 0 }],
    invitations: []
  };
  await writeCW(cid, cw);
  ctx.logger.info(`[clanwar] CreateClanWarTeam clan=${cid} captain=${uid} team=${cw.team_id}`);
  return { captain_id: uid };
}

async function joinClanWarTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { members_info: [] };
  const cid = clanIdOf(reqObj, account);
  const cw = cid ? await readCW(cid) : null;
  if (!cw) return { members_info: [] };
  const uid = Number(account.uid);
  if (!cw.members.some((m) => Number(m.member_id) === uid) && cw.members.length < 4) {
    cw.members.push({ member_id: uid, has_prepared: false, personal_arms: 0, kills: 0 });
    await writeCW(cid, cw);
  }
  return { members_info: toMembersProto(cw) };
}

async function quitClanWarTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const cid = clanIdOf(reqObj, account);
  const cw = cid ? await readCW(cid) : null;
  if (!cw) return {};
  const uid = Number(account.uid);
  cw.members = cw.members.filter((m) => Number(m.member_id) !== uid);
  if (cw.members.length === 0) {
    await deleteCW(cid);
  } else {
    if (Number(cw.captain_id) === uid) cw.captain_id = Number(cw.members[0].member_id);
    await writeCW(cid, cw);
  }
  return {};
}

async function inviteToClanWarTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const cid = clanIdOf(reqObj, account);
  const cw = cid ? await readCW(cid) : null;
  const inviteeId = Number((reqObj && reqObj.invitee_id) || 0);
  if (!cw || !inviteeId || Number(cw.captain_id) !== Number(account.uid)) return {};
  if (!cw.invitations.includes(inviteeId)) {
    cw.invitations.push(inviteeId);
    await writeCW(cid, cw);
  }
  return {};
}

async function appointClanWarTeamCaptain(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const cid = clanIdOf(reqObj, account);
  const cw = cid ? await readCW(cid) : null;
  const appointeeId = Number((reqObj && reqObj.appointee_id) || 0);
  if (!cw || !appointeeId || Number(cw.captain_id) !== Number(account.uid)) return {};
  if (cw.members.some((m) => Number(m.member_id) === appointeeId)) {
    cw.captain_id = appointeeId;
    await writeCW(cid, cw);
  }
  return {};
}

async function removeClanWarTeamMember(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const cid = clanIdOf(reqObj, account);
  const cw = cid ? await readCW(cid) : null;
  const removeeId = Number((reqObj && reqObj.removee_id) || 0);
  if (!cw || !removeeId || removeeId === Number(account.uid) || Number(cw.captain_id) !== Number(account.uid)) return {};
  cw.members = cw.members.filter((m) => Number(m.member_id) !== removeeId);
  await writeCW(cid, cw);
  return {};
}

async function prepareForClanWar(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const cid = clanIdOf(reqObj, account);
  const cw = cid ? await readCW(cid) : null;
  if (!cw) return {};
  const uid = Number(account.uid);
  const member = cw.members.find((m) => Number(m.member_id) === uid);
  if (member) {
    member.has_prepared = Boolean(reqObj && reqObj.has_prepared);
    await writeCW(cid, cw);
  }
  return {};
}

async function approveJoinClanWarTeamInvitation(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { members_info: [] };
  const cid = clanIdOf(reqObj, account);
  const cw = cid ? await readCW(cid) : null;
  if (!cw) return { members_info: [] };
  const uid = Number(account.uid);
  if (!cw.invitations.includes(uid)) return { members_info: toMembersProto(cw) };
  cw.invitations = cw.invitations.filter((id) => Number(id) !== uid);
  if (!cw.members.some((m) => Number(m.member_id) === uid) && cw.members.length < 4) {
    cw.members.push({ member_id: uid, has_prepared: false, personal_arms: 0, kills: 0 });
  }
  await writeCW(cid, cw);
  return { members_info: toMembersProto(cw) };
}

async function checkAllClanWarMembersPrepareStatus(reqObj, ctx) {
  const account = requireAccount(ctx);
  const cw = account ? await readCW(clanIdOf(reqObj, account)) : null;
  return { members_info: toMembersProto(cw) };
}

async function checkAccountIsMemberOfClanWarTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { is_member_of_clan_war_team: false };
  const cw = await readCW(clanIdOf(reqObj, account));
  const uid = Number(account.uid);
  const isMember = Boolean(cw && cw.members.some((m) => Number(m.member_id) === uid));
  return { is_member_of_clan_war_team: isMember };
}

function claimClanWarTeamAward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

function claimClanWarPersonalAward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

module.exports = {
  endpoints: [
    { endpoint: 'GetClanWarTeamMemberStatus', reqType: 'CSClanIDReq', resType: 'CSGetClanWarTeamMemberStatusRes', handler: getClanWarTeamMemberStatus },
    { endpoint: 'GetClanWarTeamInfo', reqType: 'CSClanIDReq', resType: 'CSClanWarTeamInfoRes', handler: getClanWarTeamInfo },
    { endpoint: 'GetClanWarRecruitInfo', reqType: 'CSGetClanWarRecruitInfoReq', resType: 'CSGetClanWarRecruitInfoRes', handler: getClanWarRecruitInfo },
    { endpoint: 'ModifyClanWarRecruitInfo', reqType: 'CSModifyClanWarRecruitInfoReq', resType: 'Empty', handler: modifyClanWarRecruitInfo },
    { endpoint: 'CreateClanWarTeam', reqType: 'CSClanIDReq', resType: 'CSCreateClanWarTeamRes', handler: createClanWarTeam },
    { endpoint: 'JoinClanWarTeam', reqType: 'CSClanIDReq', resType: 'CSJoinClanWarTeamRes', handler: joinClanWarTeam },
    { endpoint: 'QuitClanWarTeam', reqType: 'CSClanIDReq', resType: 'Empty', handler: quitClanWarTeam },
    { endpoint: 'InviteToClanWarTeam', reqType: 'CSInviteToClanWarTeamReq', resType: 'Empty', handler: inviteToClanWarTeam },
    { endpoint: 'AppointClanWarTeamCaptain', reqType: 'CSAppointClanWarTeamCaptainReq', resType: 'Empty', handler: appointClanWarTeamCaptain },
    { endpoint: 'RemoveClanWarTeamMember', reqType: 'CSRemoveClanWarTeamMemberReq', resType: 'Empty', handler: removeClanWarTeamMember },
    { endpoint: 'PrepareForClanWar', reqType: 'CSPrepareForClanWarReq', resType: 'Empty', handler: prepareForClanWar },
    { endpoint: 'ApproveJoinClanWarTeamInvitation', reqType: 'CSApproveJoinClanWarTeamReq', resType: 'CSApproveJoinClanWarTeamInvitationRes', handler: approveJoinClanWarTeamInvitation },
    { endpoint: 'CheckAllClanWarMembersPrepareStatus', reqType: 'CSClanIDReq', resType: 'CSClanWarMembersPrepareStatusRes', handler: checkAllClanWarMembersPrepareStatus },
    { endpoint: 'CheckAccountIsMemberOfClanWarTeam', reqType: 'CSCheckClanWarTeamMemberReq', resType: 'CSCheckClanWarTeamMemberRes', handler: checkAccountIsMemberOfClanWarTeam },
    { endpoint: 'ClaimClanWarTeamAward', reqType: 'CSClaimClanWarTeamAwardReq', resType: 'Empty', handler: claimClanWarTeamAward },
    { endpoint: 'ClaimClanWarPersonalAward', reqType: null, resType: 'CSClaimClanWarPersonalAwardRes', handler: claimClanWarPersonalAward }
  ]
};
