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

// brflight.go — the opening of a Battle Royale match: airplane, jump, skydive (surfboard),
// parachute and landing.
//
// The client animates all of it. The server only has to create the pawn seated in the airplane
// (cmd 101 PhysState = PhysOnBoard), send the route (cmd 100 FlightLine) and keep the match clock
// at 0 until the battle scene is up, because the client draws the airplane at
// Lerp(Start, End, clock/Duration). After that it follows the physics state each client reports in
// cmd 1001 to know who has jumped and who has landed.

const (
	brLoadMax      = 25 * time.Second        // longest the airplane waits for the players to load the battle scene
	brSeatedWait   = 5 * time.Second         // ... and after a client was seated without reporting a position
	brSeatedOK     = 3 * time.Second         // still in the airplane after this: the client accepted its seat
	brOutWait      = 500 * time.Millisecond  // how long a client has been out of the airplane before the server acts
	brDropRepeat   = 3 * time.Second         // push again if the client is still seated
	brSceneWait    = 2500 * time.Millisecond // between the route and the pawn, see beginBoarding
	brSettle       = 1500 * time.Millisecond // seated this long before the take-off
	brStuckAfter   = 6 * time.Second         // standing on the ground this long without ever boarding -> drop from the airplane
	brLandingGrace = 10 * time.Second        // AI bots hold their fire this long after a player lands
	brFlyingY      = 150.0                   // metres; above every terrain, so a pawn up here is in the air

	physUnknown byte = 0xFF // no cmd 1001 seen yet

	// brBotTeam is the team of the BR AI bots. Humans use teams 1 and 2, so the bots are always enemies.
	brBotTeam = byte(3)
)

// startBRFlight begins the BR fight phase right after cmd 110: roll the route, seat everybody in the
// airplane and hold the clock until their battle scenes are loaded (stepBRFlight releases it).
func (m *Match) startBRFlight(now time.Time) {
	m.enter(now, phFight, holdDur)
	m.arena = csArena{} // the Waiting Island is gone: zone and airdrops use the map from here on
	m.reviveAll()
	m.brDiedAt = nil
	m.brFlight = newBRFlightLine(m.currentMapID())
	m.brHold, m.brHoldUntil = true, now.Add(brLoadMax)
	m.matchStart, m.brFightStart = now, now
	m.brLandDeadline = now.Add(brPlaneDur)
	teams := map[byte]bool{}
	for _, p := range m.players {
		teams[p.team] = true
		m.seatInAirplane(p)
	}
	m.brStartTeams = len(teams)
	m.spawnBRInitialMapLoot()
	log.Printf("[mm-br] flight ready: map=%d (%.0f,%.0f)->(%.0f,%.0f) alt=%.0f %ds, waiting for %d player(s) to load",
		m.currentMapID(), m.brFlight.Start.X, m.brFlight.Start.Z, m.brFlight.End.X, m.brFlight.End.Z,
		m.brFlight.Start.Y, m.brFlight.Duration, len(m.players))
}

// seatInAirplane puts one player in the airplane at the start of the route.
func (m *Match) seatInAirplane(p *session) {
	p.brLanded, p.brWasAirborne, p.brScene, p.brReady, p.brDropped = false, false, false, false, false
	p.brGroundSince, p.brOutSince, p.brJoinAt = time.Time{}, time.Time{}, time.Time{}
	p.brSeated, p.brCarried, p.brDropAt = false, false, time.Time{}
	p.onZipline = false
	p.placeAt(m.brFlight.Start, faceToward(m.brFlight.Start, m.brFlight.End), message.PhysOnBoard, message.PoseStanding, "br_airplane")
	p.resetMovement()
}

// placeAt records an authoritative server placement: spawn transform, state and anti-cheat position.
func (s *session) placeAt(pos, face message.Vec3, phys, pose byte, reason string) {
	from := s.playerPos
	s.player.SpawnPos, s.player.SpawnFace = pos, face
	s.player.PhysState, s.player.Pose = phys, pose
	s.playerPos = pos
	if antiCheat != nil && s.player.AccountID != 0 {
		antiCheat.SyncServerTeleport(s.player.AccountID,
			anticheat.Vec3{X: from.X, Y: from.Y, Z: from.Z},
			anticheat.Vec3{X: pos.X, Y: pos.Y, Z: pos.Z}, reason)
	}
}

