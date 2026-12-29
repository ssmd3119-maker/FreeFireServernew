package main

import (
	"testing"

	"libmadoka/match-server/message"
)

func TestShotgunTable(t *testing.T) {
	for _, id := range []uint32{5, 29, 41, 50} {
		if !shotguns[id] {
			t.Errorf("weapon %d should be a shotgun", id)
		}
	}
	if shotguns[healingPistol] || shotguns[1] {
		t.Error("healing pistol or fists counted as shotgun")
	}
}

func TestCountWalk(t *testing.T) {
	m, ss := brMatch(1)
	s := ss[0]
	m.phase, s.brLanded = phFight, true
	s.countWalk(message.Vec3{}, true)
	s.countWalk(message.Vec3{X: 3, Z: 4}, true)   // 5 m
	s.countWalk(message.Vec3{X: 300, Z: 4}, true) // a teleport
	s.countWalk(message.Vec3{X: 302, Z: 4}, false)
	s.countWalk(message.Vec3{X: 304, Z: 4}, true) // on foot again: only a new start
	s.countWalk(message.Vec3{X: 305, Z: 4}, true) // 1 m
	if s.walked != 6 {
		t.Errorf("walked %v, want 6", s.walked)
	}
}
