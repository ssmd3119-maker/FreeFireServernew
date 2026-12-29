// Command simclient plays one Battle Royale match against a running match server the way the phone
// does: Waiting Island, scene switch on a new connection, airplane, skydive, parachute, landing, fight.
// It checks what the server sends at each step.
//
//	go run ./cmd/simclient -addr 127.0.0.1:10199 -secret <MATCH_JWT_SECRET> [-scenario fly|ground|die]
package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"net"
	"os"
	"sync"
	"time"

	"libmadoka/match-server/packet"
)

var (
	addr     = flag.String("addr", "127.0.0.1:10199", "match server")
	secret   = flag.String("secret", "dev-match-secret-change-me", "MATCH_JWT_SECRET")
	scenario = flag.String("scenario", "fly", "fly | end (stays seated to the end of the map) | netdrop (loses the network in the airplane) | eject (falls out at once) | ground (client never boards) | die (never fights back) | rounds (Clash Squad style: kill everybody each round) | roundslose")
	account  = flag.Uint64("account", 777000001, "account id")
	gameMode = flag.Int("mode", 1, "game_mode")
	matchMod = flag.Int("match", 2, "match_mode")
	matchID  = flag.Uint64("mid", uint64(time.Now().Unix()), "match id")
	key, _   = hex.DecodeString("00112233445566778899aabbccddeeff")
	failed   = false
)

func check(ok bool, what string, a ...any) {
	mark := "ok  "
	if !ok {
		mark, failed = "FAIL", true
	}
	fmt.Printf("%s %s\n", mark, fmt.Sprintf(what, a...))
}

func sign(claims map[string]any) string {
	enc := base64.RawURLEncoding.EncodeToString
	body, _ := json.Marshal(claims)
	head := enc([]byte(`{"alg":"HS256","typ":"JWT"}`)) + "." + enc(body)
	h := hmac.New(sha256.New, []byte(*secret))
	h.Write([]byte(head))
	return head + "." + enc(h.Sum(nil))
}

type client struct {
	conn       *net.UDPConn
	mu         sync.Mutex
	seq, order uint16
	got        chan *packet.Packet
	session    string
	orders     sync.Map // data order ids received
}

func dial() *client {
	ra, err := net.ResolveUDPAddr("udp", *addr)
	if err != nil {
		panic(err)
	}
	c, err := net.DialUDP("udp", nil, ra)
	if err != nil {
		panic(err)
	}
	cl := &client{conn: c, got: make(chan *packet.Packet, 4096)}
	go cl.read()
	return cl
}

func (c *client) read() {
	seen := map[uint16]bool{}
	buf := make([]byte, 65536)
	for {
		n, err := c.conn.Read(buf)
		if err != nil {
			close(c.got)
			return
		}
		p, err := packet.Decode(append([]byte(nil), buf[:n]...), key)
		if err != nil {
			continue
		}
		if packet.IsReliable(p.Cmd, p.SendOption) {
			ack := binary.LittleEndian.AppendUint16(nil, p.SeqID)
			c.send(packet.CmdAck, packet.SendUnreliable, append(ack, 0, 0, 0, 0))
			if seen[p.SeqID] {
				continue
			}
			seen[p.SeqID] = true
			if p.SendOption == packet.SendReliable {
				c.orders.Store(p.OrderID, true)
			}
		}
		c.got <- p
	}
}

func (c *client) send(cmd uint16, opt byte, payload []byte) {
	c.mu.Lock()
	defer c.mu.Unlock()
	p := &packet.Packet{SendOption: opt, Cmd: cmd, Payload: payload}
	if opt == packet.SendReliable {
		c.seq++
		p.SeqID, p.OrderID, p.Flags = c.seq, c.order, packet.FlagEncrypted
		c.order++
	}
	wire, err := p.Encode(key)
	if err != nil {
		panic(err)
	}
	c.conn.Write(wire)
}

func (c *client) wait(cmd uint16, d time.Duration) *packet.Packet {
	end := time.After(d)
	for {
		select {
		case p := <-c.got:
			if p == nil {
				return nil
			}
			if p.Cmd == cmd {
				return p
			}
		case <-end:
			return nil
		}
	}
}