// resetMovement forgets the movement relay state. A new connection starts a new send-seq, and a
// restarted match clock would make the old anchor run backwards.
func (s *session) resetMovement() {
	s.moveBody = nil
	s.moveBase, s.moveBaseTick = 0, 0
	s.brPhys = physUnknown
}

// brRatio is how far along the route the airplane is (0..1, >1 once it has left).
func (m *Match) brRatio(now time.Time) float64 {
	if m.brFlight == nil || m.brFlight.Duration == 0 || m.brHold {
		return 0
	}
	return now.Sub(m.matchStart).Seconds() / float64(m.brFlight.Duration)
}

// brInFlight reports whether this player is still in the opening (airplane, skydive or parachute).
func (m *Match) brInFlight(p *session) bool {
	return m.isBR() && m.phase == phFight && !p.brLanded
}

// brResume picks where a client that (re)loads the battle scene appears: in the airplane, in free
// fall, or on the ground where it stood.
func (m *Match) brResume(p *session, now time.Time) {
	p.brScene, p.brSceneAt = true, now
	face := p.player.SpawnFace
	ratio := m.brRatio(now)
	switch {
	case p.brLanded:
		p.placeAt(p.playerPos, face, message.PhysWalking, message.PoseStanding, "br_rejoin_ground")
	case !p.brWasAirborne && ratio < float64(m.brFlight.EndJump):
		p.placeAt(brPlaneAt(m.brFlight, ratio), face, message.PhysOnBoard, message.PoseStanding, "br_rejoin_airplane")
	case p.brWasAirborne:
		p.placeAt(p.playerPos, face, message.PhysSkyDiving, message.PoseSkyDiving, "br_rejoin_air")
	default: // the airplane has left without this player
		p.placeAt(brPlaneAt(m.brFlight, float64(m.brFlight.EndJump)), face, message.PhysSkyDiving, message.PoseSkyDiving, "br_rejoin_drop")
	}
	log.Printf("[mm-br] ent=%#x joins the battle scene: phys=%d pos=(%.0f,%.0f,%.0f) route=%.0f%%",
		p.entityID, p.player.PhysState, p.playerPos.X, p.playerPos.Y, p.playerPos.Z, ratio*100)
}

// beginBoarding answers a client that comes back from the scene switch and belongs in the airplane.
//
// The client drops the route of cmd 100 while its current game is still the Waiting Island, and an
// airplane without a route throws everybody out on its first frame (AirTransporter.IsForceToJump).
// The re-join arrives within a second of cmd 110, before the switch is certain. So it gets the route
// at once, which lets the loading go on, and a moment later the route again together with its pawn.
func (m *Match) beginBoarding(p *session, now time.Time) {
	p.brJoinAt = now.Add(brSceneWait)
	p.sendDataLog(packet.CmdJoinMatchRes, m.buildJoinMatchRes(0),
		fmt.Sprintf("cmd=100 route (rejoin acc=%d), seat follows", p.player.AccountID))
	m.streamClock()
}

// finishBoarding sends the route once more and the seated pawn.
func (m *Match) finishBoarding(p *session, now time.Time) {
	p.brJoinAt = time.Time{}
	m.brResume(p, now)
	m.reissueJoin(p)
	m.stream()
	m.streamClock()
}

// fellOut reports whether a player is in the air before the airplane has reached the jump zone.
// Nobody can jump there, so the client lost its airplane.
func (m *Match) fellOut(phys byte, now time.Time) bool {
	return (phys == message.PhysSkyDiving || phys == message.PhysParachuting || phys == message.PhysFalling) &&
		m.brRatio(now) < brStartJump*0.8
}

// stepBoarding watches the players until they sit in the airplane.
func (m *Match) stepBoarding(now time.Time) {
	for _, p := range m.players {
		if !p.brJoinAt.IsZero() {
			if !now.Before(p.brJoinAt) {
				m.finishBoarding(p, now)
			}
			continue
		}
		if p.brLanded {
			continue
		}
		if p.brOutSince.IsZero() {
			inside := p.brPhys == message.PhysOnBoard || p.brPhys == physUnknown
			if p.brScene && !p.brSeated && !p.brWasAirborne && inside && now.Sub(p.brSceneAt) > brSeatedOK {
				p.brSeated = true
				log.Printf("[mm-br] ent=%#x SEATED in the airplane (state=%d)", p.entityID, p.brPhys)
			}
			continue
		}
		if now.Sub(p.brOutSince) < brOutWait {
			continue
		}
		log.Printf("[mm-br] ent=%#x does not stay in the airplane -> carried along the route", p.entityID)
		p.brOutSince = time.Time{}
		p.brReady, p.brWasAirborne, p.brCarried = true, true, true
	}
}

