#!/usr/bin/env bash
# Deploy ELGOS staging/prod di etavm2 dengan image GHCR (staging juga: image yang dibangun di host ini).
# Dipanggil oleh .github/workflows/deploy.yml (runner self-hosted etavm2), bisa juga manual oleh user elgos-deploy:
#   ELGOS_ENV=staging deploy/vps/deploy.sh <sha>
#
# Tahap: cek konfigurasi -> image -> backup DB (+ verifikasi) -> migrasi (pemilik skema) ->
# role aplikasi -> ganti container -> kesiapan (/api/ready) lokal + publik.
# Gagal setelah backup dan sebelum siap lokal = rollback otomatis: image sebelumnya dipasang lagi.
# Schema TIDAK dipulihkan otomatis, di staging maupun prod (audit 3-2, RV-1.3): image lama jalan di atas
# skema baru, dan restore manual lewat ops/restore.sh (docs/infra/runbook-insiden.md). ROLLBACK_RESTORE_DB=1
# memaksa restore otomatis, hanya untuk deploy manual yang diawasi saat tidak ada tulisan pengguna.
# Gagal cek publik sesudah siap lokal tidak memicu rollback: versi baru tetap terpasang (current.env).
# Aturan migrasi (I-1): tambah dulu, hapus di rilis berikutnya, supaya image lama tetap jalan
# di atas skema baru. Lihat docs/infra/alur-rilis.md.
#
# Status di /srv/elgos-<env>:
#   .env              konfigurasi + secret aplikasi (masuk ke container API)
#   db.env            POSTGRES_PASSWORD pemilik skema (hanya container db dan migrasi)
#   current.env       image yang sedang jalan; previous.env = sebelum deploy sukses terakhir
#   backups/*.dump    pg_dump format custom (deploy + terjadwal, lihat backup.sh)
#   deploy.log        riwayat deploy
set -Eeuo pipefail

TAG="${1:?pakai: ELGOS_ENV=<staging|prod> deploy.sh <sha image>}"
ENV="${ELGOS_ENV:?ELGOS_ENV wajib staging atau prod}"
case "$ENV" in staging | prod) ;; *) echo "ELGOS_ENV harus staging atau prod"; exit 1 ;; esac
DIR="${ELGOS_DIR:-/srv/elgos-$ENV}"
PREFIX="${IMAGE_PREFIX:-ghcr.io/andrianm28/ewi}"
SEED="${SEED:-skip}"                 # hanya staging: auto = bila tenant demo belum ada; force; skip
KEEP_DAYS="${KEEP_DAYS:-30}"         # retensi backup sebelum-deploy berdasarkan umur (PK-17)
APP_DB_USER=elgos_app                # role aplikasi (DB_USER di .env)
MIG_DB_USER=elgos_owner              # pemilik schema, migrasi (DB_MIGRATION_USER di db.env)
SUPER_DB_USER=elgos                  # superuser bawaan container: bootstrap role, backup, restore

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/deploy/vps/docker-compose.yml"
export ELGOS_ENV="$ENV" ELGOS_ENV_FILE="$DIR/.env" ELGOS_DB_ENV_FILE="$DIR/db.env" ELGOS_SECRETS_DIR="$DIR/secrets"
# Tanpa berkas, Docker membuat direktori di titik mount. Placeholder kosong (tidak terbaca container)
# dipakai sampai ops/pasang-kunci-gcp.sh memasang kunci suara.
[ -d "$ELGOS_SECRETS_DIR" ] || install -d -m 750 "$ELGOS_SECRETS_DIR"
[ -e "$ELGOS_SECRETS_DIR/gcp-voice.json" ] || install -m 400 /dev/null "$ELGOS_SECRETS_DIR/gcp-voice.json"
# Folder berkas bukti unggahan milik user node (uid 1000) di container API. User deploy bukan root,
# jadi dibuat lewat container sekali pakai (host baru/DR yang belum menjalankan setup-etavm2.sh).
[ -d "$DIR/uploads" ] || docker run --rm --network none -v "$DIR:/w" pgvector/pgvector:pg16 \
  install -d -o 1000 -g 1000 -m 700 /w/uploads

# Satu kunci per lingkungan dengan ops/backup.sh dan ops/restore.sh (deploy bersamaan saling merusak).
exec 9>"$DIR/.ops.lock"
flock -n 9 || { echo "Deploy/restore lain sedang berjalan di $ENV ($DIR/.ops.lock). Coba lagi nanti."; exit 1; }
if [ -e "$DIR/.tahan-app" ]; then
  echo "Pemulihan $ENV belum selesai ($DIR/.tahan-app): jalankan ops/restore.sh nyalakan $ENV dulu." >&2; exit 1
