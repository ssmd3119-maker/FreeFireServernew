# FreeFireServernew — Complete Full-Source Analysis

**Repository:** `/home/antigravity/ssmd3119-maker/FreeFireServernew`  
**Scale:** **709 files** · **~182,945 lines** (`418 .js`, `110 .go`, `27 .sql`, `18 .proto`, `15 .json`, `14 .csv`, `13 .md`, `3 .py`, `3 Dockerfile`, `2 .conf`, `1 .yml`, plus CDN/static assets)  
**Latest Commit:** `5709460` (`feat: add isVaultClutter function to filter out non-usable inventory items`)  
**Syntax Check:** All 52 files in `src/tcp/` + `src/servers/{tcp,chat,matchmaker}.js` pass `node --check`.

---

## 1. Architecture & Process Map

```mermaid
flowchart LR
  Client["FF Client (HTTP/TCP/UDP)"]
  CF["Cloudflare Edge (Flexible TLS)"]
  Nginx["freefire.conf (mTLS proxy :8088) ⚠️"]
  Traefik["Traefik v3.6 (:80 HTTP, :10300 TCP)"]
  CDN["Nginx CDN (cdn/)"]

  subgraph NodeTier["Node.js 24 Services (src/)"]
    Live["live (:3000)"]
    Login["login (:3001)"]
    Main["main (:3002)"]
    Admin["admin (:3004)"]
    TCP["gateway (:10300 TCP)"]
    Chat["chat (:10200 TCP)"]
    MM["matchmaker (worker)"]
    Settle["settlement (worker)"]
  end

  subgraph AuthTier["Auth Services (Node.js 20, auth/)"]
    AC["auth-connect (:5000)"]
    AL["auth-login (:25565)"]
  end

  subgraph MatchTier["Go 1.25 Match Engine (match-server/)"]
    Match["match (:10100/UDP)"]
    AnticheatAPI["cmd/anticheat (HTTP)"]
  end

  subgraph Stores["Data Stores"]
    PG[("PostgreSQL 16 (public + auth)")]
    Redis[("Redis 7 (Streams/PubSub/Presence/Locks)")]
    Mongo[("MongoDB 4.4 (auth fallback)")]
    SQLite[("SQLite (fallback/accidental)")]
  end

  Client --> CF --> Traefik
  Client -.-> Nginx
  Client -- "TCP 10300" --> Traefik --> TCP
  Client -- "TCP 10200" --> Chat
  Client -- "UDP 10100" --> Match
  Traefik --> Live & Login & Main & Admin & CDN & AC & AL
  NodeTier --> Redis & PG
  NodeTier -.-> SQLite
  MatchTier --> Redis & PG
  AuthTier --> PG & Mongo
```

| Subsystem | Location | Files | Key Responsibility |
| :--- | :--- | ---: | :--- |
| Core Node.js infra | `src/{server,logger}.js`, `servers/`, `apps/`, `routes/`, `middleware/`, `protocol/`, `bus/`, `db/`, `ep/`, `utils/`, `services/`, `admin*`, `config/` | 52 | Process orchestration, Express apps, AES/protobuf routing, Redis bus, PG/SQLite repos, admin panel, EP/CS/pet helpers |
| HTTP Handlers | `src/handlers/` | 229 | 19 `_*` helpers + 210 endpoint files (auth, profile, cosmetics, shop, gacha, clans, pets, rankings, events, workshop) |
| TCP & Matchmaker | `src/tcp/` + `src/servers/{tcp,chat,matchmaker}.js` | 52 | Persistent TCP gateway, framing/AES, groups, Redis custom rooms, CS advanced binary decoder, leader-elected matchmaker, chat |
| Go Match Server | `match-server/` | 110 `.go` + data | Real-time UDP battle engine (CS, partial BR, Training, custom rooms), TEA/CRC7, RUDP `Writer`, JWT, `anticheat/`, `bus/`, `xdp/` |
| Auth & Web | `auth/` | 82+ | `fbconnect`-compatible `connect-server`, Discord OAuth / key / shop / redeem `login-server`, `shared/` repos, `frontend/` static pages |
| Migrations | `migrations/` | 24 `.sql` | Forward-only PG migrations (contains numbering collisions, ordering crashes, and conflicting schemas) |
| Protocol & Proto | `protocol/`, `proto/bus/` | 39 | Bus protobuf source of truth, FF `.proto` sets (`protos/`, `protos.1.70.bak/`, `protos.bak/`), CSVs, `endpoint_map.json`, `cmd_map.json`, `LoginDescRes_1.94.1.*` |
| Infra, CDN, Scripts, Docs | `docker/`, `cdn/`, `scripts/`, `docs/`, root configs | ~90 | Compose, Dockerfiles, Nginx CDN/proxy, smoke tests, admin/DDNS/SQL utilities, architecture/audit docs |

