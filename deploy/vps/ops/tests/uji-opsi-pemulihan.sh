#!/usr/bin/env bash
# Uji lokal opsi restore.sh pulihkan (RV-0.3), dengan docker dan curl tiruan:
#   1. staging juga butuh KONFIRMASI=<env>;
#   2. database kosong/rusak: tanpa TANPA_PENGAMAN=1 berhenti sebelum skema dihapus, dengan petunjuk;
#      dengan TANPA_PENGAMAN=1 pemulihan jalan tanpa backup pengaman;
#   3. BERHENTI_SEBELUM_APP=1: api dan web tidak dinyalakan, deploy ditahan (.tahan-app), lalu
#      `restore.sh nyalakan` menyalakannya;
#   4. backup env lain dan ELGOS_DIR env lain ditolak.
#   bash deploy/vps/ops/tests/uji-opsi-pemulihan.sh
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RESTORE="$HERE/../restore.sh"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
mkdir -p "$W/bin" "$W/elgos-staging/backups"
printf 'PUBLIC_URL=http://contoh.invalid\nWEB_PORT=8181\nDB_PASSWORD=x\n' > "$W/elgos-staging/.env"
printf 'DB_MIGRATION_PASSWORD=y\n' > "$W/elgos-staging/db.env"
echo x > "$W/elgos-staging-20261225T000000Z.dump"; echo x > "$W/elgos-prod-20261225T000000Z.dump"

cat > "$W/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "docker $*" >> "$UJI_LOG"
a=" $* "
case "$a" in
  *" pg_dump "*) if [ "${DB_KOSONG:-0}" = 1 ]; then echo 'pg_dump: error: no matching schemas were found' >&2; exit 1; fi; echo DUMP ;;
  *" pg_restore --list "*) cat >/dev/null; echo "1; 1259 1 TABLE ewi users elgos" ;;
  *" pg_restore -f /dev/null "*) cat >/dev/null ;;
  *" pg_restore -f - "*) cat >/dev/null; echo "CREATE TABLE ewi.users();" ;;
  *" psql "*) cat >/dev/null ;;
esac
exit 0
STUB
cat > "$W/bin/curl" <<'STUB'
#!/usr/bin/env bash
echo "curl $*" >> "$UJI_LOG"; echo 200
STUB
chmod +x "$W/bin/docker" "$W/bin/curl"

SUMBER="$W/elgos-staging-20261225T000000Z.dump"; ARGS=(pulihkan staging)
jalankan() {   # jalankan <nama> <harapan: 0|gagal> [VAR=nilai ...]
  local nama="$1" harap="$2"; shift 2
  local tambahan=("$SUMBER"); [ "${ARGS[0]}" = nyalakan ] && tambahan=()
  : > "$W/log"; rm -f "$W/elgos-staging/backups/"* "$W/elgos-staging/.tahan-app"
  set +e
  env -i PATH="$W/bin:$PATH" HOME="$W" UJI_LOG="$W/log" OPS_ENV=/dev/null ELGOS_DIR="$W/elgos-staging" "$@" \
    bash "$RESTORE" "${ARGS[@]}" "${tambahan[@]}" < /dev/null > "$W/out" 2>&1
  local rc=$?; set -e
  if { [ "$harap" = 0 ] && [ $rc -ne 0 ]; } || { [ "$harap" = gagal ] && [ $rc -eq 0 ]; }; then
    echo "GAGAL [$nama]: kode keluar $rc"; cat "$W/out"; exit 1
  fi
}
ada()   { grep -q -- "$1" "$W/log" || { echo "GAGAL [$2]: tidak ada panggilan '$1'"; cat "$W/log"; exit 1; }; }
tiada() { if grep -q -- "$1" "$W/log"; then echo "GAGAL [$2]: ada panggilan '$1'"; cat "$W/log"; exit 1; fi; }

jalankan "staging tanpa konfirmasi" gagal
tiada "docker" "staging tanpa konfirmasi"
grep -q "KONFIRMASI=staging" "$W/out" || { echo "GAGAL: pesan tidak menyebut KONFIRMASI=staging"; exit 1; }