fi
log() { printf '[%s] [%s] %s\n' "$(date -u +%FT%TZ)" "$ENV" "$*" | tee -a "$DIR/deploy.log" >&2; }
dc() { docker compose -f "$COMPOSE_FILE" --env-file "$ELGOS_ENV_FILE" "$@"; }
psql_db() { dc exec -T db psql -U "$SUPER_DB_USER" -d elgos -v ON_ERROR_STOP=1 -tAc "$1"; }
fileval() { sed -n "s/^$2=//p" "$1" | tail -1 | sed 's/[[:space:]]*#.*$//' | tr -d '"'"'"'\r'; }
envval() { fileval "$ELGOS_ENV_FILE" "$1"; }

for f in "$ELGOS_ENV_FILE" "$ELGOS_DB_ENV_FILE"; do
  [ -f "$f" ] || { echo "::error::$f tidak ada (lihat docs/infra/vps-etavm2.md)"; exit 1; }
done
mkdir -p "$DIR/backups"

# Konfigurasi wajib. API di produksi menolak boot tanpa KMS/SES; gagal di sini lebih jelas.
missing=()
for v in PUBLIC_URL WEB_PORT DB_PASSWORD EWI_JWT_SECRET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY KMS_KEY_ALIAS_PREFIX MAIL_FROM BEDROCK_MODEL_ID; do
  [ -n "$(envval "$v")" ] || missing+=("$v")
done
[ -n "$(envval TRUST_PROXY)" ] || missing+=("TRUST_PROXY (Caddy + nginx = 2)")
[ "$ENV" != prod ] || [ -n "$(envval ETA_ADMIN_EMAILS)" ] || missing+=("ETA_ADMIN_EMAILS (tanpa ini tidak ada Admin ETA yang bisa masuk)")
[ -n "$(fileval "$ELGOS_DB_ENV_FILE" POSTGRES_PASSWORD)" ] || missing+=("POSTGRES_PASSWORD (db.env)")
[ -n "$(fileval "$ELGOS_DB_ENV_FILE" DB_MIGRATION_PASSWORD)" ] || missing+=("DB_MIGRATION_PASSWORD (db.env)")
[ "$(envval DB_USER)" = "$APP_DB_USER" ] || missing+=("DB_USER=$APP_DB_USER")
# Profil global. wajib opt-in per lingkungan (keputusan user 24 Nov, PR #44): image baru menolak boot tanpa ini.
if [[ "$(envval BEDROCK_MODEL_ID)" == global.* ]] && [ "$(envval AI_ALLOW_GLOBAL_PROFILE)" != true ]; then
  missing+=("AI_ALLOW_GLOBAL_PROFILE=true (BEDROCK_MODEL_ID memakai profil global.; prod hanya setelah DPIA)")
fi
[ "${#missing[@]}" = 0 ] || { echo "::error::Kosong: ${missing[*]}"; exit 1; }
if grep -Eq '^(POSTGRES_PASSWORD|DB_MIGRATION_PASSWORD)=' "$ELGOS_ENV_FILE"; then
  echo "::error::POSTGRES_PASSWORD dan DB_MIGRATION_PASSWORD harus di db.env, bukan .env (password superuser/pemilik tidak boleh masuk container API)"
  exit 1
fi
PUBLIC_URL="$(envval PUBLIC_URL)"; PUBLIC_URL="${PUBLIC_URL%/}"
LOCAL_URL="http://127.0.0.1:$(envval WEB_PORT)"
[[ "$(envval KMS_KEY_ALIAS_PREFIX)" == "elgos-$ENV-tenant" ]] || log "PERINGATAN: KMS_KEY_ALIAS_PREFIX bukan elgos-$ENV-tenant"

NEW_API="$PREFIX-api:$TAG"
NEW_WEB="$PREFIX-web:$TAG"
if [ -f "$DIR/current.env" ]; then
  # shellcheck disable=SC1091
  . "$DIR/current.env"
fi
OLD_API="${ELGOS_API_IMAGE:-}"
OLD_WEB="${ELGOS_WEB_IMAGE:-}"
OLD_SHA="${ELGOS_SHA:-tidak ada}"

BACKUP=""
BACKUP_OK=0
MIGRATED=0
ROLLING_BACK=0