func i32(b []byte) float64 { return float64(int32(binary.LittleEndian.Uint32(b))) / 1000 }
func f32(b []byte) float64 { return float64(math.Float32frombits(binary.LittleEndian.Uint32(b))) }

type vec struct{ x, y, z float64 }

type join struct {
	entity uint32
	pos    vec
	phys   byte
	pose   byte
	tick   uint32
}

func parseJoin(b []byte) join {
	j := join{entity: binary.LittleEndian.Uint32(b[16:])}
	o := 24 + int(binary.LittleEndian.Uint32(b[20:]))
	j.pos = vec{i32(b[o:]), i32(b[o+4:]), i32(b[o+8:])}
	j.phys, j.pose = b[o+19], b[o+20]
	return j
}

var sendSeq = uint32(1790000000)

func (c *client) move(entity uint32, p vec, velY float64, phys, pose byte) {
	b := binary.LittleEndian.AppendUint32(nil, entity)
	for _, v := range []float64{p.x, p.y, p.z} {
		b = binary.LittleEndian.AppendUint32(b, uint32(int32(v*1000)))
	}
	b = append(b, make([]byte, 10)...) // moveDir, targetDir
	b = binary.LittleEndian.AppendUint16(b, 0)
	b = binary.LittleEndian.AppendUint16(b, uint16(int16(velY*100)))
	b = binary.LittleEndian.AppendUint16(b, 0)
	b = append(b, phys, pose)
	b = append(b, make([]byte, 7)...) // aim, platform
	sendSeq += 3
	b = binary.LittleEndian.AppendUint32(b, sendSeq)
	c.send(packet.CmdClientPos, packet.SendUnreliable, b)
}

func (c *client) enter(tok string) {
	c.send(packet.CmdHello, packet.SendHello, nil)
	if h := c.wait(packet.CmdHello, 2*time.Second); h != nil {
		c.session = string(h.Payload[4 : 4+binary.LittleEndian.Uint32(h.Payload)])
	}
	c.send(packet.CmdJoinMatchPost, packet.SendReliable, append([]byte{0, 0, 0, 0}, tok...))
}

// comeBack is the phone after a network change: a new address, the same stream.
func (c *client) comeBack() *client {
	n := dial()
	n.seq, n.order, n.session = c.seq, c.order, c.session
	c.orders.Range(func(k, v any) bool { n.orders.Store(k, v); return true })
	hello := append(binary.LittleEndian.AppendUint32(nil, uint32(len(c.session))), c.session...)
	for i := 0; i < 3; i++ { // it repeats itself
		n.send(packet.CmdReconnect, packet.SendHello, hello)
	}
	return n
}

func (c *client) missing() (gaps, last int) {
	have := map[int]bool{}
	c.orders.Range(func(k, _ any) bool { o := int(k.(uint16)); have[o] = true; last = max(last, o); return true })
	for i := 0; i < last; i++ {
		if !have[i] {
			gaps++
		}
	}
	return gaps, last
}

