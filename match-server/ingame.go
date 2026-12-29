package main

import (
	"fmt"
	"strconv"
	"time"

	"libmadoka/match-server/bus/pb"
)

// "In game" status for the friend list: ingame:<account> holds the game mode while the player is in a
// match. The gateway reads it and tells the friends (see src/tcp/presence.js). The key expires by itself
// when this server dies.
const (
	inGameTTL     = 45 * time.Second
	inGameRefresh = 15 * time.Second
)

func (m *Match) refreshInGame(now time.Time) {
	if eventBus == nil || (m.ended && !m.training) || now.Sub(m.inGameAt) < inGameRefresh {
		return
	}
	first := m.inGameAt.IsZero()
	m.inGameAt = now
	for _, p := range m.players {
		m.setInGame(p, inGameTTL, first)
	}
}

// markInGame changes the status of one player now.
func (m *Match) markInGame(p *session, in bool) {
	ttl := inGameTTL
	if !in {
		ttl = 10 * time.Millisecond
	}
	m.setInGame(p, ttl, true)
}

func (m *Match) setInGame(p *session, ttl time.Duration, tell bool) {
	if eventBus == nil || p.player.AccountID == 0 {
		return
	}
	eventBus.SetAsync(fmt.Sprintf("ingame:%d", p.player.AccountID), []byte(strconv.Itoa(int(p.player.GameMode))), ttl)
	if tell {
		eventBus.PublishPS("presence.changed", &pb.PlayerUpdated{AccountId: int64(p.player.AccountID)})
	}
}
