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

| Layer | Total in `dump.cs` / Spec | Dedicated Handlers Before | Newly Added (Batch 1 + Batch 2) | Remaining (via fallback / future) |
| :--- | ---: | ---: | ---: | ---: |
| **HTTP (`ServiceMessageTypeHTTP`)** | **548** | **224** | **+163** (`387/548` covered; `394` total dedicated entries) | **161** *(mostly seasonal limited events, real-money IAP/billing, Clan War — served by `AllFreeFireEndpoints.js` fallback)* |
| **TCP (`EProtocol.Proto`)** | 33 | 7 client req protocols (`MATCHMAKING`, `GROUP`, `ROOM`, `PRESENCE`, `CHANNEL`, `MTP`, `CHAT`) | **`RECONNECTION` (17)** (`CHECK`, `CLEAR`, `GAMEINFO`, `ROOMINFO`) | Server→client push protocols (`STATS`, `FRIEND`, `MAIL`, `CLAN`, `ANTIADDICTION`, etc.) |
| **UDP (`match-server/`)** | `packet.go` | **96** `Cmd*` constants, all `go test ./...` **PASS** | — | BR multi-human win polish, Bomb Squad, vehicles, `WeaponSkin.csv` parsing |
| **Auth (`GarenaMSDK`)** | Native SDK | Social exchange + Discord/email | **Guest login** (`/oauth/guest/register` & `/oauth/guest/token/grant`, `AUTH_ALLOW_GUEST`) | Optional real third-party OAuth verification |

---

## 3. Newly Implemented Handlers (From `dump.cs` + `proto.proto`)

All request/response message schemas and field names were verified verbatim against `protocol/protos/proto.proto` (note `AllFreeFireEndpoints.js` marks `fallback: true`, so dedicated handlers take priority automatically):

### Batch 1 (`39a413f`, 18 new files + `_shared.js` & `GetFriend.js`)
- **Cloud Settings & Privacy:** `QueryOrUploadSettingsInfo`, `QueryOrDownloadSettingsInfo`, `SetHideMyLobbyInPrefers`
- **Social, Blocklist, Aliases & Star Friends:** `BlockPlayer`, `CancelBlock`, `GetBlockedIDs`, `GetBlockList`, `SetFriendAlias`, `RemoveFriendAlias`, `DeclineAllFriendRequests`, `AddStarFriend`, `RemoveStarFriend`, `GetFriend` (updated)
- **Profile, Avatars, Cosmetics & Heroic History:** `ChoosePin`, `ChooseRankingCards`, `SetVehicleDisplay`, `GetHideAvatar`, `GetHeroicInfo`, `BatchGetSelectedProfiles`

