#!/usr/bin/env bash
# Manages a local mongod whose data directory lives inside the project (.data/db)
# so profile/vault data survives sandbox or machine restarts.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="$ROOT/.data/db"
LOG_FILE="$ROOT/.data/mongod.log"
PID_FILE="$ROOT/.data/mongod.pid"
VERSION="7.0.14"
DIST="mongodb-linux-x86_64-ubuntu2204-$VERSION"
BIN="$ROOT/.data/bin/$DIST/bin/mongod"

ensure_bin() {
  if [ -x "$BIN" ]; then return; fi
  echo "→ downloading MongoDB $VERSION (one time, ~85 MB)…"
  mkdir -p "$ROOT/.data/bin"
  tmp="$(mktemp -d)"
  curl -fsSL "https://fastdl.mongodb.org/linux/$DIST.tgz" -o "$tmp/mongo.tgz"
  tar -xzf "$tmp/mongo.tgz" -C "$ROOT/.data/bin"
  rm -rf "$tmp"
}

running() {
  [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null
}

case "${1:-start}" in
  start)
    if running; then echo "✓ mongod already running (pid $(cat "$PID_FILE")) on 127.0.0.1:27017"; exit 0; fi
    ensure_bin
    mkdir -p "$DATA_DIR"
    "$BIN" --dbpath "$DATA_DIR" --bind_ip 127.0.0.1 --port 27017 --quiet --logpath "$LOG_FILE" --logappend &
    echo $! > "$PID_FILE"
    for i in $(seq 1 40); do
      if (echo >/dev/tcp/127.0.0.1/27017) 2>/dev/null; then
        echo "✓ mongod started (pid $(cat "$PID_FILE")) — data in $DATA_DIR"
        exit 0
      fi
      sleep 0.5
    done
    echo "✗ mongod did not start — see $LOG_FILE" >&2
    exit 1
    ;;
  stop)
    if running; then
      kill "$(cat "$PID_FILE")" && echo "✓ mongod stopped"
    else
      echo "· mongod not running"
    fi
    rm -f "$PID_FILE"
    ;;
  clean)
    # remove the downloaded binary + local data (use if you point MONGO_URI at Atlas)
    if running; then echo "stop mongod first (scripts/mongo.sh stop)" >&2; exit 1; fi
    rm -rf "$ROOT/.data"
    echo "✓ removed .data (binary + local database)"
    ;;
  status)
    if running; then echo "✓ mongod running (pid $(cat "$PID_FILE")) — data in $DATA_DIR"; else echo "✗ mongod not running"; exit 1; fi
    ;;
  *)
    echo "usage: scripts/mongo.sh {start|stop|status|clean}" >&2
    exit 2
    ;;
esac
