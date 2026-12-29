'use strict';

/**
 * Special Relation & Chummy (Mentor/Student & Multi-Relation) HTTP endpoints
 * (dump.cs ServiceMessageTypeHTTP 391, 393-395, 402-403, 405-416).
 * Schemas verified against protocol/protos/proto.proto.
 */

const { requireAccount, nowSecs } = require('./_shared');

function ensureChummy(account) {
  if (!account.chummy || typeof account.chummy !== 'object') {
    account.chummy = { relations: [], requests: [], claimed_awards: [] };
  }
  if (!Array.isArray(account.chummy.relations)) account.chummy.relations = [];
  if (!Array.isArray(account.chummy.requests)) account.chummy.requests = [];
  if (!Array.isArray(account.chummy.claimed_awards)) account.chummy.claimed_awards = [];
  return account.chummy;
}

function createOrDismissSpecialRelation(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const friendId = Number((reqObj && reqObj.friend_id) || 0);
  const relType = Number((reqObj && reqObj.relation_type) || 0);
  const isCreate = Boolean(reqObj && reqObj.is_create);
  if (friendId > 0) {
    if (!Array.isArray(account.special_friend_requests)) account.special_friend_requests = [];
    account.special_friend_requests = account.special_friend_requests.filter(
      (r) => !(Number(r.friend_id || 0) === friendId && Number(r.relation_type || 0) === relType)
    );
    account.special_friend_requests.push({
      friend_id: friendId,
      relation_type: relType,
      is_create: isCreate,
      created_at: nowSecs()
    });
    ctx.savePlayer();
  }
  return {};
}

function confirmSpecialRelationRequest(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const friendId = Number((reqObj && reqObj.friend_id) || 0);
  const relType = Number((reqObj && reqObj.relation_type) || 0);
  const isCreate = Boolean(reqObj && reqObj.is_create);
  if (friendId > 0) {
    if (!Array.isArray(account.special_friends)) account.special_friends = [];
    if (!Array.isArray(account.special_friend_requests)) account.special_friend_requests = [];
    account.special_friend_requests = account.special_friend_requests.filter(
      (r) => Number(r.friend_id || 0) !== friendId
    );
    if (isCreate) {
      if (!account.special_friends.some((s) => Number(s.friend_id || s.account_id || 0) === friendId)) {
        account.special_friends.push({ friend_id: friendId, relation_type: relType, intimacy: 0 });
      }
    } else {
      account.special_friends = account.special_friends.filter(
        (s) => Number(s.friend_id || s.account_id || 0) !== friendId
      );
    }
    ctx.savePlayer();
  }
  return {};
}

function getIntimacyRankAwardInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { award_info_lists: [], intimacy_awards: [] };
}

function claimIntimacyAward(reqObj, ctx) {
  requireAccount(ctx);
  return { exchange_awards: [] };
}

function getAllChummyDesc(reqObj, ctx) {
  requireAccount(ctx);
  return { multi_relation_type_info: [], multi_intimacy_rank_award: [] };
}

function getChummyState(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { chummy_state: [] };
  const c = ensureChummy(account);
  return { chummy_state: c.relations };
}

function getRecommendedMentorList(reqObj, ctx) {
  requireAccount(ctx);
  return { rand_mentor_list: { infos: [] } };
}

function getRecommendedStudentList(reqObj, ctx) {
  requireAccount(ctx);
  return { rand_student_list: { infos: [] } };
}

function requestAddingChummy(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const targetId = Number((reqObj && reqObj.target_id) || 0);
  if (targetId > 0) {
    const c = ensureChummy(account);
    c.requests.push({
      target_id: targetId,
      multi_relation_type: Number(reqObj.multi_relation_type || 0),
      request_type: Number(reqObj.request_type || 0),
      kind: 'add',
      created_at: nowSecs()
    });
    if (c.requests.length > 50) c.requests = c.requests.slice(-50);
    ctx.savePlayer();
  }
  return {};
}

function requestDismissChummy(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const targetId = Number((reqObj && reqObj.target_id) || 0);
  if (targetId > 0) {
    const c = ensureChummy(account);
    c.requests.push({
      target_id: targetId,
      multi_relation_type: Number(reqObj.multi_relation_type || 0),
      request_type: Number(reqObj.request_type || 0),
      kind: 'dismiss',
      created_at: nowSecs()
    });
    if (c.requests.length > 50) c.requests = c.requests.slice(-50);
    ctx.savePlayer();
  }
  return {};
}

function confirmAddingChummy(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const applicantId = Number((reqObj && reqObj.applicant_id) || 0);
  if (applicantId > 0) {
    const c = ensureChummy(account);
    c.requests = c.requests.filter((r) => Number(r.target_id || r.applicant_id || 0) !== applicantId);
    ctx.savePlayer();
  }
  return {};
}