func main() {
	flag.Parse()
	tok := sign(map[string]any{"aid": *account, "name": "SIM", "mid": *matchID, "map_id": 1, "game_mode": *gameMode, "match_mode": *matchMod,
		"iat": time.Now().Unix(), "exp": time.Now().Add(time.Hour).Unix()})

	a := dial()
	a.enter(tok)
	p := a.wait(packet.CmdPlayerJoin, 3*time.Second)
	if p == nil {
		check(false, "no cmd 101 on the Waiting Island")
		os.Exit(1)
	}
	me := parseJoin(p.Payload)
	check(me.phys == 0, "Waiting Island: joined standing, entity %#x", me.entity)
	if *scenario == "rounds" || *scenario == "roundslose" { // no scene switch in these modes
		playRounds(a, me)
		return
	}
	stop := make(chan bool)
	go func() {
		for {
			select {
			case <-stop:
				return
			case <-time.After(300 * time.Millisecond):
				a.move(me.entity, me.pos, 0, 0, 0)
			}
		}
	}()
	check(a.wait(packet.CmdBattleStart, 45*time.Second) != nil, "cmd 110 BattleStart")
	close(stop)
	a.conn.Close()

	time.Sleep(time.Second)
	b := dial()
	b.enter(tok)
	p = b.wait(packet.CmdJoinMatchRes, 3*time.Second)
	if p == nil {
		check(false, "no cmd 100 after the scene switch")
		os.Exit(1)
	}
	f := p.Payload[4+8+8+8+4+1+4+2+4+4:]
	dur := float64(binary.LittleEndian.Uint16(f))
	start, end := vec{i32(f[2:]), i32(f[6:]), i32(f[10:])}, vec{i32(f[14:]), i32(f[18:]), i32(f[22:])}
	check(f32(f[30:]) > 10, "the client never throws a passenger out by itself (end jump %.0f)", f32(f[30:]))
	check(dur > 30 && start.y > 200 && start != end, "route %.0fs %v -> %v jump %.2f..%.2f", dur, start, end, f32(f[26:]), f32(f[30:]))
	p = b.wait(packet.CmdPlayerJoin, 6*time.Second) // the seat follows once the battle scene is current
	if p == nil {
		check(false, "no cmd 101 after the scene switch")
		os.Exit(1)
	}
	me = parseJoin(p.Payload)
	check(me.phys == 3 && me.pos == start, "seated in the airplane: phys=%d pos=%v", me.phys, me.pos)

	// Loading: the clock must stay at 0.
	time.Sleep(2 * time.Second)
	var clock float64
	drain := func(d time.Duration, each func(*packet.Packet)) {
		end := time.After(d)
		for {
			select {
			case p := <-b.got:
				if p == nil {
					return
				}
				if p.Cmd == packet.CmdSyncServerTime {
					clock = float64(binary.LittleEndian.Uint32(p.Payload)) * 0.033
				}
				each(p)
			case <-end:
				return
			}
		}
	}
	gri, alive, joins := 0, 0, map[uint32]join{}
	var tele []join
	var over *packet.Packet
	zoneBeforeTakeoff, zones := 0, 0
	each := func(p *packet.Packet) {
		switch p.Cmd {
		case packet.CmdGRISync:
			if len(p.Payload) > 3 && p.Payload[3] == 0 { // field 0: the alive counter
				alive = int(p.Payload[4])
			} else {
				gri++
			}
		case packet.CmdSafeZoneChange:
			zones++
		case packet.CmdPlayerJoin:
			j := parseJoin(p.Payload)
			joins[j.entity] = j
		case packet.CmdClientPosV2: // where the others walk
			for b := p.Payload[6:]; len(b) >= 25+4; b = b[25:] {
				for e, j := range joins {
					if byte(e) == b[0] {
						j.pos = vec{i32(b[1:]), i32(b[5:]), i32(b[9:])}
						joins[e] = j
					}
				}
			}
		case packet.CmdTeleport:
			b := p.Payload
			tele = append(tele, join{entity: binary.LittleEndian.Uint32(b), pos: vec{i32(b[8:]), i32(b[12:]), i32(b[16:])}, phys: b[32], pose: b[33]})
		case packet.CmdMatchEnd:
			over = p
		}
	}
	drain(300*time.Millisecond, each)
	zoneBeforeTakeoff = zones
	check(clock == 0, "clock held at 0 while loading (%.2f)", clock)
	check(zoneBeforeTakeoff == 0, "no safe zone before take-off")

	step := func(p vec, velY float64, phys, pose byte) {
		b.move(me.entity, p, velY, phys, pose)
		drain(200*time.Millisecond, each)
	}
	at := func(t float64) vec {
		r := t / dur
		return vec{start.x + (end.x-start.x)*r, start.y, start.z + (end.z-start.z)*r}
	}
	pos := at(0)
	ground := 5.0
	if *scenario == "eject" { // what the phone did: out of the airplane on its first frame
		for i := 0; i < 50 && len(tele) == 0; i++ {
			pos.y -= 2
			step(pos, -11, 4, 5)
		}
		// behind and a little under the airplane (35 m, 4 m), so the camera has it in front
		tail := at(0)
		if l := math.Hypot(end.x-start.x, end.z-start.z); l > 0 {
			tail = vec{tail.x - (end.x-start.x)/l*35, tail.y - 4, tail.z - (end.z-start.z)/l*35}
		}
		check(len(tele) > 0 && tele[0].phys == 4 && math.Hypot(tele[0].pos.x-tail.x, tele[0].pos.z-tail.z) < 1 && math.Abs(tele[0].pos.y-tail.y) < 1,
			"carried from the start of the route: %+v", tele)
		for i := 0; i < 40; i++ {
			pos = tele[len(tele)-1].pos
			step(pos, -11, 4, 5)
		}
		last := tele[len(tele)-1].pos
		check(len(tele) > 20 && last != start && clock > 4, "flown along the route: %d moves, now %v", len(tele), last)
		for i := 0; i < 5; i++ {
			step(tele[len(tele)-1].pos, -45, 4, 5)
		}
		n := len(tele)
		for i := 0; i < 5; i++ {
			step(last, -45, 4, 5)
		}
		check(len(tele) == n, "a dive ends the carried flight (%d moves after)", len(tele)-n)
		pos = tele[len(tele)-1].pos
		tele = nil
	}
	if *scenario == "ground" {
		pos = vec{30.6, 0, 8.1} // what the phone did before: standing on the ground at the origin
		for i := 0; i < 45 && len(tele) == 0; i++ {
			step(pos, 0, 0, 0)
		}
		check(len(tele) == 1 && tele[0].phys == 4 && tele[0].pose == 5 && tele[0].pos.y > 200, "client that skipped the airplane is dropped from it: %+v", tele)
		if len(tele) > 0 {
			pos = tele[0].pos
		}
	} else {
		for i := 0; i < 25 && clock == 0; i++ {
			step(pos, 0, 3, 0)
		}
		t0 := time.Now()
		for time.Since(t0) < 6*time.Second {
			pos = at(clock)
			step(pos, 0, 3, 0)
		}
		check(clock > 4 && (clock < 8 || *scenario == "eject"), "clock runs after take-off (%.1f)", clock)
		check(zones == 1, "safe zone sent at take-off (%d)", zones)
		check(len(tele) == 0, "nobody is teleported in the airplane")
	}
	check(gri == 0, "no ground phase while seated (%d)", gri)
	check(alive == 7, "alive counter shows the player and the bots to come (%d)", alive)
	if *scenario == "netdrop" {
		_, before := b.missing()
		b.conn.Close()
		time.Sleep(12 * time.Second)
		b = b.comeBack()
		h := b.wait(packet.CmdHello, 2*time.Second)
		check(h != nil, "reconnect answered")
		was := clock
		drain(2*time.Second, each)
		gaps, last := b.missing()
		check(gaps == 0, "nothing lost while away: orders %d -> %d, %d missing", before, last, gaps)
		check(clock > was+10, "the match goes on: clock %.1f -> %.1f", was, clock)
		pos = at(clock)
	}
	if *scenario == "end" {
		for i := 0; i < 400 && len(tele) == 0; i++ {
			pos = at(clock)
			step(pos, 0, 3, 0)
		}
		r := clock / dur
		check(len(tele) == 1 && tele[0].phys == 4 && tele[0].pose == 5 && r > 0.92 && r < 1.05, "dropped at the end of the map: route %.0f%% %+v", r*100, tele)
		if len(tele) > 0 {
			pos = tele[0].pos
		}
	}
	for pos.y > 90 {
		pos.y -= 12
		step(pos, -60, 4, 5)
	}
	for pos.y > ground+4 {
		pos.y -= 4
		step(pos, -8, 2, 0)
	}
	check(gri == 0 && len(joins) == 0, "no ground phase and no bots in the air (gri=%d bots=%d)", gri, len(joins))
	pos.y = ground
	for i := 0; i < 5; i++ {
		step(pos, 0, 0, 0)
	}
	near := math.Inf(1)
	for _, j := range joins {
		near = math.Min(near, math.Hypot(j.pos.x-pos.x, j.pos.z-pos.z))
	}
	check(gri > 0, "ground phase after landing (%d)", gri)
	check(len(joins) == 6 && near > 60, "6 bots, nearest %.0fm", near)
	for e := range joins {
		check(e>>24 == 3, "bot %#x is an enemy", e)
	}
	if *scenario == "die" {
		t0 := time.Now()
		for over == nil && time.Since(t0) < 4*time.Minute {
			step(pos, 0, 0, 0)
		}
		check(over != nil, "died after %.0fs on the ground", time.Since(t0).Seconds())
		if over != nil {
			r := binary.LittleEndian.Uint16(over.Payload[1:])
			check(over.Payload[0] == 2 && r == 7, "result: type=%d place=%d of 7", over.Payload[0], r)
		}
	} else {
		targets := []uint32{}
		for e := range joins {
			targets = append(targets, e)
		}
		for _, e := range targets {
			d := binary.LittleEndian.AppendUint32(nil, e)
			d = binary.LittleEndian.AppendUint16(d, 200)
			d = append(d, 0, 0, 0, 2)
			d = binary.LittleEndian.AppendUint32(d, me.entity)
			for i := 0; i < 2; i++ {
				pos = joins[e].pos
				pos.x += 2
				step(pos, 0, 0, 0)
				b.send(packet.CmdTakeDamage, packet.SendReliable, append(d, make([]byte, 16)...))
				drain(200*time.Millisecond, each)
			}
		}
		drain(3*time.Second, each)
		check(over != nil, "match ends when every bot is dead")
		if over != nil {
			check(over.Payload[1] == 1, "result: place=%d", over.Payload[1])
		}
	}
	if failed {
		os.Exit(1)
	}
}

