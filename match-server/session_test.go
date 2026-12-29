package main

import (
	"testing"
	"time"

	"libmadoka/match-server/packet"
)

func TestReapIdleSessions(t *testing.T) {
	gone, here := &session{out: newWriter(nil, nil, nil)}, &session{out: newWriter(nil, nil, nil)}
	gone.lastSeen.Store(time.Now().Add(-2 * sessionIdle).UnixNano())
	here.lastSeen.Store(time.Now().UnixNano())
	sessionsMu.Lock()
	sessions["gone"], sessions["here"] = gone, here
	sessionsMu.Unlock()
	defer func() { delete(sessions, "here"); here.out.stop() }()

	reapIdleSessions(time.Now())
	if sessions["gone"] != nil || sessions["here"] == nil {
		t.Fatal("only the silent client must be forgotten")
	}
	done := make(chan struct{})
	go func() { // a match that still writes to the player who left must not hang
		for i := 0; i < 2000; i++ {
			gone.out.sendRaw(nil)
		}
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("send blocks on a stopped writer")
	}
}

func TestInvalidTokenIsNobody(t *testing.T) {
	for _, tok := range []string{"", "a.b.c"} {
		if p, ok := resolvePlayer(tok); ok || p.AccountID != 0 {
			t.Fatalf("token %q accepted as account %d", tok, p.AccountID)
		}
	}
}

func TestMedkitsRunOut(t *testing.T) {
	s := &session{match: &Match{}}
	s.clientUIDs = map[uint32]lootItem{7: {unique: 7, data: medkitData, count: 1}}
	use := &packet.Packet{Payload: []byte{7, 0, 0, 0}}
	s.handleUseInventory(use)
	if !s.healActive || s.medkitsUsed != 1 {
		t.Fatal("the first medkit must heal")
	}
	s.healActive = false
	s.handleUseInventory(use)
	if s.healActive || s.medkitsUsed != 1 {
		t.Fatal("no medkit left, no heal")
	}
}
