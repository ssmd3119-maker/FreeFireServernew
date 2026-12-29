# Free Fire 1.70 `dump.cs` & `libil2cpp.so.c.gz` Complete Protocol Gap Report

**Sources analyzed:** `dumps/dump.cs` (**587,082 lines**) & `dumps/libil2cpp.so.c.gz` (**137 MB** decompiled C, compressed to 14 MB)  
**Baseline commit:** `35d3991`

---

## 1. Key Protocol Enums Extracted from `dump.cs`

| Enum | Line | Entries | Notes |
| :--- | ---: | ---: | :--- |
| `ServiceMessageTypeHTTP` | `257846` | **548** | Full HTTP API command table (`LogEvent=0` .. `HurricaneB` `545`) |
| `EventID` | `115653` | **1,598** | Client internal UI/game event IDs |
| `TransReason` | `220968` | **150** | Economy transaction reason codes |
| `EPChallenge_Condition_Type` | `246917` | **73** | Elite Pass mission condition types |
| `ErrorCode` (`GarenaMSDK`) | `100808` | **68** | SDK error codes (`SUCCESS=0`, `APP_NOT_INSTALLED=2000`, ...) |
| `ErrCode` (Group) | `261390` | **56** | Group TCP error codes |
| `GameMode` | `267535` | **51** | All game modes |
| `ErrCode` (Room) | `265428` | **43** | Custom room TCP error codes |
| `ErrCode` (Matchmaking) | `264044` | **38** | Matchmaking TCP error codes |
| `MatchMode` | `267511` | **12** | `CASUAL=1, RANKING=2, ROOM=3, CHAMPIONSHIP=4, TRAINING=5, CSRANKING=6, CUP=7, UGC=8, PERIODIC=9, UGC_PLUS=10` |
| `ECustomRoomSetting` / `Setting2` / `GameSetting` | `412364` | **24 / 14 / 26** | Custom room bitflags and sliders |
| `ClanUserChangeType` | `224815` | **18** | Clan membership event enum |
| `AccountPlatform` / `PlatformType` | `100888` / `221421` | **10 / 14** | `Garena=1, Facebook=3, Guest=4, VK=5, Huawei=7, Google=8, Apple=10, Twitter=11` |
| `Role` | `221464` | **11** | Player role flags |
| `BanReason` | `221487` | **5** | Account ban reason enum |

---

## 2. Server Coverage Summary

| Layer | Total in `dump.cs` / Spec | Dedicated Handlers Before | Newly Added (Batch 1 + 2 + 3) | Remaining (via fallback / intentional) |
| :--- | ---: | ---: | ---: | ---: |
| **HTTP (`ServiceMessageTypeHTTP`)** | **548** | **224** | **+299** (**`523/548` = 95.4%**; `539` total dedicated entries) | **25** *(1 debug bypass, 1 log sink, 15 paid billing/minting, 8 untyped `NO-EPMAP` — see §4)* |
| **TCP (`EProtocol.Proto`)** | 33 | 7 client req protocols (`MATCHMAKING`, `GROUP`, `ROOM`, `PRESENCE`, `CHANNEL`, `MTP`, `CHAT`) | **`RECONNECTION` (17)** (`CHECK`, `CLEAR`, `GAMEINFO`, `ROOMINFO`) | Server→client push protocols (`STATS`, `FRIEND`, `MAIL`, `CLAN`, `ANTIADDICTION`, etc.) |
| **UDP (`match-server/`)** | `dump.cs` `OPNCEEBBMJH` (526 `RUDP_*` names) | **96** `Cmd*` constants, all `go test ./...` **PASS** | **+19** verified `RUDP_*` constants + **`modes.go`** (`GameMode`/`MatchMode` enums, `isBRMode`/`isCSMode`/`isTDMMode`/`isBombMode`/`isUGCMode`/`isPVEMode`) + `modes_test.go` | Full server-authoritative simulation for vehicles, Bomb Squad timers, ArmsRace progression, PVE/Zombie AI, and client-side-only physics/UI |
| **Auth (`GarenaMSDK`)** | Native SDK | Social exchange + Discord/email | **Guest login** (`/oauth/guest/register` & `/oauth/guest/token/grant`, `AUTH_ALLOW_GUEST`) | Optional real third-party OAuth verification |

---

## 3. Newly Implemented Handlers (From `dump.cs` + `proto.proto`)

All request/response message schemas and field names were verified verbatim against `protocol/protos/proto.proto` (note `AllFreeFireEndpoints.js` marks `fallback: true`, so dedicated handlers take priority automatically):

