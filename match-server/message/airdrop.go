package message

// AirDropStart builds cmd 154 (OAHAIGAGIAJ). The client spawns a plane that flies past pos for the
// given number of seconds and then removes it (NFJPHMKKEBF::APNPDFBPHJP -> AirdropPlane::SetAirLine).
// The plane's line is pos plus two fixed offsets that differ in X and share the height above pos.
func AirDropStart(pos Vec3, seconds uint32) []byte {
	w := &Writer{}
	w.vec3i(r1000(pos.X), r1000(pos.Y), r1000(pos.Z)) // DEACEIFBHJK
	w.U32(seconds)
	w.U8(0)
	return w.B
}
