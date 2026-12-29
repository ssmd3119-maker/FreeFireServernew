package main

import (
	"testing"

	"libmadoka/match-server/message"
)

func TestRandomCrates(t *testing.T) {
	m := &Match{containers: map[uint16]*container{}}
	m.s = &session{match: m}
	kinds := map[uint32]bool{}
	for i := 0; i < 300; i++ {
		box := &container{id: 40000, ctype: message.ContainerDynamic}
		gun := rollGun()
		m.fillCrate(box, gun)
		if box.items[0].data != gun || box.items[1].data != weaponAmmo[gun] || box.items[1].count == 0 {
			t.Fatalf("crate without its gun and ammo: %+v", box.items)
		}
		for _, it := range box.items {
			kinds[it.data] = true
			if _, armor := armorSlot[it.data]; armor && it.runtime == 0 {
				t.Fatalf("armor %d has no durability", it.data)
			}
		}
	}
	for _, list := range [][]uint32{lootCommonGuns, lootRareGuns, lootEpicGuns, airDropGuns, lootPistols} {
		for _, g := range list {
			if weaponAmmo[g] == 0 || loadedMagFor(g, 0) == 0 {
				t.Fatalf("gun %d has no ammo type or clip", g)
			}
		}
	}
	for _, want := range []uint32{301, 302, 303, 304, 305, 306, medkitData, glooDataID, grenadeData} {
		if !kinds[want] {
			t.Errorf("item %d never appeared in 300 crates", want)
		}
	}
}

func TestPickedArmorIsWorn(t *testing.T) {
	m := &Match{containers: map[uint16]*container{}}
	s := &session{match: m, weapons: map[byte]csWeapon{}}
	m.s = s
	box := &container{id: 40000, ctype: message.ContainerDynamic, items: []lootItem{
		{unique: 1, data: 301, count: 1, runtime: 120},
		{unique: 2, data: 303, count: 1, runtime: 300},
		{unique: 3, data: 302, count: 1, runtime: 220},
		{unique: 4, data: glooDataID, count: 2},
	}}
	m.containers[box.id] = box

	s.takeLoot(1)
	if s.vestData != 301 || s.vestDur != 120 {
		t.Fatalf("vest not worn: %d/%d", s.vestData, s.vestDur)
	}
	s.takeLoot(2)
	if s.vestData != 303 || s.vestDur != 300 {
		t.Fatalf("better vest not worn: %d/%d", s.vestData, s.vestDur)
	}
	s.takeLoot(3) // weaker than the worn one
	if s.vestData != 303 {
		t.Fatalf("weaker vest replaced a better one")
	}
	if _, _, found := s.findLoot(3); !found {
		t.Fatal("the weaker vest should stay on the ground")
	}
	if _, _, found := s.findLoot(1); !found {
		t.Fatal("the replaced vest should be back on the ground")
	}
	s.takeLoot(4)
	if _, data, ok := s.equipAt(message.SlotBuilding); !ok || data != glooDataID {
		t.Fatal("gloo wall not in its slot")
	}
}
