package anticheat

// WeaponUnknown is passed when the held item is not a gun the server tracks (a grenade, a gloo wall).
const WeaponUnknown uint32 = 0xFFFFFFFF

type weaponClass int

const (
	classOther weaponClass = iota
	classMelee
	classShotgun
	classSMG
	classSniper
)

// weaponClassOf groups the game's weapon DataIDs. Same ids as weaponAmmo in the match server.
func weaponClassOf(id uint32) weaponClass {
	switch id {
	case 16, 17, 27, 34, 51, 52:
		return classMelee // not fists: "nothing in hand" can also be a switch the server has not heard of yet
	case 5, 20, 29, 41, 50, 86, 87, 119:
		return classShotgun
	case 7, 8, 13, 15, 32, 35, 43, 49, 58, 60, 62, 69, 73, 74, 88, 98, 120, 121, 124, 125:
		return classSMG
	case 4, 21, 45, 64, 65, 94, 128, 129:
		return classSniper
	}
	return classOther
}
