package main

import (
	"math"

	"libmadoka/match-server/message"
)

// What the Elite Pass missions count beyond kills, medkits and gloo walls. publishDetail hands the
// numbers to the settlement worker.
const (
	healingPistol = 79  // listed with the shotguns in WeaponTable.csv
	maxWalkStep   = 5.0 // metres; a longer step between two position updates is not walking
)

var shotguns = map[uint32]bool{}

// countWalk adds up the ground a living player covers on foot after landing in Battle Royale.
func (s *session) countWalk(pos message.Vec3, onFoot bool) {
	m := s.match
	if !onFoot || m == nil || !m.isBR() || m.phase != phFight || !s.brLanded || m.lifeOf(s.entityID) != lifeAlive {
		s.walkOK = false
		return
	}
	if s.walkOK {
		if d := math.Hypot(pos.X-s.walkPos.X, pos.Z-s.walkPos.Z); d <= maxWalkStep {
			s.walked += d
		}
	}
	s.walkPos, s.walkOK = pos, true
}

// countShotgunKill credits a shotgun kill of an enemy to the player who made it.
func (m *Match) countShotgunKill(victim, killer, weapon uint32) {
	if killer == 0 || m.teamOf(killer) == m.teamOf(victim) || !shotguns[weapon] {
		return
	}
	if ks := m.sessionByEntity(killer); ks != nil {
		ks.shotgunKills++
	}
}
