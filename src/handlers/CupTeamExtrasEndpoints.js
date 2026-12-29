'use strict';

/**
 * Cup Team applicant, invitation, roster management & ticket HTTP endpoints
 * (dump.cs ServiceMessageTypeHTTP 473-481, 485-486).
 * Completes the Cup Team lifecycle started in TeamCupEndpoints.js.
 * Schemas verified against protocol/protos/proto.proto.
 */

const { getRepo } = require('../db/repo');
const { getBus } = require('../bus/instance');
const { requireAccount, buildAccountInfoBasic } = require('./_shared');

const CUP_TEAM_HASH = 'ff:cup_teams';
const memCupTeams = new Map();

async function readCupTeam(id) {
  const key = String(id);
  try {
    const bus = getBus();
    if (bus && bus.hget) {
      const raw = await bus.hget(CUP_TEAM_HASH, key);
      if (raw) return JSON.parse(raw);
    }
  } catch (_) {}
  return memCupTeams.get(key) || null;
}

async function writeCupTeam(id, obj) {
  const key = String(id);
  memCupTeams.set(key, obj);
  try {
    const bus = getBus();
    if (bus && bus.hset) {
      await bus.hset(CUP_TEAM_HASH, key, JSON.stringify(obj));
    }
  } catch (_) {}
}

async function getCupTeamApplicantList(reqObj, ctx) {
  requireAccount(ctx);
  const teamId = Number((reqObj && reqObj.team_id) || 0);
  const team = teamId ? await readCupTeam(teamId) : null;
  const applicants = team && Array.isArray(team.applicants) ? team.applicants : [];
  if (!applicants.length) {
    return { members_info: { infos: [] }, members_cup_info: {} };
  }
  const accts = await getRepo().getByIds(applicants);
  return {
    members_info: { infos: accts.map((a) => buildAccountInfoBasic(a)) },
    members_cup_info: {}
  };
}

function getCupTeamInvitationList(reqObj, ctx) {
  requireAccount(ctx);
  return {
    members_info: { infos: [] },
    members_cup_info: { cup_team_invitation_list: [] }
  };
}

function getSentCupTeamInvitationList(reqObj, ctx) {
  requireAccount(ctx);
  return { cup_team_invitation_list: [] };
}

async function approveJoinCupTeamApplication(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.cup_team_id || 0);
  const applicantId = Number((reqObj && reqObj.applicant_id) || 0);
  if (!teamId || !applicantId) return {};
  const team = await readCupTeam(teamId);
  if (!team || team.is_locked || Number(team.captain_id) !== Number(account.uid)) return {};
  if (!Array.isArray(team.applicants)) team.applicants = [];
  if (!Array.isArray(team.member_ids)) team.member_ids = [];
  if (!team.applicants.map(Number).includes(applicantId)) return {};
  team.applicants = team.applicants.filter((id) => Number(id) !== applicantId);
  if (!team.member_ids.map(Number).includes(applicantId) && team.member_ids.length < 6) {
    team.member_ids.push(applicantId);
    const applicant = await getRepo().getById(applicantId);
    if (applicant) {
      applicant.cup_team_id = teamId;
      await getRepo().save(applicant);
    }
  }
  await writeCupTeam(teamId, team);
  return {};
}

async function declineJoinCupTeamApplication(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.cup_team_id || 0);
  const team = teamId ? await readCupTeam(teamId) : null;
  if (!team || Number(team.captain_id) !== Number(account.uid)) return {};
  const appIds = new Set(Array.isArray(reqObj && reqObj.applicant_ids) ? reqObj.applicant_ids.map(Number) : []);
  if (appIds.size && Array.isArray(team.applicants)) {
    team.applicants = team.applicants.filter((id) => !appIds.has(Number(id)));
    await writeCupTeam(teamId, team);
  }
  return {};
}

async function inviteToCupTeam(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.cup_team_id || 0);
  const inviteeId = Number((reqObj && reqObj.invitee_id) || 0);
  const team = teamId ? await readCupTeam(teamId) : null;
  if (!team || team.is_locked || !inviteeId) return {};
  if (Number(team.captain_id) !== Number(account.uid)) return {};
  if (!Array.isArray(team.invitations)) team.invitations = [];
  if (!team.invitations.map(Number).includes(inviteeId)) {
    team.invitations.push(inviteeId);
    await writeCupTeam(teamId, team);
  }
  return {};
}