// stepBRFlight runs each tick until everybody has landed: it holds and releases the clock and makes
// sure nobody stays in the airplane after the route ends.
func (m *Match) stepBRFlight(now time.Time) {
	if !m.isBR() || m.phase != phFight || m.brFlight == nil || m.brLanded {
		return
	}
	m.stepBoarding(now)
	if m.brHold {
		ready := true
		for _, p := range m.players {
			// A seated client may not report a position at all, so a loaded scene counts after a while.
			ready = ready && p.brScene && (p.brReady && now.Sub(p.brSceneAt) > brSettle || p.brOutSince.IsZero() && now.Sub(p.brSceneAt) > brSeatedWait)
		}
		if !ready && now.Before(m.brHoldUntil) {
			m.matchStart = now // the clock stays at 0
			return
		}
		m.takeOff(now)
	}
	m.carry(now)
	ratio := m.brRatio(now)
	late := now.After(m.brLandDeadline)
	all := true
	for _, p := range m.players {
		if p.brLanded || m.lifeOf(p.entityID) == lifeDead {
			continue
		}
		seated := !p.brWasAirborne && (p.brPhys == message.PhysOnBoard || p.brPhys == physUnknown)
		switch {
		case seated && ratio >= brEndJump && now.Sub(p.brDropAt) > brDropRepeat:
			m.dropPlayer(p, brEndJump) // the end of the map
		case late && p.brPhys != message.PhysSkyDiving && p.brPhys != message.PhysParachuting:
			m.brTouchDown(p, "deadline") // never move a player here, just open the ground game
		}
		all = all && p.brLanded
	}
	if all {
		m.brLanded = true
	}
}

// takeOff starts the flight: clock 0 is now.
func (m *Match) takeOff(now time.Time) {
	m.brHold = false
	m.matchStart, m.brFightStart = now, now
	m.brLandDeadline = now.Add(brPlaneDur)
	m.deadline = now.Add(holdDur) // keep phaseParam constant against the new clock origin
	for _, p := range m.players {
		p.moveBaseTick = 0
	}
	m.streamClock()
	m.startZone()
	m.sendHaystacks()
	log.Printf("[mm-br] TAKE OFF: %d player(s) on board", len(m.players))
}

// dropPlayer pushes a player out of the airplane into free fall at a point of the route.
func (m *Match) dropPlayer(p *session, ratio float64) {
	p.brDropped, p.brDropAt = true, time.Now()
	pos := brPlaneAt(m.brFlight, ratio)
	face := faceToward(m.brFlight.Start, m.brFlight.End)
	p.placeAt(pos, face, message.PhysSkyDiving, message.PoseSkyDiving, "br_drop")
	m.tpSeq++
	m.broadcastData(packet.CmdTeleport,
		message.ForceTeleportState(p.entityID, m.tpSeq, pos, face, message.PhysSkyDiving, message.PoseSkyDiving),
		fmt.Sprintf("cmd=145 BR drop ent=%#x from the airplane pos=(%.0f,%.0f,%.0f)", p.entityID, pos.X, pos.Y, pos.Z))
}

