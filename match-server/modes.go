package main

// Free Fire 1.70 GameMode and MatchMode constants verified verbatim against dumps/dump.cs.
const (
	GameModeNone              uint32 = 0
	GameModeBattleRoyale      uint32 = 1
	GameModeSpeedRoyale       uint32 = 2
	GameModeFateRoyale        uint32 = 3
	GameModeZombieSpeedRoyale uint32 = 4
	GameModeZombieGround      uint32 = 7
	GameModeJankenpon         uint32 = 9
	GameModeWinnerTakesAll    uint32 = 11
	GameModePurge             uint32 = 12
	GameModeReborn            uint32 = 13
	GameModeHookBrick         uint32 = 14
	GameModeCS                uint32 = 15
	GameModeBigHead           uint32 = 16
	GameModePumpkinSnatch     uint32 = 21
	GameModeThrowingKnife     uint32 = 22
	GameModeTraining          uint32 = 23
	GameModeTDM               uint32 = 24
	GameModeSnowman           uint32 = 25
	GameModeArmsRace          uint32 = 26
	GameModeBombMatch         uint32 = 27
	GameModeToken             uint32 = 28
	GameModeEscort            uint32 = 29
	GameModeReaper            uint32 = 30
	GameModeAttackOnHead      uint32 = 31
	GameModeControl           uint32 = 32
	GameModeBankNote          uint32 = 33
	GameModeTeamArmsRace      uint32 = 34
	GameModeADSpace           uint32 = 35
	GameModeStrikeOut         uint32 = 36
	GameModeWerewolves        uint32 = 37
	GameModeParty             uint32 = 38
	GameModeFourSymbols       uint32 = 39
	GameModeTutorialBR        uint32 = 40
	GameModeTutorialCS        uint32 = 41
	GameModeClanWar           uint32 = 42
	GameModeFightClub         uint32 = 43 // Lone Wolf (CrossRoad)
	GameModeRushingPets       uint32 = 44
	GameModeUGCParty          uint32 = 45
	GameModeUGC               uint32 = 46
	GameModeCombineWeapon     uint32 = 48
	GameModeLoneWolfStrikeOut uint32 = 49 // Lone Wolf (LabMap)
	GameModeLudo              uint32 = 50
	GameModeHappyFriday       uint32 = 51
	GameModeCSHardCore        uint32 = 52
	GameModeUGCCommon         uint32 = 53
	GameModePVEHyakki         uint32 = 101
	GameModePVESVZombie       uint32 = 102
)

const (
	MatchModeNone         uint32 = 0
	MatchModeCasual       uint32 = 1
	MatchModeRanking      uint32 = 2
	MatchModeRoom         uint32 = 3
	MatchModeChampionship uint32 = 4
	MatchModeTraining     uint32 = 5
	MatchModeCSRanking    uint32 = 6
	MatchModeCup          uint32 = 7
	MatchModeUGC          uint32 = 8
	MatchModePeriodic     uint32 = 9
	MatchModeUGCPlus      uint32 = 10
)

func isBRMode(gm uint32) bool {
	switch gm {
	case GameModeBattleRoyale, GameModeSpeedRoyale, GameModeFateRoyale,
		GameModeZombieSpeedRoyale, GameModeZombieGround, GameModePurge,
		GameModeReborn, GameModeTutorialBR:
		return true
	}
	return false
}

func isCSMode(gm uint32) bool {
	switch gm {
	case GameModeCS, GameModeTutorialCS, GameModeClanWar, GameModeCSHardCore:
		return true
	}
	return false
}

func isTDMMode(gm uint32) bool {
	switch gm {
	case GameModeTDM, GameModeArmsRace, GameModeTeamArmsRace, GameModeBigHead,
		GameModeThrowingKnife, GameModeControl, GameModeStrikeOut:
		return true
	}
	return false
}

func isBombMode(gm uint32) bool {
	return gm == GameModeBombMatch
}

func isLoneWolfMode(gm uint32) bool {
	return gm == GameModeFightClub || gm == GameModeLoneWolfStrikeOut
}

func isUGCMode(gm uint32) bool {
	return gm == GameModeUGCParty || gm == GameModeUGC || gm == GameModeUGCCommon
}

func isPVEMode(gm uint32) bool {
	return gm == GameModePVEHyakki || gm == GameModePVESVZombie
}

func isTrainingMode(gm, mapID uint32) bool {
	return mapID == 7 || gm == GameModeTraining
}

var gameModeNames = map[uint32]string{
	GameModeBattleRoyale:      "BATTLE_ROYALE",
	GameModeSpeedRoyale:       "SPEED_ROYALE",
	GameModeFateRoyale:        "FATE_ROYALE",
	GameModeZombieSpeedRoyale: "ZOMBIE_SPEED_ROYALE",
	GameModeZombieGround:      "ZOMBIE_GROUND",
	GameModePurge:             "PURGE",
	GameModeReborn:            "REBORN",
	GameModeCS:                "CLASH_SQUAD",
	GameModeBigHead:           "BIG_HEAD",
	GameModeThrowingKnife:     "THROWING_KNIFE",
	GameModeTraining:          "TRAINING",
	GameModeTDM:               "TDM",
	GameModeSnowman:           "SNOWMAN",
	GameModeArmsRace:          "ARMS_RACE",
	GameModeBombMatch:         "BOMB_MATCH",
	GameModeEscort:            "ESCORT",
	GameModeReaper:            "REAPER",
	GameModeControl:           "CONTROL",
	GameModeTeamArmsRace:      "TEAM_ARMS_RACE",
	GameModeStrikeOut:         "STRIKE_OUT",
	GameModeTutorialBR:        "TUTORIAL_BR",
	GameModeTutorialCS:        "TUTORIAL_CS",
	GameModeClanWar:           "CLAN_WAR",
	GameModeFightClub:         "LONE_WOLF",
	GameModeUGCParty:          "UGC_PARTY",
	GameModeUGC:               "UGC",
	GameModeLoneWolfStrikeOut: "LONE_WOLF_STRIKE_OUT",
	GameModeCSHardCore:        "CS_HARDCORE",
	GameModeUGCCommon:         "UGC_COMMON",
	GameModePVEHyakki:         "PVE_HYAKKI",
	GameModePVESVZombie:       "PVE_SV_ZOMBIE",
}

func gameModeName(gm uint32) string {
	if name, ok := gameModeNames[gm]; ok {
		return name
	}
	return "UNKNOWN"
}
