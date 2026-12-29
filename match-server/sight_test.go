package main

import (
	"encoding/binary"
	"path/filepath"
	"testing"
	"time"

	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

func TestBotsNeedAnOpenLine(t *testing.T) {
	sight = &sightMap{open: map[uint64]struct{}{}}
	m, ps := brMatch(1)
	p := ps[0]
	m.phase = phFight
	now := time.Now()
	b := &botAgent{entity: 99, team: 2, pos: message.Vec3{X: 31, Y: 5, Z: 1}}
	m.bots = append(m.bots, b)
	p.playerPos = message.Vec3{X: 1, Y: 5, Z: 1}
	if m.botSees(b, p, now) {
		t.Fatal("an unknown line must not be shot through")
	}

	// The player walks on both sides of a wall at x=16, but never crosses it.
	walk := func(x0, x1 float64) {
		p.sightOK = false
		for x := x0; x <= x1; x += 0.5 {
			p.sightWalk(message.Vec3{X: x, Y: 5, Z: 1}, true)
		}
	}
	walk(1, 15.5)
	walk(16.5, 31)
	if m.botSees(b, p, now) {
		t.Fatal("shot through a wall nobody ever crossed")
	}
	walk(15, 17)
	if !m.botSees(b, p, now) || !sight.known(1, p.playerPos, b.pos) {
		t.Fatal("a line that was walked completely must be open, both ways")
	}
	if sight.known(1, message.Vec3{X: 1, Y: 15, Z: 1}, message.Vec3{X: 31, Y: 15, Z: 1}) {
		t.Fatal("another floor is not proven")
	}

	// Kept on disk.
	file := filepath.Join(t.TempDir(), "s.gob")
	if err := sight.save(file); err != nil {
		t.Fatal(err)
	}
	n := len(sight.open)
	sight = &sightMap{open: map[uint64]struct{}{}}
	sight.load(file)
	if len(sight.open) != n {
		t.Fatalf("loaded %d of %d", len(sight.open), n)
	}

	// A hit proves the line for a moment, also diagonally and with negative coordinates.
	sight = &sightMap{open: map[uint64]struct{}{}}
	b.pos = message.Vec3{X: -20, Y: 6, Z: -13}
	m.sightHit(p, b.entity, now)
	if !m.botSees(b, p, now) || !sight.known(1, p.playerPos, b.pos) || !sight.known(1, b.pos, p.playerPos) {
		t.Fatal("the bot must be able to answer the player's hit")
	}

	// A teleport teaches nothing.
	sight = &sightMap{open: map[uint64]struct{}{}}
	p.sightOK = false
	p.sightWalk(message.Vec3{X: 0, Y: 5, Z: 0}, true)
	p.sightWalk(message.Vec3{X: 50, Y: 5, Z: 0}, true)
	if len(sight.open) != 0 {
		t.Fatal("learned from a teleport")
	}
}

// The same through the real packets: walking (cmd 1001) opens the way, a gun hit (cmd 106) proves it.
func TestSightLearnsFromPackets(t *testing.T) {
	sight = &sightMap{open: map[uint64]struct{}{}}
	m, ps := brMatch(1)
	p := ps[0]
	m.phase, p.brLanded = phFight, true
	b := &botAgent{entity: 99, team: 2, pos: message.Vec3{X: 11, Y: 5, Z: 1}}
	m.bots = append(m.bots, b)
	m.hp[b.entity] = 200
	step := func(x float64, phys byte) {
		w := make([]byte, 45)
		binary.LittleEndian.PutUint32(w[4:], uint32(int32(x*1000)))
		binary.LittleEndian.PutUint32(w[8:], 5000)
		binary.LittleEndian.PutUint32(w[12:], 1000)
		w[32] = phys
		p.handleClientPos(&packet.Packet{Payload: w})
	}
	for x := 1.0; x <= 11; x += 0.4 {
		step(x, message.PhysParachuting)
	}
	if len(sight.open) != 0 {
		t.Fatal("flying is not walking")
	}
	for x := 11.0; x >= 1; x -= 0.4 {
		step(x, message.PhysWalking)
	}
	if !m.botSees(b, p, time.Now()) {
		t.Fatal("walking did not open the line")
	}

	sight = &sightMap{open: map[uint64]struct{}{}}
	p.weapons = map[byte]csWeapon{1: {unique: 7}}
	hit := make([]byte, 24)
	binary.LittleEndian.PutUint32(hit[0:], b.entity)
	binary.LittleEndian.PutUint16(hit[4:], 20)
	binary.LittleEndian.PutUint32(hit[10:], p.entityID)
	p.handleTakeDamage(&packet.Packet{Payload: hit})
	if len(sight.open) != 0 {
		t.Fatal("a grenade or fists prove no line")
	}
	p.itemOnHand = 7
	p.handleTakeDamage(&packet.Packet{Payload: hit})
	if !sight.known(1, p.playerPos, b.pos) {
		t.Fatal("the gun hit did not prove the line")
	}
}
