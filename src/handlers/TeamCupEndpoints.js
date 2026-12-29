'use strict';

/**
 * Team, Cup Team & Championship HTTP endpoints (dump.cs ServiceMessageTypeHTTP 255-285, 465-487).
 * Uses Redis-backed hash storage when Redis is available, with safe in-memory fallback.
 * Schemas verified against protocol/protos/proto.proto.
 */

const { getRepo } = require('../db/repo');
const { getBus } = require('../bus/instance');
const { requireAccount, buildAccountInfoBasic, nowSecs, DEFAULT_REGION } = require('./_shared');

const TEAM_HASH = 'ff:teams';
const CUP_TEAM_HASH = 'ff:cup_teams';
const memTeams = new Map();
const memCupTeams = new Map();
let teamSeq = 500000;
let cupSeq = 700000;

async function readObj(hash, mem, id) {
  const key = String(id);
  try {
    const bus = getBus();
    if (bus && bus.hget) {
      const raw = await bus.hget(hash, key);
      if (raw) return JSON.parse(raw);
    }
  } catch (_) {}
  return mem.get(key) || null;
}

async function writeObj(hash, mem, id, obj) {
  const key = String(id);
  mem.set(key, obj);
  try {
    const bus = getBus();
    if (bus && bus.hset) {
      await bus.hset(hash, key, JSON.stringify(obj));
    }
  } catch (_) {}
}

async function deleteObj(hash, mem, id) {
  const key = String(id);
  mem.delete(key);
  try {
    const bus = getBus();
    if (bus && bus.hdel) {
      await bus.hdel(hash, key);
    }
  } catch (_) {}
}

function teamToProto(t) {
  return {
    team_id: Number(t.team_id),
    team_name: t.team_name || '',
    create_at: Number(t.create_at || 0),
    captain_id: Number(t.captain_id || 0),
    member_num: Array.isArray(t.member_ids) ? t.member_ids.length : 0,
    region: t.region || DEFAULT_REGION,
    banner_id: Number(t.banner_id || 0),
    contact_info: t.contact_info || '',
    country_or_area: t.country_or_area || '',
    head_pic: Number(t.head_pic || 0),
    member_ids: Array.isArray(t.member_ids) ? t.member_ids.map(Number) : [],
    limited_level: Number(t.limited_level || 1),
    limited_ranking_point: Number(t.limited_ranking_point || 0),
    is_qualified: Boolean(t.is_qualified),
    upper_limited_level: Number(t.upper_limited_level || 100),
    upper_limited_ranking_point: Number(t.upper_limited_ranking_point || 99999),
    player_num_min: Number(t.player_num_min || 4)
  };
}

function cupTeamToProto(t) {
  return {
    team_id: Number(t.team_id),
    cup_type: Number(t.cup_type || 0),
    cup_id: Number(t.cup_id || 0),
    tier: Number(t.tier || 1),
    team_name: t.team_name || '',
    country_or_area: t.country_or_area || '',
    head_pic: Number(t.head_pic || 0),
    banner_id: Number(t.banner_id || 0),
    records: Array.isArray(t.records) ? t.records : [],
    is_locked: Boolean(t.is_locked),
    captain_id: Number(t.captain_id || 0),
    member_num: Array.isArray(t.member_ids) ? t.member_ids.length : 0,
    win_count: Number(t.win_count || 0),
    battle_record: Array.isArray(t.battle_record) ? t.battle_record : []
  };
}

async function createTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { team_id: 0 };
  const teamId = ++teamSeq;
  const team = {
    team_id: teamId,
    team_name: String((reqObj && reqObj.team_name) || `${account.nickname || 'Team'}'s Team`).slice(0, 24),
    contact_info: String((reqObj && reqObj.contact_info) || '').slice(0, 64),
    country_or_area: String((reqObj && reqObj.country_or_area) || '').slice(0, 16),
    head_pic: Number((reqObj && reqObj.head_pic) || 0),
    banner_id: Number((reqObj && reqObj.banner_id) || 0),
    region: account.region || DEFAULT_REGION,
    captain_id: Number(account.uid),
    member_ids: [Number(account.uid)],
    applicants: [],
    invitations: [],
    create_at: nowSecs(),
    is_qualified: true
  };
  await writeObj(TEAM_HASH, memTeams, teamId, team);
  account.team_id = teamId;
  ctx.savePlayer();
  ctx.logger.info(`[team] CreateTeam uid=${account.uid} team_id=${teamId}`);
  return { team_id: teamId };
}

