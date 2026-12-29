#!/usr/bin/env bash
# KYZE stack manager for hosts without Docker/root.
# Runs a private Postgres + Redis, every Node service, the Go match server and
# the Cloudflare quick tunnels as background processes with pidfiles.
#
#   scripts/stack.sh start|stop|restart|status|urls
#   scripts/stack.sh restart <service>      e.g. restart web
#   scripts/stack.sh logs <service>
#   scripts/stack.sh boot                   used by crontab after a machine restart
#
# Only processes recorded in .runtime/run are ever stopped.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RT="$ROOT/.runtime"; RUN="$RT/run"; LOG="$RT/logs"
PG_HOME="${PG_HOME:-$HOME/.local/pgsql/usr/lib/postgresql/16}"
PG_LIB="${PG_LIB:-$HOME/.local/pgsql/usr/lib/x86_64-linux-gnu}"
REDIS_HOME="${REDIS_HOME:-$HOME/.local/ff-runtime/redis/usr}"
export PATH="$HOME/.local/bin:$PATH"
mkdir -p "$RUN" "$LOG"; chmod 700 "$RT"

[ -f "$ROOT/.env" ] || { echo "Missing $ROOT/.env (copy .env.example and fill it in)"; exit 1; }
set -a; . "$ROOT/.env"; set +a
PG_PORT="${PG_PORT:-5433}"; REDIS_PORT="${REDIS_PORT:-6380}"

# name|port|origin tunnels
TUNNELS="web:$AUTH_LOGIN_PORT connect:$CONNECT_PORT live:$LIVE_PORT login:$LOGIN_PORT main:$MAIN_PORT admin:$ADMIN_PORT cdn:$CDN_PORT"
SERVICES="live login main admin cdn tcp chat matchmaker settlement match connect web"

# A pidfile from before the last machine start is worthless: its number may belong to another program.
BOOTED="$(awk '/^btime/{print $2}' /proc/stat)"
alive() { [ -f "$RUN/$1.pid" ] && [ "$(stat -c %Y "$RUN/$1.pid")" -ge "$BOOTED" ] && kill -0 "$(cat "$RUN/$1.pid")" 2>/dev/null; }

spawn() { # name dir cmd...
  local name="$1" dir="$2"; shift 2
  if alive "$name"; then echo "  = $name already running"; return; fi
  [ -f "$LOG/$name.log" ] && [ "$(stat -c %s "$LOG/$name.log")" -gt 20000000 ] && mv "$LOG/$name.log" "$LOG/$name.log.1"
  ( cd "$dir" && exec setsid nohup "$@" >>"$LOG/$name.log" 2>&1 </dev/null ) &
  echo $! >"$RUN/$name.pid"
  echo "  + $name (pid $!)"
}

halt() {
  local name="$1" pid
  alive "$name" || { rm -f "$RUN/$name.pid"; return; }
  pid="$(cat "$RUN/$name.pid")"; kill -TERM "$pid" 2>/dev/null
  for _ in $(seq 1 24); do kill -0 "$pid" 2>/dev/null || break; sleep 0.25; done
  kill -0 "$pid" 2>/dev/null && kill -KILL "$pid" 2>/dev/null
  rm -f "$RUN/$name.pid"; echo "  - $name stopped"
}

pg() { LD_LIBRARY_PATH="$PG_LIB" "$PG_HOME/bin/$1" "${@:2}"; }

start_data() {
  if [ ! -f "$RT/pg/PG_VERSION" ]; then
    local pw="$RT/.pgpw"; ( umask 077; printf '%s' "$POSTGRES_PASSWORD" >"$pw" )
    pg initdb -D "$RT/pg" -U "$POSTGRES_USER" --pwfile="$pw" -A scram-sha-256 -E UTF8 --locale=C.UTF-8 >"$LOG/initdb.log" 2>&1 || { cat "$LOG/initdb.log"; exit 1; }
    rm -f "$pw"
  fi
  if ! pg pg_ctl -D "$RT/pg" status >/dev/null 2>&1; then
    pg pg_ctl -D "$RT/pg" -w -l "$LOG/postgres.log" -o "-p $PG_PORT -c listen_addresses=127.0.0.1 -c unix_socket_directories=$RUN" start >/dev/null || { tail "$LOG/postgres.log"; exit 1; }
  fi
  export PGPASSWORD="$POSTGRES_PASSWORD"
  pg psql -h 127.0.0.1 -p "$PG_PORT" -U "$POSTGRES_USER" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$POSTGRES_DB'" | grep -q 1 ||
    pg createdb -h 127.0.0.1 -p "$PG_PORT" -U "$POSTGRES_USER" "$POSTGRES_DB"
  unset PGPASSWORD
  echo "  + postgres (127.0.0.1:$PG_PORT)"
  mkdir -p "$RT/redis"
  LD_LIBRARY_PATH="$REDIS_HOME/lib/x86_64-linux-gnu" spawn redis "$RT/redis" "$REDIS_HOME/bin/redis-server" --bind 127.0.0.1 --port "$REDIS_PORT" --dir "$RT/redis" --appendonly yes --save 300 10
}

