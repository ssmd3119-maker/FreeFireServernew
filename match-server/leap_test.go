package main

import (
	"testing"
	"time"

	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

func TestLeapOfFaith(t *testing.T) {
	// The wire layout: count, then 4+12+8 bytes per haystack and 4+12+12+8 per jump point.
	if n := len(leapHaystackList()); n != 2+24 {
		t.Errorf("haystack list is %d bytes, want 26", n)
	}
	if n := len(leapPointList([]message.Vec3{{Y: 20}, {Y: 25}}, 1)); n != 2+36 {
		t.Errorf("one jump point is %d bytes, want 38", n)
	}

	m, p := brMatch(1)
	m.phase = phFight
	high := message.Vec3{X: leapHaystack.X + 5, Y: 22, Z: leapHaystack.Z}
	p[0].playerPos = high
	m.offerLeap(p[0], message.Vec3{X: high.X, Y: 2, Z: high.Z}, message.PhysWalking, 0) // on the ground
	m.offerLeap(p[0], message.Vec3{X: high.X + 100, Y: 22, Z: high.Z}, message.PhysWalking, 0)
	m.offerLeap(p[0], high, message.PhysParachuting, 0)
	if len(m.leapPoints) != 0 {
		t.Fatalf("jump offered where there is none: %v", m.leapPoints)
	}
	m.offerLeap(p[0], high, message.PhysWalking, 0)
	m.offerLeap(p[0], high, message.PhysWalking, 0)
	if len(m.leapPoints) != 1 {
		t.Fatalf("%d jump points, want 1", len(m.leapPoints))
	}

	jump := &message.Writer{}
	jump.U32(p[0].entityID)
	jump.U32(leapPointID + 7) // no such point
	p[0].handleFaithJump(&packet.Packet{Payload: jump.B})
	if !p[0].faithUntil.IsZero() {
		t.Fatal("jump from an unknown point accepted")
	}
	jump = &message.Writer{}
	jump.U32(p[0].entityID)
	jump.U32(leapPointID)
	p[0].handleFaithJump(&packet.Packet{Payload: jump.B})
	if !p[0].faithUntil.After(time.Now()) {
		t.Fatal("jump refused")
	}

	// Falling 22m into the haystack does not hurt.
	m.trackFall(p[0], 22, message.PhysFalling)
	m.trackFall(p[0], leapHaystack.Y, message.PhysWalking)
	if m.hp[p[0].entityID] != 200 {
		t.Errorf("fall damage after a leap: hp=%d", m.hp[p[0].entityID])
	}
}
