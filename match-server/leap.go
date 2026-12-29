package main

import (
	"encoding/binary"
	"fmt"
	"log"
	"math"
	"time"

	"libmadoka/match-server/anticheat"
	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

// leap.go — the Leap of Faith of the Assassin's Creed event: a haystack beside the Bermuda Clock
// Tower, and jump points wherever a player stands high above it.
//
// The client has the objects and the animation; the server says where they are:
//
//	cmd 263  jump points  i16 n × {u32 id, vec3 from, vec3 landing, quat}  (message::IBGCPNOJOJN)
//	cmd 264  haystacks    i16 n × {u32 id, vec3 pos, quat}                 (message::FGOIIBKNCIJ)
//	cmd 374  a jump       {u32 entity, u32 jump point id}                  (message::NMBEFPEPNNP)
//
// The jump points follow the players because the tower's height is not known to the server.

const (
	leapMinHeight = 7.0  // metres above the haystack before a jump is offered
	leapReach     = 30.0 // metres sideways from the haystack
	leapSpacing   = 3.0  // metres between two jump points
	leapMaxPoints = 40
	leapFallGrace = 8 * time.Second // no fall damage for this long after a jump

	leapHaystackID = uint32(9100)
	leapPointID    = uint32(9001) // id of the first jump point
)

// leapHaystack is open ground at the Clock Tower (a Contra Squad spawn stands there).
var leapHaystack = message.Vec3{X: 158.8, Y: 0.4, Z: -144.8}

func (m *Match) hasLeap() bool { return m.isBR() && m.currentMapID() == 1 }

func writeVec3mm(w *message.Writer, p message.Vec3) {
	for _, v := range [3]float64{p.X, p.Y, p.Z} {
		w.I32(int32(math.Round(v * 1000)))
	}
}

// writeUpright is GAKIHFPIOEF (i16 ×4, q*100) for an object that is not turned.
func writeUpright(w *message.Writer) {
	for _, q := range [4]int16{0, 0, 0, 100} {
		w.I16(q)
	}
}

func leapHaystackList() []byte {
	w := &message.Writer{}
	w.I16(1)
	w.U32(leapHaystackID)
	writeVec3mm(w, leapHaystack)
	writeUpright(w)
	return w.B
}

// leapPointList encodes the jump points first..len(points)-1.
func leapPointList(points []message.Vec3, first int) []byte {
	w := &message.Writer{}
	w.I16(int16(len(points) - first))
	for i := first; i < len(points); i++ {
		w.U32(leapPointID + uint32(i))
		writeVec3mm(w, points[i])
		writeVec3mm(w, leapHaystack)
		writeUpright(w)
	}
	return w.B
}

// sendHaystacks places the haystack once the battle scene is up.
func (m *Match) sendHaystacks() {
	m.leapPoints = nil
	if m.hasLeap() {
		m.broadcastData(packet.CmdHayrickEnds, leapHaystackList(), "cmd=264 haystack at the Clock Tower")
	}
}

// resyncLeap gives a player who reconnected the haystack and the jump points found so far.
func (m *Match) resyncLeap(s *session) {
	if !m.hasLeap() || m.phase != phFight {
		return
	}
	s.sendData(packet.CmdHayrickEnds, leapHaystackList())
	if len(m.leapPoints) > 0 {
		s.sendData(packet.CmdHayrickOrigins, leapPointList(m.leapPoints, 0))
	}
}

func dist3D(a, b message.Vec3) float64 {
	return math.Sqrt((a.X-b.X)*(a.X-b.X) + (a.Y-b.Y)*(a.Y-b.Y) + (a.Z-b.Z)*(a.Z-b.Z))
}

// offerLeap puts a jump point under a player who stands high up near the haystack.
func (m *Match) offerLeap(p *session, pos message.Vec3, phys byte, velY float64) {
	if !m.hasLeap() || phys != message.PhysWalking || math.Abs(velY) > 1 || m.lifeOf(p.entityID) != lifeAlive {
		return
	}
	if pos.Y-leapHaystack.Y < leapMinHeight || dist2D(pos, leapHaystack) > leapReach || len(m.leapPoints) >= leapMaxPoints {
		return
	}
	for _, q := range m.leapPoints {
		if dist3D(pos, q) < leapSpacing {
			return
		}
	}
	m.leapPoints = append(m.leapPoints, pos)
	log.Printf("[mm-br] leap: jump point %d at (%.1f,%.1f,%.1f) under ent=%#x", leapPointID+uint32(len(m.leapPoints)-1),
		pos.X, pos.Y, pos.Z, p.entityID)
	m.broadcastData(packet.CmdHayrickOrigins, leapPointList(m.leapPoints, len(m.leapPoints)-1), "cmd=263 jump point")
}

// handleFaithJump answers a press of the jump button: every client animates the leap.
func (s *session) handleFaithJump(p *packet.Packet) {
	log.Printf("[mm-br] leap: ent=%#x asks to jump, payload=%x", s.entityID, p.Payload)
	m := s.match
	if m == nil || !m.hasLeap() || len(p.Payload) < 4 || m.lifeOf(s.entityID) != lifeAlive {
		return
	}
	at := 0 // {entity, id} is expected; a lone id is accepted too
	if len(p.Payload) >= 8 {
		at = 4
	}
	id := binary.LittleEndian.Uint32(p.Payload[at:])
	i := int(id) - int(leapPointID)
	if i < 0 || i >= len(m.leapPoints) || dist3D(s.playerPos, m.leapPoints[i]) > 2*leapSpacing {
		log.Printf("[mm-br] leap: refused, point %d is unknown or not where ent=%#x stands", id, s.entityID)
		return
	}
	s.faithUntil = time.Now().Add(leapFallGrace)
	s.falling, s.highestFallY = false, leapHaystack.Y
	if antiCheat != nil && s.player.AccountID != 0 {
		antiCheat.SyncServerTeleport(s.player.AccountID,
			anticheat.Vec3{X: s.playerPos.X, Y: s.playerPos.Y, Z: s.playerPos.Z},
			anticheat.Vec3{X: leapHaystack.X, Y: leapHaystack.Y, Z: leapHaystack.Z}, "faith_jump")
	}
	w := &message.Writer{}
	w.U32(s.entityID)
	w.U32(id)
	m.broadcastData(packet.CmdFaithJump, w.B, fmt.Sprintf("cmd=374 leap ent=%#x point=%d", s.entityID, id))
}