// trackBRFlight follows one position report during the opening. phys is the client's physics state.
func (m *Match) trackBRFlight(p *session, pos message.Vec3, phys byte, velY float64, now time.Time) {
	if m.brFlight == nil {
		return
	}
	if (!p.brScene || now.Sub(p.brSceneAt) < 2*time.Second) && !p.brWasAirborne { // the seconds that decide about the airplane
		log.Printf("[mm-br] ent=%#x report +%dms phys=%d pos=(%.1f,%.1f,%.1f) vy=%.1f", p.entityID,
			now.Sub(p.brSceneAt).Milliseconds(), phys, pos.X, pos.Y, pos.Z, velY)
	}
	if !p.brScene {
		return
	}
	if p.brCarried { // the server flies this player; only a jump is read from its reports
		m.jumps(p, phys, velY, now)
		return
	}
	if phys != p.brPhys {
		log.Printf("[mm-br] ent=%#x state %d -> %d at (%.0f,%.0f,%.0f) route=%.0f%%",
			p.entityID, p.brPhys, phys, pos.X, pos.Y, pos.Z, m.brRatio(now)*100)
		p.brPhys = phys
	}
	if m.fellOut(phys, now) && !p.brDropped && !p.brSeated { // a seated player who leaves has jumped
		if p.brOutSince.IsZero() {
			p.brOutSince = now
			log.Printf("[mm-br] ent=%#x fell out of the airplane %dms after its seat", p.entityID, now.Sub(p.brSceneAt).Milliseconds())
		}
		p.brReady = false
		return
	}
	if m.brHold { // seated, or on foot because the client never boards
		p.brOutSince = time.Time{}
		p.brReady = phys == message.PhysOnBoard || now.Sub(p.brSceneAt) > 2*brSettle
		return
	}
	switch phys {
	case message.PhysOnBoard:
		p.brGroundSince = time.Time{}
		return
	case message.PhysSkyDiving, message.PhysParachuting, message.PhysGliding:
		if !p.brWasAirborne && p.brSeated {
			log.Printf("[mm-br] ent=%#x left the airplane at route=%.0f%% (pushed=%v)", p.entityID, m.brRatio(now)*100, p.brDropped)
		}
		p.brWasAirborne = true
		p.brGroundSince = time.Time{}
		return
	}
	if pos.Y > brFlyingY { // up here whatever the state says
		p.brWasAirborne = true
		p.brGroundSince = time.Time{}
		return
	}
	onFoot := (phys == message.PhysWalking || phys == message.PhysSwimming) && math.Abs(velY) < 4
	if !onFoot {
		return
	}
	if p.brWasAirborne {
		m.brTouchDown(p, "parachute")
		return
	}
	// On the ground without ever having been in the air: the client skipped the airplane.
	if p.brGroundSince.IsZero() {
		p.brGroundSince = now
	} else if now.Sub(p.brGroundSince) > brStuckAfter {
		p.brGroundSince = time.Time{}
		if p.brDropped {
			m.brTouchDown(p, "never flew")
			return
		}
		m.dropPlayer(p, math.Max(brStartJump, math.Min(m.brRatio(now), brEndJump)))
	}
}

// brTouchDown opens the ground game for a player: zone damage, the fight phase and the AI bots.
func (m *Match) brTouchDown(p *session, how string) {
	p.brLanded = true
	p.brLandedAt = time.Now()
	p.highestFallY = p.playerPos.Y
	p.player.PhysState, p.player.Pose = message.PhysWalking, message.PoseStanding
	log.Printf("[mm-br] ent=%#x LANDED (%s) at (%.1f,%.1f,%.1f)", p.entityID, how, p.playerPos.X, p.playerPos.Y, p.playerPos.Z)
	// An empty-handed client has not been told how much it can carry yet; without that it refuses ammo
	// and medkits with "backpack full".
	p.sendDataLog(packet.CmdSyncInventory, p.currentInventorySync(), "cmd=174 inventory and bag capacity (landed)")
	m.spawnLandingLoot(p.playerPos)
	m.ensureBRBots(p.playerPos)
	if m.airDropID == 0 { // not during the flight: its plane would be a second one beside the player's
		near := p.playerPos // beside the first to land, so its plane comes over them
		near.X += brFirstDropAway
		m.spawnAirDropAt(&near)
	}
}

// spawnLandingLoot puts a few crates around a landing spot so the player can arm up.
func (m *Match) spawnLandingLoot(around message.Vec3) {
	turn := spawnRand.Float64() * 2 * math.Pi
	for i := 0; i < 6; i++ {
		weapon := rollGun()
		if i == 0 {
			weapon = pickOne(lootRareGuns) // never leave the first landing with only weak guns
		}
		a := turn + float64(i)*2*math.Pi/6
		r := 5 + float64(i%3)*5
		m.addLootCrate(message.Vec3{X: around.X + math.Cos(a)*r, Y: around.Y, Z: around.Z + math.Sin(a)*r}, weapon)
	}
}