// playRounds plays a round-based mode (Clash Squad, Lone Wolf, TDM) until the match-end packet.
func playRounds(b *client, me join) {
	bots, dead := map[uint32]vec{}, map[uint32]bool{}
	mates, rounds, kills := map[uint32]bool{}, 0, 0
	pos := me.pos
	start := time.Now()
	tick := time.NewTicker(200 * time.Millisecond)
	for time.Since(start) < 15*time.Minute {
		select {
		case p := <-b.got:
			switch {
			case p == nil:
				check(false, "connection closed by the server")
				os.Exit(1)
			case p.Cmd == packet.CmdPlayerJoin:
				if j := parseJoin(p.Payload); j.entity>>24 != me.entity>>24 {
					bots[j.entity], dead[j.entity] = j.pos, false
				} else if j.entity != me.entity {
					mates[j.entity] = true
				}
			case p.Cmd == packet.CmdTeleport:
				e, at := binary.LittleEndian.Uint32(p.Payload), vec{i32(p.Payload[8:]), i32(p.Payload[12:]), i32(p.Payload[16:])}
				if e == me.entity {
					pos = at
				} else if _, ok := bots[e]; ok {
					bots[e], dead[e] = at, false
				}
			case p.Cmd == packet.CmdClientPosV2:
				for d := p.Payload[6:]; len(d) >= 25+4; d = d[25:] {
					for e := range bots {
						if byte(e) == d[0] {
							bots[e] = vec{i32(d[1:]), i32(d[5:]), i32(d[9:])}
						}
					}
				}
			case p.Cmd == packet.CmdDead:
				if e := binary.LittleEndian.Uint32(p.Payload); e>>24 != me.entity>>24 {
					dead[e] = true
					kills++
				}
			case p.Cmd == packet.CmdCSRoundResult:
				rounds++
				for e := range dead {
					dead[e] = false
				}
			case p.Cmd == packet.CmdMatchEnd:
				rank := binary.LittleEndian.Uint16(p.Payload[1:])
				check(true, "match over after %.0fs: rounds shown=%d enemies=%d teammates=%d kills=%d", time.Since(start).Seconds(), rounds, len(bots), len(mates), kills)
				check((rank == 1) == (*scenario == "rounds"), "result: type=%d rank=%d", p.Payload[0], rank)
				time.Sleep(500 * time.Millisecond)
				if failed {
					os.Exit(1)
				}
				return
			}
		case <-tick.C:
			if *scenario == "rounds" {
				for e, at := range bots {
					if !dead[e] {
						pos = vec{at.x + 1.5, at.y, at.z}
						b.move(me.entity, pos, 0, 0, 0)
						d := binary.LittleEndian.AppendUint32(nil, e)
						d = binary.LittleEndian.AppendUint16(d, 200)
						d = append(d, 0, 0, 0, 2)
						d = binary.LittleEndian.AppendUint32(d, me.entity)
						b.send(packet.CmdTakeDamage, packet.SendReliable, append(d, make([]byte, 16)...))
						break
					}
				}
			}
			b.move(me.entity, pos, 0, 0, 0)
		}
	}
	check(false, "no match end after 15 minutes (rounds=%d kills=%d enemies=%d)", rounds, kills, len(bots))
	os.Exit(1)
}