# Kesiapan: /api/ready (DB terjangkau, migrasi lengkap, KMS/SES siap; dibangun thread B2). Image
# lama tanpa /api/ready (404, atau 401 karena rute tak dikenal ada di balik auth) jatuh ke /api/health.
ready() {
  local url="$1" tries="${2:-30}" code
  for _ in $(seq "$tries"); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$url/api/ready" || true)"
    [ "$code" = 200 ] && return 0
    if [[ "$code" =~ ^40[0-9]$ ]] && [[ "$(curl -fsS --max-time 5 "$url/api/health" 2>/dev/null)" == *'"ok"'* ]]; then
      return 0
    fi
    sleep 2
  done
  echo "Tidak siap: $url (HTTP terakhir ${code:-?})" >&2
  return 1
}

# Backup yang tidak bisa dibaca pg_restore tidak boleh dipakai untuk menghapus skema (N-5).
verify_backup() {
  local list
  [ -s "$1" ] || return 1
  # Baca daftar isi sampai habis dulu: `| grep -q` di bawah pipefail gagal acak (SIGPIPE, OPS-1).
  list="$(dc exec -T db pg_restore --list < "$1")" || return 1
  grep -q 'TABLE ewi ' <<<"$list" || return 1
  # Sama dengan dump_valid (ops/common.sh): baca seluruh isi agar dump terpotong ditolak.
  dc exec -T db pg_restore -f /dev/null < "$1" >/dev/null 2>&1
}

# Buat/perbarui role pemilik + aplikasi, pindahkan kepemilikan objek ewi ke pemilik, pasang hak.
# Dijalankan sebagai superuser sebelum migrasi, sesudah migrasi, dan sesudah restore.
apply_db_roles() {
  local out
  out="$({ printf '\\set owner_user %s\n\\set owner_password %s\n\\set app_user %s\n\\set app_password %s\n\\set db_name elgos\n' \
             "$MIG_DB_USER" "$(fileval "$ELGOS_DB_ENV_FILE" DB_MIGRATION_PASSWORD)" "$APP_DB_USER" "$(envval DB_PASSWORD)"
           cat "$REPO_ROOT/deploy/vps/ops/app-role.sql"; } \
         | dc exec -T db psql -U "$SUPER_DB_USER" -d elgos -q -tA -v ON_ERROR_STOP=1)"
  # Baris terakhir: bisa_ddl|bisa_ubah_audit|bisa_hapus_audit|ada_superuser|tabel_bukan_milik_owner = f.
  [ "$(tail -1 <<<"$out")" = "f|f|f|f|f" ] || { echo "::error::Hak role database tidak sesuai: $out"; return 1; }
  log "Role $MIG_DB_USER (pemilik) dan $APP_DB_USER (tanpa DDL, audit_logs hanya INSERT/SELECT) diperbarui"
}