async function requestJoinTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team) return {};
  const uid = Number(account.uid);
  if (!team.applicants.includes(uid) && !team.member_ids.includes(uid)) {
    team.applicants.push(uid);
    await writeObj(TEAM_HASH, memTeams, teamId, team);
  }
  return {};
}

async function modifyTeamInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.team_id || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team || Number(team.captain_id) !== Number(account.uid)) return {};
  if (reqObj.team_name) team.team_name = String(reqObj.team_name).slice(0, 24);
  if (reqObj.contact_info != null) team.contact_info = String(reqObj.contact_info).slice(0, 64);
  if (reqObj.country_or_area != null) team.country_or_area = String(reqObj.country_or_area).slice(0, 16);
  if (reqObj.head_pic != null) team.head_pic = Number(reqObj.head_pic) || 0;
  if (reqObj.banner_id != null) team.banner_id = Number(reqObj.banner_id) || 0;
  await writeObj(TEAM_HASH, memTeams, teamId, team);
  return {};
}

async function addTeamContactInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.team_id || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team || Number(team.captain_id) !== Number(account.uid)) return {};
  team.contact_info = String((reqObj && reqObj.contact_info) || '').slice(0, 64);
  await writeObj(TEAM_HASH, memTeams, teamId, team);
  return {};
}

async function getTeamInfoByTeamID(reqObj, ctx) {
  requireAccount(ctx);
  const teamId = Number((reqObj && reqObj.team_id) || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  return team ? teamToProto(team) : {};
}

async function getTeamMembers(reqObj, ctx) {
  requireAccount(ctx);
  const teamId = Number((reqObj && reqObj.team_id) || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team) return { member_list: [] };
  const accts = await getRepo().getByIds(team.member_ids);
  const member_list = accts.map((acc) => ({
    basic_info: buildAccountInfoBasic(acc),
    team_id: teamId,
    member_type: Number(acc.uid) === Number(team.captain_id) ? 2 : 1,
    join_at: Number(team.create_at || 0),
    region: acc.region || team.region || DEFAULT_REGION
  }));
  return { member_list };
}

async function quitTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.team_id || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team) return {};
  const uid = Number(account.uid);
  team.member_ids = team.member_ids.filter((id) => Number(id) !== uid);
  if (team.member_ids.length === 0) {
    await deleteObj(TEAM_HASH, memTeams, teamId);
  } else {
    if (Number(team.captain_id) === uid) team.captain_id = team.member_ids[0];
    await writeObj(TEAM_HASH, memTeams, teamId, team);
  }
  if (Number(account.team_id) === teamId) {
    account.team_id = 0;
    ctx.savePlayer();
  }
  return {};
}

async function dismissTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.team_id || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team || Number(team.captain_id) !== Number(account.uid)) return {};
  await deleteObj(TEAM_HASH, memTeams, teamId);
  account.team_id = 0;
  ctx.savePlayer();
  return {};
}

async function getTeamApplicantListByTeamID(reqObj, ctx) {
  requireAccount(ctx);
  const teamId = Number((reqObj && reqObj.team_id) || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team || !team.applicants.length) return { infos: [] };
  const accts = await getRepo().getByIds(team.applicants);
  return { infos: accts.map((a) => buildAccountInfoBasic(a)) };
}

