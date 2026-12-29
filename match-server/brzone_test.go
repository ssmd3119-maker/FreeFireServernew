package main

import (
	"testing"
	"time"

	"libmadoka/match-server/message"
)

// Every safe circle must lie inside the one before it, and the whole schedule must play out.
func TestBRZoneCircles(t *testing.T) {
	m, p := brMatch(1)
	m.startZone()
	p[0].brLanded = false // no damage: only the circles are checked here
	now := time.Now()
	for i := range defaultBRZonePhases {
		if m.brZonePhaseIdx != i {
			t.Fatalf("phase %d, want %d", m.brZonePhaseIdx, i)
		}
		if d := dist2D(m.zoneCenter, m.zoneNext); d > m.zoneOuterR-m.zoneInnerR+0.01 {
			t.Fatalf("phase %d: next circle leaves this one (%.0fm apart, radii %.0f and %.0f)", i, d, m.zoneOuterR, m.zoneInnerR)
		}
		phase := defaultBRZonePhases[i]
		now = m.zoneWaitEnd
		m.stepZone(now)
		if !m.zoneShrink {
			t.Fatalf("phase %d did not start shrinking", i)
		}
		now = m.zoneShrinkStart.Add(phase.ShrinkDur + time.Millisecond)
		m.stepZone(now)
	}
	a, b := message.Vec3{X: 0}, message.Vec3{X: 100}
	if got := lerpCenter(a, b, 30*time.Second, time.Minute); got.X != 50 {
		t.Errorf("half way centre = %.0f, want 50", got.X)
	}
}

// The route changes from match to match, and the first blue circle is wide enough to hold it and the
// first safe circle, but no wider than the map.
func TestBRRouteAndFirstCircle(t *testing.T) {
	for id := range brMaps {
		info := GetBRMapInfo(id)
		first := info.ZonePhases[0]
		if info.OuterRadius > 1100 || info.OuterRadius < first.InnerR+brFirstCircleDrift {
			t.Errorf("map %d: first blue circle radius %.0f", id, info.OuterRadius)
		}
		quadrants := map[[2]bool]bool{}
		for i := 0; i < 200; i++ {
			f := newBRFlightLine(id)
			quadrants[[2]bool{f.End.X > f.Start.X, f.End.Z > f.Start.Z}] = true
			for _, end := range []message.Vec3{f.Start, f.End} {
				if d := dist2D(info.Center, end); d > info.OuterRadius {
					t.Fatalf("map %d: route end %.0fm out, blue circle is %.0fm", id, d, info.OuterRadius)
				}
			}
		}
		if len(quadrants) != 4 {
			t.Errorf("map %d: routes head only %d of 4 ways", id, len(quadrants))
		}
	}
}
