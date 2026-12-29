package message

import (
	"encoding/binary"
	"testing"
)

func TestAirDropStart(t *testing.T) {
	b := AirDropStart(Vec3{X: 1.5, Y: 150, Z: -2}, 57)
	le := binary.LittleEndian
	if len(b) != 17 || int32(le.Uint32(b)) != 1500 || int32(le.Uint32(b[4:])) != 150000 ||
		int32(le.Uint32(b[8:])) != -2000 || le.Uint32(b[12:]) != 57 || b[16] != 0 {
		t.Fatalf("wire form: %x", b)
	}
}