async function approveJoinTeamApplication(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.team_id || 0);
  const applicantId = Number((reqObj && reqObj.applicant_id) || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team || !applicantId || Number(team.captain_id) !== Number(account.uid)) return {};
  if (!team.applicants.map(Number).includes(applicantId)) return {};
  team.applicants = team.applicants.filter((id) => Number(id) !== applicantId);
  if (!team.member_ids.map(Number).includes(applicantId) && team.member_ids.length < 6) {
    team.member_ids.push(applicantId);
    const applicant = await getRepo().getById(applicantId);
    if (applicant) {
      applicant.team_id = teamId;
      await getRepo().save(applicant);
    }
  }
  await writeObj(TEAM_HASH, memTeams, teamId, team);
  return {};
}

async function removeTeamMember(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.team_id || 0);
  const removeeId = Number((reqObj && reqObj.removee_id) || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team || !removeeId || removeeId === Number(account.uid) || Number(team.captain_id) !== Number(account.uid)) return {};
  team.member_ids = team.member_ids.filter((id) => Number(id) !== removeeId);
  await writeObj(TEAM_HASH, memTeams, teamId, team);
  const target = await getRepo().getById(removeeId);
  if (target && Number(target.team_id) === teamId) {
    target.team_id = 0;
    await getRepo().save(target);
  }
  return {};
}

async function declineJoinTeamApplication(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.team_id || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team || Number(team.captain_id) !== Number(account.uid)) return {};
  const appIds = new Set(
    Array.isArray(reqObj && reqObj.applicant_ids) ? reqObj.applicant_ids.map(Number) : []
  );
  if (appIds.size > 0) {
    team.applicants = team.applicants.filter((id) => !appIds.has(Number(id)));
    await writeObj(TEAM_HASH, memTeams, teamId, team);
  }
  return {};
}

async function inviteToTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.team_id || 0);
  const inviteeId = Number((reqObj && reqObj.invitee_id) || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team || !inviteeId) return {};
  if (!team.invitations.includes(inviteeId)) {
    team.invitations.push(inviteeId);
    await writeObj(TEAM_HASH, memTeams, teamId, team);
  }
  return {};
}

async function approveJoinTeamInvitation(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || 0);
  const team = await readObj(TEAM_HASH, memTeams, teamId);
  if (!team) return {};
  const uid = Number(account.uid);
  if (!team.invitations.includes(uid)) return {};
  team.invitations = team.invitations.filter((id) => Number(id) !== uid);
  if (!team.member_ids.includes(uid) && team.member_ids.length < 6) {
    team.member_ids.push(uid);
    account.team_id = teamId;
    ctx.savePlayer();
  }
  await writeObj(TEAM_HASH, memTeams, teamId, team);
  return {};
}

async function declineJoinTeamInvitation(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const uid = Number(account.uid);
  const inviterIds = Array.isArray(reqObj && reqObj.inviter_ids) ? reqObj.inviter_ids.map(Number) : [];
  for (const inviterId of inviterIds) {
    const inviter = await getRepo().getById(inviterId);
    if (!inviter || !inviter.team_id) continue;
    const team = await readObj(TEAM_HASH, memTeams, Number(inviter.team_id));
    if (team && team.invitations.includes(uid)) {
      team.invitations = team.invitations.filter((id) => Number(id) !== uid);
      await writeObj(TEAM_HASH, memTeams, Number(team.team_id), team);
    }
  }
  return {};
}

async function getTeamInvitationList(reqObj, ctx) {
  requireAccount(ctx);
  return { infos: [] };
}

async function getTeamInvitationListByTeamID(reqObj, ctx) {
  requireAccount(ctx);
  return { team_invitation_list: [] };
}

// --- Championship ---
async function initTeamChampionshipInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const teamId = Number((reqObj && reqObj.team_id) || (account && account.team_id) || 0);
  return { team_id: teamId, championship_infos: [] };
}

async function getTeamChampionshipInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  const teamId = Number((reqObj && reqObj.team_id) || (account && account.team_id) || 0);
  return { team_id: teamId, championship_infos: [] };
}

function getChampionshipConfig(reqObj, ctx) {
  requireAccount(ctx);
  return { reward_infos: [] };
}