const (
	brLootSpacing = 35.0 // metres; a player with no crate this near gets new ones
	brLootMax     = 90   // crates on the ground at once
)

// stockLoot keeps loot around a walking player: the server does not know where the map's buildings
// are, so it places crates near the ground the player is standing on.
func (m *Match) stockLoot(p *session) {
	if !m.isBR() || !p.brLanded || p.brPhys != message.PhysWalking || len(m.containers) >= brLootMax {
		return
	}
	at := p.playerPos
	for _, c := range m.containers {
		if math.Hypot(c.pos.X-at.X, c.pos.Z-at.Z) < brLootSpacing {
			return
		}
	}
	turn := spawnRand.Float64() * 2 * math.Pi
	for i := 0; i < 3; i++ {
		a := turn + float64(i)*2*math.Pi/3
		m.addLootCrate(message.Vec3{X: at.X + math.Cos(a)*14, Y: at.Y, Z: at.Z + math.Sin(a)*14}, rollGun())
	}
}

// dropBotLoot leaves a crate where a Battle Royale bot dies.
func (m *Match) dropBotLoot(victim uint32) {
	if !m.isBR() {
		return
	}
	for _, b := range m.bots {
		if b.entity == victim {
			if m.containers == nil {
				m.containers = map[uint16]*container{}
			}
			m.addLootCrate(b.pos, rollGun())
		}
	}
}

// trackFall applies fall damage: the height is measured only while the client reports Falling, so
// walking down a hill, a parachute, a launch pad or a zipline never hurts.
func (m *Match) trackFall(p *session, y float64, phys byte) {
	if time.Now().Before(p.faithUntil) {
		p.falling, p.highestFallY = false, y
		return
	}
	if phys == message.PhysFalling && !p.onZipline {
		if !p.falling || y > p.highestFallY {
			p.highestFallY = y
		}
		p.falling = true
		return
	}
	drop := p.highestFallY - y
	wasFalling := p.falling
	p.falling, p.highestFallY = false, y
	if !wasFalling || phys != message.PhysWalking || drop <= 8.5 {
		return
	}
	dmg := uint16(math.Min((drop-8.5)*10, 120))
	log.Printf("[mm-br] fall damage: ent=%#x fell %.1fm -> %d", p.entityID, drop, dmg)
	m.applyDamage(p.entityID, 0, dmg, 0)
}

// brOutcome reports whether the BR match is decided and by which team. Every human team is a side
// and the AI bots together are one side; the last side standing wins.
func (m *Match) brOutcome() (winner byte, over bool) {
	humanTeams := map[byte]bool{}
	for _, p := range m.players {
		if m.lifeOf(p.entityID) == lifeAlive {
			humanTeams[p.team] = true
			winner = p.team
		}
	}
	if len(humanTeams) == 0 {
		return brBotTeam, true
	}
	if len(humanTeams) > 1 || m.brBotsAlive() > 0 || (m.brWantsBots() && !m.brBotsSpawned) {
		return 0, false
	}
	return winner, true
}

func (m *Match) brBotsAlive() int {
	n := 0
	for _, b := range m.bots {
		if m.lifeOf(b.entity) == lifeAlive {
			n++
		}
	}
	return n
}

// brWantsBots: AI bots join when MATCH_BOT is set, or when there is no other team to fight.
func (m *Match) brWantsBots() bool { return cfg.matchBot || m.brStartTeams < 2 }

// readMoveState extracts the physics state, pose and vertical speed from a cmd 1001 payload.
func readMoveState(payload []byte) (phys, pose byte, velY float64, ok bool) {
	if len(payload) < 34 {
		return physUnknown, 0, 0, false
	}
	return payload[32], payload[33], float64(int16(binary.LittleEndian.Uint16(payload[28:]))) / 100, true
}

// joinInfo is a player as other clients should see them join: at their current place and state.
func (m *Match) joinInfo(p *session) joinPlayer {
	info := p.player
	if p.playerPos != (message.Vec3{}) {
		info.SpawnPos = p.playerPos
	}
	if len(p.moveBody) == moveBodyLen {
		info.PhysState, info.Pose = p.moveBody[28], p.moveBody[29]
	}
	return info
}