function declineAddingChummy(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const applicantId = Number((reqObj && reqObj.applicant_id) || 0);
  if (applicantId > 0) {
    const c = ensureChummy(account);
    c.requests = c.requests.filter((r) => Number(r.target_id || r.applicant_id || 0) !== applicantId);
    ctx.savePlayer();
  }
  return {};
}

function confirmDismissChummy(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const applicantId = Number((reqObj && reqObj.applicant_id) || 0);
  if (applicantId > 0) {
    const c = ensureChummy(account);
    c.requests = c.requests.filter((r) => Number(r.target_id || r.applicant_id || 0) !== applicantId);
    c.relations = c.relations.filter((r) => Number(r.account_id || r.target_id || 0) !== applicantId);
    ctx.savePlayer();
  }
  return {};
}

function declineDismissChummy(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const applicantId = Number((reqObj && reqObj.applicant_id) || 0);
  if (applicantId > 0) {
    const c = ensureChummy(account);
    c.requests = c.requests.filter((r) => Number(r.target_id || r.applicant_id || 0) !== applicantId);
    ctx.savePlayer();
  }
  return {};
}

function revokeDismissChummyRequest(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return {};
  const targetId = Number((reqObj && reqObj.target_id) || 0);
  if (targetId > 0) {
    const c = ensureChummy(account);
    c.requests = c.requests.filter(
      (r) => !(Number(r.target_id || 0) === targetId && r.kind === 'dismiss')
    );
    ctx.savePlayer();
  }
  return {};
}

function getChummyRequests(reqObj, ctx) {
  const account = requireAccount(ctx);
  if (!account) return { chummy_requests: [] };
  ensureChummy(account);
  return { chummy_requests: [] };
}

function getChummyIntimacyAwardInfo(reqObj, ctx) {
  requireAccount(ctx);
  return { award_info: [] };
}

function claimChummyIntimacyAward(reqObj, ctx) {
  requireAccount(ctx);
  return {};
}

module.exports = {
  endpoints: [
    { endpoint: 'CreateOrDismissSpecialRelation', reqType: 'CSCreateOrDismissSpecialRelationReq', resType: 'Empty', handler: createOrDismissSpecialRelation },
    { endpoint: 'ConfirmSpecialRelationRequest', reqType: 'CSConfirmSpecialRelationReq', resType: 'Empty', handler: confirmSpecialRelationRequest },
    { endpoint: 'GetIntimacyRankAwardInfo', reqType: null, resType: 'CSGetIntimacyRankAwardInfoRes', handler: getIntimacyRankAwardInfo },
    { endpoint: 'ClaimIntimacyAward', reqType: 'CSClaimIntimacyAwardReq', resType: 'CSClaimIntimacyAwardRes', handler: claimIntimacyAward },
    { endpoint: 'GetAllChummyDesc', reqType: null, resType: 'CSGetAllChummyDescRes', handler: getAllChummyDesc },
    { endpoint: 'GetChummyState', reqType: null, resType: 'CSGetChummyStateRes', handler: getChummyState },
    { endpoint: 'GetRecommendedMentorList', reqType: null, resType: 'CSGetRecommendedMentorListRes', handler: getRecommendedMentorList },
    { endpoint: 'GetRecommendedStudentList', reqType: null, resType: 'CSGetRecommendedStudentListRes', handler: getRecommendedStudentList },
    { endpoint: 'RequestAddingChummy', reqType: 'CSRequestAddingChummyReq', resType: 'Empty', handler: requestAddingChummy },
    { endpoint: 'RequestDismissChummy', reqType: 'CSRequestDismissChummyReq', resType: 'Empty', handler: requestDismissChummy },
    { endpoint: 'ConfirmAddingChummy', reqType: 'CSConfirmAddingChummyReq', resType: 'Empty', handler: confirmAddingChummy },
    { endpoint: 'DeclineAddingChummy', reqType: 'CSDeclineAddingChummyReq', resType: 'Empty', handler: declineAddingChummy },
    { endpoint: 'ConfirmDismissChummy', reqType: 'CSConfirmDismissChummyReq', resType: 'Empty', handler: confirmDismissChummy },
    { endpoint: 'DeclineDismissChummy', reqType: 'CSDeclineDismissChummyReq', resType: 'Empty', handler: declineDismissChummy },
    { endpoint: 'RevokeDismissChummyRequest', reqType: 'CSRevokeDismissChummyRequestReq', resType: 'Empty', handler: revokeDismissChummyRequest },
    { endpoint: 'GetChummyRequests', reqType: null, resType: 'CSGetChummyRequestsRes', handler: getChummyRequests },
    { endpoint: 'GetChummyIntimacyAwardInfo', reqType: null, resType: 'CSGetChummyIntimacyAwardInfoRes', handler: getChummyIntimacyAwardInfo },
    { endpoint: 'ClaimChummyIntimacyAward', reqType: 'CSClaimChummyIntimacyAwardReq', resType: 'Empty', handler: claimChummyIntimacyAward }
  ]
};