function getTeamChampionshipSeasonStats(reqObj, ctx) {
  const account = requireAccount(ctx);
  const teamId = Number((reqObj && reqObj.team_id) || (account && account.team_id) || 0);
  return {
    team_id: teamId,
    championship_type: Number((reqObj && reqObj.championship_type) || 0),
    championship_id: Number((reqObj && reqObj.championship_id) || 0),
    members: []
  };
}

function getTeamMatchStatsHistory(reqObj, ctx) {
  requireAccount(ctx);
  return { match_stats: [] };
}

// --- Cup Teams ---
async function createCupTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { team_id: 0 };
  const teamId = ++cupSeq;
  const team = {
    team_id: teamId,
    cup_type: Number((reqObj && reqObj.cup_type) || 0),
    cup_id: Number((reqObj && reqObj.cup_id) || 0),
    tier: 1,
    team_name: String((reqObj && reqObj.team_name) || `${account.nickname || 'Cup'}'s Squad`).slice(0, 24),
    country_or_area: String((reqObj && reqObj.country_or_area) || '').slice(0, 16),
    head_pic: Number((reqObj && reqObj.head_pic) || 0),
    banner_id: Number((reqObj && reqObj.banner_id) || 0),
    captain_id: Number(account.uid),
    member_ids: [Number(account.uid)],
    is_locked: false,
    records: [],
    win_count: 0,
    battle_record: [],
    create_at: nowSecs()
  };
  await writeObj(CUP_TEAM_HASH, memCupTeams, teamId, team);
  account.cup_team_id = teamId;
  ctx.savePlayer();
  return { team_id: teamId };
}

async function requestJoinCupTeam(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

async function modifyCupTeamInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.cup_team_id || 0);
  const team = await readObj(CUP_TEAM_HASH, memCupTeams, teamId);
  if (!team || Number(team.captain_id) !== Number(account.uid)) return {};
  if (reqObj.team_name) team.team_name = String(reqObj.team_name).slice(0, 24);
  if (reqObj.country_or_area != null) team.country_or_area = String(reqObj.country_or_area).slice(0, 16);
  if (reqObj.head_pic != null) team.head_pic = Number(reqObj.head_pic) || 0;
  if (reqObj.banner_id != null) team.banner_id = Number(reqObj.banner_id) || 0;
  await writeObj(CUP_TEAM_HASH, memCupTeams, teamId, team);
  return {};
}

async function getCupTeamInfoByTeamID(reqObj, ctx) {
  requireAccount(ctx);
  const teamId = Number((reqObj && reqObj.team_id) || 0);
  const team = await readObj(CUP_TEAM_HASH, memCupTeams, teamId);
  return team ? cupTeamToProto(team) : {};
}

async function getCupTeamMemberByMemberID(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const memberId = Number(account.uid);
  const teamId = Number(account.cup_team_id || 0);
  const team = teamId ? await readObj(CUP_TEAM_HASH, memCupTeams, teamId) : null;
  return {
    account_id: memberId,
    cup_type: Number((reqObj && reqObj.cup_type) || (team ? team.cup_type : 0)),
    cup_id: Number((reqObj && reqObj.cup_id) || (team ? team.cup_id : 0)),
    tier: team ? team.tier : 1,
    team_info: team ? cupTeamToProto(team) : undefined,
    team_id: teamId,
    award_claimed: false,
    use_ticket: false,
    member_type: team && Number(team.captain_id) === memberId ? 2 : 1,
    join_at: team ? team.create_at : 0
  };
}

async function getCupTeamMembers(reqObj, ctx) {
  requireAccount(ctx);
  return { member_list: [] };
}

async function quitCupTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.cup_team_id || 0);
  const team = await readObj(CUP_TEAM_HASH, memCupTeams, teamId);
  if (!team || team.is_locked) return {};
  const uid = Number(account.uid);
  team.member_ids = team.member_ids.filter((id) => Number(id) !== uid);
  if (!team.member_ids.length) {
    await deleteObj(CUP_TEAM_HASH, memCupTeams, teamId);
  } else {
    if (Number(team.captain_id) === uid) team.captain_id = team.member_ids[0];
    await writeObj(CUP_TEAM_HASH, memCupTeams, teamId, team);
  }
  if (Number(account.cup_team_id) === teamId) {
    account.cup_team_id = 0;
    ctx.savePlayer();
  }
  return {};
}