rollback() {
  local code=$?
  [ "$ROLLING_BACK" = 1 ] && exit "$code"
  ROLLING_BACK=1
  set +e
  trap - ERR
  log "GAGAL (exit $code) saat deploy $TAG. Rollback ke $OLD_SHA."
  dc logs --no-color --tail 80 api web >&2 || true
  # Berlaku juga untuk staging sejak berisi data asli (RV-1.3): restore skema hanya bila
  # ROLLBACK_RESTORE_DB=1.
  if [ "$MIGRATED" = 1 ] && [ "${ROLLBACK_RESTORE_DB:-0}" != 1 ]; then
    # Audit 3-2: container lama tetap melayani selama migrasi, jadi restore otomatis di prod bisa
    # menghapus tulisan pengguna di sela itu. Prod hanya rollback image (aturan migrasi tambah-dulu);
    # restore skema diputuskan manusia lewat ops/restore.sh (runbook-insiden.md).
    SCHEMA_NOTE=" Skema $ENV TETAP versi baru (tidak direstore otomatis)."
    log "Migrasi sudah jalan di $ENV: skema TIDAK direstore otomatis. Image lama dipasang di atas skema baru."
    echo "::warning::Skema $ENV tetap versi $TAG; image lama dipasang di atasnya. Lihat runbook-insiden.md 'Rollback dengan skema baru'."
    if [ "$BACKUP_OK" = 1 ]; then
      log "Backup pra-deploy untuk restore manual: KONFIRMASI=$ENV $REPO_ROOT/deploy/vps/ops/restore.sh pulihkan $ENV $BACKUP"
      echo "::warning::Restore manual bila perlu: KONFIRMASI=$ENV $REPO_ROOT/deploy/vps/ops/restore.sh pulihkan $ENV $BACKUP"
    fi
  elif [ "$MIGRATED" = 1 ]; then
    if [ "$BACKUP_OK" = 1 ] && verify_backup "$BACKUP"; then
      log "Migrasi sudah jalan: pulihkan schema ewi dari $BACKUP"
      dc stop api web || true
      dc exec -T db psql -U "$SUPER_DB_USER" -d elgos -v ON_ERROR_STOP=1 -c 'DROP SCHEMA IF EXISTS ewi CASCADE' >&2 || true
      dc exec -T db pg_restore -U "$SUPER_DB_USER" -d elgos --no-owner --no-privileges < "$BACKUP" >&2 \
        || log "PERINGATAN: pg_restore melaporkan error, cek manual"
      apply_db_roles || log "PERINGATAN: role database gagal diperbarui setelah restore"
    else
      log "Migrasi sudah jalan tetapi backup tidak ada/tidak terbaca: skema TIDAK dihapus. Image lama dipasang di atas skema baru (aturan migrasi tambah-dulu)."
    fi
  fi
  if [ -z "$OLD_API" ]; then
    log "Tidak ada versi sebelumnya untuk rollback (deploy pertama). Container dihentikan."
    dc stop api web || true
    echo "::error::Deploy pertama $TAG ke $ENV gagal; container dihentikan (tidak ada versi lama).${SCHEMA_NOTE:-}"
  elif ELGOS_API_IMAGE="$OLD_API" ELGOS_WEB_IMAGE="$OLD_WEB" dc up -d --wait --wait-timeout 180 api web >&2 \
     && ready "$LOCAL_URL" 15; then
    log "Rollback ke $OLD_SHA berhasil."
    echo "::error::Deploy $TAG ke $ENV gagal dan sudah di-rollback ke $OLD_SHA.${SCHEMA_NOTE:-} Lihat log di atas."
  else
    log "Rollback juga GAGAL. Perlu penanganan manual di etavm2 (runbook: docs/infra/runbook-insiden.md)."
    echo "::error::Deploy $TAG ke $ENV gagal DAN rollback ke $OLD_SHA gagal. Tangani manual (runbook-insiden.md).${SCHEMA_NOTE:-}"
  fi
  exit 1
}

log "Mulai deploy $TAG (sebelumnya $OLD_SHA)"

# 1. Siapkan image dulu: bila gagal, belum ada yang berubah. Image yang dibangun di host ini tidak ada di
#    registry, jadi staging memakainya langsung. Prod selalu pull: hanya image buatan CI yang terpasang.
for image in "$NEW_API" "$NEW_WEB"; do
  if [ "$ENV" = staging ] && docker image inspect "$image" >/dev/null 2>&1; then
    log "Image sudah ada di host ini, tidak di-pull: $image"
  else
    docker pull -q "$image" >/dev/null
  fi
done
export ELGOS_API_IMAGE="$NEW_API" ELGOS_WEB_IMAGE="$NEW_WEB"

# 2. Pastikan DB jalan, lalu backup schema ewi dan pastikan backup terbaca.
dc up -d --wait db
if [ "$(psql_db "SELECT count(*) FROM pg_namespace WHERE nspname = 'ewi'")" = 1 ]; then
  BACKUP="$DIR/backups/elgos-$ENV-$(date -u +%Y%m%dT%H%M%SZ)-before-${TAG:0:12}.dump"
  (umask 077 && dc exec -T db pg_dump -U "$SUPER_DB_USER" -d elgos -n ewi -Fc > "$BACKUP")
  verify_backup "$BACKUP" || { echo "::error::Backup $BACKUP tidak terbaca; deploy dibatalkan sebelum ada perubahan"; exit 1; }
  BACKUP_OK=1
  log "Backup DB terverifikasi: $BACKUP ($(du -h "$BACKUP" | cut -f1))"
else
  log "DB masih kosong (schema ewi belum ada), backup dilewati"
fi
find "$DIR/backups" -maxdepth 1 -name '*-before-*.dump' -mtime +"$KEEP_DAYS" -delete

trap rollback ERR

# 3. Role + kepemilikan dulu (pemilik bukan superuser harus memiliki schema sebelum migrasi), lalu
#    migrasi dengan image baru sebagai pemilik, sebelum container lama diganti (P1-7).
#    Password pemilik hanya dari db.env, diberikan ke container migrasi sekali jalan, tidak ke API.
#    DB_MIGRATION_* untuk API baru (PD-8), DB_USER/DB_PASSWORD untuk image lama.
apply_db_roles
DB_PASSWORD="$(fileval "$ELGOS_DB_ENV_FILE" DB_MIGRATION_PASSWORD)"
export DB_PASSWORD DB_MIGRATION_PASSWORD="$DB_PASSWORD"
MIG_OUT="$(dc run --rm --no-deps -T \
  -e DB_USER="$MIG_DB_USER" -e DB_PASSWORD -e DB_MIGRATION_USER="$MIG_DB_USER" -e DB_MIGRATION_PASSWORD \
  -e DB_REQUIRE_NON_SUPERUSER=false \
  api npm run migrate 2>&1)" || { echo "$MIG_OUT" >&2; false; }
