#!/usr/bin/env bash
# Uji lokal deploy.sh dengan docker dan curl tiruan. Image staging dibangun di etavm2 dan tidak ada di
# registry, jadi:
#   1. image yang sudah ada di host dipakai tanpa pull;
#   2. image yang belum ada di host tetap di-pull;
#   3. pull gagal = berhenti sebelum backup dan migrasi;
#   4. kembali ke versi lama lewat skrip versi ini: skrip operasional (backup, pemulihan) tetap versi ini,
#      dan backup pra-deploy diterima restore.sh.
#   bash deploy/vps/ops/tests/uji-image-lokal.sh
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY="$HERE/../../deploy.sh"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
DIR="$W/elgos-staging"
mkdir -p "$W/bin" "$DIR/backups" "$DIR/uploads" "$DIR/ops"
printf '%s=x\n' EWI_JWT_SECRET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY MAIL_FROM BEDROCK_MODEL_ID DB_PASSWORD TRUST_PROXY > "$DIR/.env"
printf 'PUBLIC_URL=http://contoh.invalid\nWEB_PORT=8181\nKMS_KEY_ALIAS_PREFIX=elgos-staging-tenant\nDB_USER=elgos_app\n' >> "$DIR/.env"
printf 'POSTGRES_PASSWORD=y\nDB_MIGRATION_PASSWORD=z\n' > "$DIR/db.env"

cat > "$W/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "docker $*" >> "$UJI_LOG"
a=" $* "
case "$a" in
  " image inspect "*) [ "${IMAGE_LOKAL:-0}" = 1 ] || exit 1 ;;
  " pull "*) [ "${PULL_GAGAL:-0}" != 1 ] || exit 1 ;;
  *" pg_dump "*) echo DUMP ;;
  *" pg_restore --list "*) cat >/dev/null; echo "1; 1259 1 TABLE ewi users elgos" ;;
  *" pg_restore -f /dev/null "*) cat >/dev/null ;;
  *" -tAc "*) echo 1 ;;
  *" psql "*) cat >/dev/null; echo "f|f|f|f|f" ;;
esac
exit 0
STUB
cat > "$W/bin/curl" <<'STUB'
#!/usr/bin/env bash
echo 200
STUB
chmod +x "$W/bin/docker" "$W/bin/curl"

jalankan() {   # jalankan <nama> <harapan: 0|gagal> [VAR=nilai ...]
  local nama="$1" harap="$2" rc=0; shift 2
  : > "$W/log"; rm -f "$DIR/backups/"*
  env -i PATH="$W/bin:$PATH" HOME="$W" UJI_LOG="$W/log" OPS_ENV=/dev/null ELGOS_ENV=staging ELGOS_DIR="$DIR" \
    SKIP_PUBLIC_CHECK=1 "$@" bash "$DEPLOY" versi-lama < /dev/null > "$W/out" 2>&1 || rc=$?
  if { [ "$harap" = 0 ] && [ $rc -ne 0 ]; } || { [ "$harap" = gagal ] && [ $rc -eq 0 ]; }; then
    echo "GAGAL [$nama]: kode keluar $rc"; cat "$W/out"; exit 1
  fi
}
ada()   { grep -q -- "$1" "$W/log" || { echo "GAGAL [$2]: tidak ada panggilan '$1'"; cat "$W/log"; exit 1; }; }
tiada() { if grep -q -- "$1" "$W/log"; then echo "GAGAL [$2]: ada panggilan '$1'"; cat "$W/log"; exit 1; fi; }

jalankan "image lokal" 0 IMAGE_LOKAL=1
tiada "docker pull" "image lokal"; ada "npm run migrate" "image lokal"; ada "up -d --wait --wait-timeout 180 api web" "image lokal"

jalankan "image di registry" 0
ada "docker pull -q ghcr.io/andrianm28/ewi-api:versi-lama" "image di registry"
ada "docker pull -q ghcr.io/andrianm28/ewi-web:versi-lama" "image di registry"

jalankan "pull gagal" gagal PULL_GAGAL=1
tiada "pg_dump" "pull gagal"; tiada "npm run migrate" "pull gagal"; tiada "up -d" "pull gagal"

echo "skrip lama" > "$DIR/ops/restore.sh"; echo "skrip lama" > "$DIR/ops/backup.sh"
jalankan "kembali ke versi lama" 0 IMAGE_LOKAL=1
grep -q "ELGOS_SHA=versi-lama" "$DIR/current.env" || { echo "GAGAL [kembali]: versi lama tidak tercatat"; exit 1; }
for f in restore.sh backup.sh monitor.sh; do
  cmp -s "$HERE/../$f" "$DIR/ops/$f" || { echo "GAGAL [kembali]: ops/$f bukan versi skrip ini"; exit 1; }
done
DUMP="$(ls "$DIR/backups/"*-before-versi-lama.dump)"
env -i PATH="$W/bin:$PATH" HOME="$W" UJI_LOG="$W/log" OPS_ENV=/dev/null ELGOS_DIR="$DIR" KONFIRMASI=staging \
  bash "$DIR/ops/restore.sh" pulihkan staging "$DUMP" < /dev/null > "$W/out" 2>&1 \
  || { echo "GAGAL [kembali]: backup pra-deploy ditolak restore.sh"; cat "$W/out"; exit 1; }
echo "OK"
