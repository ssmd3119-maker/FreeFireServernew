package main

import (
	"encoding/binary"
	"fmt"
	"log"
	"math"
	"math/rand"
	"time"

	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

// Multi-bot AI system for both Clash Squad (4v4 fill) and Battle Royale (5-10 roaming/shooting bots).
// Bots are kept separate from m.players (humans-only) so session/network code stays untouched,
// while participating fully in BindPRI, PRI HP/FireState sync, MoveBatch (cmd 1001), damage,
// kills, and round revives.

const (
	csTargetTeamSize  = 4
	brBotCount        = 6
	botRepIDBase      = 2001
	botAccountIDBase  = uint64(90000100)
	botSlotBase       = byte(10)
	botTickInterval   = 100 * time.Millisecond
	botShootRange     = 45.0
	botStopRangeMin   = 10.0
	botMoveSpeed      = 4.4 // m/s chasing
	botWanderSpeed    = 3.0 // m/s wandering
	botShotCooldown   = 1000 * time.Millisecond
	botFiringFlashDur = 240 * time.Millisecond
	botDamageMin      = 4
	botDamageMax      = 8

	brBotEngageRange = 60.0 // BR: a bot notices a player from here
	brBotDrift       = 8.0  // BR: metres a wandering bot's area moves toward the nearest player each time
	brBotShooters    = 2    // BR: at most this many bots fire at the same player at once
)

var botNames = []string{
	"ShadowBot", "ViperAI", "NovaBot", "AlphaBot",
	"GhostAI", "BlazeBot", "StormAI", "RexBot",
	"TitanAI", "EchoBot", "RogueAI", "FrostBot",
}

type botAgent struct {
	entity       uint32
	slot         byte
	repID        uint32
	team         byte
	faction      byte
	info         joinPlayer
	anchor       message.Vec3 // home position (spawn / round reset)
	pos          message.Vec3
	targetPos    message.Vec3
	yaw          float64 // radians
	firing       bool
	firingUntil  time.Time
	lastShot     time.Time
	nextWander   time.Time
	moveBase     uint32
	moveBaseTick int32

	// The last player bullet that hit this bot: proof of an open line, see sight.go.
	seenBy   uint32
	seenAt   time.Time
	seenPos  message.Vec3 // the bot then
	seenFrom message.Vec3 // the shooter then
}

// allocBot creates a new AI bot on `team` (1 or 2) at `spawnPos` facing `face`.
func (m *Match) allocBot(team byte, spawnPos, face message.Vec3, nameIdx int) *botAgent {
	m.botSeq++
	idx := int(m.botSeq)
	slot := botSlotBase + m.botSeq
	entity := (uint32(team) << 24) | uint32(slot)
	repID := uint32(botRepIDBase + idx)
	name := botNames[(nameIdx)%len(botNames)]
	faction := byte(0)
	if team == 2 {
		faction = 1
	}

	yaw := math.Atan2(face.X, face.Z)
	info := joinPlayer{
		AccountID: botAccountIDBase + uint64(idx),
		EntityID:  entity,
		Name:      name,
		SpawnPos:  spawnPos,
		SpawnFace: face,
		Avatar:    102000004,
		Clothes:   []uint32{203000001, 204000001, 205000001, 211000000},
	}

	b := &botAgent{
		entity:     entity,
		slot:       slot,
		repID:      repID,
		team:       team,
		faction:    faction,
		info:       info,
		anchor:     spawnPos,
		pos:        spawnPos,
		targetPos:  spawnPos,
		yaw:        yaw,
		lastShot:   time.Now(),
		nextWander: time.Now().Add(time.Duration(1+rand.Intn(3)) * time.Second),
		moveBase:   1800000000 + uint32(idx*100000),
	}

	m.bots = append(m.bots, b)
	m.hp[entity] = m.settings.maxHP
	m.life[entity] = lifeAlive
	return b
}

func (m *Match) broadcastBotsJoin(newBots []*botAgent) {
	if len(newBots) == 0 {
		return
	}
	tick := m.serverTick()
	for _, b := range newBots {
		m.broadcastData(
			packet.CmdPlayerJoin,
			message.PlayerJoin(b.info, tick),
			fmt.Sprintf("cmd=101 AI_BOT ent=%#x team=%d name=%q pos=(%.1f,%.1f,%.1f)", b.entity, b.team, b.info.Name, b.pos.X, b.pos.Y, b.pos.Z),
		)
	}
	m.bindAll()
}

// csTeamSize is how many fighters each side gets: 4 in Clash Squad, 1 in Lone Wolf.
func (m *Match) csTeamSize() int {
	if m.isLoneWolf() {
		return 1
	}
	return csTargetTeamSize
}

// ensureCSBots fills both teams with AI bots (4v4, Lone Wolf 1v1) when MATCH_BOT=1.
func (m *Match) ensureCSBots() {
	if !cfg.matchBot || m.training || m.isTraining() || m.isBR() || m.botsSpawned {
		return
	}
	m.botsSpawned = true
	size := m.csTeamSize()

	var teamCount [3]int
	var teamAnchor [3]message.Vec3
	var teamFace [3]message.Vec3
	for _, p := range m.players {
		if p.team == 1 || p.team == 2 {
			teamCount[p.team]++
		}
	}

	// Use the REAL opposite CS arena spawn fences (Fence0 = team 1, Fence1 = team 2)
	// so enemy bots ALWAYS spawn on the enemy side instead of right next to the player.
	if m.arena.Fence0 != (message.Vec3{}) && m.arena.Fence1 != (message.Vec3{}) {
		teamAnchor[1] = m.arena.Fence0
		teamFace[1] = faceToward(m.arena.Fence0, m.arena.Fence1)
		teamAnchor[2] = m.arena.Fence1
		teamFace[2] = faceToward(m.arena.Fence1, m.arena.Fence0)
	} else {
		// Fallback if arena isn't set.
		for _, p := range m.players {
			if (p.team == 1 || p.team == 2) && teamAnchor[p.team] == (message.Vec3{}) {
				teamAnchor[p.team] = p.player.SpawnPos
				teamFace[p.team] = p.player.SpawnFace
			}
		}
		if teamAnchor[2] == (message.Vec3{}) && teamAnchor[1] != (message.Vec3{}) {
			teamAnchor[2] = message.Vec3{
				X: teamAnchor[1].X + teamFace[1].X*botSpawnOffset,
				Y: teamAnchor[1].Y,
				Z: teamAnchor[1].Z + teamFace[1].Z*botSpawnOffset,
			}
			teamFace[2] = faceToward(teamAnchor[2], teamAnchor[1])
		}
	}

	var spawned []*botAgent
	nameIdx := 0
	for _, team := range []byte{1, 2} {
		need := size - teamCount[team]
		for i := 0; i < need; i++ {
			angle := float64(i) * (2 * math.Pi / float64(need+1))
			offset := 2.2 + float64(i%2)*1.4
			pos := message.Vec3{
				X: teamAnchor[team].X + math.Cos(angle)*offset,
				Y: teamAnchor[team].Y,
				Z: teamAnchor[team].Z + math.Sin(angle)*offset,
			}
			b := m.allocBot(team, pos, teamFace[team], nameIdx)
			nameIdx++
			spawned = append(spawned, b)
		}
	}
	if len(spawned) > 0 {
		m.broadcastBotsJoin(spawned)
		log.Printf("[bots] filled %dv%d with %d AI bot(s)", size, size, len(spawned))
	}
}

// ensureBRBots spawns the AI opponents in a ring around the first landing, far enough away that the
// player can pick up a weapon before they arrive.
func (m *Match) ensureBRBots(center message.Vec3) {
	if !m.isBR() || !m.brWantsBots() || m.brBotsSpawned || len(m.players) == 0 {
		return
	}
	m.brBotsSpawned = true

	var spawned []*botAgent
	for i := 0; i < brBotCount; i++ {
		angle := (2 * math.Pi * float64(i) / float64(brBotCount)) + rand.Float64()*0.35
		dist := 70.0 + rand.Float64()*50.0
		pos := message.Vec3{
			X: center.X + math.Cos(angle)*dist,
			Y: center.Y,
			Z: center.Z + math.Sin(angle)*dist,
		}
		spawned = append(spawned, m.allocBot(brBotTeam, pos, faceToward(pos, center), i))
	}
	m.broadcastBotsJoin(spawned)
	log.Printf("[bots] BR spawned %d AI bot(s) around (%.1f,%.1f,%.1f)", len(spawned), center.X, center.Y, center.Z)
}

func (m *Match) resetBotsRound() {
	tick := m.serverTick()
	for i, b := range m.bots {
		if !m.isBR() && m.arena.Fence0 != (message.Vec3{}) && m.arena.Fence1 != (message.Vec3{}) {
			base := m.arena.Fence0
			face := faceToward(m.arena.Fence0, m.arena.Fence1)
			if b.team == 2 {
				base = m.arena.Fence1
				face = faceToward(m.arena.Fence1, m.arena.Fence0)
			}
			angle := float64(i) * (2 * math.Pi / 4.0)
			b.anchor = message.Vec3{
				X: base.X + math.Cos(angle)*2.2,
				Y: base.Y,
				Z: base.Z + math.Sin(angle)*2.2,
			}
			b.yaw = math.Atan2(face.X, face.Z)
		}
		b.pos = b.anchor
		b.targetPos = b.anchor
		b.firing = false
		face := message.Vec3{X: math.Sin(b.yaw), Y: 0, Z: math.Cos(b.yaw)}
		b.info.SpawnPos = b.pos
		b.info.SpawnFace = face
		m.life[b.entity] = lifeAlive
		m.hp[b.entity] = m.settings.maxHP
		// Re-emit cmd 101 PLAYER_JOIN so any bot killed in the previous round
		// (whose client pawn was destroyed by cmd 107 DEAD) re-materializes!
		m.broadcastData(
			packet.CmdPlayerJoin,
			message.PlayerJoin(b.info, tick),
			fmt.Sprintf("cmd=101 AI_BOT respawn ent=%#x team=%d name=%q pos=(%.1f,%.1f,%.1f)", b.entity, b.team, b.info.Name, b.pos.X, b.pos.Y, b.pos.Z),
		)
		m.tpSeq++
		m.broadcastData(
			packet.CmdTeleport,
			message.ForceTeleport(b.entity, m.tpSeq, b.pos, face, 0),
			fmt.Sprintf("cmd=145 AI_BOT reset ent=%#x -> (%.1f,%.1f,%.1f)", b.entity, b.pos.X, b.pos.Y, b.pos.Z),
		)
	}
	if len(m.bots) > 0 {
		m.bindAll()
	}
}

// encodeBotMoveEntryV2 builds the 25-byte cmd-1012 entry that FF 1.70.x ACTUALLY applies
// to remote pawns (cmd 1001 downstream is ignored on this build).
func encodeBotMoveEntryV2(b *botAgent, dirX, dirZ, speed float64, moving bool) message.MoveEntryV2 {
	pos := make([]byte, 12)
	binary.LittleEndian.PutUint32(pos[0:4], uint32(int32(b.pos.X*1000)))
	binary.LittleEndian.PutUint32(pos[4:8], uint32(int32(b.pos.Y*1000)))
	binary.LittleEndian.PutUint32(pos[8:12], uint32(int32(b.pos.Z*1000)))

	vel := make([]byte, 6)
	pose := message.PoseStanding
	if moving {
		binary.LittleEndian.PutUint16(vel[0:2], uint16(int16(dirX*speed*100)))
		binary.LittleEndian.PutUint16(vel[2:4], 0)
		binary.LittleEndian.PutUint16(vel[4:6], uint16(int16(dirZ*speed*100)))
		if speed >= botMoveSpeed {
			pose = message.PoseDashing
		}
	}

	deg := b.yaw * 180.0 / math.Pi
	for deg < 0 {
		deg += 360.0
	}
	for deg >= 360.0 {
		deg -= 360.0
	}
	yawByte := byte(deg * 255.0 / 360.0)

	return message.MoveEntryV2{
		Slot:      b.slot,
		Pos:       pos,
		Vel:       vel,
		BodyYaw:   yawByte,
		AimYaw:    yawByte,
		AimPitch:  128,
		MoveState: message.PhysWalking, // the physics state: 2 here means "parachuting", not running
		Flag:      pose,
		Platform:  0,
	}
}

// wallBetween reports whether a standing gloo wall covers the straight line between two points. Bot
// bullets exist only on the server, so without this a player behind a gloo wall would still be hit.
func (m *Match) wallBetween(a, b message.Vec3) bool {
	dx, dz := b.X-a.X, b.Z-a.Z
	length := math.Hypot(dx, dz)
	if length < 0.1 {
		return false
	}
	for _, w := range m.walls {
		if w.state == wallBroken || math.Abs(w.pos.Y-b.Y) > 4 {
			continue
		}
		along := ((w.pos.X-a.X)*dx + (w.pos.Z-a.Z)*dz) / length
		side := math.Abs((w.pos.X-a.X)*dz-(w.pos.Z-a.Z)*dx) / length
		if along > 0 && along < length && side < glooHalfWidth {
			return true
		}
	}
	return false
}

func (m *Match) stepBots(now time.Time) {
	if len(m.bots) == 0 || m.phase != phFight || m.roundOver || m.training {
		return
	}
	if now.Sub(m.lastBotTick) < botTickInterval {
		return
	}
	dt := now.Sub(m.lastBotTick).Seconds()
	if dt <= 0 || dt > 0.5 {
		dt = botTickInterval.Seconds()
	}
	m.lastBotTick = now

	matchTime := int32(time.Since(m.matchStart).Seconds() * 30)
	shooters := map[uint32]int{} // BR: bots currently firing at each player

	for _, b := range m.bots {
		if m.lifeOf(b.entity) != lifeAlive {
			b.firing = false
			continue
		}
		if b.firing && now.After(b.firingUntil) {
			b.firing = false
		}

		// Find nearest alive enemy human.
		var target *session
		bestDist := math.MaxFloat64
		for _, p := range m.players {
			if p.team == b.team || m.lifeOf(p.entityID) != lifeAlive || m.brInFlight(p) {
				continue
			}
			dx := float64(p.playerPos.X - b.pos.X)
			dz := float64(p.playerPos.Z - b.pos.Z)
			d := math.Hypot(dx, dz)
			if d < bestDist {
				bestDist = d
				target = p
			}
		}

		dirX, dirZ := math.Sin(b.yaw), math.Cos(b.yaw)
		speed := 0.0
		moving := false

		maxChase := math.MaxFloat64 // CS arena: always engage
		mayShoot := true
		if m.isBR() {
			maxChase = brBotEngageRange
			mayShoot = target != nil && now.Sub(target.brLandedAt) > brLandingGrace && shooters[target.entityID] < brBotShooters
		}

		if target != nil && bestDist <= maxChase {
			dx := float64(target.playerPos.X - b.pos.X)
			dz := float64(target.playerPos.Z - b.pos.Z)
			if bestDist > 0.01 {
				dirX = dx / bestDist
				dirZ = dz / bestDist
				b.yaw = math.Atan2(dirX, dirZ)
			}
			// Keep a distance with an open line; without one, come closer until there is no doubt.
			stop := botStopRangeMin
			if bestDist <= botStopRangeMin+1 && !m.botSees(b, target, now) {
				stop = sightTouch - 1
			}
			if bestDist > stop {
				speed = botMoveSpeed
				moving = true
				b.pos.X += dirX * speed * dt
				b.pos.Z += dirZ * speed * dt
				b.pos.Y = target.playerPos.Y
			}
			// Shoot back when in range!
			sees := mayShoot && bestDist <= botShootRange && m.botSees(b, target, now)
			if sees {
				shooters[target.entityID]++
			}
			if mayShoot && bestDist <= botShootRange && now.Sub(b.lastShot) >= botShotCooldown {
				b.lastShot = now
				b.firing = true
				b.firingUntil = now.Add(botFiringFlashDur)
				// ~40% accuracy so fights feel fair and fun; without an open line the shot always misses.
				if sees && rand.Float64() < 0.40 {
					dmg := uint16(botDamageMin + rand.Intn(botDamageMax-botDamageMin+1))
					m.applyDamage(target.entityID, b.entity, dmg, 2)
				}
			}
		} else {
			// Wander locally around anchor.
			if now.After(b.nextWander) || math.Hypot(float64(b.targetPos.X-b.pos.X), float64(b.targetPos.Z-b.pos.Z)) < 1.5 {
				if m.isBR() && target != nil { // drift toward the nearest player so the match comes together
					step := math.Min(brBotDrift, bestDist)
					to := faceToward(b.anchor, target.playerPos)
					b.anchor.X += to.X * step
					b.anchor.Z += to.Z * step
					b.anchor.Y += (target.playerPos.Y - b.anchor.Y) * step / math.Max(bestDist, 1)
				}
				ang := rand.Float64() * 2 * math.Pi
				r := 5.0 + rand.Float64()*14.0
				b.targetPos = message.Vec3{
					X: b.anchor.X + math.Cos(ang)*r,
					Y: b.anchor.Y,
					Z: b.anchor.Z + math.Sin(ang)*r,
				}
				b.nextWander = now.Add(time.Duration(3+rand.Intn(4)) * time.Second)
			}
			dx := float64(b.targetPos.X - b.pos.X)
			dz := float64(b.targetPos.Z - b.pos.Z)
			d := math.Hypot(dx, dz)
			if d > 0.5 {
				dirX = dx / d
				dirZ = dz / d
				b.yaw = math.Atan2(dirX, dirZ)
				speed = botWanderSpeed
				moving = true
				b.pos.X += dirX * speed * dt
				b.pos.Z += dirZ * speed * dt
				b.pos.Y += (b.targetPos.Y - b.pos.Y) * math.Min(1, speed*dt/d)
			}
		}

		// Broadcast bot movement via cmd 1012 (MoveBatchV2) — applied by FF 1.70.x!
		if b.moveBaseTick == 0 {
			b.moveBaseTick = matchTime
		}
		seq := b.moveBase + uint32(matchTime-b.moveBaseTick)
		entry := encodeBotMoveEntryV2(b, dirX, dirZ, speed, moving)
		payload := message.MoveBatchV2(matchTime, seq, []message.MoveEntryV2{entry})
		pkt := &packet.Packet{SendOption: packet.SendUnreliable, Cmd: packet.CmdClientPosV2, Flags: 0, Payload: payload}
		for _, recv := range m.players {
			if recv.out != nil {
				recv.out.send(pkt, "")
			}
		}
	}
}