unset DB_PASSWORD DB_MIGRATION_PASSWORD
echo "$MIG_OUT" >&2
if grep -q ': migrated' <<<"$MIG_OUT"; then MIGRATED=1; log "Migrasi baru diterapkan"; else log "Tidak ada migrasi baru"; fi

# 4. Hak aplikasi untuk tabel baru (default privileges sudah mencakup; diulang sebagai bukti di log).
apply_db_roles

# 5. Ganti container, tunggu healthcheck compose, lalu cek kesiapan lokal dan publik.
dc up -d --wait --wait-timeout 180 api web
ready "$LOCAL_URL"
log "Siap lokal ($LOCAL_URL)"
trap - ERR

# Cek publik sesudah trap dilepas (audit 3-2): aplikasi sudah siap lokal, jadi gangguan Cloudflare/
# Caddy/DNS tidak boleh memicu rollback. Gagal publik = job gagal dengan peringatan, tanpa rollback.
if [ "${SKIP_PUBLIC_CHECK:-0}" != 1 ]; then
  if ready "$PUBLIC_URL" 15; then
    log "Siap publik ($PUBLIC_URL)"
  else
    PUBLIC_FAIL=1
    log "PERINGATAN: siap lokal tetapi tidak terjangkau di $PUBLIC_URL. Tidak di-rollback; cek Caddy/DNS."
  fi
fi

# 6. Seed data demo hanya di staging, setelah deploy dinyatakan sukses (gagal seed = peringatan).
#    Prod tidak pernah di-seed (data nyata, R2-4).
if [ "$ENV" = staging ] && [ "$SEED" != skip ]; then
  HAS_DEMO="$(psql_db "SELECT count(*) FROM ewi.tenants WHERE slug = 'demo'" 2>/dev/null || echo 0)"
  if [ "$SEED" = force ] || [ "$HAS_DEMO" = 0 ]; then
    if [ -n "$(envval DEV_SEED_PASSWORD)" ]; then
      # seed-dev menolak NODE_ENV=production (penjaga data nyata); staging hanya berisi data uji.
      if dc exec -T -e NODE_ENV=development api docker-entrypoint.sh npm run --silent seed:dev; then
        log "Seed data demo dijalankan (SEED=$SEED)"
      else
        log "PERINGATAN: seed gagal (aplikasi tetap terdeploy)"
      fi
    else
      log "PERINGATAN: DEV_SEED_PASSWORD kosong, seed dilewati"
    fi
  fi
fi

# 7. Salin berkas operasional (dipakai timer systemd) dan catat versi.
install -d -m 750 "$DIR/ops"
install -m 644 "$COMPOSE_FILE" "$DIR/docker-compose.yml"
install -m 755 "$REPO_ROOT"/deploy/vps/ops/*.sh "$DIR/ops/"
install -m 644 "$REPO_ROOT/deploy/vps/ops/app-role.sql" "$DIR/ops/"
[ -f "$DIR/current.env" ] && cp "$DIR/current.env" "$DIR/previous.env"
printf 'ELGOS_API_IMAGE=%s\nELGOS_WEB_IMAGE=%s\nELGOS_SHA=%s\n' "$NEW_API" "$NEW_WEB" "$TAG" > "$DIR/current.env"
docker image prune -f --filter "until=336h" >/dev/null || true
log "Deploy $TAG selesai"
# Salinan image untuk pemulihan (DR): dorong ke ECR bila ECR_REGISTRY diisi di /etc/elgos/ops.env.
# Gagal dorong tidak membatalkan deploy, hanya memberi peringatan.
"$REPO_ROOT/deploy/vps/ops/push-ecr.sh" "$NEW_API" "$NEW_WEB" "$TAG" || log "Peringatan: dorong image ke ECR gagal"
if [ "${PUBLIC_FAIL:-0}" = 1 ]; then
  echo "::error::Deploy $TAG terpasang dan siap lokal, tetapi $PUBLIC_URL tidak terjangkau (Caddy/DNS)."
  exit 1
fi
