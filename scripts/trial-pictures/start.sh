#!/usr/bin/env bash
# Starts the built app on an empty database and fills it with made-up people.
set -e
export PORT=4300 NODE_ENV=development
export JWT_ACCESS_SECRET=pictures-only-secret-not-used-anywhere-else-0123456789
export ACCESS_TOKEN_TTL_SECONDS=3600 CORS_ORIGINS=http://127.0.0.1:4300
npx prisma migrate deploy | tail -2
OWNER_PHONE=+249900000001 OWNER_PASSWORD=trial-owner-pass-1 node dist/cli/create-owner.js
nohup node dist/main > "$OUT_DIR/server.log" 2>&1 &
echo $! > "$OUT_DIR/server.pid"
for _ in $(seq 40); do
  curl -sf --noproxy '*' http://127.0.0.1:4300/health/ready && break
  sleep 1
done
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-live.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-tasks.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-shifts.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-targets.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-accounting.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-pay.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-sales.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-finance.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-inbox-points.cjs"
IDS_FILE="$OUT_DIR/ids.json" node "$(dirname "$0")/seed-small-trainers.cjs"