---

## 2. Biggest Cross-Cutting Conflict: Version, Domain & Schema Drift

Before updating the full source, **one version must be picked as the single source of truth**—the repo currently mixes **5 client versions**, **4 domains**, **2 regions**, and **conflicting schemas**:

### A. Game Version Fragmentation
| Version | Where It Appears |
| :--- | :--- |
| **`1.69.1`** | [chat.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/servers/chat.js), `_petSystem.js`, `GetPetsList.js`, `FeedPet.js`, `GetEPInfo.js` (EP44), `training.go`, migration comments `003/007/008/009`, `requestLogger.js`, `LobbyBgSwitch.js` |
| **`1.70.0` / `1.70.1`** | `README.md`, `SPEC.md`, `TCP_PROTOCOL.md`, `UDP_MATCH_PROTOCOL.md`, `match-server/` primary protocol (`cmd 900/901`, `1.70.1` RE), `src/tcp/framing.js`, `gateway.js`, `Channel.js`, `download.html` (`KyzeFreeFire_1.70.0.xapk`) |
| **`1.70.4`** | `.env.example`, `cdn/live/ABHotUpdates/android/1.70.4/`, `version.js` fallback comment |
| **`1.90.0` / `1.93.1`** | `docker-compose.yml` (`GAME_VERSION:-1.90.0`), `src/protocol/aes.js` (`ob40-http` / `1.93.1`) |
| **`1.94.1`** | `config/default.js` (`version: '1.94.1'`), `protocol/LoginDescRes_1.94.1.{bin,gz}`, `GetPetList.js` / `SelectPet*.js` / `RenamePet.js`, `EPPreorder.js` (EP48), `EPVideoAdPortal.js` (EP47), `GetPlayerRankingInfo.js`, `scripts/verify-1.94.1-desc.js`, `scripts/search_*.py` |
| **Other** | `version.js` mixes `OB23` patch BG, `OB51` `latest_release_version`, `OB52` billboard CDN URLs; `kyze/index.html` links `KyzeServer2022.xapk` |

