package main

import (
	"fmt"

	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

// brplane.go — the airdrop airplane, which flies past on its own with nothing inside.

// sendPlane makes every client fly an airdrop plane past pos.
func (m *Match) sendPlane(pos message.Vec3, seconds uint32) {
	m.broadcastData(packet.CmdAirDrop, message.AirDropStart(pos, seconds),
		fmt.Sprintf("cmd=154 plane past (%.0f,%.0f,%.0f) for %ds", pos.X, pos.Y, pos.Z, seconds))
}