jalankan "normal" 0 KONFIRMASI=staging
ada "up -d --wait --wait-timeout 120 db" normal; ada "pg_dump" normal; ada " psql " normal; ada "up -d --wait --wait-timeout 180 api web" normal; ada "curl" normal
ls "$W/elgos-staging/backups/"*-sebelum-pemulihan.dump >/dev/null 2>&1 || { echo "GAGAL [normal]: backup pengaman tidak dibuat"; exit 1; }

jalankan "db kosong" gagal KONFIRMASI=staging DB_KOSONG=1
tiada " psql " "db kosong"
grep -q "TANPA_PENGAMAN=1" "$W/out" || { echo "GAGAL [db kosong]: tidak ada petunjuk TANPA_PENGAMAN=1"; cat "$W/out"; exit 1; }
if ls "$W/elgos-staging/backups/"* >/dev/null 2>&1; then echo "GAGAL [db kosong]: berkas pengaman setengah jadi tertinggal"; exit 1; fi

jalankan "db kosong, tanpa pengaman" 0 KONFIRMASI=staging DB_KOSONG=1 TANPA_PENGAMAN=1
tiada "pg_dump" "tanpa pengaman"; ada " psql " "tanpa pengaman"

jalankan "berhenti sebelum app" 0 KONFIRMASI=staging BERHENTI_SEBELUM_APP=1
ada " psql " "berhenti sebelum app"; tiada "up -d --wait --wait-timeout 180 api web" "berhenti sebelum app"; tiada "curl" "berhenti sebelum app"
grep -q "restore.sh nyalakan staging" "$W/out" || { echo "GAGAL [berhenti sebelum app]: tidak ada perintah nyalakan"; cat "$W/out"; exit 1; }
if grep -q "sudo -u" "$W/out"; then echo "GAGAL [berhenti sebelum app]: petunjuk memakai sudo"; exit 1; fi
[ -e "$W/elgos-staging/.tahan-app" ] || { echo "GAGAL [berhenti sebelum app]: deploy tidak ditahan"; exit 1; }
ARGS=(nyalakan staging)
: > "$W/log"; set +e
env -i PATH="$W/bin:$PATH" HOME="$W" UJI_LOG="$W/log" OPS_ENV=/dev/null ELGOS_DIR="$W/elgos-staging" \
  bash "$RESTORE" nyalakan staging < /dev/null > "$W/out" 2>&1 || { echo "GAGAL [nyalakan]"; cat "$W/out"; exit 1; }
set -e
ada "up -d --wait --wait-timeout 180 api web" nyalakan; ada "curl" nyalakan
if [ -e "$W/elgos-staging/.tahan-app" ]; then echo "GAGAL [nyalakan]: .tahan-app tidak dihapus"; exit 1; fi
grep -q "127.0.0.1:8181/api/ready" "$W/log" || { echo "GAGAL [nyalakan]: tidak memeriksa port lokal"; cat "$W/log"; exit 1; }

# Job terjadwal dilewati selama pemulihan belum selesai.
touch "$W/elgos-staging/.tahan-app" "$W/elgos-staging/current.env"; : > "$W/log"
env -i PATH="$W/bin:$PATH" HOME="$W" UJI_LOG="$W/log" OPS_ENV=/dev/null ELGOS_DIR="$W/elgos-staging" ELGOS_ENV=staging \
  bash "$HERE/../run-job.sh" interview-reminders < /dev/null > "$W/out" 2>&1 || { echo "GAGAL [job]: kode keluar"; cat "$W/out"; exit 1; }
tiada " run " "job ditahan"
rm -f "$W/elgos-staging/.tahan-app" "$W/elgos-staging/current.env"
ARGS=(pulihkan staging)

SUMBER="$W/elgos-prod-20261225T000000Z.dump"
jalankan "backup prod ke staging" gagal KONFIRMASI=staging
tiada " psql " "backup prod ke staging"
SUMBER="$W/elgos-staging-20261225T000000Z.dump"

mkdir -p "$W/elgos-prod"
: > "$W/log"
if env -i PATH="$W/bin:$PATH" HOME="$W" UJI_LOG="$W/log" OPS_ENV=/dev/null ELGOS_DIR="$W/elgos-prod" KONFIRMASI=staging \
  bash "$RESTORE" pulihkan staging "$SUMBER" < /dev/null > "$W/out" 2>&1; then
  echo "GAGAL [ELGOS_DIR env lain]: diterima"; exit 1
fi
tiada " psql " "ELGOS_DIR env lain"
echo "OK"
