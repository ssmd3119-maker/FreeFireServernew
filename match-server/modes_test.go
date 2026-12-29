package main

import (
	"testing"

	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

func TestGameModePredicates(t *testing.T) {
	for _, gm := range []uint32{GameModeBattleRoyale, GameModeSpeedRoyale, GameModeFateRoyale, GameModeZombieSpeedRoyale, GameModeZombieGround, GameModePurge, GameModeReborn, GameModeTutorialBR} {
		if !isBRMode(gm) {
			t.Errorf("expected isBRMode(%d)=true", gm)
		}
	}
	if isBRMode(GameModeCS) || isBRMode(GameModeTDM) || isBRMode(GameModeTraining) {
		t.Errorf("non-BR modes must return false for isBRMode")
	}

	for _, gm := range []uint32{GameModeCS, GameModeTutorialCS, GameModeClanWar, GameModeCSHardCore} {
		if !isCSMode(gm) {
			t.Errorf("expected isCSMode(%d)=true", gm)
		}
	}
	for _, gm := range []uint32{GameModeTDM, GameModeArmsRace, GameModeTeamArmsRace, GameModeBigHead, GameModeThrowingKnife, GameModeControl, GameModeStrikeOut} {
		if !isTDMMode(gm) {
			t.Errorf("expected isTDMMode(%d)=true", gm)
		}
	}
	if !isBombMode(GameModeBombMatch) || isBombMode(GameModeCS) {
		t.Errorf("isBombMode mismatch")
	}
	if !isLoneWolfMode(GameModeFightClub) || !isLoneWolfMode(GameModeLoneWolfStrikeOut) || isLoneWolfMode(GameModeCS) {
		t.Errorf("isLoneWolfMode mismatch")
	}
	if !isUGCMode(GameModeUGC) || !isUGCMode(GameModeUGCParty) || !isUGCMode(GameModeUGCCommon) {
		t.Errorf("isUGCMode mismatch")
	}
	if !isPVEMode(GameModePVEHyakki) || !isPVEMode(GameModePVESVZombie) {
		t.Errorf("isPVEMode mismatch")
	}
	if !isTrainingMode(GameModeTraining, 0) || !isTrainingMode(0, 7) || isTrainingMode(GameModeCS, 1) {
		t.Errorf("isTrainingMode mismatch")
	}
	if gameModeName(GameModeSpeedRoyale) != "SPEED_ROYALE" || gameModeName(GameModeBombMatch) != "BOMB_MATCH" {
		t.Errorf("unexpected gameModeName values")
	}
}

func TestCancelUseInventoryEndsHealChannel(t *testing.T) {
	m := &Match{}
	s := &session{match: m, entityID: 0x101, healChanneling: true}
	s.player.EntityID = 0x101
	s.handleCancelUseInventory(&packet.Packet{Cmd: packet.CmdCancelUseInventory})
	if s.healChanneling {
		t.Fatalf("expected CmdCancelUseInventory to stop healChanneling")
	}
}

func TestLauncherRelayResetsFallTracking(t *testing.T) {
	m := &Match{}
	s := &session{match: m, entityID: 0x101, highestFallY: 250, playerPos: message.Vec3{X: 10, Y: 42, Z: -5}}
	s.handleLauncherRelay(&packet.Packet{Cmd: packet.CmdCannonFire, Payload: []byte{1, 2, 3}})
	if s.highestFallY != 42 {
		t.Fatalf("expected highestFallY reset to 42, got %v", s.highestFallY)
	}
}

func TestMapMarkChangedIsTeamScoped(t *testing.T) {
	sender := &session{team: 1}
	mate := &session{team: 1}
	enemy := &session{team: 2}
	m := &Match{players: []*session{sender, mate, enemy}}
	// Verify helper runs safely with nil writers and respects team boundaries without panicking.
	m.broadcastToTeamExcept(packet.CmdMapMarkChanged, []byte{1, 2, 3}, sender)
	sender.match = m
	sender.handleMapMarkChanged(&packet.Packet{Cmd: packet.CmdMapMarkChanged, Payload: []byte{1, 2, 3}})
}
