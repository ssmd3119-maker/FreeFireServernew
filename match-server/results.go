package main

import (
	"encoding/json"
	"fmt"
	"log"
	"time"

	"libmadoka/match-server/bus/pb"
)

// Persistent match rewards (settlement) — DISTINCT from the in-match CS economy
// (startingCoins / p.coins, which buys weapons and never leaves the match). These
// credit the player's LOBBY account and are applied by the settlement worker
// (src/servers/settlement.js). Kept as simple constants for now; the worker records
// the full per-player result so the formula can move server-side later.
const (
	settleCoinPerKill = 50
	settleWinCoins    = 200
	settleXPPerKill   = 10
	settleWinXP       = 100
	settleLoseXP      = 40
)

// publishResult emits the durable match.result (per-player settlement) and match.ended
// events at match end. No-op when the bus is disabled (standalone). Fire-and-forget:
// Publish never blocks the match loop (see bus.Publish). The settlement worker is
// idempotent on (match_id, account_id), so an at-least-once redelivery can't double-credit.
func (m *Match) publishResult() {
	if eventBus == nil {
		return
	}
	matchID := m.matchIDString()
	players := append([]*pb.PlayerResult(nil), m.brLeft...)
	for _, p := range m.players {
		players = append(players, m.playerResult(p, p.team == m.winnerTeam, m.brPlacement(p)))
	}
	eventBus.Publish("match.result", &pb.MatchResult{MatchId: matchID, Players: players})
	eventBus.Publish("match.ended", &pb.MatchEnded{
		MatchId:    matchID,
		WinnerTeam: uint32(m.winnerTeam),
		DurationMs: time.Since(m.matchStart).Milliseconds(),
		EndType:    4, // normal CS match end (mirrors the cmd 103 endType)
	})
	log.Printf("[mm-udp] bus: published match.result match=%s players=%d winner=%d", matchID, len(players), m.winnerTeam)
}

// playerResult builds one player's settlement row. placement is only used in BR.
func (m *Match) playerResult(p *session, win bool, placement int) *pb.PlayerResult {
	kills := int32(m.kills[p.entityID])
	coins := kills * settleCoinPerKill
	xp := kills*settleXPPerKill + settleLoseXP
	if win {
		coins += settleWinCoins
		xp = kills*settleXPPerKill + settleWinXP
	}
	m.publishDetail(p, placement)
	return &pb.PlayerResult{
		AccountId:  int64(p.player.AccountID),
		Coins:      coins,
		Kills:      kills,
		Deaths:     int32(m.deaths[p.entityID]),
		Win:        win,
		Xp:         xp,
		Damage:     int32(m.damage[p.entityID]),
		RankPoints: m.brRankPoints(p, placement),
	}
}

// publishDetail stores the counters PlayerResult has no field for, where the settlement worker looks for
// them (Elite Pass missions, BR placement on the result screen).
func (m *Match) publishDetail(p *session, placement int) {
	if eventBus == nil {
		return
	}
	detail := map[string]int{
		"medkits":          p.medkitsUsed,
		"gloo_walls":       p.gloosPlaced,
		"shotgun_kills":    p.shotgunKills,
		"revives":          p.revives,
		"distance_m":       int(p.walked),
		"duration_seconds": int(time.Since(m.matchStart).Seconds()),
		"team":             int(p.team),
	}
	if m.isBR() {
		detail["placement"] = placement
		detail["participants"] = m.brParticipants()
		detail["survival_seconds"] = int(m.survival(p).Seconds())
		if p.player.MatchMode == 2 {
			detail["rank_score"], detail["battle_score"] = m.brRankParts(p, placement)
		}
	}
	raw, _ := json.Marshal(detail)
	eventBus.SetAsync(fmt.Sprintf("epmatch:%s:%d", m.matchIDString(), p.player.AccountID), raw, 2*time.Hour)
}

// survival is how long the player stayed alive in this match.
func (m *Match) survival(p *session) time.Duration {
	if t, ok := m.brDiedAt[p.entityID]; ok {
		return max(t.Sub(m.matchStart), 0)
	}
	return max(time.Since(m.matchStart), 0)
}

// keepResultOfLeaver stores the result of a player who leaves a running BR match, so an eliminated
// player who goes back to the lobby before the end still gets the ranked points.
func (m *Match) keepResultOfLeaver(p *session) {
	if !m.isBR() || m.ended || (m.phase != phFight && m.phase != phMatchEndPause) {
		return
	}
	win := m.winnerTeam != 0 && p.team == m.winnerTeam
	r := m.playerResult(p, win, m.brPlacement(p))
	if !win && m.lifeOf(p.entityID) != lifeDead {
		r.RankPoints = 0 // walked out alive: nothing earned
	}
	m.brLeft = append(m.brLeft, r)
}

// brRankPoints returns the BR ranked points for one player (0 outside ranked BR). The player's tier
// is not known here, so the Bronze formula is used: no point loss.
func (m *Match) brRankPoints(p *session, placement int) int32 {
	if !m.isBR() || p.player.MatchMode != 2 {
		return 0
	}
	rank, battle := m.brRankParts(p, placement)
	return int32(rank + battle)
}

func (m *Match) brRankParts(p *session, placement int) (rank, battle int) {
	return brRankedParts(RankBronze, placement, m.brParticipants(),
		int(m.kills[p.entityID]), int(m.damage[p.entityID]), int(m.survival(p).Seconds()))
}

// brParticipants is everybody who takes part in this BR match: humans (also those who left) and bots,
// counting bots that have yet to spawn.
func (m *Match) brParticipants() int {
	return len(m.players) + len(m.brLeft) + len(m.bots) + m.brBotsPending()
}

func (m *Match) brBotsPending() int {
	if m.brWantsBots() && !m.brBotsSpawned {
		return brBotCount
	}
	return 0
}

// brPlacement ranks a player: 1 + everybody who outlived them. A player on the winning team is 1st.
func (m *Match) brPlacement(p *session) int {
	if !m.isBR() || (m.winnerTeam != 0 && p.team == m.winnerTeam) {
		return 1
	}
	died, dead := m.brDiedAt[p.entityID]
	place := 1 + m.brBotsPending()
	outlived := func(entity uint32) {
		od, odead := m.brDiedAt[entity]
		if !odead || (dead && od.After(died)) {
			place++
		}
	}
	for _, o := range m.players {
		if o != p && o.team != p.team {
			outlived(o.entityID)
		}
	}
	for _, b := range m.bots {
		outlived(b.entity)
	}
	return place
}

// matchIDString is the shared match id used as the settlement idempotency key: the
// prepare_token `mid`, which the matchmaker gives every player it puts in this match.
// A tokenless manual test has mid 0 → synthesise a per-instance id so two local test
// matches don't collide on the ledger PK.
func (m *Match) matchIDString() string {
	for _, p := range m.players {
		if p.player.MatchID != 0 {
			return fmt.Sprintf("%d", p.player.MatchID)
		}
	}
	if m.s != nil && m.s.player.MatchID != 0 { // everybody has left: it is still the same match
		return fmt.Sprintf("%d", m.s.player.MatchID)
	}
	return fmt.Sprintf("%s-%d", cfg.nodeID, m.matchStart.UnixNano())
}
