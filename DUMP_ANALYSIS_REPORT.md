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

| Layer | Total in `dump.cs` / Spec | Dedicated Handlers Before | Newly Added in This Update | Remaining (via fallback / future) |
| :--- | ---: | ---: | ---: | ---: |
| **HTTP (`ServiceMessageTypeHTTP`)** | **548** | **224** | **+16** (+ `_shared.js` & `GetFriend.js` updated) | ~308 *(mostly IAP/billing, seasonal limited events, cup/clan-war, legacy events — served by `AllFreeFireEndpoints.js`)* |
| **TCP (`EProtocol.Proto`)** | 33 | 7 client req protocols (`MATCHMAKING`, `GROUP`, `ROOM`, `PRESENCE`, `CHANNEL`, `MTP`, `CHAT`) | — | Server→client push protocols (`STATS`, `FRIEND`, `MAIL`, `CLAN`, `ANTIADDICTION`, etc.) + `RECONNECTION` (17) |
| **UDP (`match-server/`)** | `packet.go` | **96** `Cmd*` constants, all `go test ./...` **PASS** | — | BR multi-human win polish, Bomb Squad, vehicles, `WeaponSkin.csv` parsing |
| **Auth (`GarenaMSDK`)** | Native SDK | Social exchange + Discord/email | **Guest login** (`/oauth/guest/register` & `/oauth/guest/token/grant`, `AUTH_ALLOW_GUEST`) | Optional real third-party OAuth verification |

---

## 3. Newly Implemented Handlers (From `dump.cs` + `proto.proto`)

All request/response message schemas were verified verbatim against `protocol/protos/proto.proto` (note `AllFreeFireEndpoints.js` marks `fallback: true`, so dedicated handlers take priority automatically):

### Cloud Settings & Privacy
- `QueryOrUploadSettingsInfo` (`CSPlayerSettingsReq` → `CSSettingsTransferRes`) — 128 KB cap, stores HUD/sensitivity settings
- `QueryOrDownloadSettingsInfo` (`CSDownloadPlayerSettingsReq` → `CSPlayerSettingsRes`) — returns exact `SettingsTransferStatus` (`1/2/3`)
- `SetHideMyLobbyInPrefers` (`CSSetHideMyLobbyInPrefersReq` → `Empty`)

### Social, Blocklist, Aliases & Star Friends
- `BlockPlayer` (`CSBlockPlayerReq` → `Empty`) — prevents self-block, max 200
- `CancelBlock` (`CSDeleteBlockPlayerReq` → `Empty`)
- `GetBlockedIDs` (`Empty` → `CSGetBlockedPlayerRes`)
- `GetBlockList` (`AccountInfoBasicBundleRes`)
- `SetFriendAlias` (`CSSetFriendAliasReq` → `AccountFriendRes`) — max 32 chars, max 200
- `RemoveFriendAlias` (`CSRemoveFriendAliasReq` → `AccountFriendRes`)
- `DeclineAllFriendRequests` (`Empty`)
- `AddStarFriend` (`CSAddStarFriendReq` → `AccountFriendRes`) — max 20
- `RemoveStarFriend` (`CSRemoveStarFriendReq` → `AccountFriendRes`)
- `GetFriend` (updated) — now returns real `star_friends` and `friends_alias_info`

### Profile, Avatars, Cosmetics & Heroic History
- `ChoosePin` (`CSChoosePinReq` → `CSGetSelectedItemsRes`) + added `pin_id` to `_shared.js` `buildSelectedItems`
- `ChooseRankingCards` (`CSChooseRankingCardsReq` → `CSGetSelectedItemsRes`) + added `ranking_cards` to `_shared.js` `buildSelectedItems`
- `SetVehicleDisplay` (`CSSetVehicleDisplayReq` → `Empty`) — wired directly to existing `GetLoginData.js:174`
- `GetHideAvatar` (`CSGetHideAvatarRes`)
- `GetHeroicInfo` (`AccountIDReq` → `CSGetHeroicInfoRes`) — reads `_brRanking.state` & `_boRanking.normalize`
- `BatchGetSelectedProfiles` (`CSBatchGetProfileReq` → `CSBatchGetProfileRes`) — max 50 IDs

---

## 4. Remaining High-Value Gaps (Future Phases)
- **Clan War / Guild War** (`90`–`105`, ~16 endpoints)
- **Cup / Championship Teams** (`255`–`285`, `465`–`487`, ~30 endpoints)
- **Special Friends / Mentor** (`389`–`404`)
- **VIP Cards / Subscriptions / Pay Levels** (`509`–`514`, `294`–`296`, `354`)
- **Weapon Skin Upgrades** (`317`–`319`)
- **Real-Money / Exchange / Discount Stores** (`175`–`177`, `233`–`234`, `329`, `335`)
- **TCP `RECONNECTION` (`EProtocol.RECONNECTION = 17`)** handler wiring
- **Go match-server:** `WeaponSkin.csv` clip modifiers, vehicles, multi-human BR win condition polish
