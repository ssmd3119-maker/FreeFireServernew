# FreeFireServernew — Full Code & File Usage Map (`CODE_MAP.md`)

> **Ei file er kaj:** Repo-er **kon file kothay use hoy**, **kon code kon file call kore**, ar **kon file dead / unused / broken** — shob exact source scan kore ekhane map kora ache.
>
> **Last scanned commit:** `5709460` · **Total files:** ~709 · **JS/MJS scanned:** 419 · **Go files scanned:** 108

## Quick Navigation
1. [System Architecture & Entrypoints](#1-system-architecture--entrypoints)
2. [End-to-End Request Flows](#2-end-to-end-request-flows)
3. [Core Node.js Files (`src/` + `config/`)](#3-core-nodejs-files-src--config)
4. [HTTP Handlers (`src/handlers/` — All 229 Files)](#4-http-handlers-srchandlers--all-229-files)
5. [TCP Gateway, Chat & Matchmaker (`src/tcp/` — All 49 Files)](#5-tcp-gateway-chat--matchmaker-srctcp--all-49-files)
6. [Go UDP Match Server (`match-server/` — All `.go` Files)](#6-go-udp-match-server-match-server--all-go-files)
7. [Auth Service & Web Frontend (`auth/`)](#7-auth-service--web-frontend-auth)
8. [Config, Protocol, Proto, Migrations, Docker & Scripts](#8-config-protocol-proto-migrations-docker--scripts)
9. [Redis Keys, Streams & PubSub Map](#9-redis-keys-streams--pubsub-map)
10. [Database Tables Map (PostgreSQL + SQLite)](#10-database-tables-map-postgresql--sqlite)
11. [Dead, Unused, Shadowed & Broken Files](#11-dead-unused-shadowed--broken-files)

---

## 1. System Architecture & Entrypoints

```mermaid
flowchart LR
  Client["Free Fire 1.70 Client"]
  Traefik["Traefik v3.6 (:80 / :10300)"]
  Client -- "HTTP :80" --> Traefik
  Client -- "TCP :10300" --> Traefik
  Client -- "TCP :10200" --> Chat["src/servers/chat.js"]
  Client -- "UDP :10100" --> Match["match-server/ (Go)"]

  Traefik --> Live["src/servers/live.js (:3000)"]
  Traefik --> Login["src/servers/login.js (:3001)"]
  Traefik --> Main["src/servers/main.js (:3002)"]
  Traefik --> Admin["src/servers/admin.js (:3004)"]
  Traefik --> TCP["src/servers/tcp.js (:10300)"]
  Traefik --> CDN["cdn/ (nginx)"]
  Traefik --> AC["auth/connect-server (:5000)"]
  Traefik --> AL["auth/login-server (:25565)"]

  Live & Login & Main & TCP & Chat & Admin --> Redis[("Redis 7")]
  Login & Main & TCP & Chat & Admin & Settle["src/servers/settlement.js"] --> PG[("PostgreSQL 16")]
  MM["src/servers/matchmaker.js"] --> Redis & PG
  Match --> Redis & PG
  AC & AL --> PG & Mongo[("MongoDB 4.4")]
```

| Service | Entrypoint File | Port | `npm start`? | `docker-compose.yml`? | Purpose |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `live` | `src/servers/live.js` | `3000` | Yes | Yes | Client version check (`/ver.php`), server status, billboard |
| `login` | `src/servers/login.js` | `3001` | Yes | Yes | Auth HTTP commands (`AUTH_COMMANDS`: login, register, nick, region) |
| `main` | `src/servers/main.js` | `3002` | Yes | Yes | All gameplay HTTP commands (lobby, shop, clans, pets, events, etc.) |
| `admin` | `src/servers/admin.js` | `3004` | Yes | Yes | Web admin panel (`src/admin-panel/server.js`) |
| `gateway` | `src/servers/tcp.js` | `10300/TCP` | Yes | Yes | Persistent TCP gateway (groups, rooms, matchmaking, presence, push) |
| `chat` | `src/servers/chat.js` | `10200/TCP` | **No** | Yes | Dedicated TCP text chat server (no `npm` script!) |
| `matchmaker` | `src/servers/matchmaker.js` | worker | **No** | Yes | Redis queue leader-elected matchmaker (`npm run matchmaker`) |
| `settlement` | `src/servers/settlement.js` | worker | **No** | Yes | Consumes `stream:match.result` → saves rewards/ranks (`npm run settlement`) |
| `match` | `match-server/main.go` | `10100/UDP` | No (Go) | Yes | Real-time UDP match engine (CS, BR, Training, custom rooms) |
| `anticheat` | `match-server/cmd/anticheat/main.go` | HTTP | No (Go) | No | Standalone anti-cheat admin API |
| `auth-connect` | `auth/connect-server/src/index.js` | `5000` | No (`auth/`) | Yes | `fbconnect`-compatible OAuth & SDK token API |
| `auth-login` | `auth/login-server/src/index.js` | `25565` | No (`auth/`) | Yes | Web portals, Discord OAuth, keys, shop, redeem, auth admin |
| `cdn` | `docker/cdn.nginx.conf` | `80` | No | Yes | Static assets & `1.70.4` hot-update proxy |

---

## 2. End-to-End Request Flows

1. **Client Boot & Version Check:** Client → `src/servers/live.js` → `src/apps/liveApp.js` → `src/routes/version.js` → returns `server_url` (`login`), `cdn_url`, `remote_version`.
2. **Auth / Login:** Client → `auth-connect` / `auth-login` (Discord/guest/key) → `src/servers/login.js` → `src/apps/loginApp.js` → `src/protocol/router.js` (AES decrypt via `aes.js`, protobuf decode via `protos.js`) → `src/handlers/MajorLogin.js` (uses `_authGate.js`, `_authIdentity.js`, `src/db/repo/`) → returns Bearer token + `main` URL.
3. **Lobby / Shop / Clans / Pets / Events:** Client → `src/servers/main.js` → `src/apps/mainApp.js` → `src/protocol/router.js` → auto-loaded `src/handlers/*.js` (146 handlers use `_shared.js`) → `src/db/repo/postgres.js` (or `sqlite.js`) → publishes `ps:player.updated`.
4. **TCP Gateway (Groups / Rooms / Matchmaking):** Client → `src/servers/tcp.js` → `src/tcp/gateway.js` → `src/tcp/framing.js` (AES) → `src/tcp/router.js` → `src/tcp/handlers/*.js` → `groups.js` / `rooms.js` / `matchmaker.js` / `fleet.js`.
5. **Matchmaking → UDP Match → Settlement:** `src/tcp/matchmaker.js` pops Redis `mmqueue`, picks Go server from `matchservers`, signs JWT (`src/utils/jwt.js`), pushes `MatchmakingSussNtf` via `ps:gw.push` → Client connects UDP `10100` to `match-server/` (`main.go` → `handlers.go` → `player.go` verifies JWT via `token/jwt.go` → `match.go`) → match end calls `results.go` → publishes `stream:match.result` → `src/servers/settlement.js` calls `postgres.js` `settleMatchResult()` + `settleBORanking()` + pushes `src/tcp/matchstats.js` via `ps:gw.push`.
6. **Chat:** Client → `src/servers/chat.js` (`10200`) or `src/tcp/handlers/Channel.js` (`10300`) → Redis `ps:chat.push` *(currently broken in `gateway.js` / `Channel.js`: `payload` vs `content` mismatch)*. 

---

## 3. Core Node.js Files (`src/` + `config/`)

| File | Lines | Used By (Kothay use hoy) | Uses (Ki use kore) |
| :--- | ---: | :--- | :--- |
| `config/default.js` | 111 | `scripts/backfill-friends.js`, `scripts/repo-smoke.js`, `scripts/settle-smoke.js`, `src/admin/core.js`, `src/bus/instance.js`, `src/db/accounts.js`, `src/db/authStore.js`, `src/db/migrate-data.js` *(+18 more)* | *(none)* |
| `src/admin-panel/server.js` | 306 | `src/servers/admin.js` | `src/admin/core.js`, `src/bus/instance.js`, `src/db/repo/index.js`, `src/logger.js`, `src/protocol/protos.js`, `src/servers/_start.js`, `src/tcp/protocol.js`, `src/tcp/rooms.js` |
| `src/admin/core.js` | 249 | `scripts/admin.js`, `src/admin-panel/server.js` | `config/default.js`, `src/bus/index.js`, `src/db/authStore.js`, `src/db/repo/index.js`, `src/logger.js` |
| `src/apps/base.js` | 31 | `src/apps/liveApp.js`, `src/apps/loginApp.js`, `src/apps/mainApp.js` | `src/middleware/errorHandler.js`, `src/middleware/requestLogger.js` |
| `src/apps/liveApp.js` | 10 | `src/servers/live.js` | `src/apps/base.js`, `src/routes/version.js` |
| `src/apps/loginApp.js` | 14 | `src/servers/login.js` | `src/apps/base.js`, `src/protocol/authCommands.js`, `src/protocol/router.js` |
| `src/apps/mainApp.js` | 29 | `src/servers/main.js` | `src/apps/base.js`, `src/handlers/LobbyBgSwitch.js`, `src/protocol/authCommands.js`, `src/protocol/router.js`, `src/routes/index.js` |
| `src/bus/index.js` | 242 | `scripts/bus-smoke.js`, `scripts/leader-smoke.js`, `src/admin/core.js`, `src/bus/instance.js`, `src/servers/settlement.js`, `src/tcp/gateway.js` | `src/bus/proto.js`, `src/logger.js` |
| `src/bus/instance.js` | 29 | `scripts/chat-smoke.js`, `scripts/group-start-smoke.js`, `scripts/reconnect-smoke.js`, `scripts/room-smoke.js`, `src/admin-panel/server.js`, `src/handlers/ConfirmFriendRequest.js`, `src/handlers/EPClaimBadge.js`, `src/handlers/GetFriend.js` *(+15 more)* | `config/default.js`, `src/bus/index.js`, `src/logger.js` |
| `src/bus/proto.js` | 37 | `src/bus/index.js`, `src/servers/chat.js` | *(none)* |
| `src/db/accounts.js` | 195 | `src/db/player.js`, `src/db/repo/sqlite.js` | `config/default.js`, `src/logger.js` |
| `src/db/authStore.js` | 115 | `src/admin/core.js`, `src/handlers/_authGate.js`, `src/handlers/_authIdentity.js`, `src/tcp/gateway.js` | `config/default.js`, `src/logger.js` |
| `src/db/migrate-data.js` | 106 | *CLI (`npm run migrate-data`)* | `config/default.js` |
| `src/db/migrate.js` | 70 | *CLI (`npm run migrate`)* | `config/default.js` |
| `src/db/player.js` | 812 | `scripts/character-smoke.js`, `scripts/social-smoke.js`, `src/db/repo/postgres.js`, `src/db/repo/sqlite.js`, `src/handlers/_authIdentity.js` | `src/db/accounts.js`, `src/logger.js` |
| `src/db/repo/index.js` | 35 | `scripts/group-start-smoke.js`, `src/admin-panel/server.js`, `src/admin/core.js`, `src/handlers/AccountMatchStats.js`, `src/handlers/ApproveJoinClanApplication.js`, `src/handlers/ApproveJoinClanInvitation.js`, `src/handlers/ChangeMemberTypeByCaptain.js`, `src/handlers/ClanSignIn.js` *(+61 more)* | `config/default.js`, `src/db/repo/postgres.js`, `src/db/repo/sqlite.js`, `src/logger.js` |
| `src/db/repo/postgres.js` | 1088 | `scripts/repo-smoke.js`, `scripts/settle-smoke.js`, `src/db/repo/index.js` | `src/db/player.js`, `src/ep/missions.js`, `src/logger.js` |
| `src/db/repo/sqlite.js` | 110 | `src/db/repo/index.js` | `src/db/accounts.js`, `src/db/player.js` |
| `src/ep/badges.js` | 86 | `src/handlers/AccountMatchStats.js`, `src/handlers/EPClaimBadge.js`, `src/handlers/EPClaimReward.js`, `src/handlers/EPPurchase.js`, `src/handlers/EPPurchaseBadge.js`, `src/handlers/GetBackpack.js`, `src/handlers/GetEPArchivesInfo.js`, `src/handlers/GetEPInfo.js` *(+3 more)* | *(none)* |
| `src/ep/missions.js` | 79 | `src/db/repo/postgres.js`, `src/handlers/EPClaimBadge.js`, `src/handlers/GetEPInfo.js`, `src/servers/settlement.js` | *(none)* |
| `src/logger.js` | 36 | `src/admin-panel/server.js`, `src/admin/core.js`, `src/bus/index.js`, `src/bus/instance.js`, `src/db/accounts.js`, `src/db/authStore.js`, `src/db/player.js`, `src/db/repo/index.js` *(+20 more)* | *(none)* |
| `src/middleware/errorHandler.js` | 13 | `src/apps/base.js` | `src/logger.js` |
| `src/middleware/requestLogger.js` | 85 | `src/apps/base.js` | `src/logger.js` |
| `src/middleware/security.js` | 20 | ⚠️ **DEAD (0 callers)** | *(none)* |
| `src/protocol/aes.js` | 107 | `src/protocol/router.js` | `config/default.js` |
| `src/protocol/authCommands.js` | 16 | `src/apps/loginApp.js`, `src/apps/mainApp.js` | *(none)* |
| `src/protocol/protos.js` | 87 | `scripts/character-smoke.js`, `scripts/chat-smoke.js`, `scripts/group-start-smoke.js`, `scripts/room-smoke.js`, `scripts/social-smoke.js`, `src/admin-panel/server.js`, `src/handlers/AllFreeFireEndpoints.js`, `src/handlers/ConfirmFriendRequest.js` *(+15 more)* | `src/logger.js` |
| `src/protocol/replayGuard.js` | 97 | `src/protocol/router.js` | `config/default.js` |
| `src/protocol/router.js` | 370 | `src/apps/loginApp.js`, `src/apps/mainApp.js` | `protocol/endpoint_map.json`, `src/bus/instance.js`, `src/db/repo/index.js`, `src/handlers/_stubs.js`, `src/logger.js`, `src/protocol/aes.js`, `src/protocol/protos.js`, `src/protocol/replayGuard.js` |
| `src/routes/index.js` | 8 | `src/apps/mainApp.js` | *(none)* |
| `src/routes/login.js` | 16 | ⚠️ **DEAD (0 callers)** | *(none)* |
| `src/routes/version.js` | 251 | `src/apps/liveApp.js` | `config/default.js`, `src/utils/address.js` |
| `src/server.js` | 45 | *CLI (`npm start`) — forks live, login, main, tcp, admin* | `src/logger.js` |
| `src/servers/_start.js` | 35 | *Docker / `npm run` / `src/server.js`* | `src/logger.js` |
| `src/servers/admin.js` | 2 | *Docker / `npm run` / `src/server.js`* | `src/admin-panel/server.js` |
| `src/servers/chat.js` | 918 | *Docker / `npm run` / `src/server.js`* | `config/default.js`, `src/bus/instance.js`, `src/bus/proto.js`, `src/db/repo/index.js`, `src/logger.js`, `src/protocol/protos.js`, `src/tcp/framing.js` |
| `src/servers/live.js` | 5 | *Docker / `npm run` / `src/server.js`* | `config/default.js`, `src/apps/liveApp.js`, `src/servers/_start.js` |
| `src/servers/login.js` | 5 | *Docker / `npm run` / `src/server.js`* | `config/default.js`, `src/apps/loginApp.js`, `src/servers/_start.js` |
| `src/servers/main.js` | 5 | *Docker / `npm run` / `src/server.js`* | `config/default.js`, `src/apps/mainApp.js`, `src/servers/_start.js` |
| `src/servers/matchmaker.js` | 40 | *Docker / `npm run` / `src/server.js`* | `config/default.js`, `src/bus/instance.js`, `src/logger.js`, `src/tcp/matchmaker.js` |
| `src/servers/settlement.js` | 146 | *Docker / `npm run` / `src/server.js`* | `config/default.js`, `src/bus/index.js`, `src/db/repo/index.js`, `src/ep/missions.js`, `src/logger.js`, `src/tcp/matchstats.js`, `src/tcp/protocol.js` |
| `src/servers/tcp.js` | 20 | *Docker / `npm run` / `src/server.js`* | `config/default.js`, `src/logger.js`, `src/tcp/gateway.js` |
| `src/services/discordLogger.js` | 271 | `src/tcp/gateway.js` | `src/logger.js` |
| `src/services/exampleService.js` | 11 | ⚠️ **DEAD (0 callers)** | *(none)* |
| `src/utils/address.js` | 20 | `src/handlers/GetLoginData.js`, `src/routes/version.js`, `src/tcp/matchmaker.js` | *(none)* |
| `src/utils/csrank.js` | 371 | `src/handlers/_boRanking.js` | *(none)* |
| `src/utils/jwt.js` | 67 | `src/tcp/matchmaker.js` | *(none)* |
| `src/utils/pets.js` | 331 | `src/handlers/GetPetList.js`, `src/handlers/SelectPet.js` | *(none)* |

### `config/` Non-JS Data Files
| File | Size / Entries | Used By |
| :--- | :--- | :--- |
| `config/items.json` | 29,302 items (1,309 dup IDs) | `src/handlers/GetBackpack.js`, `GetStore.js`, `EPClaimReward.js`, `_petSystem.js`, `_veteran.js` |
| `config/shop.json` | 23,490 items (1 dup `item_id`) | `src/handlers/GetStore.js`, `Purchase.js`, `MysteryPurchase.js`, `GetMysteryPoolInfo.js`, `_luckyWheel.js`, `_mysteryShop.js` |
| `config/pet_ids.txt` | 20 pet IDs | `src/handlers/_petSystem.js` |
| `config/new_vault_items.json` | `[]` (empty) | ⚠️ **UNUSED (0 references)** |

---

## 4. HTTP Handlers (`src/handlers/` — All 229 Files)

> **How they are loaded:** `src/protocol/router.js` auto-loads every **non-`_`** `.js` file in `src/handlers/` sorted alphabetically (`localeCompare`). Then it calls `src/handlers/_stubs.js`.
>
> **Auth split:** `src/protocol/authCommands.js` routes `MajorLogin`, `MajorRegister`, `Login`, `PlatformLogin`, `PlatformRegister`, `ChooseRegion`, `MajorModifyNickname` to `src/servers/login.js` (`:3001`). Every other handler runs on `src/servers/main.js` (`:3002`).

### 4.1 Internal Helpers (`_*.js` — 19 files)
| Helper File | Lines | Used By (Caller count & files) | Uses |
| :--- | ---: | :--- | :--- |
| `src/handlers/_authGate.js` | 155 | **4:** `GetLoginData.js`, `MajorLogin.js`, `MajorRegister.js`, `PlatformLogin.js` | `config/default.js`, `src/bus/instance.js`, `src/db/authStore.js`, `src/logger.js` |
| `src/handlers/_authIdentity.js` | 32 | **4:** `Login.js`, `MajorLogin.js`, `MajorRegister.js`, `PlatformLogin.js` | `src/db/authStore.js`, `src/db/player.js` |
| `src/handlers/_boRanking.js` | 251 | **7:** `GetCSRankMasterLevel.js`, `GetCurOrRecentCSRankingConfig.js`, `GetPlayerCSRankingInfo.js`, `GetPlayerCSRankingInfoByAccountID.js`, `GetPlayerCSRankingSeasonStats.js`, `GetPlayerTCStats.js` *(+1 more)* | `src/utils/csrank.js` |
| `src/handlers/_brRanking.js` | 95 | **1:** `GetCurOrRecentRankingConfig.js` | *(none)* |
| `src/handlers/_clan.js` | 156 | **7:** `CreateClan.js`, `FuzzySearchClanByName.js`, `GetClanInfoByClanID.js`, `GetClanInfoByClanName.js`, `GetPlayerPersonalShow.js`, `GetRandomClanList.js` *(+1 more)* | *(none)* |
| `src/handlers/_gachaData.js` | 65 | **3:** `GetGachaDesc.js`, `GetGachaInfo.js`, `PurchaseGacha.js` | *(none)* |
| `src/handlers/_hurricaneB.js` | 199 | **9:** `GetFriendsHurricaneBTeamInfo.js`, `GetHurricaneBCheckPointSetting.js`, `GetHurricaneBSetting.js`, `GetHurricaneBTeamReward.js`, `GetHurricaneBTeamSetting.js`, `JoinHurricaneBTeam.js` *(+3 more)* | `src/db/repo/index.js`, `_shared.js` |
| `src/handlers/_leaderboard.js` | 195 | **2:** `Leaderboard.js`, `MajorGetGlobalLeaderboard.js` | `src/db/repo/index.js`, `_clan.js`, `_shared.js`, `src/protocol/protos.js` |
| `src/handlers/_loginDescData.js` | 749 | **2:** `GetAllSwitchs.js`, `LoginGetDesc.js` | *(none)* |
| `src/handlers/_luckyWheel.js` | 88 | **5:** `BuyLuckyWheelShopItem.js`, `GetLuckyWheelDesc.js`, `GetLuckyWheelInfo.js`, `RefreshLuckyWheelShop.js`, `SpinLuckyWheel.js` | `_shared.js` |
| `src/handlers/_mysteryShop.js` | 192 | ⚠️ **UNUSED (0 callers)** | `_shared.js` |
| `src/handlers/_pet.js` | 32 | **5:** `FeedPet.js`, `GetBackpack.js`, `GetPetActions.js`, `GetPetsList.js`, `GetPlayerPersonalShow.js` | `_petSystem.js`, `_shared.js` |
| `src/handlers/_petGrantOnLogin.js` | 24 | ⚠️ **UNUSED (0 callers)** | *(none)* |
| `src/handlers/_petSystem.js` | 376 | **1:** `_pet.js` | *(none)* |
| `src/handlers/_shared.js` | 527 | **146:** `scripts/pregame-smoke.js`, `scripts/social-smoke.js`, `AccountMatchStats.js`, `AllFreeFireEndpoints.js`, `ApproveJoinClanApplication.js`, `ApproveJoinClanInvitation.js` *(+140 more)* | `config/default.js`, `src/ep/badges.js`, `_shared.js`, `_specialAccount.js` |
| `src/handlers/_specialAccount.js` | 111 | **1:** `_shared.js` | *(none)* |
| `src/handlers/_stubs.js` | 47 | ⚠️ `src/protocol/router.js` *(shadowed by `AllFreeFireEndpoints.js`)* | `protocol/endpoint_map.json` |
| `src/handlers/_veteran.js` | 76 | **11:** `ClaimVeteranBundleAward.js`, `ClaimVeteranReturnAward.js`, `ConfirmVeteranBundleItem.js`, `GetVeteranConfigDesc.js`, `GetVeteranRewardList.js`, `GetVeteranTaskBigPrize.js` *(+5 more)* | *(none)* |
| `src/handlers/_workshop.js` | 264 | **1:** `WorkshopEndpoints.js` | `src/db/repo/index.js` |

### 4.2 All 210 HTTP Endpoint Handlers
| File | Lines | Registered Endpoint(s) | Helpers / Core Used | Status / Note |
| :--- | ---: | :--- | :--- | :--- |
| `AccountMatchStats.js` | 73 | `AccountMatchStats` | `src/db/repo/index.js`, `src/ep/badges.js`, `_shared.js` | ⚠️ **Overwritten** by `AllFreeFireEndpoints.js` |
| `AllFreeFireEndpoints.js` | 89 | `*All 410 endpoint_map.json endpoints (fallback)*` | `protocol/endpoint_map.json`, `_shared.js`, `src/protocol/protos.js` | ⚠️ Fallback — overwrites `AccountMatchStats.js` & kills `_stubs.js` |
| `ApproveJoinClanApplication.js` | 4 | `ApproveJoinClanApplication` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `ApproveJoinClanInvitation.js` | 25 | `ApproveJoinClanInvitation` | `src/db/repo/index.js`, `_shared.js` | Stub / minimal |
| `Billboard.js` | 19 | `Billboard` | *(none)* | Stub / minimal |
| `BuyChatItems.js` | 70 | `BuyChatItems` | `_shared.js` | Runs on `main` (`:3002`) |
| `BuyLuckyWheelShopItem.js` | 21 | `BuyLuckyWheelShopItem` | `_luckyWheel.js` | Stub / minimal |
| `CSVConfig.js` | 19 | `CSVConfig` | *(none)* | Stub / minimal |
| `ChangeClothes.js` | 57 | `ChangeClothes` | `_shared.js` | Runs on `main` (`:3002`) |
| `ChangeMemberTypeByCaptain.js` | 36 | `ChangeMemberTypeByCaptain` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `ChooseBanner.js` | 28 | `ChooseBanner` | `_shared.js` | Stub / minimal |
| `ChooseEmote.js` | 38 | `ChooseEmote` | `_shared.js` | Runs on `main` (`:3002`) |
| `ChooseGameBagShow.js` | 37 | `ChooseGameBagShow` | `_shared.js` | Runs on `main` (`:3002`) |
| `ChooseHeadPic.js` | 27 | `ChooseHeadPic` | `_shared.js` | Stub / minimal |
| `ChooseLoadout.js` | 29 | `ChooseLoadout` | `_shared.js` | Stub / minimal |
| `ChooseRegion.js` | 28 | `ChooseRegion` | `_shared.js` | Runs on `login` (`:3001`) |
| `ChooseShow.js` | 34 | `ChooseShow` | `_shared.js` | Runs on `main` (`:3002`) |
| `ChooseSlots.js` | 48 | `ChooseSlots` | `_shared.js` | Runs on `main` (`:3002`) |
| `ClaimFreshActivityRewards.js` | 18 | `ClaimFreshActivityRewards` | *(none)* | Stub / minimal |
| `ClaimFreshSigninRewards.js` | 100 | `ClaimFreshSigninRewards` | `_shared.js` | Runs on `main` (`:3002`) |
| `ClaimVeteranBundleAward.js` | 10 | `ClaimVeteranBundleAward` | `_veteran.js` | Stub / minimal |
| `ClaimVeteranReturnAward.js` | 11 | `ClaimVeteranReturnAward` | `_veteran.js` | Runs on `main` (`:3002`) |
| `ClanSignIn.js` | 176 | `ClaimSignInReward`, `ClanSignIn`, `GetClanSignInRewardsByLevel` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `ConfirmFriendRequest.js` | 76 | `ConfirmFriendRequest` | `src/bus/instance.js`, `src/db/repo/index.js`, `_shared.js`, `src/protocol/protos.js` *(+1 more)* | Runs on `main` (`:3002`) |
| `ConfirmVeteranBundleItem.js` | 10 | `ConfirmVeteranBundleItem` | `_veteran.js` | Stub / minimal |
| `CreateClan.js` | 40 | `CreateClan` | `src/db/repo/index.js`, `_clan.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `DeclineFriendRequest.js` | 29 | `DeclineFriendRequest` | `src/db/repo/index.js`, `_shared.js` | Stub / minimal |
| `DeclineJoinClanApplication.js` | 4 | `DeclineJoinClanApplication` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `DismissClan.js` | 4 | `DismissClan` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `EPClaimBadge.js` | 74 | `EPClaimBadge` | `src/bus/instance.js`, `src/ep/badges.js`, `src/ep/missions.js`, `_shared.js` *(+2 more)* | Runs on `main` (`:3002`) |
| `EPClaimReward.js` | 78 | `EPClaimReward` | `src/ep/badges.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `EPPreorder.js` | 27 | `EPPreorder` | `_shared.js` | Stub / minimal |
| `EPPurchase.js` | 79 | `EPPurchase` | `src/ep/badges.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `EPPurchaseBadge.js` | 31 | `EPPurchaseBadge` | `src/ep/badges.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `EPVideoAdPortal.js` | 22 | `EPVideoAdPortal` | *(none)* | Runs on `main` (`:3002`) |
| `EquipSkill.js` | 70 | `EquipSkill` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `ExchangeGachaExtraReward.js` | 24 | `ExchangeGachaExtraReward` | `_shared.js` | Stub / minimal |
| `ExtendClanScale.js` | 44 | `ExtendClanScale` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `FeedPet.js` | 15 | `FeedPet` | `_pet.js` | Runs on `main` (`:3002`) |
| `FuzzySearchAccountByName.js` | 41 | `FuzzySearchAccountByName` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `FuzzySearchClanByName.js` | 53 | `FuzzySearchClanByName` | `src/db/repo/index.js`, `_clan.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetAccountInfoByAccountID.js` | 49 | `GetAccountInfoByAccountID` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetAccountSubscription.js` | 25 | `GetAccountSubscription`, `GetAccountSubscriptions` | *(none)* | Runs on `main` (`:3002`) |
| `GetActivityDesc.js` | 71 | `GetActivityDesc` | *(none)* | Runs on `main` (`:3002`) |
| `GetAds.js` | 23 | `GetAds` | `_shared.js` | Stub / minimal |
| `GetAdvert.js` | 27 | `GetAdvert` | *(none)* | Runs on `main` (`:3002`) |
| `GetAgoraToken.js` | 20 | `GetAgoraToken` | *(none)* | Stub / minimal |
| `GetAllCupConfig.js` | 80 | `GetAllCupConfig` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetAllSwitchs.js` | 18 | `GetAllSwitchs` | `_loginDescData.js` | Runs on `main` (`:3002`) |
| `GetAttendanceList.js` | 52 | `GetAttendanceList` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetAvatarSkillSlots.js` | 20 | `GetAvatarSkillSlots` | *(none)* | Stub / minimal |
| `GetBackpack.js` | 225 | `GetBackpack` | `src/ep/badges.js`, `_pet.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetBattleTag.js` | 77 | `GetBattleTag` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetBroadcastList.js` | 26 | `GetBroadcastList` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetBundle.js` | 23 | `GetBundle` | `_shared.js` | Stub / minimal |
| `GetCBTGiftsAnnouncement.js` | 24 | `GetCBTGiftsAnnouncement` | `_shared.js` | Stub / minimal |
| `GetCSRankMasterLevel.js` | 16 | `GetCSRankMasterLevel` | `_boRanking.js` | Runs on `main` (`:3002`) |
| `GetClanApplicantListByClanID.js` | 4 | `GetClanApplicantListByClanID` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetClanInfoByClanID.js` | 74 | `GetClanInfoByClanID` | `src/db/repo/index.js`, `_clan.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetClanInfoByClanName.js` | 38 | `GetClanInfoByClanName` | `src/db/repo/index.js`, `_clan.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetClanMembers.js` | 151 | `GetClanMembers` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetClanWeekLeaderboardInfo.js` | 3 | `GetClanWeekLeaderboardInfo` | `_shared.js` | Wrapper → `_leaderboard.js` |
| `GetCurOrRecentCSRankingConfig.js` | 21 | `GetCurOrRecentCSRankingConfig` | `_boRanking.js` | Runs on `main` (`:3002`) |
| `GetCurOrRecentRankingConfig.js` | 21 | `GetCurOrRecentRankingConfig` | `_brRanking.js` | Runs on `main` (`:3002`) |
| `GetCustomEventOpenInfo.js` | 44 | `GetCustomEventOpenInfo` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetDailyLeaderboardByAccountID.js` | 23 | `GetDailyLeaderboardByAccountID` | `_shared.js` | Stub / minimal |
| `GetDailyRankingReward.js` | 3 | `GetDailyRankingReward` | *(none)* | Runs on `main` (`:3002`) |
| `GetEPArchivesInfo.js` | 28 | `GetEPArchivesInfo` | `src/ep/badges.js`, `_shared.js` | Stub / minimal |
| `GetEPInfo.js` | 131 | `GetEPInfo` | `src/ep/badges.js`, `src/ep/missions.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetFacebookFriend.js` | 21 | `GetFacebookFriend` | *(none)* | Stub / minimal |
| `GetFestivalAttendanceInfo.js` | 47 | `GetFestivalAttendanceInfo` | *(none)* | Runs on `main` (`:3002`) |
| `GetFreshActivityInfo.js` | 3 | `GetFreshActivityInfo` | *(none)* | Runs on `main` (`:3002`) |
| `GetFriend.js` | 62 | `GetFriend` | `src/bus/instance.js`, `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetFriendIDs.js` | 30 | `GetFriendIDs` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetFriendRequestList.js` | 27 | `GetFriendRequestList` | `src/db/repo/index.js`, `_shared.js` | Stub / minimal |
| `GetFriendsHurricaneBTeamInfo.js` | 20 | `GetFriendsHurricaneBTeamInfo` | `_hurricaneB.js` | Runs on `main` (`:3002`) |
| `GetGachaDesc.js` | 25 | `GetGachaDesc` | `_gachaData.js` | Runs on `main` (`:3002`) |
| `GetGachaInfo.js` | 29 | `GetGachaInfo` | `_gachaData.js`, `_shared.js` | Stub / minimal |
| `GetGachaProbability.js` | 4 | `GetGachaProbability` | *(none)* | Runs on `main` (`:3002`) |
| `GetGachaSpecialExchangeDesc.js` | 13 | `GetGachaSpecialExchangeDesc` | *(none)* | Runs on `main` (`:3002`) |
| `GetGiftStore.js` | 34 | `GetGiftStore` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetGiftStoreDetails.js` | 20 | `GetGiftStoreDetails` | *(none)* | Runs on `main` (`:3002`) |
| `GetHoodedkillerBInfo.js` | 49 | `GetHoodedkillerBInfo` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetHoodedkillerBSetting.js` | 72 | `GetHoodedkillerBSetting` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetHurricaneBCheckPointSetting.js` | 88 | `GetHurricaneBCheckPointSetting` | `_hurricaneB.js` | Runs on `main` (`:3002`) |
| `GetHurricaneBSetting.js` | 31 | `GetHurricaneBSetting` | `_hurricaneB.js` | Runs on `main` (`:3002`) |
| `GetHurricaneBTeamReward.js` | 28 | `GetHurricaneBTeamReward` | `_hurricaneB.js` | Stub / minimal |
| `GetHurricaneBTeamSetting.js` | 9 | `GetHurricaneBTeamSetting` | `_hurricaneB.js` | Runs on `main` (`:3002`) |
| `GetInstallmentItems.js` | 19 | `GetInstallmentItems` | `_shared.js` | Stub / minimal |
| `GetLimitedEventEntrances.js` | 56 | `GetLimitedEventEntrances` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetLimitedEventOpenEntries.js` | 65 | `GetLimitedEventOpenEntries` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetLimitedEventOpenInfo.js` | 96 | `GetLimitedEventOpenInfo` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetLoginData.js` | 201 | `GetLoginData` | `config/default.js`, `src/db/repo/index.js`, `src/ep/badges.js`, `_authGate.js` *(+2 more)* | Runs on `main` (`:3002`) |
| `GetLuckyWheelDesc.js` | 8 | `GetLuckyWheelDesc` | `_luckyWheel.js`, `_shared.js` | Wrapper → `_luckyWheel.js` |
| `GetLuckyWheelInfo.js` | 10 | `GetLuckyWheelInfo` | `_luckyWheel.js` | Stub / minimal |
| `GetMailList.js` | 89 | `GetMailList` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetManualAllMapRewardStates.js` | 30 | `GetManualAllMapRewardStates` | `src/db/repo/index.js` | Stub / minimal |
| `GetManualCollectInfo.js` | 3 | `GetManualCollectInfo` | *(none)* | Runs on `main` (`:3002`) |
| `GetManualsAllWeaponRewardStates.js` | 30 | `GetManualAllWeaponRewardStates`, `GetManualsAllWeaponRewardStates` | *(none)* | Runs on `main` (`:3002`) |
| `GetMatchStatsHistory.js` | 6 | `GetMatchStatsHistory` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetMysteryPoolInfo.js` | 80 | `GetMysteryPoolInfo` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetMysteryShopInfo.js` | 27 | `GetMysteryShopInfo` | `_shared.js` | Stub / minimal |
| `GetMysteryShopInfoList.js` | 29 | `GetMysteryShopInfoList` | `_shared.js` | Stub / minimal |
| `GetMysteryShopLuckyDraw.js` | 17 | `GetMysteryShopLuckyDraw` | `_shared.js` | Stub / minimal |
| `GetMysteryShopProbability.js` | 21 | `GetMysteryShopProbability` | `_shared.js` | Stub / minimal |
| `GetNewPlayerRewardsList.js` | 21 | `GetNewPlayerRewardsList` | *(none)* | Stub / minimal |
| `GetNewVaultItemDesc.js` | 31 | `GetNewVaultItemDesc` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetPetActions.js` | 4 | `GetPetActions` | `_pet.js` | Runs on `main` (`:3002`) |
| `GetPetList.js` | 35 | `GetPetList` | `_shared.js`, `src/utils/pets.js` | ⚠️ **Overwritten** by `GetPetsList.js` (1.69.1 vs 1.94.1) |
| `GetPetSkins.js` | 38 | `GetPetSkins` | *(none)* | Runs on `main` (`:3002`) |
| `GetPetsList.js` | 15 | `GetPetList`, `GetPetsList` | `_pet.js` | Runs on `main` (`:3002`) |
| `GetPlatformFriendIDs.js` | 21 | `GetPlatformFriendIDs` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetPlatformFriends.js` | 32 | `GetPlatformFriends` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetPlatformProfile.js` | 24 | `GetPlatformProfile` | *(none)* | Runs on `main` (`:3002`) |
| `GetPlayerBriefInfo.js` | 90 | `GetPlayerBriefInfo` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetPlayerCSRankingInfo.js` | 33 | `GetPlayerCSRankingInfo` | `src/db/repo/index.js`, `_boRanking.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetPlayerCSRankingInfoByAccountID.js` | 23 | `GetPlayerCSRankingInfoByAccountID` | `src/db/repo/index.js`, `_boRanking.js` | Stub / minimal |
| `GetPlayerCSRankingSeasonStats.js` | 36 | `GetPlayerCSRankingSeasonStats` | `src/db/repo/index.js`, `_boRanking.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetPlayerPayLevelInfo.js` | 21 | `GetPlayerPayLevelInfo` | *(none)* | Runs on `main` (`:3002`) |
| `GetPlayerPersonalShow.js` | 203 | `GetPlayerPersonalShow` | `src/db/repo/index.js`, `src/ep/badges.js`, `_clan.js`, `_pet.js` *(+1 more)* | Runs on `main` (`:3002`) |
| `GetPlayerRankingInfo.js` | 45 | `GetPlayerRankingInfo` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetPlayerRankingSeasonStats.js` | 47 | `GetPlayerRankingSeasonStats` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetPlayerStats.js` | 43 | `GetPlayerStats` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetPlayerTCStats.js` | 47 | `GetPlayerTCStats` | `src/db/repo/index.js`, `_boRanking.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetPresenceByAccountIds.js` | 20 | `GetPresenceByAccountIds` | *(none)* | Stub / minimal |
| `GetProfiles.js` | 56 | `GetProfiles` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetRandomClanList.js` | 53 | `GetRandomClanList` | `src/db/repo/index.js`, `_clan.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetRankMasterLevel.js` | 28 | `GetRankMasterLevel` | *(none)* | Runs on `main` (`:3002`) |
| `GetRankingSeasonInfo.js` | 38 | `GetRankingSeasonInfo` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetRebateReward.js` | 21 | `GetRebateReward` | *(none)* | Stub / minimal |
| `GetRecommendedFriend.js` | 75 | `GetRecommendedFriend` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `GetRoomList.js` | 19 | `GetRoomList` | *(none)* | Stub / minimal |
| `GetScrollMarquee.js` | 20 | `GetScrollMarquee` | *(none)* | Stub / minimal |
| `GetSkills.js` | 35 | `GetSkills` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetStore.js` | 75 | `GetStore` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetTopNDailyLeaderboard.js` | 23 | `GetTopNDailyLeaderboard` | `_shared.js` | Stub / minimal |
| `GetUnlockProfileInfo.js` | 49 | `GetUnlockProfileInfo` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetUnlockedFittingSlots.js` | 43 | `GetUnlockedFittingSlots` | `_shared.js` | Runs on `main` (`:3002`) |
| `GetVeteranConfigDesc.js` | 17 | `GetVeteranConfigDesc` | `_veteran.js` | Stub / minimal |
| `GetVeteranRewardList.js` | 18 | `GetVeteranRewardList` | `_veteran.js` | Stub / minimal |
| `GetVeteranTaskBigPrize.js` | 7 | `GetVeteranTaskBigPrize` | `_veteran.js` | Runs on `main` (`:3002`) |
| `GetVeteranTaskDesc.js` | 7 | `GetVeteranTaskDesc` | `_veteran.js` | Stub / minimal |
| `GetVeteranTaskInfo.js` | 7 | `GetVeteranTaskInfo` | `_veteran.js` | Stub / minimal |
| `GetVeteranTaskRewards.js` | 7 | `GetVeteranTaskRewards` | `_veteran.js` | Runs on `main` (`:3002`) |
| `GetWallet.js` | 37 | `GetWallet` | `_shared.js` | Runs on `main` (`:3002`) |
| `HoodedkillerBAssassinate.js` | 179 | `HoodedkillerBAssassinate` | `_shared.js` | Runs on `main` (`:3002`) |
| `InitPlayerCSRankingInfo.js` | 20 | `InitPlayerCSRankingInfo` | `_boRanking.js`, `_shared.js` | Stub / minimal |
| `InviteToClan.js` | 26 | `InviteToClan` | `src/db/repo/index.js`, `_shared.js` | Stub / minimal |
| `JoinHurricaneBTeam.js` | 47 | `JoinHurricaneBTeam` | `src/db/repo/index.js`, `_hurricaneB.js` | Runs on `main` (`:3002`) |
| `Leaderboard.js` | 3 | `Leaderboard` | `_leaderboard.js` | Wrapper → `_leaderboard.js` |
| `LinkFacebookAccount.js` | 19 | `LinkFacebookAccount` | *(none)* | Stub / minimal |
| `LobbyBgSwitch.js` | 72 | `LobbyBgSwitch` | *(none)* | Runs on `main` (`:3002`) |
| `Login.js` | 74 | `Login` | `src/db/repo/index.js`, `_authIdentity.js`, `_shared.js` | Runs on `login` (`:3001`) |
| `LoginGetBroadcast.js` | 39 | `LoginGetBroadcast` | *(none)* | Runs on `main` (`:3002`) |
| `LoginGetDesc.js` | 57 | `LoginGetDesc` | `_loginDescData.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `LoginGetProfile.js` | 60 | `LoginGetProfile` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `LoginGetSplash.js` | 72 | `LoginGetSplash` | `_shared.js` | Runs on `main` (`:3002`) |
| `Logout.js` | 29 | `Logout` | `_shared.js` | Stub / minimal |
| `MajorDelAccount.js` | 26 | `MajorDelAccount` | `src/db/repo/index.js`, `_shared.js` | Stub / minimal |
| `MajorGetGlobalLeaderboard.js` | 3 | `MajorGetGlobalLeaderboard` | `_leaderboard.js` | Wrapper → `_leaderboard.js` |
| `MajorGuestBind.js` | 37 | `MajorGuestBind` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `MajorLogin.js` | 80 | `MajorLogin` | `src/db/repo/index.js`, `_authGate.js`, `_authIdentity.js`, `_shared.js` | Runs on `login` (`:3001`) |
| `MajorModifyNickname.js` | 90 | `MajorModifyNickname` | `src/db/repo/index.js`, `_shared.js` | Runs on `login` (`:3001`) |
| `MajorRegister.js` | 47 | `MajorRegister` | `src/db/repo/index.js`, `_authGate.js`, `_authIdentity.js` | Runs on `login` (`:3001`) |
| `MajorSecondaryAccountBind.js` | 36 | `MajorSecondaryAccountBind` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `ModifyClanInfo.js` | 60 | `ModifyClanInfo` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `ModifyClanName.js` | 36 | `ModifyClanName` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `MysteryPurchase.js` | 55 | `MysteryPurchase` | `_shared.js` | Runs on `main` (`:3002`) |
| `OpenTreasureBox.js` | 56 | `OpenTreasureBox` | `_shared.js` | Runs on `main` (`:3002`) |
| `PlatformLogin.js` | 87 | `PlatformLogin` | `src/db/repo/index.js`, `_authGate.js`, `_authIdentity.js`, `_shared.js` | Runs on `login` (`:3001`) |
| `ProcessHurricaneBLevelSettlement.js` | 27 | `ProcessHurricaneBLevelSettlement` | `_hurricaneB.js` | Stub / minimal |
| `Purchase.js` | 185 | `Purchase` | `_shared.js` | Runs on `main` (`:3002`) |
| `PurchaseGacha.js` | 132 | `PurchaseGacha` | `src/bus/instance.js`, `_gachaData.js`, `_shared.js`, `src/protocol/protos.js` *(+1 more)* | Runs on `main` (`:3002`) |
| `PurchaseMysteryAnotherPool.js` | 20 | `PurchaseMysteryAnotherPool` | `_shared.js` | Stub / minimal |
| `QuitClan.js` | 4 | `QuitClan` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `ReadCBTGiftsAnnouncement.js` | 21 | `ReadCBTGiftsAnnouncement` | *(none)* | Stub / minimal |
| `ReadMail.js` | 117 | `ReadMail` | `src/bus/instance.js`, `_shared.js`, `src/protocol/protos.js`, `src/tcp/protocol.js` | Runs on `main` (`:3002`) |
| `ReassignCaptain.js` | 42 | `ReassignCaptain` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `RefreshLuckyWheelShop.js` | 23 | `RefreshLuckyWheelShop` | `_luckyWheel.js` | Stub / minimal |
| `RemoveClanMember.js` | 33 | `RemoveClanMember` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `RemoveFriend.js` | 31 | `RemoveFriend` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `RenamePet.js` | 40 | `RenamePet` | `_shared.js` | Runs on `main` (`:3002`) |
| `RequestAddingFriend.js` | 63 | `RequestAddingFriend` | `src/bus/instance.js`, `src/db/repo/index.js`, `_shared.js`, `src/protocol/protos.js` *(+1 more)* | Runs on `main` (`:3002`) |
| `RequestJoinClan.js` | 125 | `RequestJoinClan` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `RoleDebrisPurchase.js` | 170 | `RoleDebrisPurchase` | `_shared.js` | Runs on `main` (`:3002`) |
| `SaveFittingSlot.js` | 41 | `SaveFittingSlot` | `_shared.js` | Runs on `main` (`:3002`) |
| `SelectPet.js` | 68 | `SelectPet` | `_shared.js`, `src/tcp/groups.js`, `src/tcp/protocol.js`, `src/utils/pets.js` | Runs on `main` (`:3002`) |
| `SelectPetSkill.js` | 41 | `SelectPetSkill` | `_shared.js` | Runs on `main` (`:3002`) |
| `SelectPetSkin.js` | 51 | `SelectPetSkin` | `_shared.js`, `src/tcp/groups.js`, `src/tcp/protocol.js` | Runs on `main` (`:3002`) |
| `SelectProfile.js` | 61 | `SelectProfile` | `_shared.js` | Runs on `main` (`:3002`) |
| `SetGlooDisplay.js` | 28 | `SetGlooDisplay` | `_shared.js` | Stub / minimal |
| `SetLobbyDisplay.js` | 4 | `SetLobbyDisplay` | `_shared.js` | ⚠️ **Overwritten** by `WorkshopEndpoints.js` |
| `SetPregameShowChoices.js` | 52 | `SetPregameShowChoices` | `_shared.js` | Runs on `main` (`:3002`) |
| `SetShowRank.js` | 26 | `SetShowRank` | `_shared.js` | Stub / minimal |
| `SetWeaponRack.js` | 4 | `SetWeaponRack` | `_shared.js` | ⚠️ **Overwritten** by `WorkshopEndpoints.js` (breaks `GetLoginData.js`) |
| `ShareWorkshopSlot.js` | 5 | `ShareWorkshopSlot` | `WorkshopEndpoints.js` | Alias → `WorkshopEndpoints.js` |
| `SkipOffHurricaneBSelectedLevel.js` | 26 | `SkipOffHurricaneBSelectedLevel` | `_hurricaneB.js` | Stub / minimal |
| `SpinLuckyWheel.js` | 15 | `SpinLuckyWheel` | `_luckyWheel.js` | Stub / minimal |
| `StartHurricaneBSelectedLevel.js` | 16 | `StartHurricaneBSelectedLevel` | `_hurricaneB.js` | Stub / minimal |
| `SubscribeWorkshopCode.js` | 5 | `SubscribeWorkshopCode` | `WorkshopEndpoints.js` | Alias → `WorkshopEndpoints.js` |
| `UnlockFittingSlot.js` | 40 | `UnlockFittingSlot` | `_shared.js` | Runs on `main` (`:3002`) |
| `UnlockProfile.js` | 90 | `UnlockProfile` | `_shared.js` | Runs on `main` (`:3002`) |
| `UnlockSkillSlot.js` | 102 | `UnlockSkillSlot` | `src/db/repo/index.js`, `_shared.js` | Runs on `main` (`:3002`) |
| `UnlockWorkshopSlot.js` | 5 | `UnlockWorkshopSlot` | `WorkshopEndpoints.js` | Alias → `WorkshopEndpoints.js` |
| `UpdateSocialBasicInfo.js` | 93 | `UpdateSocialBasicInfo` | `_shared.js` | Runs on `main` (`:3002`) |
| `UpdateWorkshopBasicInfo.js` | 5 | `UpdateWorkshopBasicInfo` | `WorkshopEndpoints.js` | Alias → `WorkshopEndpoints.js` |
| `UploadWorkshop.js` | 5 | `UploadWorkshop` | `WorkshopEndpoints.js` | Alias → `WorkshopEndpoints.js` |
| `VeteranClaimReward.js` | 9 | `VeteranClaimReward` | `_veteran.js` | Stub / minimal |
| `VeteranTaskTrigger.js` | 9 | `VeteranTaskTrigger` | `_veteran.js` | Stub / minimal |
| `WorkshopEndpoints.js` | 282 | `DeleteWorkshopInfo`, `DownloadWorkshop`, `GetWorkshopAccountInfo`... | `_workshop.js` | Runs on `main` (`:3002`) |

---

## 5. TCP Gateway, Chat & Matchmaker (`src/tcp/` — All 49 Files)

> **How they are loaded:** `src/tcp/router.js` auto-loads every `.js` file in `src/tcp/handlers/` and registers `protocol:subcmd` from `protocol/protos/tcp.proto` (loaded via `src/tcp/protocol.js`).

### 5.1 Core TCP Modules (12 files + 3 server entrypoints)
| File | Lines | Used By | Uses |
| :--- | ---: | :--- | :--- |
| `src/servers/chat.js` | 918 | *Process entrypoint* | `config/default.js`, `src/bus/instance.js`, `src/bus/proto.js`, `src/db/repo/index.js`, `src/logger.js`, `src/protocol/protos.js` *(+1 more)* |
| `src/servers/matchmaker.js` | 40 | *Process entrypoint* | `config/default.js`, `src/bus/instance.js`, `src/logger.js`, `matchmaker.js` |
| `src/servers/tcp.js` | 20 | *Process entrypoint* | `config/default.js`, `src/logger.js`, `gateway.js` |
| `src/tcp/antiaddiction.js` | 114 | ⚠️ **DEAD (0 callers)** | `src/bus/instance.js`, `src/logger.js`, `src/protocol/protos.js`, `protocol.js` |
| `src/tcp/csadvanced.js` | 270 | `scripts/csadvanced-smoke.js`, `handlers/RoomStart.js` | `src/logger.js` |
| `src/tcp/fleet.js` | 38 | `handlers/RoomStart.js`, `matchmaker.js` | `src/bus/instance.js` |
| `src/tcp/framing.js` | 84 | `src/servers/chat.js`, `gateway.js` | *(none)* |
| `src/tcp/gateway.js` | 721 | `scripts/chat-smoke.js`, `src/servers/tcp.js` | `config/default.js`, `src/bus/index.js`, `src/bus/instance.js`, `src/db/authStore.js`, `src/db/repo/index.js`, `src/logger.js` *(+8 more)* |
| `src/tcp/groups.js` | 739 | `scripts/chat-smoke.js`, `scripts/group-code-smoke.js`, `scripts/group-start-smoke.js`, `src/handlers/SelectPet.js`, `src/handlers/SelectPetSkin.js`, `gateway.js`, `handlers/GetGroupCode.js`, `handlers/GroupAccept.js` *(+17 more)* | `src/logger.js`, `protocol.js` |
| `src/tcp/matchmaker.js` | 319 | `scripts/group-start-smoke.js`, `src/servers/matchmaker.js`, `gateway.js`, `handlers/GroupStart.js`, `handlers/GroupStop.js`, `handlers/MatchmakingCancel.js`, `handlers/MatchmakingDropMatch.js`, `handlers/MatchmakingStart.js` *(+1 more)* | `config/default.js`, `src/bus/instance.js`, `src/db/repo/index.js`, `src/handlers/_shared.js`, `src/logger.js`, `src/protocol/protos.js` *(+4 more)* |
| `src/tcp/matchstats.js` | 112 | `src/servers/settlement.js` | `src/protocol/protos.js` |
| `src/tcp/protocol.js` | 57 | `scripts/chat-smoke.js`, `scripts/group-code-smoke.js`, `scripts/group-start-smoke.js`, `scripts/reconnect-smoke.js`, `scripts/room-smoke.js`, `src/admin-panel/server.js`, `src/handlers/ConfirmFriendRequest.js`, `src/handlers/EPClaimBadge.js` *(+47 more)* | `src/protocol/protos.js` |
| `src/tcp/rooms.js` | 549 | `scripts/room-smoke.js`, `src/admin-panel/server.js`, `gateway.js`, `handlers/RoomChange.js`, `handlers/RoomCountDown.js`, `handlers/RoomCreate.js`, `handlers/RoomInfo.js`, `handlers/RoomJoin.js` *(+6 more)* | `config/default.js`, `src/bus/instance.js`, `src/logger.js`, `src/protocol/protos.js`, `protocol.js` |
| `src/tcp/roomsettings.js` | 106 | `scripts/roomsettings-smoke.js`, `handlers/RoomStart.js` | *(none)* |
| `src/tcp/router.js` | 80 | `scripts/group-code-smoke.js`, `gateway.js` | `src/logger.js`, `src/protocol/protos.js` |

### 5.2 TCP Handlers (`src/tcp/handlers/` — All 37 Files)
| Handler File | Lines | Protocol | Subcmd(s) | Req → Res Type | Uses |
| :--- | ---: | :--- | :--- | :--- | :--- |
| `Channel.js` | 394 | `EProtocol.CHANNEL`, `EProtocol.CHAT` | `1`, `2`, `EChannel.JOIN_CHANNEL`, `EChannel.JOIN_WORLD_CHAN_NTF`, `EChannel.LEAVE_CHANNEL`, `EChannel.TEXT_MSG`, `EChannel.TEXT_MSG_NTF` | `tcp.ChannelIDReq, tcp.LikeMsgReq, tcp.ReportChatReq, tcp.TextMsgReq` → `tcp.ChannelIDReq, tcp.JoinWorldChanNtf, tcp.TextMsgReq` | `src/bus/instance.js`, `src/protocol/protos.js`, `protocol.js` |
| `GameOpeningInfo.js` | 316 | `EProtocol.MATCHMAKING` | `EMatchmaking.GAMEOPENINGINFO` | `GameOpeningInfoReq` → `GameOpeningInfoRes` | `protocol.js` |
| `GetGroupCode.js` | 43 | `EProtocol.GROUP` | `EGroup.GETGROUPCODE` | `tcp.GetGroupCodeReq` → `tcp.GetGroupCodeNtf` | `groups.js`, `protocol.js` |
| `GroupAccept.js` | 45 | `EProtocol.GROUP` | `EGroup.ACCEPT` | `tcp.GroupAcceptReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupAcceptJoin.js` | 38 | `EProtocol.GROUP` | `EGroup.ACCEPTJOIN` | `tcp.GroupAcceptJoinReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupChange.js` | 22 | `EProtocol.GROUP` | `EGroup.CHANGE` | `tcp.GroupChangeReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupChangeAvailableMaps.js` | 23 | `EProtocol.GROUP` | `EGroup.CHANGEAVAILABLEMAPS` | `tcp.GroupChangeAvailableMapsReq` → `tcp.GroupChangeAvailableMapsNtf` | `groups.js`, `protocol.js` |
| `GroupChangePubPvt.js` | 27 | `EProtocol.GROUP` | `EGroup.CHANGEPUBPVT` | `ChangePubPvtReq` → `ChangePubPvtNtf` | `groups.js`, `protocol.js` |
| `GroupCreate.js` | 66 | `EProtocol.GROUP` | `EGroup.CREATE` | `tcp.GroupCreateReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupInfo.js` | 30 | `EProtocol.GROUP` | `EGroup.GROUPINFO` | `tcp.GroupInfoReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupInvite.js` | 48 | `EProtocol.GROUP` | `EGroup.INVITE` | `tcp.GroupInviteReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupJoin.js` | 35 | `EProtocol.GROUP` | `EGroup.JOIN` | `tcp.GroupJoinReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupKickout.js` | 30 | `EProtocol.GROUP` | `EGroup.KICKOUT` | `KickOutReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupLeave.js` | 21 | `EProtocol.GROUP` | `EGroup.LEAVE` | `tcp.GroupLeaveReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupReady.js` | 21 | `EProtocol.GROUP` | `EGroup.READY` | `tcp.GroupReadyReq` → `tcp.GroupInfo` | `groups.js`, `protocol.js` |
| `GroupRefuse.js` | 20 | `EProtocol.GROUP` | `EGroup.REFUSE` | `tcp.GroupRefuseReq` → `-` | `protocol.js` |
| `GroupShowEmote.js` | 25 | `EProtocol.GROUP` | `EGroup.SHOWEMOTE` | `ShowEmoteReq` → `ShowEmoteNtf` | `groups.js`, `protocol.js` |
| `GroupShowPetAction.js` | 24 | `EProtocol.GROUP` | `EGroup.SHOWPETACTION` | `ShowPetActionReq` → `ShowPetActionNtf` | `groups.js`, `protocol.js` |
| `GroupStart.js` | 108 | `EProtocol.GROUP` | `EGroup.START` | `tcp.GroupStartReq` → `tcp.GroupStartNtf` | `groups.js`, `matchmaker.js`, `protocol.js` |
| `GroupStop.js` | 57 | `EProtocol.GROUP` | `EGroup.STOP` | `tcp.GroupStopReq` → `tcp.GroupStopNtf` | `groups.js`, `matchmaker.js`, `protocol.js` |
| `MatchmakingCancel.js` | 71 | `EProtocol.MATCHMAKING` | `EMatchmaking.CANCEL`, `EMatchmaking.GROUPCANCEL` | `-` → `-` | `groups.js`, `matchmaker.js`, `protocol.js` |
| `MatchmakingDropMatch.js` | 28 | `EProtocol.MATCHMAKING` | `EMatchmaking.DROPMATCH` | `-` → `-` | `matchmaker.js`, `protocol.js` |
| `MatchmakingStart.js` | 131 | `EProtocol.MATCHMAKING` | `EMatchmaking.GROUPSTART`, `EMatchmaking.START` | `MatchmakingGroupStartReq, MatchmakingStartReq` → `MatchmakingStartNtf` | `groups.js`, `matchmaker.js`, `protocol.js` |
| `Mtp.js` | 24 | `EProtocol.MTP` | `1` | `-` → `-` | `protocol.js` |
| `PresenceList.js` | 41 | `EProtocol.PRESENCE` | `EPresence.PRESENCELIST` | `PresenceListReq` → `PresenceListRes` | `src/bus/instance.js`, `src/handlers/_shared.js`, `protocol.js` |
| `RoomChange.js` | 26 | `EProtocol.ROOM` | `ECustomRoom.CHANGE` | `tcp.RoomChangeReq` → `tcp.RoomInfo` | `protocol.js`, `rooms.js` |
| `RoomCountDown.js` | 27 | `EProtocol.ROOM` | `ECustomRoom.COUNTDOWN` | `tcp.RoomCountDownReq` → `-` | `protocol.js`, `rooms.js` |
| `RoomCreate.js` | 22 | `EProtocol.ROOM` | `ECustomRoom.CREATE` | `tcp.RoomCreateReq` → `tcp.RoomInfo` | `protocol.js`, `rooms.js` |
| `RoomCreateRule.js` | 119 | `EProtocol.ROOM` | `ECustomRoom.ROOM_CREATE_RULE` | `-` → `proto.RoomCreateRuleRes` | `protocol.js` |
| `RoomInfo.js` | 23 | `EProtocol.ROOM` | `ECustomRoom.ROOMINFO` | `tcp.RoomInfoReq` → `tcp.RoomInfo` | `protocol.js`, `rooms.js` |
| `RoomJoin.js` | 29 | `EProtocol.ROOM` | `ECustomRoom.JOIN` | `tcp.RoomJoinReq` → `-` | `protocol.js`, `rooms.js` |
| `RoomKick.js` | 26 | `EProtocol.ROOM` | `ECustomRoom.KICK` | `tcp.RoomKickReq` → `-` | `protocol.js`, `rooms.js` |
| `RoomLeave.js` | 30 | `EProtocol.ROOM` | `ECustomRoom.LEAVE` | `tcp.RoomLeaveReq` → `-` | `protocol.js`, `rooms.js` |
| `RoomList.js` | 19 | `EProtocol.ROOM` | `ECustomRoom.ROOMLIST` | `tcp.RoomListReq` → `tcp.RoomListRes` | `protocol.js`, `rooms.js` |
| `RoomSetReady.js` | 22 | `EProtocol.ROOM` | `ECustomRoom.SETREADY` | `tcp.RoomSetReadyReq` → `-` | `protocol.js`, `rooms.js` |
| `RoomStart.js` | 129 | `EProtocol.ROOM` | `ECustomRoom.START` | `tcp.RoomStartReq` → `-` | `src/bus/instance.js`, `src/db/repo/index.js`, `csadvanced.js`, `fleet.js`, `matchmaker.js` *(+3 more)* |
| `RoomSwitchSeat.js` | 32 | `EProtocol.ROOM` | `ECustomRoom.SWITCHSEAT` | `tcp.RoomSwitchSeatReq` → `-` | `protocol.js`, `rooms.js` |

---

## 6. Go UDP Match Server (`match-server/` — All `.go` Files)

> **Note:** All root `match-server/*.go` files belong to `package main` (compiled together into one binary). Table shows which other files in `package main` call each file's functions and which subpackages/commands it touches.

### 6.1 Root Match Engine (`match-server/*.go`)
| File | Lines | Called By (Same Pkg) | Calls / Subpackages | Key Packet Cmds |
| :--- | ---: | :--- | :--- | :--- |
| `admin.go` | 53 | `main.go` | `main.go`, `match.go`, ``bus/``, ``bus/pb/`` | - |
| `attachment.go` | 177 | `battleroyale.go`, `cssync.go`, `deathmatch.go`, `handlers.go`, `loot.go`, `match.go` *(+2 more)* | `battleroyale.go`, `deathmatch.go`, `loot.go`, `purchase.go`, `session.go`, `weapons.go` *(+2 more)* | `CmdAttachmentChanged` |
| `battleflag.go` | 110 | `handlers.go`, `match.go` | `deathmatch.go`, ``message/``, ``packet/`` | `CmdBattleFlagSync` |
| `battleroyale.go` | 815 | `attachment.go`, `cssync.go`, `durability.go`, `handlers.go`, `loot.go`, `match.go` *(+3 more)* | `attachment.go`, `deathmatch.go`, `loot.go`, `purchase.go`, `safezone.go`, `session.go` *(+3 more)* | `CmdAddPickupList`, `CmdAirDrop` |
| `combat.go` | 173 | `cssync.go`, `durability.go`, `fire.go`, `gloo.go`, `handlers.go`, `knockdown.go` *(+3 more)* | `cssync.go`, `deathmatch.go`, `knockdown.go`, `match.go`, `session.go`, ``anticheat/`` *(+2 more)* | `CmdPRISync` |
| `config.go` | 127 | `main.go` | ``message/``, ``packet/`` | `CmdForceSync`, `CmdTeleport` |
| `cssync.go` | 320 | `combat.go`, `deathmatch.go`, `ep.go`, `fire.go`, `gloo.go`, `match.go` *(+4 more)* | `attachment.go`, `battleroyale.go`, `combat.go`, `deathmatch.go`, `durability.go`, `economy.go` *(+10 more)* | `CmdBindPRI`, `CmdCSShop`, `CmdChangeHeldItem`, `CmdDelContainer`, `CmdPRISync` |
| `deathmatch.go` | 498 | `attachment.go`, `battleflag.go`, `battleroyale.go`, `combat.go`, `cssync.go`, `equip.go` *(+8 more)* | `attachment.go`, `cssync.go`, `durability.go`, `equip.go`, `knockdown.go`, `round.go` *(+4 more)* | `CmdDead`, `CmdHurtAnim`, `CmdKnockDown`, `CmdKnockRevive`, `CmdNotifyRevive` |
| `durability.go` | 144 | `cssync.go`, `deathmatch.go`, `handlers.go`, `purchase.go`, `training.go` | `battleroyale.go`, `combat.go`, `equip.go`, `loot.go`, `purchase.go`, `session.go` *(+2 more)* | `CmdChangeHeldItem`, `CmdEquipmentChanged`, `CmdRemoveInventoryList`, `CmdSyncInventory` |
| `economy.go` | 87 | `cssync.go`, `match.go`, `matchsettings.go` | *(none)* | - |
| `emote.go` | 25 | `handlers.go` | `fire.go`, ``message/``, ``packet/`` | `CmdEmote` |
| `ep.go` | 73 | `match.go`, `purchase.go` | `cssync.go`, `knockdown.go`, `manager.go`, `session.go`, ``packet/`` | `CmdPRISync` |
| `equip.go` | 212 | `cssync.go`, `deathmatch.go`, `durability.go`, `handlers.go`, `loot.go`, `match.go` *(+2 more)* | `deathmatch.go`, `fire.go`, `loot.go`, `purchase.go`, `session.go`, ``message/`` *(+1 more)* | `CmdChangeHeldItem`, `CmdEquipmentChanged` |
| `fire.go` | 90 | `emote.go`, `equip.go`, `grenade.go`, `handlers.go` | `combat.go`, `cssync.go`, `knockdown.go`, `session.go`, ``packet/`` | `CmdPRISync`, `CmdReloadFinish`, `CmdReloadStart`, `CmdStartSniper`, `CmdStopFire` |
| `fleet.go` | 19 | `main.go` | *(none)* | - |
| `gloo.go` | 350 | `cssync.go`, `handlers.go`, `loot.go`, `match.go`, `purchase.go`, `training.go` | `combat.go`, `cssync.go`, `loot.go`, `manager.go`, `match.go`, `session.go` *(+2 more)* | `CmdAddIcewall`, `CmdChangeHeldItem`, `CmdDropInventory`, `CmdPRISync`, `CmdRemoveIcewall` |
| `grenade.go` | 18 | `handlers.go` | `fire.go`, ``packet/`` | - |
| `guard.go` | 96 | `main.go` | *(none)* | - |
| `handlers.go` | 714 | `main.go` | `attachment.go`, `battleflag.go`, `battleroyale.go`, `combat.go`, `deathmatch.go`, `durability.go` *(+20 more)* | `CmdAck`, `CmdAddIcewall`, `CmdBattleFlagReq`, `CmdCSPurchase`, `CmdChangeHeldItem` |
| `knockdown.go` | 116 | `combat.go`, `deathmatch.go`, `ep.go`, `fire.go`, `handlers.go`, `manager.go` *(+4 more)* | `combat.go`, `weapons.go`, ``message/`` | - |
| `loot.go` | 497 | `attachment.go`, `battleroyale.go`, `durability.go`, `equip.go`, `gloo.go`, `handlers.go` *(+2 more)* | `attachment.go`, `battleroyale.go`, `deathmatch.go`, `equip.go`, `gloo.go`, `purchase.go` *(+4 more)* | `CmdAddContainer`, `CmdAddPickup`, `CmdAddPickupList`, `CmdDelContainer`, `CmdDelPickup` |
| `main.go` | 297 | *Binary entrypoint* | `admin.go`, `config.go`, `fleet.go`, `guard.go`, `handlers.go`, `reuseport.go` *(+6 more)* | `CmdAck`, `CmdPing` |
| `manager.go` | 150 | `cssync.go`, `ep.go`, `gloo.go`, `handlers.go`, `match.go` | `knockdown.go`, `main.go`, `match.go`, `matchhandle.go`, `skill.go` | - |
| `match.go` | 1499 | `admin.go`, `combat.go`, `gloo.go`, `handlers.go`, `manager.go`, `matchhandle.go` *(+4 more)* | `attachment.go`, `battleflag.go`, `battleroyale.go`, `combat.go`, `cssync.go`, `deathmatch.go` *(+18 more)* | `CmdBattleStart`, `CmdClientPos`, `CmdDead`, `CmdGRISync`, `CmdInGameChat` |
| `matchhandle.go` | 54 | `manager.go` | `main.go`, `match.go` | - |
| `matchsettings.go` | 180 | `cssync.go`, `match.go`, `shop.go`, `training.go` | `economy.go`, ``message/`` | - |
| `medkit.go` | 144 | `handlers.go`, `match.go` | `deathmatch.go`, `knockdown.go`, `session.go`, ``message/``, ``packet/`` | `CmdDoAction`, `CmdPRISync` |
| `player.go` | 208 | `handlers.go`, `match.go` | `spawns.go`, ``message/``, ``token/`` | - |
| `purchase.go` | 369 | `attachment.go`, `battleroyale.go`, `cssync.go`, `durability.go`, `equip.go`, `handlers.go` *(+3 more)* | `attachment.go`, `battleroyale.go`, `cssync.go`, `deathmatch.go`, `durability.go`, `ep.go` *(+8 more)* | `CmdCSPurchase`, `CmdPRISync`, `CmdShopPurchaseCount`, `CmdSyncInventory` |
| `results.go` | 120 | `round.go` | `battleroyale.go`, ``bus/pb/`` | - |
| `reuseport.go` | 72 | `main.go` | *(none)* | - |
| `reuseport_linux.go` | 23 | `reuseport_other.go` | `reuseport_other.go` | - |
| `reuseport_other.go` | 11 | `reuseport_linux.go` | `reuseport_linux.go` | - |
| `round.go` | 82 | `deathmatch.go`, `match.go`, `training.go` | `deathmatch.go`, `match.go`, `results.go`, `session.go`, ``message/``, ``packet/`` | `CmdCSRoundResult`, `CmdMatchEnd`, `CmdPlayerJoin`, `CmdTeleport` |
| `safezone.go` | 139 | `battleroyale.go`, `match.go` | `battleroyale.go`, `deathmatch.go`, `spawns.go`, ``message/``, ``packet/`` | `CmdSafeZoneChange` |
| `session.go` | 235 | `attachment.go`, `battleroyale.go`, `combat.go`, `cssync.go`, `deathmatch.go`, `durability.go` *(+12 more)* | `cssync.go`, `match.go`, `writer.go`, ``message/``, ``packet/`` | `CmdHello`, `CmdMatchEnd`, `CmdPRISync` |
| `shop.go` | 58 | `purchase.go` | `matchsettings.go`, ``message/`` | - |
| `shoptraining.go` | 56 | ⚠️ **UNUSED (0 callers)** | ``message/`` | - |
| `skill.go` | 767 | `deathmatch.go`, `handlers.go`, `main.go`, `manager.go`, `match.go`, `training.go` | `combat.go`, `cssync.go`, `knockdown.go`, `match.go`, `session.go`, ``packet/`` | `CmdPRISync`, `CmdStopActiveSkill`, `CmdSyncActSkill`, `CmdSyncActiveSkillState`, `CmdUseActiveSkill` |
| `spawns.go` | 284 | `battleroyale.go`, `match.go`, `player.go`, `safezone.go` | ``message/`` | - |
| `training.go` | 983 | `cssync.go`, `handlers.go` | `attachment.go`, `combat.go`, `cssync.go`, `deathmatch.go`, `durability.go`, `equip.go` *(+13 more)* | `CmdBindPRI`, `CmdGRISync`, `CmdJoinMatchFinished`, `CmdJoinMatchRes`, `CmdNotifyRevive` |
| `weapons.go` | 2563 | `attachment.go`, `cssync.go`, `handlers.go`, `knockdown.go`, `loot.go`, `purchase.go` | *(none)* | - |
| `writer.go` | 306 | `main.go`, `session.go`, `training.go` | ``packet/`` | `CmdObserverJoin` |

### 6.2 Go Subpackages (`cmd/`, `crypto/`, `packet/`, `token/`, `bus/`, `anticheat/`, `message/`, `weapondata/`, `xdp/`)
| Package / Path | Files | Imported / Used By |
| :--- | ---: | :--- |
| `match-server/cmd/anticheat/main.go` | 1 | Standalone anti-cheat HTTP Admin API binary (uses `anticheat/`) |
| `match-server/cmd/bussmoke/main.go` | 1 | `Makefile` `bus-smoke-go` test CLI (uses `bus/`, `bus/pb/`) |
| `match-server/crypto/` | 3 | `match-server/packet/packet.go` (CRC7 + TEA CBC) |
| `match-server/packet/` | 2 | **28 files** in `match-server/` (UDP framing, `SendOption`, `Cmd*` enum) |
| `match-server/token/` | 2 | `match-server/player.go` (HS256 JWT verifier for `prepare_token`) |
| `match-server/bus/` + `bus/pb/` | 3 | `main.go`, `admin.go`, `results.go`, `cmd/bussmoke/main.go` (generated from `proto/bus/*.proto`) |
| `match-server/anticheat/` | 19 | `main.go`, `handlers.go`, `combat.go`, `match.go`, `cmd/anticheat/main.go` *(Note: `ProcessPacketInbound` unused)* |
| `match-server/message/` | 34 | **26 files** in `match-server/` (binary packet serializers; only `joinreq.go` & `playerjoin.go` have tests) |
| `match-server/weapondata/WeaponTable.csv` | 1 | Embedded by `match-server/weapons.go` |
| `match-server/weapondata/{WeaponSkin,AttachmentTable,AttachmentTable_Equipment}.csv` | 3 | ⚠️ **NOT embedded / NOT parsed** |
| `match-server/xdp/` | 3 | Standalone Linux BPF/XDP rate-limiter (`xdp_ratelimit.c`, `Makefile`, `README.md`) |

### 6.3 Go Test Files (8 total)
- `match-server/anticheat/anticheat_test.go` (297 lines)
- `match-server/crypto/crypto_test.go` (65 lines)
- `match-server/message/joinreq_test.go` (130 lines)
- `match-server/message/playerjoin_test.go` (112 lines)
- `match-server/packet/packet_test.go` (69 lines)
- `match-server/skill_test.go` (455 lines)
- `match-server/token/jwt_test.go` (79 lines)
- `match-server/writer_test.go` (89 lines)

---

## 7. Auth Service & Web Frontend (`auth/`)

> Both `auth-connect` (`:5000`) and `auth-login` (`:25565`) share `auth/shared/` (`@libmadoka/shared` or relative imports).

| File | Lines | Used By | Uses | Mounted Routes / Role |
| :--- | ---: | :--- | :--- | :--- |
| `auth/connect-server/src/app.js` | 154 | `connect-server/src/index.js` | `connect-server/src/routes/graph.js`, `connect-server/src/routes/misc.js`, `connect-server/src/routes/oauth.js`, `connect-server/src/routes/sdk.js` |  |
| `auth/connect-server/src/index.js` | 53 | *Process entrypoint* | `connect-server/src/app.js` |  |
| `auth/connect-server/src/routes/graph.js` | 158 | `connect-server/src/app.js` | *(none)* |  |
| `auth/connect-server/src/routes/misc.js` | 21 | `connect-server/src/app.js` | *(none)* | 2 routes: GET `/app/info/get`, GET `/health` |
| `auth/connect-server/src/routes/oauth.js` | 127 | `connect-server/src/app.js` | *(none)* | 4 routes: ALL `/oauth/token/facebook/exchange`, GET `/oauth/logout`, GET `/oauth/token/inspect`, POST `/oauth/token` |
| `auth/connect-server/src/routes/sdk.js` | 520 | `connect-server/src/app.js` | *(none)* | 29 routes: ALL `/oauth/logout`, GET `/api/msdk/info/app-items`, GET `/api/msdk/info/event/config`, GET `/api/msdk/info/event/pricing`... |
| `auth/login-server/src/app.js` | 240 | `login-server/src/index.js` | `login-server/src/routes/admin.js`, `login-server/src/routes/api.js`, `login-server/src/routes/dialog.js`, `login-server/src/routes/discord.js`, `login-server/src/routes/frontend.js` *(+6 more)* |  |
| `auth/login-server/src/claim-store.js` | 37 | *(none)* | *(none)* |  |
| `auth/login-server/src/discord-client.js` | 161 | `login-server/src/routes/discord.js` | *(none)* |  |
| `auth/login-server/src/index.js` | 79 | *Process entrypoint* | `login-server/src/app.js` |  |
| `auth/login-server/src/key-flow.js` | 49 | `login-server/src/routes/api.js` | `shared/src/index.js` |  |
| `auth/login-server/src/login-flow.js` | 155 | `login-server/src/routes/discord.js` | *(none)* |  |
| `auth/login-server/src/middleware/ban-check.js` | 109 | *(none)* | `MISSING:./middleware/ban-check` |  |
| `auth/login-server/src/routes/admin.js` | 921 | `login-server/src/app.js`, `login-server/src/routes/discord.js` | *(none)* | 32 routes: DELETE `/admin/api/keys/:key`, DELETE `/admin/api/keys/delete-unused`, DELETE `/admin/api/rewards/:code`, GET `/admin/api/audit`... |
| `auth/login-server/src/routes/api.js` | 1029 | `login-server/src/app.js` | `login-server/src/key-flow.js`, `login-server/src/verification-store.js`, `login-server/src/views/redirect.js` | 27 routes: GET `/api/health`, GET `/api/keys/session`, GET `/api/keys/verify`, GET `/api/redeem/history`... |
| `auth/login-server/src/routes/dialog.js` | 111 | `login-server/src/app.js` | `login-server/src/views/fake-503.js` |  |
| `auth/login-server/src/routes/discord.js` | 249 | `login-server/src/app.js` | `login-server/src/discord-client.js`, `login-server/src/login-flow.js`, `login-server/src/routes/admin.js`, `login-server/src/verification-store.js`, `login-server/src/views/error.js` *(+1 more)* |  |
| `auth/login-server/src/routes/frontend.js` | 384 | `login-server/src/app.js` | `login-server/src/verification-store.js` | 35 routes: GET `/`, GET `/admin/*`, GET `/admin`, GET `/auth/discord/keys`... |
| `auth/login-server/src/routes/health.js` | 62 | `login-server/src/app.js` | *(none)* | 1 routes: GET `/` |
| `auth/login-server/src/routes/legal.js` | 49 | `login-server/src/app.js` | `login-server/src/views/legal/cookie-policy.js`, `login-server/src/views/legal/privacy.js`, `login-server/src/views/legal/terms.js` | 1 routes: GET `/legal` |
| `auth/login-server/src/routes/misc.js` | 28 | `login-server/src/app.js` | *(none)* | 1 routes: GET `/health` |
| `auth/login-server/src/routes/pair.js` | 31 | `login-server/src/app.js` | *(none)* | 1 routes: GET `/pair/status` |
| `auth/login-server/src/routes/shop.js` | 221 | `login-server/src/app.js` | *(none)* | 6 routes: GET `/api/shop/orders/:id`, GET `/api/shop/orders`, GET `/api/shop/packages`, POST `/api/shop/orders/:id/process`... |
| `auth/login-server/src/verification-store.js` | 298 | `login-server/src/routes/api.js`, `login-server/src/routes/discord.js`, `login-server/src/routes/frontend.js` | *(none)* |  |
| `auth/login-server/src/views/_util.js` | 15 | `login-server/src/views/error.js`, `login-server/src/views/legal/legal-layout.js`, `login-server/src/views/redirect.js` | *(none)* |  |
| `auth/login-server/src/views/error.js` | 127 | `login-server/src/app.js`, `login-server/src/routes/discord.js` | `login-server/src/views/_util.js` |  |
| `auth/login-server/src/views/fake-503.js` | 122 | `login-server/src/routes/dialog.js` | *(none)* |  |
| `auth/login-server/src/views/legal/config.js` | 48 | `login-server/src/views/legal/cookie-policy.js`, `login-server/src/views/legal/legal-layout.js`, `login-server/src/views/legal/privacy.js`, `login-server/src/views/legal/terms.js` | *(none)* |  |
| `auth/login-server/src/views/legal/cookie-policy.js` | 320 | `login-server/src/routes/legal.js` | `login-server/src/views/legal/config.js`, `login-server/src/views/legal/legal-layout.js` |  |
| `auth/login-server/src/views/legal/legal-layout.js` | 1869 | `login-server/src/views/legal/cookie-policy.js`, `login-server/src/views/legal/privacy.js`, `login-server/src/views/legal/terms.js` | `login-server/src/views/_util.js`, `login-server/src/views/legal/config.js` |  |
| `auth/login-server/src/views/legal/privacy.js` | 380 | `login-server/src/routes/legal.js` | `login-server/src/views/legal/config.js`, `login-server/src/views/legal/legal-layout.js` |  |
| `auth/login-server/src/views/legal/terms.js` | 419 | `login-server/src/routes/legal.js` | `login-server/src/views/legal/config.js`, `login-server/src/views/legal/legal-layout.js` |  |
| `auth/login-server/src/views/redirect.js` | 123 | `login-server/src/routes/api.js`, `login-server/src/routes/discord.js` | `login-server/src/views/_util.js` |  |
| `auth/login-server/static/cookie-consent.js` | 923 | *(none)* | *(none)* |  |
| `auth/login-server/static/dialog.js` | 74 | *(none)* | *(none)* |  |
| `auth/login-server/static/download-i18n.js` | 652 | *(none)* | *(none)* |  |
| `auth/login-server/static/kyze-i18n.js` | 1068 | *(none)* | *(none)* |  |
| `auth/login-server/static/legal-i18n.js` | 3856 | *(none)* | *(none)* |  |
| `auth/login-server/static/site-prefs.js` | 547 | *(none)* | *(none)* |  |
| `auth/scripts/migrate-mongo-to-pg.js` | 159 | *(none)* | *(none)* |  |
| `auth/shared/src/audit-log.js` | 99 | `shared/src/index.js` | `shared/src/logger.js` |  |
| `auth/shared/src/config.js` | 141 | `shared/src/email.js`, `shared/src/index.js`, `shared/src/logger.js`, `shared/src/mongo.js`, `shared/src/pg.js` *(+2 more)* | *(none)* |  |
| `auth/shared/src/email.js` | 372 | `shared/src/index.js` | `shared/src/config.js` |  |
| `auth/shared/src/http-errors.js` | 31 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/ids.js` | 48 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/index.js` | 134 | `login-server/src/key-flow.js` + *workspace package import by `connect-server` & `login-server`* | `shared/src/audit-log.js`, `shared/src/config.js`, `shared/src/email.js`, `shared/src/http-errors.js`, `shared/src/ids.js` *(+19 more)* |  |
| `auth/shared/src/logger.js` | 37 | `shared/src/audit-log.js`, `shared/src/index.js`, `shared/src/mongo.js`, `shared/src/pg.js`, `shared/src/repositories/audit-log.pg.js` *(+1 more)* | `shared/src/config.js` |  |
| `auth/shared/src/mongo.js` | 69 | `shared/src/index.js`, `shared/src/store.js` | `shared/src/config.js`, `shared/src/logger.js` |  |
| `auth/shared/src/oauth-state.js` | 70 | `shared/src/index.js` | `shared/src/signed-request.js` |  |
| `auth/shared/src/password.js` | 52 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/pg.js` | 362 | `shared/src/store.js` | `shared/src/config.js`, `shared/src/logger.js` |  |
| `auth/shared/src/rate-limit.js` | 76 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/repositories/accounts.js` | 13 | `shared/src/index.js` | `shared/src/repositories/accounts.mongo.js`, `shared/src/repositories/accounts.pg.js` |  |
| `auth/shared/src/repositories/accounts.mongo.js` | 38 | `shared/src/repositories/accounts.js` | *(none)* |  |
| `auth/shared/src/repositories/accounts.pg.js` | 53 | `shared/src/repositories/accounts.js` | *(none)* |  |
| `auth/shared/src/repositories/audit-log.pg.js` | 64 | `shared/src/index.js` | `shared/src/logger.js` |  |
| `auth/shared/src/repositories/guests.js` | 17 | `shared/src/index.js` | `shared/src/repositories/guests.mongo.js`, `shared/src/repositories/guests.pg.js` |  |
| `auth/shared/src/repositories/guests.mongo.js` | 202 | `shared/src/repositories/guests.js` | *(none)* |  |
| `auth/shared/src/repositories/guests.pg.js` | 277 | `shared/src/repositories/guests.js` | *(none)* |  |
| `auth/shared/src/repositories/keys.js` | 13 | `shared/src/index.js` | `shared/src/repositories/keys.mongo.js`, `shared/src/repositories/keys.pg.js` |  |
| `auth/shared/src/repositories/keys.mongo.js` | 40 | `shared/src/repositories/keys.js` | *(none)* |  |
| `auth/shared/src/repositories/keys.pg.js` | 70 | `shared/src/repositories/keys.js` | *(none)* |  |
| `auth/shared/src/repositories/otp-codes.pg.js` | 141 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/repositories/pairings.js` | 13 | `shared/src/index.js` | `shared/src/repositories/pairings.mongo.js`, `shared/src/repositories/pairings.pg.js` |  |
| `auth/shared/src/repositories/pairings.mongo.js` | 92 | `shared/src/repositories/pairings.js` | *(none)* |  |
| `auth/shared/src/repositories/pairings.pg.js` | 110 | `shared/src/repositories/pairings.js` | *(none)* |  |
| `auth/shared/src/repositories/redeem.pg.js` | 203 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/repositories/sessions.pg.js` | 93 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/repositories/shop.pg.js` | 303 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/security-headers.js` | 23 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/signed-request.js` | 52 | `shared/src/index.js`, `shared/src/oauth-state.js` | *(none)* |  |
| `auth/shared/src/store.js` | 38 | `shared/src/index.js` | `shared/src/config.js`, `shared/src/mongo.js`, `shared/src/pg.js` |  |
| `auth/shared/src/tokens.js` | 106 | `shared/src/index.js` | *(none)* |  |
| `auth/shared/src/webhook-notifier.js` | 191 | `shared/src/index.js` | `shared/src/config.js`, `shared/src/logger.js` |  |

### `auth/frontend/` Static Folders
- `auth/frontend/download`
- `auth/frontend/keys`
- `auth/frontend/kyze`
- `auth/frontend/kyze-sitemap.xml`
- `auth/frontend/login`
- `auth/frontend/register`
- `auth/frontend/robots.txt`
- `auth/frontend/site.webmanifest`
- `auth/frontend/sitemap.xml`
- ⚠️ **Missing:** `auth/frontend/package.json`, `auth/frontend/admin/`, `auth/frontend/shop/`, `auth/frontend/reward/` (referenced by `auth/package.json` & `auth/login-server/src/routes/frontend.js`)

---

## 8. Config, Protocol, Proto, Migrations, Docker & Scripts

### 8.1 `proto/bus/` & `protocol/`
| File | Used By |
| :--- | :--- |
| `protocol/protos/proto.proto` | `src/handlers/GetLimitedEventOpenEntries.js`, `src/handlers/GetLoginData.js`, `src/handlers/UpdateSocialBasicInfo.js`, `src/handlers/_boRanking.js`, `src/protocol/protos.js`, `src/tcp/groups.js` |
| `protocol/protos/tcp.proto` | `src/protocol/protos.js`, `src/tcp/handlers/Channel.js` |
| `protocol/protos/message.proto` | `src/protocol/protos.js`, `src/tcp/matchstats.js` |
| `protocol/protos/COW.proto` | `src/handlers/GetHurricaneBCheckPointSetting.js`, `src/protocol/protos.js`, `src/tcp/groups.js` |
| `protocol/protos/GCommon.proto` | *(none)* |
| `protocol/protos/SimpleJSON.proto` | *(none)* |
| `proto/bus/envelope.proto` | `match-server/bus/pb/envelope.pb.go`, `scripts/gen-proto.sh`, `src/bus/proto.js` |
| `proto/bus/events.proto` | `match-server/bus/bus.go`, `match-server/bus/pb/envelope.pb.go`, `match-server/bus/pb/events.pb.go`, `scripts/gen-proto.sh`, `src/bus/proto.js` |
| `match-server/weapondata/AttachmentTable.csv` | ⚠️ **UNUSED (0 refs)** |
| `match-server/weapondata/AttachmentTable_Equipment.csv` | ⚠️ **UNUSED (0 refs)** |
| `match-server/weapondata/WeaponSkin.csv` | `match-server/weapons.go` |
| `match-server/weapondata/WeaponTable.csv` | `match-server/purchase.go`, `match-server/training.go`, `match-server/weapons.go` |
| `protocol/BattleFlag.csv` | `match-server/battleflag.go`, `match-server/player.go`, `match-server/token/jwt.go` |
| `protocol/CollectionEmote.csv` | `match-server/emote.go`, `match-server/message/emote.go` |
| `protocol/ItemTable.csv` | `src/tcp/csadvanced.js` |
| `protocol/RoomCrateSetting.csv` | ⚠️ **UNUSED (0 refs)** |
| `protocol/RoomCreateRule_HPEP.csv` | ⚠️ **UNUSED (0 refs)** |
| `protocol/RoomCreate_CSEco.csv` | `scripts/csadvanced-smoke.js`, `src/tcp/csadvanced.js` |
| `protocol/RoomCreate_CSShop.csv` | `scripts/csadvanced-smoke.js`, `src/tcp/csadvanced.js` |
| `protocol/WeaponSkin.csv` | `match-server/weapons.go` |
| `protocol/WeaponTable.csv` | `match-server/purchase.go`, `match-server/training.go`, `match-server/weapons.go` |
| `protocol/shop.csv` | `match-server/purchase.go`, `match-server/shop.go` |
| `protocol/endpoint_map.json` | `src/protocol/router.js`, `AllFreeFireEndpoints.js`, `_stubs.js`, 8 handlers, 2 smoke scripts |
| `protocol/cmd_map.json` | ⚠️ **UNUSED (0 code refs)** — HTTP cmd ID reference doc only |
| `protocol/LoginDescRes_1.94.1.{bin,gz}` | `scripts/verify-1.94.1-desc.js` *(1.94.1 leftover)* |
| `protocol/build_manifest.py` | ⚠️ **BROKEN** — expects missing `../original_to_read/htpp.py` |
| `protocol/protos.1.70.bak/`, `protos.bak/`, `*.1.70.bak.json` | Backup snapshots (not loaded at runtime) |

### 8.2 `migrations/` (All 24 SQL Files)
Executed in lexicographic `.sort()` order by `src/db/migrate.js` (`npm run migrate`):
- `migrations/001_accounts.sql`
- `migrations/001_key_registration.sql` — ⚠️ **Crashes fresh DB** (needs `auth` schema first) + 500 plaintext keys
- `migrations/002_promoted.sql`
- `migrations/003_cleanup_self_relations.sql`
- `migrations/003_major_endpoints.sql`
- `migrations/003_match_history.sql`
- `migrations/003_match_history_cs.sql`
- `migrations/004_cs_ranking.sql`
- `migrations/005_cs_rank_mode_metadata.sql`
- `migrations/005_cs_rank_season_2027.sql`
- `migrations/006_bo_rating_21_ranks.sql` — ⚠️ Destructively resets `cs_ranking`
- `migrations/007_bo_rating_canonical.sql`
- `migrations/007_clan_applications.sql`
- `migrations/007_clan_system_fixed.sql`
- `migrations/008_clan_consistency.sql`
- `migrations/008_registration_keys.sql`
- `migrations/009_clan_war_system.sql`
- `migrations/010_ff22_key_auth.sql`
- `migrations/011_seed_ff22_keys.sql` — ⚠️ 500 plaintext keys in git
- `migrations/015.sql` — ⚠️ Duplicate of `010_ff22_key_auth.sql`
- `migrations/016.sql`
- `migrations/017_registration_keys_reconcile.sql`
- `migrations/018_update_region_to_me.sql`
- `migrations/999_owner_10000152.sql` — ⚠️ Conflicts with `scripts/update_owner.sql` (`10000001`)

### 8.3 `scripts/` (26 Files)
- `scripts/admin.js`
- `scripts/backfill-friends.js`
- `scripts/bus-smoke.js`
- `scripts/capture-web-assets.mjs` — ⚠️ Hardcoded Windows paths
- `scripts/character-smoke.js` — ⚠️ **BROKEN imports:** `MISSING:../src/handlers/BatchGetSelectedProfiles`, `MISSING:../src/handlers/GetHideAvatar`
- `scripts/chat-smoke.js` — ⚠️ **BROKEN imports:** `MISSING:../src/tcp/handlers/ChannelTextMsg`, `MISSING:../src/tcp/handlers/ChatActions`
- `scripts/clear_database.sql` — ⚠️ **DESTRUCTIVE** (`TRUNCATE ... CASCADE`)
- `scripts/cloudflare-ddns.ps1` — Windows PowerShell DDNS updater (Zone ID hardcoded)
- `scripts/csadvanced-smoke.js`
- `scripts/gen-proto.sh` — Called by `Makefile` `make proto` → regenerates `match-server/bus/pb/`
- `scripts/group-code-smoke.js`
- `scripts/group-start-smoke.js` — ⚠️ **BROKEN imports:** `MISSING:../src/tcp/handlers/MatchmakingGroupCancel`, `MISSING:../src/tcp/handlers/MatchmakingGroupStart`
- `scripts/leader-smoke.js`
- `scripts/pregame-smoke.js` — ⚠️ **BROKEN imports:** `MISSING:../src/handlers/SetAccountPrefers`, `MISSING:../src/tcp/pregame`, `MISSING:../src/tcp/reconnect`
- `scripts/reconnect-smoke.js` — ⚠️ **BROKEN imports:** `MISSING:../src/tcp/handlers/Reconnection`, `MISSING:../src/tcp/reconnect`
- `scripts/repo-smoke.js`
- `scripts/room-smoke.js`
- `scripts/roomsettings-smoke.js`
- `scripts/search_dts.py` — ⚠️ Hardcoded Windows paths
- `scripts/search_handles.py` — ⚠️ Hardcoded Windows paths
- `scripts/settle-smoke.js`
- `scripts/social-smoke.js` — ⚠️ **BROKEN imports:** `MISSING:../src/handlers/GetHeroicInfo`
- `scripts/test-lobby-background.js`
- `scripts/update_owner.sql` — ⚠️ Conflicts with `migrations/999_owner_10000152.sql`
- `scripts/verify-1.94.1-desc.js` — 1.94.1 leftover check
- `scripts/wipe_accounts.sql` — ⚠️ **DESTRUCTIVE** (`TRUNCATE ... CASCADE`)

### 8.4 `docker/` & Reverse Proxy
- `docker-compose.yml` → orchestrates all services (uses `docker/node.Dockerfile`, `docker/auth.Dockerfile`, `docker/match.Dockerfile`, `docker/cdn.nginx.conf`).
- `freefire.conf` → host Nginx reverse proxy for Cloudflare mTLS to Traefik `:8088` *(⚠️ missing semicolons on lines 16 & 44)*.
- `cdn/` → mounted into `cdn` container (`assets/`, `common/`, `live/ABHotUpdates/android/1.70.4/`, `optional/`). Missing `cdn/downloads/`.

---

## 9. Redis Keys, Streams & PubSub Map

| Key / Channel / Stream | Type | Written / Published By | Read / Subscribed By |
| :--- | :--- | :--- | :--- |
| `stream:match.result` | Stream | `match-server/results.go` | `src/servers/settlement.js` |
| `stream:match.ended` | Stream | `match-server/results.go` | *(event log / consumers)* |
| `ps:gw.push` | PubSub | `settlement.js`, `admin-panel/server.js`, `matchmaker.js`, `rooms.js`, `Channel.js` | `src/tcp/gateway.js` |
| `ps:chat.push` | PubSub | `src/servers/chat.js`, `src/tcp/handlers/Channel.js` | `src/servers/chat.js`, `src/tcp/gateway.js` *(⚠️ `payload` vs `content` bug drops 100%!)* |
| `ps:player.updated` | PubSub | `router.js`, `settlement.js`, `admin/core.js`, `admin-panel/server.js` | `src/tcp/gateway.js` |
| `ps:session.revoke` | PubSub | `src/admin/core.js`, `match-server/main.go` (AC ban) | `src/tcp/gateway.js`, `match-server/admin.go` |
| `presence:<uid>` | String (TTL 45s) | `src/tcp/gateway.js` | `PresenceList.js`, `matchmaker.js`, `admin/core.js` |
| `matchservers` | Sorted Set | `match-server/fleet.go` | `src/tcp/fleet.js` |
| `mmqueue` / `mm:leader` / `mm:matchseq` | Hash / Lock / Seq | `src/tcp/matchmaker.js`, `MatchmakingStart.js`, `MatchmakingCancel.js` | `src/tcp/matchmaker.js` |
| `rooms` / `room:members` / `room:seq` / `room:lock:<id>` | Hash / Lock / Seq | `src/tcp/rooms.js` | `src/tcp/rooms.js`, `src/admin-panel/server.js` |
| `match:<id>:mode` | String JSON | `src/tcp/matchmaker.js` | `src/servers/settlement.js` |
| `match:<id>:settings` | String JSON | `src/tcp/handlers/RoomStart.js` | `match-server/matchsettings.go` |
| `epmatch:<matchId>:<uid>` | String JSON | *(match telemetry)* | `src/db/repo/postgres.js` (`epRedis`) |

---

## 10. Database Tables Map (PostgreSQL + SQLite)

| Table / Store | Used By |
| :--- | :--- |
| `public.accounts` | `src/db/repo/postgres.js`, `src/handlers/*`, `src/tcp/gateway.js`, `src/servers/chat.js`, `src/admin/*`, `auth/shared/src/repositories/{shop,redeem}.pg.js`, `match-server/anticheat/storage.go` |
| `public.match_results` | `src/db/repo/postgres.js` (`settleMatchResult`, `getMatchStatsHistory`, `getMatchStats`), `src/handlers/GetPlayerStats.js` |
| `public.bo_rating_match_results` | `src/db/repo/postgres.js` (`settleBORanking`, `getBORankingMatchStats`) |
| `public.friendships`, `public.friend_requests` | `src/db/repo/postgres.js`, `scripts/backfill-friends.js` |
| `public.clans`, `clan_members`, `clan_applications` | `src/db/repo/postgres.js`, `src/handlers/_clan.js`, clan handlers |
| `public.admin_audit` | `src/admin/core.js` |
| `public._migrations` | `src/db/migrate.js` |
| `auth.guests`, `auth.accounts`, `auth.keys`, `auth.sessions`, etc. | `auth/shared/src/repositories/*.pg.js`, `src/db/authStore.js` (read-only), `src/admin/core.js` (ban update), `match-server/anticheat/storage.go` |
| SQLite `data/accounts.db` (`accounts`) | `src/db/accounts.js`, `src/db/player.js`, `src/db/repo/sqlite.js` *(also accidentally opened by `postgres.js` importing `player.js`!)* |
| MongoDB `libmadoka_auth` | `auth/shared/src/repositories/*.mongo.js` (fallback when `DATABASE_URL` is empty) |

---

## 11. Dead, Unused, Shadowed & Broken Files

### Dead / Unused Files (Safe to inspect/delete)
- `src/middleware/security.js` — 0 callers
- `src/routes/login.js` — 0 callers
- `src/services/exampleService.js` — 0 callers
- `src/tcp/antiaddiction.js` — 0 callers
- `src/handlers/_mysteryShop.js` — 0 callers
- `src/handlers/_petGrantOnLogin.js` — 0 callers
- `src/handlers/_stubs.js` — shadowed by `AllFreeFireEndpoints.js`
- `config/new_vault_items.json` — empty `[]`, 0 refs
- `match-server/shoptraining.go` — 0 callers in `package main`
- `match-server/weapondata/{WeaponSkin,AttachmentTable,AttachmentTable_Equipment}.csv` — not embedded/parsed
- `protocol/cmd_map.json` — 0 code refs (docs only)
- `protocol/{RoomCrateSetting,RoomCreateRule_HPEP}.csv` — 0 code refs

### Shadowed / Overwritten Handlers
- `src/handlers/AccountMatchStats.js` → overwritten by `AllFreeFireEndpoints.js`
- `src/handlers/GetPetList.js` → overwritten by `GetPetsList.js`
- `src/handlers/SetLobbyDisplay.js` & `SetWeaponRack.js` → overwritten by `WorkshopEndpoints.js` (breaks `GetLoginData.js`)

### Broken Imports / Missing Files
- `scripts/character-smoke.js` → missing `BatchGetSelectedProfiles`, `GetHideAvatar`
- `scripts/chat-smoke.js` → missing `ChannelTextMsg`, `ChatActions`
- `scripts/group-start-smoke.js` → missing `MatchmakingGroupCancel`, `MatchmakingGroupStart`
- `scripts/pregame-smoke.js` → missing `SetAccountPrefers`, `src/tcp/pregame`, `src/tcp/reconnect`
- `scripts/reconnect-smoke.js` → missing `src/tcp/handlers/Reconnection`, `src/tcp/reconnect`
- `scripts/social-smoke.js` → missing `GetHeroicInfo`
- `protocol/build_manifest.py` → missing `../original_to_read/htpp.py`
- `auth/frontend/{package.json,admin/,shop/,reward/}` — missing
- `cdn/downloads/` — missing
