package main

import (
	"fmt"
	"log"
	"math"
	"time"

	"libmadoka/match-server/message"
	"libmadoka/match-server/packet"
)

// Random Battle Royale loot and the supply drops that keep arriving during a match. Item ids are the
// rows of protocol/ItemTable.csv.

var (
	lootCommonGuns = []uint32{3, 10, 20, 25, 15, 7, 11, 13}   // USP G18 M1873 M500 MP40 UMP M14 VSS
	lootRareGuns   = []uint32{2, 6, 12, 24, 8, 32, 5, 18, 28} // M4A1 AK SCAR FAMAS MP5 P90 M1014 SKS XM8
	lootEpicGuns   = []uint32{4, 14, 19, 26, 41, 21}          // AWM Groza M249 SVD M1887 Kar98k
	lootPistols    = []uint32{3, 9, 10, 25}
	airDropGuns    = []uint32{4, 14, 19, 26, 41}
)

const (
	grenadeData    = 601
	brAirDropEvery = 100 * time.Second
	brAirDropMax   = 4 // supply drops in one match, after the one at the first landing
)

func pickOne(list []uint32) uint32 { return list[spawnRand.Intn(len(list))] }

func chance(percent int) bool { return spawnRand.Intn(100) < percent }

// rollGun picks a ground gun: common 55%, rare 35%, epic 10%.
func rollGun() uint32 {
	switch n := spawnRand.Intn(100); {
	case n < 55:
		return pickOne(lootCommonGuns)
	case n < 90:
		return pickOne(lootRareGuns)
	}
	return pickOne(lootEpicGuns)
}

// rollArmor picks a level 1, 2 or 3 piece from the three ids given.
func rollArmor(one, two, three uint32) uint32 {
	switch n := spawnRand.Intn(100); {
	case n < 50:
		return one
	case n < 85:
		return two
	}
	return three
}

// fillCrate puts a gun and its ammo in the box, then a random mix of everything else.
func (m *Match) fillCrate(box *container, gun uint32) {
	add := func(data, count, runtime uint32) {
		box.items = append(box.items, lootItem{unique: m.nextUID(), data: data, count: count, runtime: runtime})
	}
	armor := func(data uint32) { add(data, 1, uint32(equipMaxDur[data])) }
	ammoFor := func(g uint32) uint32 {
		if a := weaponAmmo[g]; a != 0 {
			return a
		}
		return 201
	}

	add(gun, 1, loadedMagFor(gun, 0))
	add(ammoFor(gun), uint32(30+15*spawnRand.Intn(5)), 0)
	if weaponAmmo[gun] != 202 && chance(20) {
		pistol := pickOne(lootPistols)
		add(pistol, 1, loadedMagFor(pistol, 0))
		add(202, 30, 0)
	}
	if chance(55) {
		armor(rollArmor(301, 302, 303))
	}
	if chance(55) {
		armor(rollArmor(304, 305, 306))
	}
	if chance(65) {
		n := uint32(1 + spawnRand.Intn(3))
		add(medkitData, n, n)
	}
	if chance(30) {
		add(glooDataID, uint32(1+spawnRand.Intn(2)), 0)
	}
	if chance(20) {
		add(grenadeData, 1, 0)
	}
}

// addLootCrate places one ground crate built around the given gun.
func (m *Match) addLootCrate(loc message.Vec3, gun uint32) {
	box := &container{id: m.allocContainerID(), pos: loc, ctype: message.ContainerDynamic}
	m.fillCrate(box, gun)
	m.containers[box.id] = box
	m.sendCrate(box, "")
}

func (m *Match) sendCrate(box *container, label string) {
	pickups := make([]message.PickupItem, 0, len(box.items))
	for _, it := range box.items {
		pickups = append(pickups, it.pickupItem(box.id))
	}
	m.broadcastData(packet.CmdAddPickupList, message.AddPickupList(pickups, box.pos, box.ctype), label)
}

