package main

// Process seam (MULTIPLAYER_PLAN.md Step 8). The MatchManager routes and reaps matches through the
// MatchHandle interface and mints them through a MatchFactory, so it never names the concrete match
// type. The only implementation today is the in-process *Match (methods below), built by localFactory.
// A future procMatch could run a match in its own OS process on its own UDP port behind the SAME
// interface, and the manager's join/reap logic would not change — that is the point of the seam.
//
// SCOPE: this abstracts the manager's ADMISSION + LIFECYCLE surface only. The gameplay hot path (a
// session's inbound packets -> its *Match mailbox via s.match, which is typed *Match) is still
// concrete, so actually placing a match out-of-process would additionally need a transport that
// forwards those packets to the match's process. That is deliberately left as future work; Step 8
// only fixes the manager boundary so the rest can follow without touching routing.

// MatchHandle is the manager's view of a match: can it take another player, claim a slot, and wire a
// player in. Reaping compares handles by identity, so it needs no method here.
type MatchHandle interface {
	canAdmit(s *session) bool     // same mode, not ended and below the roster cap
	reserve()                     // claim a roster slot (called under the manager lock)
	admit(s *session, fresh bool) // wire the player in; fresh == its first player (starts run())
}

// MatchFactory mints a fresh handle for a match's first player. Swapping the factory (local -> proc)
// is the single change needed to place new matches out-of-process; nothing in the manager moves.
type MatchFactory interface {
	create(first *session) MatchHandle
}

// localFactory makes in-process matches — the *Match implements MatchHandle directly.
type localFactory struct{}

func (localFactory) create(first *session) MatchHandle { return newMatch(first) }

// --- in-process MatchHandle: the *Match itself is the handle -----------------

// canAdmit gates the manager's join routing: a match takes a new player only while it is still gathering
// players — not ended, not yet STARTED (locked once it proceeds past waiting-for-players), and below the
// roster cap. Once m.started, latecomers fall through to a fresh match.
func (m *Match) canAdmit(s *session) bool {
	return !m.ended && !m.started && m.reserved < maxPlayers && m.key.accepts(keyOf(s.player))
}

// matchKey identifies what a match was created for. It is fixed at creation, so the manager can read
// it from the receive goroutine.
type matchKey struct {
	mapID, gameMode, matchMode uint32
	matchID                    uint64
	arranged                   bool // the lobby arranged the teams (custom room or lobby group)
}

func keyOf(p joinPlayer) matchKey {
	return matchKey{p.MapID, p.GameMode, p.MatchMode, p.MatchID, p.PreferTeam != 0}
}

// accepts: only players of the same mode share a match. Solo queuers of different match ids may be
// merged, but a match with arranged teams takes only its own players.
func (k matchKey) accepts(o matchKey) bool {
	if k.mapID != o.mapID || k.gameMode != o.gameMode || k.matchMode != o.matchMode {
		return false
	}
	return k.matchID == o.matchID || (!k.arranged && !o.arranged)
}

func (m *Match) reserve() { m.reserved++ }

// admit wires a joining player into this in-process match. The first player runs admitFirst inline
// (which starts run()); a later player's admit is enqueued onto the already-running loop and its
// inbound handlers route to that mailbox from now on (syncStarted).
func (m *Match) admit(s *session, fresh bool) {
	s.match = m
	if fresh {
		m.admitFirst(s)
		return
	}
	s.syncStarted = true
	s.enqueue(func() { m.admitLater(s) })
}