start_tunnels() {
  local t name port url
  for t in $TUNNELS; do
    name="${t%%:*}"; port="${t##*:}"
    alive "tunnel-$name" && { echo "  = tunnel-$name already running"; continue; }
    : >"$LOG/tunnel-$name.log"
    spawn "tunnel-$name" "$ROOT" cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$port"
    for _ in $(seq 1 80); do
      url="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG/tunnel-$name.log" | grep -v '//api\.' | head -1)"
      [ -n "$url" ] && break; sleep 0.5
    done
    [ -n "$url" ] || { echo "  ! tunnel-$name gave no URL, see $LOG/tunnel-$name.log"; halt "tunnel-$name"; continue; }
    node -e '
      const fs=require("fs"),p=process.argv[1];let j={};try{j=JSON.parse(fs.readFileSync(p,"utf8"))}catch{}
      j[process.argv[2]]=process.argv[3];fs.writeFileSync(p,JSON.stringify(j,null,2)+"\n")' "$ROOT/config/tunnels.json" "$name" "$url"
  done
}

tunnel_url() { node -p "(JSON.parse(require('fs').readFileSync('$ROOT/config/tunnels.json','utf8'))['$1']||'')" 2>/dev/null; }

start_service() {
  local web; web="$(tunnel_url web)"
  # Discord needs the exact public callback URL; derive it unless pinned in .env.
  export DISCORD_REDIRECT_URI="${DISCORD_REDIRECT_URI_FIXED:-${web:-http://127.0.0.1:$AUTH_LOGIN_PORT}/oauth/discord/callback}"
  export PUBLIC_WEB_URL="${PUBLIC_WEB_URL_FIXED:-$web}"
  case "$1" in
    live|login|main|admin|cdn|tcp|chat|matchmaker|settlement) spawn "$1" "$ROOT" node "src/servers/$1.js" ;;
    match)   spawn match "$ROOT/match-server" ./match-server -addr ":$GAME_SERVER_PORT" ;;
    connect) spawn connect "$ROOT/auth" node connect-server/src/index.js ;;
    web)     spawn web "$ROOT/auth" node login-server/src/index.js ;;
    *) echo "unknown service: $1"; exit 1 ;;
  esac
}

case "${1:-}" in
  boot)
    # Wait for the network (the tunnels need it), drop a lock left by an unclean shutdown, then start.
    exec >>"$LOG/boot.log" 2>&1
    echo "== machine start $(date)"
    for _ in $(seq 1 60); do getent hosts api.trycloudflare.com >/dev/null && break; sleep 3; done
    [ -f "$RT/pg/postmaster.pid" ] && [ "$(stat -c %Y "$RT/pg/postmaster.pid")" -lt "$BOOTED" ] && rm -f "$RT/pg/postmaster.pid"
    "$0" start
    "$0" status | grep -q DOWN && { sleep 20; "$0" start; } ;;
  start)
    echo "data stores"; start_data
    echo "migrations"
    ( cd "$ROOT/auth" && DISCORD_REDIRECT_URI="${DISCORD_REDIRECT_URI:-http://127.0.0.1/oauth/discord/callback}" LOG_LEVEL=warn node scripts/ensure-schema.js ) || exit 1
    ( cd "$ROOT" && node src/db/migrate.js ) || exit 1
    if [ "${2:-}" != "--no-tunnel" ]; then echo "tunnels"; start_tunnels; fi
    echo "services"; for s in $SERVICES; do start_service "$s"; done
    sleep 4; "$0" status ;;
  stop)
    for s in $SERVICES; do halt "$s"; done
    for t in $TUNNELS; do halt "tunnel-${t%%:*}"; done
    halt redis; pg pg_ctl -D "$RT/pg" -m fast stop >/dev/null 2>&1 && echo "  - postgres stopped" ;;
  restart)
    if [ -n "${2:-}" ]; then halt "$2"; start_service "$2"
    else for s in $SERVICES; do halt "$s"; done; for s in $SERVICES; do start_service "$s"; done; fi ;;
  status)
    pg pg_ctl -D "$RT/pg" status >/dev/null 2>&1 && echo "up    postgres" || echo "DOWN  postgres"
    for s in redis $SERVICES; do alive "$s" && echo "up    $s" || echo "DOWN  $s"; done
    for t in $TUNNELS; do n="${t%%:*}"; alive "tunnel-$n" && echo "up    tunnel-$n  $(tunnel_url "$n")" || echo "DOWN  tunnel-$n"; done ;;
  urls) cat "$ROOT/config/tunnels.json" ;;
  logs) tail -n "${3:-80}" "$LOG/${2:?service}.log" ;;
  *) grep '^#  ' "$0"; exit 1 ;;
esac