### Batch 1 (`39a413f`, 18 new files + `_shared.js` & `GetFriend.js`)
- **Cloud Settings & Privacy:** `QueryOrUploadSettingsInfo`, `QueryOrDownloadSettingsInfo`, `SetHideMyLobbyInPrefers`
- **Social, Blocklist, Aliases & Star Friends:** `BlockPlayer`, `CancelBlock`, `GetBlockedIDs`, `GetBlockList`, `SetFriendAlias`, `RemoveFriendAlias`, `DeclineAllFriendRequests`, `AddStarFriend`, `RemoveStarFriend`, `GetFriend` (updated)
- **Profile, Avatars, Cosmetics & Heroic History:** `ChoosePin`, `ChooseRankingCards`, `SetVehicleDisplay`, `GetHideAvatar`, `GetHeroicInfo`, `BatchGetSelectedProfiles`

### Batch 2 (`839ac13`, 9 new HTTP modules = **145 endpoints** + TCP `RECONNECTION` = **4 subcommands**)
- **`src/handlers/SpecialFriendsEndpoints.js` (7):** `GetSpecialFriendsState`, `GetSpecialFriendList`, `GetAccountSpecialFriendApps`, `DeclineSpecialFriendRequest`, `CallbackDismissSpecialFriendRequest`, `RegisterAsMentor`, `FriendInvite`
- **`src/handlers/ChummyEndpoints.js` (18):** Special relation & Chummy (mentor/student) lifecycle
- **`src/handlers/TeamCupEndpoints.js` (34 total after Batch 3):** Full Team lifecycle (17, Redis hash `ff:teams` w/ in-memory fallback), Championship (5), and Cup Team core (12, Redis hash `ff:cup_teams`)
- **`src/handlers/CupTeamExtrasEndpoints.js` (11):** Cup Team applicants, invites, approve/decline, member removal, ticket toggle, reward hook
- **`src/handlers/StoresVipEndpoints.js` (14):** Store/VIP/bundle/gift-rank info & ownership-checked `OpenBundle` / `OpenOptionalBundle`
- **`src/handlers/ProgressionAwakenEndpoints.js` (14):** Weapon skin upgrade, avatar awaken tasks/comics, legend clothes, PVE primary weapon, match daily bonus, `SendMatchLikeInfo` (deduped), EP debris
- **`src/handlers/PeriodicMiscEndpoints.js` (12):** Periodic ranking, anti-addiction age state, workshop code report, fresh info, life season stats, leaderboard threshold, return player desc
- **`src/handlers/ClanExtrasEndpoints.js` (11):** Clan race, lucky bags, clan news, deputy captain, badge exchange, condition recommendations, inspect visibility, activate account
- **`src/handlers/ActivityQuestMiscEndpoints.js` (26):** Bingo, activity trigger, treasure box/PR, daily/weekly quests, EP sub status, gift rank reward info, Winner Takes All, mystery/in-game bonus PR, `NewbieChoice`, fullscreen CG, MVP info, weapon skin upgrade, link equip set, pool leaderboard, `NetworkLogEvent`, `Settings`, `Upload`
- **`src/tcp/handlers/Reconnection.js` (4) + `src/tcp/protocol.js`:** `EProtocol.RECONNECTION = 17` (`CHECK=1`, `CLEAR=2`, `GAMEINFO=3`, `ROOMINFO=4`)

### Batch 3 (`31cff13`, 4 new HTTP modules + 2 in `TeamCupEndpoints.js` = **136 endpoints**)
- **`src/handlers/ClanWarEndpoints.js` (16):** Full Clan War (`90`–`105`) team lifecycle (create, join, quit, invite, appoint captain, remove member, recruit info, prepare status, awards) backed by Redis hash `ff:clan_war_teams` w/ in-memory fallback
- **`src/handlers/TeamCupEndpoints.js` (+2):** `ApproveJoinTeamApplication`, `RemoveTeamMember`
- **`src/handlers/LimitedEventsEndpoints.js` (34):** LimitedEventEP/Inventory/Store (read-only), LimitedChest (info/select/PR), CustomEventProcess, CompletionLottery, ManualWeapon/Map, FestivalAttendance & FestivalItemInfo, PBWSpecialStore, ActGacha, EPTreasureBox, GoogleRewards, NewPlayerLevelUpTaskInfo, InitPoolLeaderboard, PoolLeaderboardClaimReward, DailyCheckInInfo, Retention/RP/GiftRank/MysteryBonus safe handlers
- **`src/handlers/EventSystemsEndpoints.js` (36):** Rampage (faction persisted), Goliath + AFK groups, Supercar (car switching persisted), FFWS03 (guessing/cards persisted), MusicFest, HurricaneB
- **`src/handlers/SeasonalMiniGamesEndpoints.js` (48):** Monopoly, Anniversary, Dispatch, Bounty, MegaPunch, Bermuda, MVP, Booyahday21, Booyahgo, FourSymbols (sign-in persisted), Sutorito (character persisted), MocoMonth (score persisted), Jumpsuit