// fillAirDrop puts the best gear in a supply drop.
func (m *Match) fillAirDrop(box *container) {
	add := func(data, count, runtime uint32) {
		box.items = append(box.items, lootItem{unique: m.nextUID(), data: data, count: count, runtime: runtime})
	}
	gun := pickOne(airDropGuns)
	add(gun, 1, loadedMagFor(gun, 0))
	add(weaponAmmo[gun], 90, 0)
	add(303, 1, uint32(equipMaxDur[303]))
	add(306, 1, uint32(equipMaxDur[306]))
	add(medkitData, 3, 3)
	add(glooDataID, 2, 0)
	add(grenadeData, 2, 0)
}

// stepAirDrops sends another supply drop near a player on the ground every so often.
func (m *Match) stepAirDrops(now time.Time) {
	if !m.isBR() || m.airDropID == 0 || m.airDrops >= brAirDropMax {
		return
	}
	if m.lastAirDrop.IsZero() {
		m.lastAirDrop = now
		return
	}
	if now.Sub(m.lastAirDrop) < brAirDropEvery {
		return
	}
	var walkers []*session
	for _, p := range m.players {
		if p.brLanded && m.lifeOf(p.entityID) == lifeAlive {
			walkers = append(walkers, p)
		}
	}
	if len(walkers) == 0 {
		return
	}
	at := walkers[spawnRand.Intn(len(walkers))].playerPos
	angle, away := spawnRand.Float64()*2*math.Pi, 30+spawnRand.Float64()*30
	at.X += math.Cos(angle) * away
	at.Z += math.Sin(angle) * away
	m.airDrops++
	m.lastAirDrop = now
	log.Printf("[mm-br] supply drop %d of %d", m.airDrops, brAirDropMax)
	m.spawnAirDropAt(&at)
}

// takeArmor wears a picked-up vest or helmet when it is stronger than the one worn, and leaves the
// old piece on the ground with the durability it had left.
func (s *session) takeArmor(box *container, it lootItem, slot byte, pos message.Vec3) {
	dur := uint16(it.runtime)
	if dur == 0 {
		dur = equipMaxDur[it.data]
	}
	oldUID, oldData, worn := s.equipAt(slot)
	oldDur := uint16(s.slotRuntime(slot))
	if worn && oldDur >= dur {
		return // the worn piece is as good: the new one stays on the ground
	}
	before := s.equipSnapshot()
	removeItemFromContainer(box, it.unique)
	var out []outPkt
	if worn {
		out = s.removeTrackedItem(oldUID, out)
	}
	it.runtime = uint32(dur)
	s.trackItem(it)
	s.setEquip(slot, it.data, it.unique)
	s.equipArmor(it.data, slot)
	if slot == message.SlotVest {
		s.vestDur = dur
	} else {
		s.helmetDur = dur
	}
	out = append(out, outPkt{packet.CmdSyncInventory,
		message.SyncInventory(s.player.EntityID, []message.InvItem{{Unique: it.unique, Data: it.data, Count: 1, Runtime: it.runtime}}, nil,
			append([]message.Equipment(nil), s.equipment...), s.itemOnHand),
		fmt.Sprintf("cmd=174 SyncInventory (armor data=%d uid=%d)", it.data, it.unique), false})
	if worn {
		out = s.dropToGround(lootItem{unique: oldUID, data: oldData, count: 1, runtime: uint32(oldDur)}, pos, out)
	}
	out = s.removeFromGround(box, it, out)
	s.flush(out)
	s.broadcastEquipDiff(before)
}

// removeFromGround queues the packets that take a picked-up item (and its box, once empty) away.
func (s *session) removeFromGround(box *container, it lootItem, out []outPkt) []outPkt {
	out = append(out, outPkt{packet.CmdDelPickup,
		message.DelPickup(it.pickupItem(box.id), box.ctype),
		fmt.Sprintf("cmd=115 DelPickup uid=%d box=%d", it.unique, box.id), false})
	if len(box.items) == 0 {
		delete(s.match.containers, box.id)
		out = append(out, outPkt{packet.CmdDelContainer,
			message.DelContainer(box.id, box.ctype),
			fmt.Sprintf("cmd=228 DelContainer box=%d (empty)", box.id), false})
	}
	return out
}
