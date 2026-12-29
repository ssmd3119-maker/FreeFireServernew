package main

import (
	"encoding/binary"
	"math"
	"testing"
	"time"

	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

func brMatch(teams ...byte) (*Match, []*session) {
	m := &Match{life: map[uint32]lifeState{}, hp: map[uint32]uint16{}, kills: map[uint32]uint16{}, deaths: map[uint32]uint16{},
		damage: map[uint32]uint32{}, brDiedAt: map[uint32]time.Time{}, brBotsSpawned: true}
	var ps []*session
	for i, t := range teams {
		p := &session{match: m, team: t, slot: byte(i + 1), entityID: uint32(t)<<24 | uint32(i+1)}
		m.hp[p.entityID] = 200
		p.player.GameMode, p.player.MatchMode = 1, 2
		m.players = append(m.players, p)
		ps = append(ps, p)
	}
	m.s = ps[0]
	return m, ps
}

func TestBRPlacementAndOutcome(t *testing.T) {
	m, p := brMatch(1, 2, 4)
	if _, over := m.brOutcome(); over {
		t.Fatal("three teams alive: the match must go on")
	}
	now := time.Now()
	m.life[p[2].entityID] = lifeDead
	m.hp[p[2].entityID], m.brDiedAt[p[2].entityID] = 0, now.Add(-time.Minute)
	m.life[p[1].entityID] = lifeDead
	m.hp[p[1].entityID], m.brDiedAt[p[1].entityID] = 0, now
	winner, over := m.brOutcome()
	if !over || winner != 1 {
		t.Fatalf("winner=%d over=%v, want team 1", winner, over)
	}
	m.winnerTeam = winner
	for i, want := range []int{1, 2, 3} {
		if got := m.brPlacement(p[i]); got != want {
			t.Errorf("player %d: place %d, want %d", i, got, want)
		}
	}
}

func TestMatchKeyKeepsModesApart(t *testing.T) {
	br := matchKey{1, 1, 2, 5, false}
	if !br.accepts(matchKey{1, 1, 2, 6, false}) {
		t.Error("two BR ranked players must be able to share a match")
	}
	if br.accepts(matchKey{1, 15, 6, 6, false}) {
		t.Error("a CS player was let into a BR match")
	}
	if br.accepts(matchKey{1, 1, 1, 6, false}) {
		t.Error("a classic player was let into a ranked match")
	}
}

func TestJoinCarriesAirplaneState(t *testing.T) {
	b := message.PlayerJoin(message.PlayerInfo{EntityID: 1, Name: "A", SpawnPos: message.Vec3{X: 1, Y: 350, Z: 2},
		PhysState: message.PhysOnBoard}, 0)
	o := 24 + int(binary.LittleEndian.Uint32(b[20:]))
	if y := int32(binary.LittleEndian.Uint32(b[o+4:])); y != 350000 || b[o+19] != 3 {
		t.Fatalf("y=%d phys=%d, want 350000 and 3 (on board)", y, b[o+19])
	}
}

func TestHeadshotIsNotFakeDamage(t *testing.T) {
	m, p := brMatch(1, 2)
	m.phase = phFight
	m.mailbox = make(chan func(), 1)
	m.applyDamage(p[1].entityID, p[0].entityID, 50, bodyChest)
	if m.hp[p[1].entityID] != 150 || !m.hpDirty {
		t.Fatalf("hp=%d dirty=%v, want 150 and an immediate HP update", m.hp[p[1].entityID], m.hpDirty)
	}
	if m.damage[p[0].entityID] != 50 {
		t.Fatalf("scoreboard damage %d, want 50", m.damage[p[0].entityID])
	}
}

func TestGlooWallStopsBotBullets(t *testing.T) {
	m := &Match{walls: []*iceWall{{pos: message.Vec3{X: 10}, state: wallIntact}}}
	if !m.wallBetween(message.Vec3{}, message.Vec3{X: 20}) {
		t.Error("the wall is in the line of fire")
	}
	if m.wallBetween(message.Vec3{}, message.Vec3{Z: 20}) || m.wallBetween(message.Vec3{}, message.Vec3{X: 8}) {
		t.Error("the wall is not in the line of fire")
	}
}

// A BR player lands with nothing and picks up everything around: three guns fill two primary slots.
func TestBRPickupWithoutLoadout(t *testing.T) {
	m, ps := brMatch(1)
	p := ps[0]
	p.out = newWriter(nil, nil, nil)
	m.containers = map[uint16]*container{}
	var uids []uint32
	for _, w := range []uint32{2, 6, 13} {
		m.addLootCrate(message.Vec3{Y: 5}, w)
	}
	for _, box := range m.containers {
		for _, it := range box.items {
			uids = append(uids, it.unique)
		}
	}
	for _, u := range uids {
		p.handlePickup(&packet.Packet{Payload: append(binary.LittleEndian.AppendUint32(make([]byte, 4), u), make([]byte, 24)...)})
	}
	if len(p.weapons) == 0 || len(p.clientUIDs) == 0 || len(p.equipment) == 0 {
		t.Fatalf("picked up nothing: weapons=%d items=%d equipment=%d", len(p.weapons), len(p.clientUIDs), len(p.equipment))
	}
	for _, w := range p.weapons {
		if p.clientUIDs[w.unique].data != w.data {
			t.Errorf("slot %d: the gun is not in the bag", w.slot)
		}
	}
}

// A gun brings its ammo and medkits, even when the client never asks for them.
func TestBRSupplies(t *testing.T) {
	m, ps := brMatch(1)
	p := ps[0]
	p.out = newWriter(nil, nil, nil)
	m.containers = map[uint16]*container{}
	m.addLootCrate(message.Vec3{Y: 5}, 6)
	for _, box := range m.containers {
		// Crates hold medkits only some of the time; this one must.
		box.items = append(box.items, lootItem{unique: m.nextUID(), data: medkitData, count: 2, runtime: 2})
		p.takeLoot(box.items[0].unique)
	}
	for _, data := range []uint32{6, weaponAmmo[6], medkitData} {
		if _, _, ok := p.trackedByData(data, 0); !ok {
			t.Errorf("missing item %d", data)
		}
	}
}

// A client that falls out before the jump zone is put back, and in the end the match goes on anyway.
func TestBRBoarding(t *testing.T) {
	m, ps := brMatch(1)
	p := ps[0]
	p.out = newWriter(nil, nil, nil)
	now := time.Now()
	m.phase, m.brStartTeams = phFight, 1
	m.brFlight = newBRFlightLine(1)
	m.brHold, m.brHoldUntil, m.matchStart = true, now.Add(brLoadMax), now
	m.seatInAirplane(p)
	p.brScene, p.brSceneAt = true, now

	m.trackBRFlight(p, m.brFlight.Start, message.PhysSkyDiving, -5, now)
	m.stepBoarding(now.Add(brOutWait + time.Second))
	if !p.brReady || !p.brCarried {
		t.Fatalf("a refused seat must become a carried flight: ready=%v carried=%v", p.brReady, p.brCarried)
	}
}

func TestBRAliveAndScore(t *testing.T) {
	m, _ := brMatch(1)
	m.phase, m.brStartTeams, m.brBotsSpawned = phFight, 1, false
	if m.brAlive() != 1+brBotCount {
		t.Fatalf("alive=%d", m.brAlive())
	}
	for place := 1; place <= 50; place += 7 {
		rank, battle := brRankedParts(RankBronze, place, 50, 2, 500, 120)
		if rank+battle != CalculateBRRankedDelta(RankBronze, place, 50, 2, 500, 120) || rank+battle < 0 || battle != 10 {
			t.Fatalf("place %d: %d+%d", place, rank, battle)
		}
	}
	return
}

// A player the airplane does not keep is flown from the start of the route to its end, unless it dives.
func TestBRCarry(t *testing.T) {
	m, ps := brMatch(1, 2)
	for _, p := range ps {
		p.out = newWriter(nil, nil, nil)
		p.brCarried, p.brScene, p.brWasAirborne = true, true, true
	}
	now := time.Now()
	m.phase, m.brFlight = phFight, newBRFlightLine(1)
	m.brHold, m.matchStart = true, now
	m.carry(now)
	tail := brTailAt(m.brFlight, 0)
	if back := math.Hypot(tail.X-m.brFlight.Start.X, tail.Z-m.brFlight.Start.Z); math.Abs(back-brTailBack) > 0.01 {
		t.Fatalf("tail is %.1f m from the airplane", back)
	}
	if ps[0].playerPos != tail {
		t.Fatalf("not at the start: %+v", ps[0].playerPos)
	}
	secs := time.Duration(m.brFlight.Duration) * time.Second
	m.brHold, m.matchStart = false, now.Add(-secs/2)
	m.trackBRFlight(ps[1], ps[1].playerPos, message.PhysSkyDiving, -45, now)
	m.carry(now.Add(brCarryEvery))
	if ps[1].brCarried || !ps[0].brCarried || ps[0].playerPos == tail || ps[1].playerPos != tail {
		t.Fatalf("half way: %+v %+v", ps[0].playerPos, ps[1].playerPos)
	}
	m.matchStart = now.Add(-secs)
	m.carry(now.Add(3 * brCarryEvery))
	if ps[0].brCarried || !ps[0].brDropped {
		t.Fatal("still carried after the end of the route")
	}
	if f := m.wireRoute(); f.EndJump < 10 || f.Duration != m.brFlight.Duration {
		t.Fatalf("route on the wire: %+v", f)
	}
}

func TestBRWireRouteCannotBeJumped(t *testing.T) {
	m := &Match{brFlight: newBRFlightLine(1)}
	if w := m.wireRoute(); w.StartJump <= 1 || w.EndJump <= 1 {
		t.Fatalf("the client could leave the airplane on its own: start=%v end=%v", w.StartJump, w.EndJump)
	}
	if m.brFlight.StartJump != brStartJump {
		t.Fatal("the server's own route must keep its jump point")
	}
}