### Batch 4 (Go `match-server/` Modes & Verified `RUDP_*` Gameplay Sync)
- **`match-server/modes.go` + `modes_test.go`:** All `GameMode_*` and `MatchMode_*` constants verified from `dumps/dump.cs` + `isBRMode`, `isCSMode`, `isTDMMode`, `isBombMode`, `isLoneWolfMode`, `isUGCMode`, `isPVEMode`, `isTrainingMode`, `gameModeName`. Wired into `match.go`, `player.go`, and `handlers.go` (`COORD_DEBUG`).
- **`match-server/packet/packet.go` + `handlers.go` + `deathmatch.go`:**
  - `CmdCancelUseInventory (132)` — fixes stuck remote medkit animation by immediately calling `s.endHealChannel()`
  - `CmdMapMarkChanged (148)` — squad-only ping relay via new `broadcastToTeamExcept`
  - `CmdPlantBomb (151)`, `CmdTryRemoveBomb (152)`, `CmdRemoveBomb (153)` — Bomb Match relays
  - `CmdGetInCatapult (390)`, `CmdGetOutCatapult (391)`, `CmdStartCatapultFalling (392)`, `CmdGetInCannon (655)`, `CmdGetOutCannon (656)`, `CmdCannonFire (659)`, `CmdUseTeleportDoor (466)` — launcher/teleport relays that reset `highestFallY` to prevent bogus fall damage
  - `CmdCustomAnimation (164)`, `CmdDoorTakeDamage (200)`, `CmdPetAction (242)`, `CmdAimTargetChange (274)`, `CmdVehicleReset (459)`, `CmdVehicleHorn (463)`, `CmdOpenWeaponBox (536)`, `CmdChangeCloth (589)` — verified gameplay relays

---

## 4. Exact Remaining `ServiceMessageTypeHTTP` Entries (25 / 548)
1. **Intentionally excluded security bypass (1):** `DebugLogin` (`2`)
2. **Served by `AllFreeFireEndpoints.js` fallback (1):** `LogEvent` (`0`)
3. **Real-money billing / paid purchases / unverified reward minting (15 — intentionally not granting free items/currency):** `IAPPurchase` (`9`), `PayBundleWindowPurchase` (`12`), `PurchaseLimitedEventEP` (`115`), `SendGift` (`165`), `ExchangeStorePurchase` (`177`), `DiscountStorePurchase` (`234`), `InstallmentPurchase` (`281`), `ClaimSubscription` (`296`), `OfferPurchase` (`298`), `LimitedEventStorePurchase` (`335`), `ClaimPayLevelReward` (`354`), `ClaimVipCardAward` (`511`), `ClaimExpiredVipCardAward` (`513`), `VipCardStorePurchase` (`514`), `PurchaseLimitedChest` (`530`)
4. **No matching message schema in `protocol/protos/proto.proto` (8 — handled safely by fallback):** `GetActivenessAndRewardInfo` (`64`), `GetActivenessDesc` (`65`), `GetActivenessReward` (`66`), `UpgradeProfile` (`123`), `TransformGeneralDebris` (`200`), `FuzzySearchTeamByName` (`271`), `GetIntimacyAllDesc` (`396`), `SetAccountPrefers` (`528`)

### Other Non-HTTP Gameplay Scope (Honest Reality)
- **Authoritative mode rules still to build:** full vehicle entity spawning/driving physics, Bomb Squad bomb timer & round-win state machine, ArmsRace weapon-ladder progression, Zombie/PVE AI waves, Ludo/Football/Werewolves mini-game state machines, and BR vending machine/revive-point economy. *(These are large standalone game-server subsystems beyond protocol wiring — each needs its own wire-format check in `libil2cpp.so.c.gz` and dedicated match tests.)*
- **Client-side-only native/UI items:** Android GarenaMSDK native library internals, Unity HUD rendering, shaders, and client assets are not server endpoints.



