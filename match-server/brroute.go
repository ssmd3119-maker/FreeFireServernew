package main

import (
	"log"
	"math"
	"time"

	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

// brroute.go — the airplane route and the carried flight.
//
// The route goes to the client with jump points it cannot reach, so it has no reason to leave its seat.
// If it leaves all the same, the server flies that player along the route: a surfboard flight from the
// start of the line to its end, which a dive or an opened parachute ends early. At brEndJump everybody
// still in the airplane or carried is let go.

const (
	brNeverForce = 1000                   // jump points of the route on the wire, never reached
	brCarryEvery = 100 * time.Millisecond // how often a carried player is moved
	brDiveSpeed  = -16.0                  // m/s; a free fall settles at 12, so anything faster is a dive

	// A carried player flies behind and a little under the airplane, so the camera has it in front.
	// At the airplane's own point the camera sits inside the model, which is then not drawn.
	brTailBack = 35.0 // m
	brTailDown = 4.0  // m
)

// wireRoute is the route to send; nil before there is one.
func (m *Match) wireRoute() *message.FlightLine {
	if m.brFlight == nil {
		return nil
	}
	f := *m.brFlight
	// The client's own jump routine does nothing until the start-jump point is reached
	// (Player::StartJumpOffAirTransporter asks AirTransporter::CanJump), so that point is out of reach too:
	// the player stays seated, with the airplane-only view, until the server drops it at brEndJump.
	f.StartJump, f.EndJump = brNeverForce, brNeverForce
	return &f
}

// brTailAt is where a carried player flies while the airplane is at this fraction of the route.
func brTailAt(f *message.FlightLine, ratio float64) message.Vec3 {
	pos := brPlaneAt(f, ratio)
	dx, dz := f.End.X-f.Start.X, f.End.Z-f.Start.Z
	if l := math.Hypot(dx, dz); l > 0 {
		pos.X -= dx / l * brTailBack
		pos.Z -= dz / l * brTailBack
	}
	pos.Y -= brTailDown
	return pos
}

// carry moves every carried player to the point of the route where the flight is now.
func (m *Match) carry(now time.Time) {
	if now.Sub(m.brCarryAt) < brCarryEvery {
		return
	}
	m.brCarryAt = now
	ratio := m.brRatio(now)
	for _, p := range m.players {
		if !p.brCarried || m.lifeOf(p.entityID) == lifeDead {
			continue
		}
		if ratio >= brEndJump {
			p.brCarried = false
			m.dropPlayer(p, brEndJump)
			log.Printf("[mm-br] ent=%#x carried to the end of the route", p.entityID)
			continue
		}
		pos, face := brTailAt(m.brFlight, ratio), faceToward(m.brFlight.Start, m.brFlight.End)
		p.placeAt(pos, face, message.PhysSkyDiving, message.PoseSkyDiving, "br_carry")
		m.tpSeq++
		m.broadcastData(packet.CmdTeleport,
			message.ForceTeleportState(p.entityID, m.tpSeq, pos, face, message.PhysSkyDiving, message.PoseSkyDiving), "")
	}
}

// jumps ends the carried flight when the player dives or opens the parachute.
func (m *Match) jumps(p *session, phys byte, velY float64, now time.Time) {
	if now.Sub(p.brCarryLog) >= 500*time.Millisecond { // what the client says while the server flies it
		p.brCarryLog = now
		log.Printf("[mm-br] ent=%#x carried report phys=%d vy=%.1f raw=%x", p.entityID, phys, velY, p.moveBody)
	}
	if m.brRatio(now) > brStartJump && (velY < brDiveSpeed || phys == message.PhysParachuting) {
		p.brCarried = false
		p.brPhys = phys
		log.Printf("[mm-br] ent=%#x jumped at route=%.0f%% (phys=%d vy=%.1f)", p.entityID, m.brRatio(now)*100, phys, velY)
	}
}