async function approveJoinCupTeamInvitation(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || 0);
  const team = teamId ? await readCupTeam(teamId) : null;
  if (!team || team.is_locked) return {};
  const uid = Number(account.uid);
  if (!Array.isArray(team.invitations) || !team.invitations.map(Number).includes(uid)) return {};
  team.invitations = team.invitations.filter((id) => Number(id) !== uid);
  if (!Array.isArray(team.member_ids)) team.member_ids = [];
  if (!team.member_ids.map(Number).includes(uid) && team.member_ids.length < 6) {
    team.member_ids.push(uid);
    account.cup_team_id = teamId;
    ctx.savePlayer();
  }
  await writeCupTeam(teamId, team);
  return {};
}

async function declineJoinCupTeamInvitation(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const uid = Number(account.uid);
  const inviterIds = Array.isArray(reqObj && reqObj.inviter_ids) ? reqObj.inviter_ids.map(Number) : [];
  for (const inviterId of inviterIds) {
    const inviter = await getRepo().getById(inviterId);
    if (!inviter || !inviter.cup_team_id) continue;
    const team = await readCupTeam(Number(inviter.cup_team_id));
    if (team && Array.isArray(team.invitations) && team.invitations.map(Number).includes(uid)) {
      team.invitations = team.invitations.filter((id) => Number(id) !== uid);
      await writeCupTeam(Number(team.team_id), team);
    }
  }
  return {};
}

async function removeCupTeamMember(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const teamId = Number((reqObj && reqObj.team_id) || account.cup_team_id || 0);
  const removeeId = Number((reqObj && reqObj.removee_id) || 0);
  const team = teamId ? await readCupTeam(teamId) : null;
  if (!team || team.is_locked || Number(team.captain_id) !== Number(account.uid)) return {};
  if (!removeeId || removeeId === Number(account.uid)) return {};
  team.member_ids = (team.member_ids || []).filter((id) => Number(id) !== removeeId);
  await writeCupTeam(teamId, team);
  const target = await getRepo().getById(removeeId);
  if (target && Number(target.cup_team_id) === teamId) {
    target.cup_team_id = 0;
    await getRepo().save(target);
  }
  return {};
}

function toggleCupTicket(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  account.cup_use_ticket = !Boolean(account.cup_use_ticket);
  ctx.savePlayer();
  return {};
}

function claimCupReward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

module.exports = {
  endpoints: [
    { endpoint: 'GetCupTeamApplicantList', reqType: 'CSCupTeamIDReq', resType: 'CSGetCupTeamApplicantListRes', handler: getCupTeamApplicantList },
    { endpoint: 'GetCupTeamInvitationList', reqType: 'CSGetCupTeamInvitationListReq', resType: 'CSGetCupTeamInvitationListRes', handler: getCupTeamInvitationList },
    { endpoint: 'GetSentCupTeamInvitationList', reqType: 'CSCupTeamIDReq', resType: 'CSCupTeamInvitationList', handler: getSentCupTeamInvitationList },
    { endpoint: 'ApproveJoinCupTeamApplication', reqType: 'CSApproveJoinCupTeamApplicationReq', resType: 'Empty', handler: approveJoinCupTeamApplication },
    { endpoint: 'DeclineJoinCupTeamApplication', reqType: 'CSDeclineJoinCupTeamApplicationReq', resType: 'Empty', handler: declineJoinCupTeamApplication },
    { endpoint: 'InviteToCupTeam', reqType: 'CSInviteToCupTeamReq', resType: 'Empty', handler: inviteToCupTeam },
    { endpoint: 'ApproveJoinCupTeamInvitation', reqType: 'CSApproveInviteToCupTeamReq', resType: 'Empty', handler: approveJoinCupTeamInvitation },
    { endpoint: 'DeclineJoinCupTeamInvitation', reqType: 'CSDeclineInviteToCupTeamReq', resType: 'Empty', handler: declineJoinCupTeamInvitation },
    { endpoint: 'RemoveCupTeamMember', reqType: 'CSRemoveCupTeamMemberReq', resType: 'Empty', handler: removeCupTeamMember },
    { endpoint: 'ToggleCupTicket', reqType: 'CSToggleCupTicketReq', resType: 'Empty', handler: toggleCupTicket },
    { endpoint: 'ClaimCupReward', reqType: 'CSClaimCupRewardReq', resType: 'CSClaimCupRewardRes', handler: claimCupReward }
  ]
};