### B. Domain, Region & Naming Fragmentation
- **Domains:** `zyron.site` (hardcoded in `docker-compose.yml`, `freefire.conf`, `cdn.nginx.conf`, `auth/`, `version.js`, `cloudflare-ddns.ps1`) vs `yourdomain.com` (`.env.example`) vs `example.com` (`docs/deploy.md`) vs `alpharede.com` (`auth/shared/src/config.js`) vs `mythicmobile.netlify.app` (`EPVideoAdPortal.js`).
- **Regions:** `ME` (`.env.example`, `018_update_region_to_me.sql`, `config/default.js`) vs `RU` (`007_clan_system_fixed.sql`, `008_clan_consistency.sql`, `scripts/test-lobby-background.js`).
- **Runtime mismatch:** `docker/node.Dockerfile` uses `node:24-slim`; `docker/auth.Dockerfile` uses `node:20-slim`.
- **Legacy naming:** `libmadoka` (`proto/bus/*.proto`, `match-server/go.mod`, `auth/package.json`, `DB_NAME`), `KYZE` / `FF22` (`auth/`, admin UI).
- **Hardcoded IP:** `5.175.223.58` in [version.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/routes/version.js#L168).

### C. Conflicting Data Schemas
1. **Pets:** `src/utils/pets.js` (**28 pets**, level 7, `account.selected_pet` / `pet_names` / `pet_skins` — 1.94.1) vs `src/handlers/_petSystem.js` (**7 always-unlocked**, `account.pets[]` level 1 — 1.69.1) vs `src/db/player.js` (**13 pets**) vs `config/pet_ids.txt` (**20 IDs**).
2. **CS vs BO Ranking:** `player.js` stores 5..25 ladder under `cs_ranking` with `star`; `postgres.js` writes it under `bo_ranking` with `star`; `admin-panel/public/index.html` & `server.js` label it "BR Rank" and send `stars` (plural).
3. **Clan `member_type`:** `GetClanMembers.js` / `ChangeMemberTypeByCaptain.js` use `NONE=0, NORMAL=1, VICE=2, CAPTAIN=3, DEPUTY=4`, while `CreateClan.js` / `_clan.js` set captain = `1` and `RequestJoinClan.js` / `ApproveJoinClan*.js` set member = `0`.
4. **EP Seasons:** `EPPreorder.js` = `48`, `EPVideoAdPortal.js` & `GetPlayerPersonalShow.js` = `47`, `GetEPInfo.js` & `src/ep/badges.js` = `44`.
5. **Weapon IDs in Go:** Real `WeaponTable.csv` IDs (`AWM=4, AK=6, M1887=41, GROZA=14, M249=19, FAMAS=24, SVD=26`) disagree with `anticheat/combat.go`, `anticheat/firerate.go`, `handlers.go` (`trainingRackWeapon`), `training.go` crate 1003 (`201/203/204` collide with ammo!), and `battleroyale.go` comments.
6. **Chat protocol:** `src/servers/chat.js` targets `1.69.1` (`world:1`, limits `100/20`, DB-backed sender), while `src/tcp/handlers/Channel.js` + `gateway.js` target `1.70` (`world:0`, limits `9999`, client-supplied sender).

---

## 3. Critical Security Vulnerabilities (Immediate Fix Priority)

| # | Severity | Subsystem | File & Lines | Vulnerability |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **CRITICAL** | HTTP Handlers | [\_specialAccount.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/handlers/_specialAccount.js#L11-L100) | Any player with `admin`, `owner`, or `kyze` in their nickname or `open_id` is silently promoted to `role: 1023`, level 80, 999,999 gems/coins, Grandmaster, and renamed Owner |
| 2 | **CRITICAL** | HTTP Handlers | [Login.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/handlers/Login.js#L26-L61) | `/Login` skips `gate.runLoginGate` and `gate.checkBan` — banned users, forged signatures, wrong versions, and unregistered `open_id`s bypass all gates |
| 3 | **CRITICAL** | HTTP Handlers | [\_shared.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/handlers/_shared.js#L131) + `MajorLogin.js` / `Login.js` | Account takeover chain: `external_id` leaks every player's `open_id` publicly, and `enforceLoginToken` defaults to `false` (plus `_authIdentity.js` falls back to client `open_id`) |
| 4 | **CRITICAL** | Auth Connect | [sdk.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/auth/connect-server/src/routes/sdk.js#L316-L360) | Unauthenticated account takeover: 7 social exchange endpoints accept `open_id` without credentials and return active `access_token` + `refresh_token` |
| 5 | **CRITICAL** | Auth Login | [shop.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/auth/login-server/src/routes/shop.js#L124-L218) | Unlimited free diamonds: `POST /api/shop/orders/:id/process` has no auth and no payment verification; `GET /api/shop/orders` leaks all orders |
| 6 | **CRITICAL** | Auth Login | [api.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/auth/login-server/src/routes/api.js#L944-L1011) | `POST /api/redeem` and `GET /api/redeem/history` allow unauthenticated impersonation by `open_id` |
| 7 | **CRITICAL** | Admin Panel | [server.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/admin-panel/server.js#L23-L49) | Hardcoded backdoor passwords `'KyzeDev2026'` and `'MLSVF'` remain valid even if `ADMIN_PASSWORD` is changed; weak session secret default `'change-me-admin-session-secret'`; no login rate limit; no `Secure` cookie flag |
| 8 | **CRITICAL** | Auth Admin | [admin.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/auth/login-server/src/routes/admin.js#L10) + [discord.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/auth/login-server/src/routes/discord.js#L126-L142) | Hardcoded password `'kyze-admin-2024'`; empty `ADMIN_DISCORD_ROLE_ID` lets **any Discord user** into `/admin`; `.env` newline injection (L742-763); `execSync` shell interpolation (L149-172); token in query string `?token=` |
| 9 | **CRITICAL** | Go Match | [player.go](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/match-server/player.go#L86-L94) + [jwt.go](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/match-server/token/jwt.go#L63-L94) | Missing/invalid JWT falls back to `fallbackAccountID = 10000001` ("foices"); JWT header `alg`/`typ` unchecked; `exp == 0` never expires; default secret `'dev-match-secret-change-me'` |
| 10 | **CRITICAL** | Go Anticheat | [api.go](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/match-server/anticheat/api.go#L54-L57) | Unauthenticated admin API (including `/unban/`) when `ANTICHEAT_ADMIN_TOKEN` is empty; `?token=` query auth; non-constant-time compare |
| 11 | **CRITICAL** | HTTP Economy | `OpenTreasureBox.js`, `EPPurchaseBadge.js`, `HoodedkillerBAssassinate.js`, `ProcessHurricaneBLevelSettlement.js` | Unlimited diamond/badge minting with zero validation, cost, or ownership checks |
| 12 | **HIGH** | HTTP / Auth | `BuyChatItems.js`, `UnlockSkillSlot.js`, `ModifyClanName.js`, `ApproveJoinClanInvitation.js`, `ApproveJoinClanApplication.js`, `ConfirmFriendRequest.js`, `MajorDelAccount.js` | Arbitrary item buy for 1k coins; free skill slot unlock on insufficient funds; clan rename IDOR; forced clan join & friendship without invite/request; delete account skips token check if omitted |
| 13 | **HIGH** | Auth Connect/Login | `sdk.js:379-390`, `frontend.js:340-354` | Unauthenticated `POST /game/guest/bind`; fake `POST /api/auth/login-key` and always-true `POST /api/auth/validate` |
| 14 | **HIGH** | TCP Gateway | [gateway.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/tcp/gateway.js#L58-L74), [rooms.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/tcp/rooms.js#L267), [Channel.js](file:///home/antigravity/ssmd3119-maker/FreeFireServernew/src/tcp/handlers/Channel.js#L217-L259) | Hardcoded ban-bypass substrings (`TELEPORT_HACK`, `SPEED_HACK`, `anticheat`, `teleport`) **auto-unban in DB**; room password bypass when `code` omitted; client-spoofable chat sender/profile; clan chat broadcast to **all** players; no ban check in `chat.js` |
| 15 | **HIGH** | Go Combat/Shop | `combat.go`, `purchase.go:204`, `medkit.go:95-110`, `skill.go:453-460`, `gloo.go:273-287` | Spoofable attacker ID & damage (up to 450); `uint32` price overflow in shop + buy anytime/dead; infinite medkit heal at `count==0`; cast any unequipped active skill; arbitrary gloo damage |
| 16 | **HIGH** | Secrets in Git | `migrations/001_key_registration.sql`, `011_seed_ff22_keys.sql`, `.env.example:32` | 1,000 plaintext registration keys and a real-looking TEA key (`607848f8...`) committed to the repository |
| 17 | **HIGH** | Protocol / Transport | `src/protocol/aes.js`, `src/tcp/framing.js`, `match-server/main.go:25` | Static global AES/TEA keys; `raw-fallback` accepts plaintext HTTP protobufs; server→client TCP frames sent plaintext; no frame size cap (`MAXPACKETSIZE = 20480` ignored); no auth timeout on TCP sockets |

---

## 4. Confirmed Crashes, Functional Bugs & Data Races

### Node.js Core & Handlers
- **Alphabetical shadowing (`src/protocol/router.js:88-91`):**
  - `AllFreeFireEndpoints.js` overwrites `AccountMatchStats.js` and renders `_stubs.js` dead; also persists arbitrary unvalidated payloads (up to 16MB/key) into `account.endpoint_state`.
  - `GetPetsList.js` (1.69.1) overwrites `GetPetList.js` (1.94.1).
  - `WorkshopEndpoints.js` overwrites `SetWeaponRack.js` and `SetLobbyDisplay.js`, **breaking `GetLoginData.js:183`** (flat array vs `{ weapon_ids: [...] }`).
- **Ignored `ctx.ret`:** 15 handlers set `ctx.ret = <errcode>`, but `src/protocol/router.js` never reads it.
- **Broken `settlement.js` ↔ `postgres.js`:** `settlement.js:74-75` reads `rr.diamond_reward` / `rr.gems_after`, which `settleBORanking()` never returns.
- **Missing `dotenv.config()`:** `src/servers/matchmaker.js` and `src/servers/settlement.js` don't load `.env`.
- **Chat reconnect race (`src/servers/chat.js:200-204, 829-894`):** Old socket's async `close` calls `removeFromAll(uid)` on the **new** session. Also closing mid-auth inserts a dead socket permanently into `sessions`.
- **Whisper `JOIN_CHANNEL`/`LEAVE_CHANNEL` broken (`src/servers/chat.js:165-172`):** Reads `req.sender_id`, which doesn't exist on `tcp.ChannelIDReq`.
- **`PostgresRepo` bugs (`src/db/repo/postgres.js`):** Imports `player.js` (opens SQLite on disk even in PG-only mode); separate `epRedis` has no `error` listener; Redis I/O runs inside PG transaction (L375-418); DDL runs on every match settlement/query call; `giveMailToAll` missing `COALESCE(state, '{}'::jsonb)`; wallet/top-level currency desync; non-transactional clan mutations; stale `clan_id` in `denorm()`.
- **Economy/Logic bugs:** `LuckyWheel` ignores weights, never consumes `is_active`, never resets `is_used`; `PurchaseMysteryAnotherPool.js` uses `Req` as `Res`; `GetBackpack.js` defaults `FULL_CATALOG=true` (29k items!); `LoginGetProfile.js` calls `savePlayer()` on a public route (no-op); `LobbyBgSwitch.js` discards `envBool()`; `ClanSignIn.js` permanently locks after 7 claims; `version.js` has duplicate CSV header line and corrupts IPv6 addresses.
- **Missing error handling:** `src/admin-panel/server.js` has no `express-async-errors` or error middleware.

### TCP Gateway, Groups, Rooms & Matchmaker
- **Guaranteed `ReferenceError` crashes (missing imports):**
  - `src/tcp/handlers/MatchmakingStart.js` (`EGroup` missing) — crashes every group start **after** enqueueing all players.
  - `src/tcp/handlers/GroupStart.js` (`EMatchmaking` missing) — silently caught; teammates never get `START_NTF`.
  - `src/tcp/handlers/GroupStop.js` (`EGroupErr` missing) — crashes non-captain stop.
- **100% dropped `chat.push` bus messages:** `proto/bus/events.proto` defines `bytes content = 4`, but `Channel.js` publishes `payload` and `gateway.js` checks `if (m && m.payload)`.
- **`rooms.setReadyNtf` corrupts roles (`src/tcp/rooms.js:505`):** `.map(playerInfo)` passes array as `isOwner` (always truthy) → everyone appears as captain, unready.
- **`GroupAcceptJoin` joins the wrong player (`GroupAcceptJoin.js:12-17`):** Joins the captain instead of `reqObj.joiner_account_id`.
- **Non-atomic matchmaker `HDEL` (`src/tcp/matchmaker.js:271`):** Discards return value, allowing split-brain double-matching.
- **Self-rejoin orphans group (`src/tcp/groups.js:529-541`).**
- **Unordered concurrent `handleApp` (`src/tcp/gateway.js:320`):** Not awaited, causing packet race conditions.
- **30-min zombie sessions & ban-watcher DB storm (`src/tcp/gateway.js:42, 530-609`):** Disconnected players stay in `sessions` and Redis presence for 30m; ban watcher polls DB every 2s per session and loops `session.revoke` to itself.
- **Memory leaks:** `Channel.js` `channelSecrets`/`playerSecrets` never evicted; `chat.js` `history` unbounded.

### Go Match Server (`match-server/`)
- **Session & `Writer` goroutine leak:** Neither `removePlayer`, `Match.run()`, nor `runTraining()` deletes from global `sessions` or calls `p.out.stop()` — leaks a `*session` and 50ms-ticker goroutine per player forever.
- **Data races:** Shared non-thread-safe `spawnRand`; unsynchronized `s.syncStarted`, `s.match`, `old.out` swap, `MatchManager.takeover` reads, `s.player` read/write in `admin.go`, `SyncServerTeleport` mutating AC state without lock; `training.go:259` unlock-before-enqueue race; blocking sends in `Writer` can deadlock on `stop()`.
- **Postgres tx abort bug (`anticheat/storage.go:239-245, 302-308`):** Optional `UPDATE auth.*` inside a transaction silently aborts the entire ban/unban (`25P02`) if any table/column is missing.
- **Broken detectors:** `Distance()` returns squared distance (no `math.Sqrt`); `aim.go` assumes normalized dir; `wallhack.go` applies 2 boxes across all maps and mixes cmd IDs with weapon IDs; `movement.go` flags high ground (`Mill`, `Purgatory Central`); `firerate.go` flags reload cancels.
- **Gameplay bugs:**
  - `player.go:148-150`: duplicate `if pl.GameMode == 49` makes Lone Wolf spawns unreachable.
  - `match.go:1100-1118`: BR multi-human matches never end (no win condition).
  - `training.go:448-454`: **O(N²) PRI broadcast flood** (2,500 pkts/300ms at 50 players) + private zone leaks + unwired `handleTrainingRequestRevive`.
  - `weapons.go`: `WeaponSkin.csv` never embedded/parsed (`skinClipMod` always empty).
  - `cssync.go:126-129`: `giveLoadout` wipes all match-wide ground `containers` on any single revive/late join.
  - `message/replication.go:308,315,324`: copies `Kills` into 3 wrong fields (`CAMOUFLAGE_HP`, `PVE_KILL_COUNT`, `ASSIST_COUNT`).
  - `battleroyale.go:644`: nil-pointer panic if `m == nil`. `match.go:1277`: slice panic if `p.team` not 1/2. `match.go:212`: `byte` slot wraps at 255 in Training.
  - `bus.Close()` drops buffered settlement events without flushing.

### Auth Service (`auth/`)
- **`guests.updatePassword` crash (`api.js:877`):** Method does not exist (repos expose `setPasswordHash`).
- **Broken `guests.pool` (`admin.js:555,622,873,889,904`):** `guests.pg.js` does not expose `pool`, so currency/role/reward/history admin endpoints silently no-op.
- **Broken `findByUid` (`admin.js:221-232`):** Sequential loop guessing `'user-' + i` up to 20,000 times.
- **Broken refresh token rotation (`tokens.js:48-63`, `sdk.js:238-247`, `oauth.js:57-69`):** Returns the old invalidated token and wipes `last_ip` to `null`.
- **Route shadowing (`auth/connect-server/src/app.js:125-126`):** `sdk.js` shadows `oauth.js` and skips `access_expiry` on `/oauth/token/inspect`.
- **Missing files/workspaces:** `auth/frontend/` has no `package.json` (breaks `dev`/`build:frontend`); `auth/frontend/{admin,shop,reward}` don't exist; `cdn/downloads/` doesn't exist.
- **Silent wallet failures (`shop.pg.js`, `redeem.pg.js`):** Empty `catch` blocks commit orders/redemptions anyway; `jsonb_set` fails silently if `{wallet}` missing.
- **Broken Express forwarding (`api.js:1022-1027`):** `{ ...req }` strips prototype methods.
- **Weak OTP/passwords:** `Math.random()` OTP, min 4-char password, optional OTP check.
- **Legacy migration gap:** `auth/scripts/migrate-mongo-to-pg.js` drops `password_hash`, `platform`, `game_role`, `hwid`, `failed_attempts`, `locked_until`.

### Infrastructure, Migrations & Scripts
- **`freefire.conf:16,44`:** **Missing semicolons** on `server_name` (`nginx -t` fails!). Also missing `m.zyron.site`.
- **`docker-compose.yml`:** Hardcodes `login`/`main`/`admin`/`cdn.zyron.site` (while `live` uses `${LIVE_DOMAIN}`); routes HTTP for `chat`/`testconnectnow`/`connectnow` to `auth-connect`; defaults `ADMIN_PASSWORD:-MLSVF`.
- **`migrations/`:**
  - **Fresh DB crash:** `001_key_registration.sql` references `auth` schema before `auth/` creates it.
  - **Duplicate prefixes:** `001_`, `003_` (4 files), `005_`, `007_` (3 files), `008_`.
  - **Broken PK:** `003_major_endpoints.sql` `leaderboard_snapshots` forces nullable FKs `NOT NULL`.
  - **Conflicting schemas:** `auth.registration_keys` rewritten across 6 migrations (`001`, `008`, `010`, `011`, `015` [identical dup], `016`, `017`); `cs_match_results` silently loses 4 columns on fresh DBs; `006_bo_rating_21_ranks.sql` destructively resets `cs_ranking`; `004`/`005` collide on `idx_accounts_cs_ranking_points`.
  - **Conflicting owners:** `migrations/999_owner_10000152.sql` vs `scripts/update_owner.sql` (`10000001`).
- **Broken / non-portable scripts & docs:**
  - `scripts/group-start-smoke.js` (missing `MatchmakingGroupStart`).
  - `protocol/build_manifest.py` (missing `../original_to_read/htpp.py`).
  - `scripts/search_dts.py`, `scripts/search_handles.py`, `scripts/capture-web-assets.mjs` (hardcoded Windows paths).
  - `scripts/clear_database.sql` & `scripts/wipe_accounts.sql` (destructive `TRUNCATE ... CASCADE`).
  - `src/server.js` doesn't start `chat`, `matchmaker`, or `settlement`; `package.json` has no `chat` script and `npm run lint` fails (no ESLint config).
  - `docs/FF22_AUTH_FLOW.md`, `custom-room-design.md`, `deploy.md`, `infra-phase0.md`, `infra-phase1.md` are out of date vs code.

---

## 5. Dead Code & Test Coverage Gaps

- **Dead Node files:** `src/middleware/security.js`, `src/routes/login.js`, `src/services/exampleService.js`, `config/new_vault_items.json`, `src/handlers/_stubs.js`, `src/handlers/_petGrantOnLogin.js`, `src/tcp/antiaddiction.js`.
- **Dead Go code:** `handlers.go:532-636` (old training rack helpers), `training.go:913` (`handleTrainingRequestRevive`), `shoptraining.go`, `message/movement.go:58`, `writer.go:240`, `anticheat/manager.go:167`, `spawns.go:173` (`bombSquadSites`), `battleroyale.go:448,464,779`, `weapondata/{WeaponSkin,AttachmentTable,AttachmentTable_Equipment}.csv`.
- **Duplicate catalogs/logic:** 1,309 duplicate `id`s in `config/items.json`; 1 duplicate `item_id` in `config/shop.json`; duplicate `BO-RATING` logic in `postgres.js` vs `csrank.js`; duplicate `safeSchema()` and `b64url()`.
- **Test gaps:**
  - Node: `npm test` is a no-op stub (`echo "No tests yet"`); no ESLint config; several smoke scripts broken/stale.
  - Go: Only **8 test files** (`crypto`, `packet`, `token`, `message/joinreq`, `message/playerjoin`, `writer`, `skill`, `anticheat` — and `anticheat_test.go` asserts the **wrong** weapon IDs). **30 of 32** non-test files in `message/` and all core match/combat/economy/training/BR/storage/api files have zero unit tests.
  - Auth: No automated test suite found.

---

## 6. Recommended Phased Update Roadmap

1. **Phase 1 — Decision & Baseline Lock:** Lock target FF client version (`1.70.x` vs `1.94.1`), canonical domain & region (`ME`), single Node version (`24` or `20`), and clean `.env` / secret rotation (remove committed registration keys & TEA key, fix `freefire.conf` semicolons, fix `auth/frontend/package.json`).
2. **Phase 2 — Emergency Security Hardening:** Remove `_specialAccount.js` substring escalation, admin backdoor passwords (`KyzeDev2026`, `MLSVF`, `kyze-admin-2024`), `gateway.js` auto-unban substrings, unauthenticated `auth/` endpoints (`socialExchange`, `shop/orders/:id/process`, `redeem`, `guest/bind`, `login-key`), Go `fallbackAccountID` & unauthenticated AC API, and fix `Login.js` gate bypass + `open_id` leak + all unlimited diamond/badge exploits.
3. **Phase 3 — Crash & Contract Fixes:** Fix missing TCP imports (`MatchmakingStart`, `GroupStart`, `GroupStop`), `bus.GatewayPush` (`payload` → `content`), `rooms.setReadyNtf`, `GroupAcceptJoin`, `AllFreeFireEndpoints.js` / `SetWeaponRack` shadowing, `router.js` `ctx.ret`, `auth` `setPasswordHash` & `guests.pool` & refresh rotation, `settlement.js` ↔ `postgres.js` BO reward contract, `chat.js` reconnect/auth races, Go `sessions`/`Writer` leak & `spawnRand`/lock races & `anticheat/storage.go` tx abort, and `migrations/` fresh-DB ordering.
4. **Phase 4 — Data & Feature Alignment:** Unify pet schema, clan `member_type`, CS/BO/BR ranking labels (`star` vs `stars`), EP season ID, `WeaponTable.csv` IDs across Go & `anticheat/`, wire `WeaponSkin.csv`, add atomic DB transactions for all economy writes, fix BR win condition & Training O(N²) PRI broadcast.
5. **Phase 5 — Cleanup, Tests & Docs:** Delete dead files/duplicates, add ESLint config, add Go unit/race tests (`go test -race ./...`) and Node/Auth integration tests, update `README.md`, `docker-compose.yml`, and `docs/`.