### Batch 2 (9 new HTTP modules = **145 endpoints** + TCP `RECONNECTION` = **4 subcommands**)
- **`src/handlers/SpecialFriendsEndpoints.js` (7):** `GetSpecialFriendsState`, `GetSpecialFriendList`, `GetAccountSpecialFriendApps`, `DeclineSpecialFriendRequest`, `CallbackDismissSpecialFriendRequest`, `RegisterAsMentor`, `FriendInvite`
- **`src/handlers/ChummyEndpoints.js` (18):** `CreateOrDismissSpecialRelation`, `ConfirmSpecialRelationRequest`, `GetIntimacyRankAwardInfo`, `ClaimIntimacyAward`, `GetAllChummyDesc`, `GetChummyState`, `GetRecommendedMentorList`, `GetRecommendedStudentList`, `RequestAddingChummy`, `RequestDismissChummy`, `ConfirmAddingChummy`, `DeclineAddingChummy`, `ConfirmDismissChummy`, `DeclineDismissChummy`, `RevokeDismissChummyRequest`, `GetChummyRequests`, `GetChummyIntimacyAwardInfo`, `ClaimChummyIntimacyAward`
- **`src/handlers/TeamCupEndpoints.js` (32):** Full Team lifecycle (15, Redis hash `ff:teams` w/ in-memory fallback), Championship (5), and Cup Team core (12, Redis hash `ff:cup_teams`)
- **`src/handlers/CupTeamExtrasEndpoints.js` (11):** `GetCupTeamApplicantList`, `GetCupTeamInvitationList`, `GetSentCupTeamInvitationList`, `ApproveJoinCupTeamApplication`, `DeclineJoinCupTeamApplication`, `InviteToCupTeam`, `ApproveJoinCupTeamInvitation`, `DeclineJoinCupTeamInvitation`, `RemoveCupTeamMember`, `ToggleCupTicket`, `ClaimCupReward`
- **`src/handlers/StoresVipEndpoints.js` (14):** `GetCardsAndIAPInfo`, `GetPayBundleWindowDesc`, `GetDiscountStore`, `GetExchangeStore`, `GetInstallmentStore`, `GetSubscribeStore`, `GetVipCardDescs`, `GetVipCardInfo`, `GetVipCardStoreInfo`, `GetTopupEventInfo`, `GetGiftRankDesc`, `GetRebateSubscriptionBonusStatus`, `OpenBundle`, `OpenOptionalBundle` *(ownership-checked, no free minting)*
- **`src/handlers/ProgressionAwakenEndpoints.js` (14):** `GetWeaponSkinOpenTime`, `UpgradeWeaponSkin`, `GetAvatarAwakenTaskInfo`, `RefreshAvatarAwakenTaskInfo`, `GetAvatarAwakenComicInfo`, `UnlockAvatarAwakenComic`, `ClaimAwakenTaskRewards`, `GetAwakenAvatarByAwakenComic`, `GetLegendClothesDesc`, `ChoosePVEPrimaryWeapon`, `GetMatchDailyBonus`, `SendMatchLikeInfo` *(increments target `liked` with per-match dedup)*, `ResetNeedLastSeasonInfo`, `GetEPDebrisIngame`
- **`src/handlers/PeriodicMiscEndpoints.js` (12):** `ReportWorkshopCode`, `GetAccountFreshInfo`, `SetAntiAddictionAgeState`, `GetAccountLifeSeasonStats`, `GetGameBonusEventDesc`, `GetLadderMatchLeaderBoardRank`, `GetLeaderBoardThresholdScore`, `GetPlayerPeriodicRankingInfo`, `InitPlayerPeriodicRankingInfo`, `GetPlayerPeriodicRankingInfoByAccountID`, `GetCurOrRecentPeriodicRankingConfig`, `GetReturnPlayerDesc`
- **`src/handlers/ClanExtrasEndpoints.js` (11):** `GetClanRaceInfo`, `ClaimClanRaceAward`, `GetClanLuckyBagsInfo`, `DrawClanLuckyBag`, `BatchDrawClanLuckyBag`, `GetClanNews`, `ApplyForDeputyCaptain`, `ExchangeClanBadge`, `GetRecommendedPlayersByCondition`, `UpdateAuthInspect`, `ActivateAccount`
- **`src/handlers/ActivityQuestMiscEndpoints.js` (26):** `GetBingoRewardsInfo`, `FlipBingo`, `GetBingoRewards`, `FinishBingoActivity`, `ActivityTrigger`, `GetTreasureBox`, `GetTreasureBoxPR`, `GetDailyQuestRewards`, `GetEPSubscriptionBonusStatus`, `GetWeeklyChallengeProcessRewards`, `GetGiftRankRewardInfo`, `GetWinnerTakesAllInfo`, `GetMysteryBonusProbability`, `GetInGameBonusPR`, `GetBigEventTokenTipsDesc`, `NewbieChoice`, `GetFullscreenCg`, `GetMVPInfo`, `GetWeaponSkinUpgrade`, `GetLinkEquipSet`, `GetPoolLeaderboard`, `GetPoolLeaderboardSetting`, `GetPoolLeaderboardClaimedReward`, `NetworkLogEvent`, `Settings`, `Upload`
- **`src/tcp/handlers/Reconnection.js` (4) + `src/tcp/protocol.js`:** `EProtocol.RECONNECTION = 17` (`CHECK=1`, `CLEAR=2`, `GAMEINFO=3`, `ROOMINFO=4` backed by `rooms.roomIdOf`/`rooms.get`)

---

## 4. Remaining Gaps (161 `ServiceMessageTypeHTTP` Entries + Runtime Items)
- **Clan War / Guild War** (`90`–`105`, ~16 endpoints — absent from `endpoint_map.json`, require custom state machine)
- **Real-money billing / paid purchases & currency-granting claims** (`IAPPurchase`, `PayBundleWindowPurchase`, `DiscountStorePurchase`, `ExchangeStorePurchase`, `InstallmentPurchase`, `OfferPurchase`, `ClaimSubscription`, `ClaimPayLevelReward`, `ClaimVipCardAward`, `ClaimExpiredVipCardAward`, `VipCardStorePurchase`, `SendGift`, etc.) — intentionally not wired to mint unverified items/diamonds
- **Seasonal limited-time events** (Goliath, Supercar, FFWS03, MusicFest, Rampage, LimitedEventEP/Inventory/Store/Chest, CustomEventProcess, HurricaneB, CompletionLottery, FestivalAttendance, ManualWeapon/Map)
- **Go match-server:** `WeaponSkin.csv` clip modifiers, vehicles, multi-human BR win condition polish
- **Client-side-only native/UI items:** Android GarenaMSDK native library internals, Unity HUD rendering, shaders, and client assets are not server endpoints

