#!/usr/bin/env bash
# Suite regresi penuh ELGOS di stack sementara: API + web (build produksi) + simulator EliteMentor + Postgres,
# data seed:dev + seed:lti-demo + tenant uat kosong (seed-uat-kosong, kasus UAT-xx), AI stub, email ke log. Dipakai CI (job "regresi") dan lokal.
# Prasyarat: Postgres kosong di $DATABASE_URL (nama DB berakhiran _regresi), Node 24, npm ci, chromium Playwright.
# Keluaran: $OUT (hasil-uat.json, timpa.json NFR, video kasus gagal). Kode keluar 1 bila ada kasus tidak PASS.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=${OUT:-$ROOT/regresi-hasil}
API_PORT=${API_PORT:-4100}; WEB_PORT=${WEB_PORT:-4180}; SIM_PORT=${SIM_PORT:-4300}
: "${DATABASE_URL:?DATABASE_URL wajib (Postgres kosong)}"
[[ "${DATABASE_URL%%\?*}" == *_regresi ]] || { echo "DATABASE_URL harus menunjuk DB berakhiran _regresi (pengaman: suite mengisi data seed)"; exit 2; }
mkdir -p "$OUT"
export NODE_ENV=development DB_SCHEMA=${DB_SCHEMA:-ewi} PORT=$API_PORT AI_PROVIDER=stub MAIL_PROVIDER=log
# Rahasia stack sementara: dibuat acak per run, tidak pernah ada nilai tetap di repo
acak() { openssl rand -hex "$1"; }
isi_acak() { local n=$1 v=$2 nilai; [ -n "${!v:-}" ] && return 0; nilai=$(acak "$n"); export "$v=$nilai"; }
isi_acak 24 EWI_JWT_SECRET; isi_acak 24 SESSION_SECRET; isi_acak 12 DEV_SEED_PASSWORD; isi_acak 32 EWI_LOCAL_MASTER_KEY
export ETA_ADMIN_EMAILS=eta@demo.test LOGIN_TENANT_PICKER=true TRUST_PROXY=loopback
export APP_BASE_URL=http://localhost:$WEB_PORT CORS_ORIGIN=http://localhost:$WEB_PORT
export ENCRYPTION_PROVIDER=local
export EWI_UPLOAD_DIR=$OUT/_unggah LTI_ISSUER=https://elgos-regresi.local EM_SIM_JWKS_URL=http://localhost:$SIM_PORT/lti/keys
mkdir -p "$EWI_UPLOAD_DIR"

pids=()
# shellcheck disable=SC2329 # dipanggil lewat trap EXIT
berhenti() {
  for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done
  rm -f "$OUT/tokens.json"
  # link masuk dan JWT disamarkan sebelum log/hasil diunggah sebagai artefak CI (stack sementara, tetap dirapikan)
  for f in "$OUT"/*.log "$OUT"/*.json; do
    [ -f "$f" ] && sed -i -E 's/token=[A-Za-z0-9_-]+/token=***/g; s/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/***JWT***/g' "$f"
  done
  return 0
}
trap berhenti EXIT
tunggu() { for _ in $(seq 1 60); do curl -fsS "$1" >/dev/null 2>&1 && return 0; sleep 1; done; echo "tidak siap: $1"; return 1; }

cd "$ROOT/apps/api"
npm run migrate >"$OUT/migrate.log" 2>&1
npm run seed:dev >"$OUT/seed.log" 2>&1
node scripts/seed-lti-demo.js >>"$OUT/seed.log" 2>&1
node scripts/seed-regresi-tna.js >>"$OUT/seed.log" 2>&1
node scripts/seed-uat-kosong.js >>"$OUT/seed.log" 2>&1
(PORT=$SIM_PORT PLATFORM_ISSUER=$LTI_ISSUER ELGOS_INTERNAL_URL=http://localhost:$API_PORT EXTRA_CLIENTS=elitementor-sim-uat:elgos-uat node "$ROOT/deploy/dev-worktree/em-sim/server.js" >"$OUT/em-sim.log" 2>&1) & pids+=($!)
(node src/server.js >"$OUT/api.log" 2>&1) & pids+=($!)
tunggu "http://localhost:$API_PORT/api/health"

cd "$ROOT/apps/web"
npm run build >"$OUT/web-build.log" 2>&1
(ELGOS_PREVIEW_API=http://localhost:$API_PORT ELGOS_PREVIEW_EMSIM=http://localhost:$SIM_PORT \
  npx vite preview --port "$WEB_PORT" --strictPort >"$OUT/web.log" 2>&1) & pids+=($!)
tunggu "http://localhost:$WEB_PORT/"

cd "$ROOT/tests/regresi"
node token.mjs "http://localhost:$API_PORT" "$OUT/api.log" "$OUT/tokens.json"
kode=0
JEDA=${JEDA:-200} node uat-penuh.mjs "http://localhost:$WEB_PORT" "$OUT/tokens.json" "$OUT" || kode=1
node nfr.mjs "http://localhost:$WEB_PORT" "$OUT/tokens.json" "$OUT" || kode=1
exit $kode
