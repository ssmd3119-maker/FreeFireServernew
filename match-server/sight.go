package main

import (
	"encoding/gob"
	"log"
	"math"
	"os"
	"path/filepath"
	"sync"
	"time"

	"libmadoka/match-server/message"
)

// Bots exist only on the server, and the server has no map geometry: it cannot know where a building
// stands. So a bot's bullet counts only when there is EVIDENCE that the line to the player is open:
//   - they are almost touching, or
//   - the player just hit that same bot (the game itself checked that line), or
//   - every step of the line was crossed before by a walking player or by a bullet that hit.
//
// Crossings between neighbouring map cells are remembered, not the cells themselves: people walk on
// both sides of a wall, but nobody crosses it. The knowledge is shared by all matches and kept on disk.
const (
	sightCell      = 2.0 // metres
	sightFloor     = 2.5 // metres of height that count as one floor
	sightStep      = 0.5
	sightTouch     = 5.0             // closer than this no evidence is needed
	sightProof     = 3 * time.Second // how long a hit proves the line
	sightProofBot  = 6.0             // ... unless the bot
	sightProofMan  = 2.5             // ... or the player moved further than this
	sightMaxStride = 3.0             // a longer step between two position updates is a teleport
	sightMaxCells  = 3000000
)

type sightMap struct {
	mu    sync.RWMutex
	open  map[uint64]struct{}
	dirty bool
}

var sight = &sightMap{open: map[uint64]struct{}{}}

func sightKey(mapID uint32, x, z, floor, dir int) uint64 {
	return uint64(mapID&0x3f)<<41 | uint64(dir)<<40 | uint64(uint8(int8(floor)))<<32 |
		uint64(uint16(int16(x)))<<16 | uint64(uint16(int16(z)))
}

// border is the key of the border between cell (x,z) and the cell one step away on one axis.
func border(mapID uint32, x, z, dx, dz, floor int) uint64 {
	if dx < 0 {
		x--
	}
	if dz < 0 {
		z--
	}
	dir := 0
	if dz != 0 {
		dir = 1
	}
	return sightKey(mapID, x, z, floor, dir)
}

// crossings calls visit for every cell border on the line a->b, until visit returns false. A diagonal
// step has two possible ways round the corner; both are handed over.
func crossings(a, b message.Vec3, visit func(x, z, dx, dz int, y float64) bool) {
	d := math.Sqrt((b.X-a.X)*(b.X-a.X) + (b.Y-a.Y)*(b.Y-a.Y) + (b.Z-a.Z)*(b.Z-a.Z))
	n := int(math.Ceil(d / sightStep))
	x, z := int(math.Floor(a.X/sightCell)), int(math.Floor(a.Z/sightCell))
	for i := 1; i <= n; i++ {
		t := float64(i) / float64(n)
		nx := int(math.Floor((a.X + (b.X-a.X)*t) / sightCell))
		nz := int(math.Floor((a.Z + (b.Z-a.Z)*t) / sightCell))
		if (nx != x || nz != z) && !visit(x, z, nx-x, nz-z, a.Y+(b.Y-a.Y)*t) {
			return
		}
		x, z = nx, nz
	}
}

func floorOf(y float64) int { return int(math.Floor(y / sightFloor)) }

// learn remembers that the straight line a->b is open.
func (sm *sightMap) learn(mapID uint32, a, b message.Vec3) {
	sm.mu.Lock()
	defer sm.mu.Unlock()
	if len(sm.open) >= sightMaxCells {
		return
	}
	add := func(k uint64) {
		if _, ok := sm.open[k]; !ok {
			sm.open[k] = struct{}{}
			sm.dirty = true
		}
	}
	crossings(a, b, func(x, z, dx, dz int, y float64) bool {
		f := floorOf(y)
		if dx != 0 {
			add(border(mapID, x, z, dx, 0, f))
			if dz != 0 {
				add(border(mapID, x+dx, z, 0, dz, f))
			}
		} else {
			add(border(mapID, x, z, 0, dz, f))
		}
		return true
	})
}

