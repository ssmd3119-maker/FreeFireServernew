/**
 * GetActivityDesc (CSGetActivityDescReq -> CSGetActivityDescRes)
 *
 * Static lobby/event configuration. This endpoint is intentionally not gated
 * by requireAccount(): the client can request the activity catalogue during
 * the lobby/bootstrap sequence, and none of the data below is account-specific.
 */
'use strict';

const events = require('../events');

function handleGetActivityDesc(reqObj, ctx) {
  const response = {
    activity_descs: events.activityDescs(),

    activity_festivals: [
      {
        event_id: 21,
        table_type: 3,
        table_sprite: 'UIHoodedkillerBLobbyEntrance',
        language: 'default',
        event_title: "Assassin's Creed",
        event_lobby_icon: 'UIHoodedkillerBLobbyEntrance',
        start_time: '2026-10-07 00:00:00',
        end_time: '2027-12-09 03:59:59'
      }
    ],

    entrance_list: [],
    bingo_info: [],
    bingo_rewards_info: [],
    event_integret_pages: [],

    lobby_game_enter_styles: [
      {
        event_id: 21,
        start_time: '2026-10-07 00:00:00',
        end_time: '2027-12-09 03:59:59',
        lobby_start_icon: 'UIHoodedkillerBLobbyEntrance',
        lobby_start_vfx: ''
      }
    ]
  };

  if (ctx && ctx.logger) {
    const uid = ctx.account && ctx.account.uid ? ctx.account.uid : 'guest';
    ctx.logger.info(
      `[activity] GetActivityDesc uid=${uid} HoodedkillerB event_id=21 icon=UIHoodedkillerBLobbyEntrance`
    );
  }

  return response;
}

module.exports = {
  endpoint: 'GetActivityDesc',
  reqType: 'CSGetActivityDescReq',
  resType: 'CSGetActivityDescRes',
  handler: handleGetActivityDesc
};