async function dismissCupTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.cup_team_id || 0);
  const team = await readObj(CUP_TEAM_HASH, memCupTeams, teamId);
  if (!team || Number(team.captain_id) !== Number(account.uid)) return {};
  await deleteObj(CUP_TEAM_HASH, memCupTeams, teamId);
  account.cup_team_id = 0;
  ctx.savePlayer();
  return {};
}

async function verifyAndLockCupTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number(account.cup_team_id || 0);
  const team = await readObj(CUP_TEAM_HASH, memCupTeams, teamId);
  if (!team || Number(team.captain_id) !== Number(account.uid)) return {};
  team.is_locked = true;
  await writeObj(CUP_TEAM_HASH, memCupTeams, teamId, team);
  return {};
}

async function initAccountCupInfo(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

async function getAccountCupInfo(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number(account.cup_team_id || 0);
  const team = teamId ? await readObj(CUP_TEAM_HASH, memCupTeams, teamId) : null;
  return {
    account_id: Number(account.uid),
    cup_type: Number((reqObj && reqObj.cup_type) || (team ? team.cup_type : 0)),
    cup_id: Number((reqObj && reqObj.cup_id) || (team ? team.cup_id : 0)),
    tier: team ? team.tier : 1,
    team_info: team ? cupTeamToProto(team) : undefined,
    team_id: teamId,
    award_claimed: false,
    use_ticket: false,
    member_type: team && Number(team.captain_id) === Number(account.uid) ? 2 : 1,
    join_at: team ? team.create_at : 0
  };
}

async function getAccountCupInfoBundleByAccountIDsOrderly(reqObj, ctx) {
  requireAccount(ctx);
  return { account_infos: [] };
}

module.exports = {
  endpoints: [
    { endpoint: 'CreateTeam', reqType: 'CSCreateTeamReq', resType: 'CSTeamIDRes', handler: createTeam },
    { endpoint: 'RequestJoinTeam', reqType: 'CSJoinTeamReq', resType: 'Empty', handler: requestJoinTeam },
    { endpoint: 'ModifyTeamInfo', reqType: 'CSModifyTeamInfoReq', resType: 'Empty', handler: modifyTeamInfo },
    { endpoint: 'AddTeamContactInfo', reqType: 'CSAddTeamContactInfoReq', resType: 'Empty', handler: addTeamContactInfo },
    { endpoint: 'GetTeamInfoByTeamID', reqType: 'TeamIDReq', resType: 'TeamInfo', handler: getTeamInfoByTeamID },
    { endpoint: 'GetTeamMembers', reqType: 'TeamIDReq', resType: 'TeamMemberListWithAccountInfo', handler: getTeamMembers },
    { endpoint: 'QuitTeam', reqType: 'CSQuitTeamReq', resType: 'Empty', handler: quitTeam },
    { endpoint: 'DismissTeam', reqType: 'CSDismissTeamReq', resType: 'Empty', handler: dismissTeam },
    { endpoint: 'GetTeamApplicantListByTeamID', reqType: 'TeamIDReq', resType: 'AccountInfoBasicBundleRes', handler: getTeamApplicantListByTeamID },
    { endpoint: 'ApproveJoinTeamApplication', reqType: 'CSApproveJoinApplicationReq', resType: 'Empty', handler: approveJoinTeamApplication },
    { endpoint: 'RemoveTeamMember', reqType: 'CSRemoveTeamMemberReq', resType: 'Empty', handler: removeTeamMember },
    { endpoint: 'DeclineJoinTeamApplication', reqType: 'CSDeclineJoinApplicationReq', resType: 'Empty', handler: declineJoinTeamApplication },
    { endpoint: 'InviteToTeam', reqType: 'CSInviteToTeamReq', resType: 'Empty', handler: inviteToTeam },
    { endpoint: 'ApproveJoinTeamInvitation', reqType: 'CSApproveInviteToTeamReq', resType: 'Empty', handler: approveJoinTeamInvitation },
    { endpoint: 'DeclineJoinTeamInvitation', reqType: 'CSDeclineInviteToTeamReq', resType: 'Empty', handler: declineJoinTeamInvitation },
    { endpoint: 'GetTeamInvitationList', reqType: null, resType: 'AccountInfoBasicBundleRes', handler: getTeamInvitationList },
    { endpoint: 'GetTeamInvitationListByTeamID', reqType: 'CSTeamIDReq', resType: 'CSTeamInvitationList', handler: getTeamInvitationListByTeamID },
    { endpoint: 'InitTeamChampionshipInfo', reqType: 'CSInitTeamChampionshipInfoReq', resType: 'CSTeamChampionshipInfoRes', handler: initTeamChampionshipInfo },
    { endpoint: 'GetTeamChampionshipInfo', reqType: 'CSGetTeamChampionshipInfoReq', resType: 'CSTeamChampionshipInfoRes', handler: getTeamChampionshipInfo },
    { endpoint: 'GetChampionshipConfig', reqType: 'CSGetChampionshipConfigReq', resType: 'CSGetChampionshipConfigRes', handler: getChampionshipConfig },
    { endpoint: 'GetTeamChampionshipSeasonStats', reqType: 'CSTeamChampionshipSeasonStatsReq', resType: 'CSTeamChampionshipSeasonStatsRes', handler: getTeamChampionshipSeasonStats },
    { endpoint: 'GetTeamMatchStatsHistory', reqType: 'CSTeamMatchStatsHistoryReq', resType: 'CSTeamMatchStatsHistoryRes', handler: getTeamMatchStatsHistory },
    { endpoint: 'CreateCupTeam', reqType: 'CSCreateCupTeamReq', resType: 'CSCreateCupTeamRes', handler: createCupTeam },
    { endpoint: 'RequestJoinCupTeam', reqType: 'CSJoinCupTeamReq', resType: 'Empty', handler: requestJoinCupTeam },
    { endpoint: 'ModifyCupTeamInfo', reqType: 'CSModifyCupTeamInfoReq', resType: 'Empty', handler: modifyCupTeamInfo },
    { endpoint: 'GetCupTeamInfoByTeamID', reqType: 'CSGetCupTeamInfoByTeamIDReq', resType: 'CupTeamInfo', handler: getCupTeamInfoByTeamID },
    { endpoint: 'GetCupTeamMemberByMemberID', reqType: 'CSGetCupTeamMemberByMemberIDReq', resType: 'CSAccountCupInfoRes', handler: getCupTeamMemberByMemberID },
    { endpoint: 'GetCupTeamMembers', reqType: 'CSCupTeamIDReq', resType: 'CSCupTeamMemberListWithAccountInfo', handler: getCupTeamMembers },
    { endpoint: 'QuitCupTeam', reqType: 'CSQuitCupTeamReq', resType: 'Empty', handler: quitCupTeam },
    { endpoint: 'DismissCupTeam', reqType: 'CSDismissCupTeamReq', resType: 'Empty', handler: dismissCupTeam },
    { endpoint: 'VerifyAndLockCupTeam', reqType: 'CSVerifyAndLockCupTeamReq', resType: 'Empty', handler: verifyAndLockCupTeam },
    { endpoint: 'InitAccountCupInfo', reqType: null, resType: null, handler: initAccountCupInfo },
    { endpoint: 'GetAccountCupInfo', reqType: 'CSGetAccountCupInfoReq', resType: 'CSAccountCupInfoRes', handler: getAccountCupInfo },
    { endpoint: 'GetAccountCupInfoBundleByAccountIDsOrderly', reqType: 'CSGetAccountCupInfoBundleByAccountIDsOrderlyReq', resType: 'CSAccountCupInfoBundleRes', handler: getAccountCupInfoBundleByAccountIDsOrderly }
  ]
};