// known reports whether every border on the line a->b is known to be open.
func (sm *sightMap) known(mapID uint32, a, b message.Vec3) bool {
	sm.mu.RLock()
	defer sm.mu.RUnlock()
	has := func(x, z, dx, dz int, y float64) bool {
		for _, f := range [3]int{floorOf(y), floorOf(y - 1), floorOf(y + 1)} { // slopes and steps
			if _, ok := sm.open[border(mapID, x, z, dx, dz, f)]; ok {
				return true
			}
		}
		return false
	}
	clear := true
	crossings(a, b, func(x, z, dx, dz int, y float64) bool {
		switch {
		case dz == 0:
			clear = has(x, z, dx, 0, y)
		case dx == 0:
			clear = has(x, z, 0, dz, y)
		default:
			clear = has(x, z, dx, 0, y) && has(x+dx, z, 0, dz, y) || has(x, z, 0, dz, y) && has(x, z+dz, dx, 0, y)
		}
		return clear
	})
	return clear
}

func (sm *sightMap) load(file string) {
	f, err := os.Open(file)
	if err != nil {
		return
	}
	defer f.Close()
	var keys []uint64
	if err := gob.NewDecoder(f).Decode(&keys); err != nil {
		log.Printf("[sight] cannot read %s: %v", file, err)
		return
	}
	sm.mu.Lock()
	for _, k := range keys {
		sm.open[k] = struct{}{}
	}
	sm.mu.Unlock()
	log.Printf("[sight] %d open crossings loaded", len(keys))
}

func (sm *sightMap) save(file string) error {
	sm.mu.Lock()
	if !sm.dirty {
		sm.mu.Unlock()
		return nil
	}
	keys := make([]uint64, 0, len(sm.open))
	for k := range sm.open {
		keys = append(keys, k)
	}
	sm.dirty = false
	sm.mu.Unlock()
	tmp := file + ".tmp"
	f, err := os.Create(tmp)
	if err == nil {
		err = gob.NewEncoder(f).Encode(keys)
		if cerr := f.Close(); err == nil {
			err = cerr
		}
	}
	if err == nil {
		err = os.Rename(tmp, file)
	}
	if err != nil {
		sm.mu.Lock()
		sm.dirty = true
		sm.mu.Unlock()
	}
	return err
}

// keepSight loads the knowledge of earlier runs and saves new knowledge once a minute.
func keepSight() {
	file := os.Getenv("MATCH_SIGHT_FILE")
	if file == "" {
		file = filepath.Join("..", ".runtime", "sightlines.gob")
	}
	sight.load(file)
	go func() {
		for range time.Tick(time.Minute) {
			if err := sight.save(file); err != nil {
				log.Printf("[sight] save: %v", err)
			}
		}
	}()
}

// sightWalk learns from a player's own steps on foot.
func (s *session) sightWalk(pos message.Vec3, onFoot bool) {
	last, had := s.sightPos, s.sightOK
	s.sightPos, s.sightOK = pos, onFoot
	if !had || !onFoot || s.match == nil || s.match.phase != phFight {
		return
	}
	if d := math.Hypot(pos.X-last.X, pos.Z-last.Z); d <= sightMaxStride && math.Abs(pos.Y-last.Y) <= sightMaxStride {
		sight.learn(s.match.currentMapID(), last, pos)
	}
}

// sightHit learns from a player's bullet that hit a bot: the game found nothing between the two.
func (m *Match) sightHit(p *session, victim uint32, now time.Time) {
	for _, b := range m.bots {
		if b.entity != victim {
			continue
		}
		sight.learn(m.currentMapID(), p.playerPos, b.pos)
		b.seenBy, b.seenAt, b.seenPos, b.seenFrom = p.entityID, now, b.pos, p.playerPos
		return
	}
}

// botSees reports whether bot b may hit player p.
func (m *Match) botSees(b *botAgent, p *session, now time.Time) bool {
	apart := func(a, c message.Vec3) float64 { return math.Hypot(a.X-c.X, a.Z-c.Z) }
	if m.wallBetween(b.pos, p.playerPos) {
		return false
	}
	if apart(b.pos, p.playerPos) <= sightTouch && math.Abs(b.pos.Y-p.playerPos.Y) < sightFloor {
		return true
	}
	if b.seenBy == p.entityID && now.Sub(b.seenAt) < sightProof &&
		apart(b.pos, b.seenPos) < sightProofBot && apart(p.playerPos, b.seenFrom) < sightProofMan {
		return true
	}
	return sight.known(m.currentMapID(), b.pos, p.playerPos)
}
