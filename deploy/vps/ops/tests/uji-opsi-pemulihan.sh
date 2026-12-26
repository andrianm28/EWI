#!/usr/bin/env bash
# Uji lokal opsi restore.sh pulihkan (RV-0.3), dengan docker dan curl tiruan:
#   1. staging juga butuh KONFIRMASI=<env>;
#   2. database kosong/rusak: tanpa TANPA_PENGAMAN=1 berhenti sebelum skema dihapus, dengan petunjuk;
#      dengan TANPA_PENGAMAN=1 pemulihan jalan tanpa backup pengaman;
#   3. BERHENTI_SEBELUM_APP=1: api dan web tidak dinyalakan.
#   bash deploy/vps/ops/tests/uji-opsi-pemulihan.sh
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RESTORE="$HERE/../restore.sh"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
mkdir -p "$W/bin" "$W/srv/backups"
printf 'PUBLIC_URL=http://contoh.invalid\nDB_PASSWORD=x\n' > "$W/srv/.env"
printf 'DB_MIGRATION_PASSWORD=y\n' > "$W/srv/db.env"
echo x > "$W/cadangan.dump"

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

jalankan() {   # jalankan <nama> <harapan: 0|gagal> [VAR=nilai ...]
  local nama="$1" harap="$2"; shift 2
  : > "$W/log"; rm -f "$W/srv/backups/"*
  set +e
  env -i PATH="$W/bin:$PATH" HOME="$W" UJI_LOG="$W/log" OPS_ENV=/dev/null ELGOS_DIR="$W/srv" "$@" \
    bash "$RESTORE" pulihkan staging "$W/cadangan.dump" < /dev/null > "$W/out" 2>&1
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
ada "pg_dump" normal; ada " psql " normal; ada "up -d --wait --wait-timeout 180 api web" normal; ada "curl" normal
ls "$W/srv/backups/"*-sebelum-pemulihan.dump >/dev/null 2>&1 || { echo "GAGAL [normal]: backup pengaman tidak dibuat"; exit 1; }

jalankan "db kosong" gagal KONFIRMASI=staging DB_KOSONG=1
tiada " psql " "db kosong"
grep -q "TANPA_PENGAMAN=1" "$W/out" || { echo "GAGAL [db kosong]: tidak ada petunjuk TANPA_PENGAMAN=1"; cat "$W/out"; exit 1; }
if ls "$W/srv/backups/"* >/dev/null 2>&1; then echo "GAGAL [db kosong]: berkas pengaman setengah jadi tertinggal"; exit 1; fi

jalankan "db kosong, tanpa pengaman" 0 KONFIRMASI=staging DB_KOSONG=1 TANPA_PENGAMAN=1
tiada "pg_dump" "tanpa pengaman"; ada " psql " "tanpa pengaman"

jalankan "berhenti sebelum app" 0 KONFIRMASI=staging BERHENTI_SEBELUM_APP=1
ada " psql " "berhenti sebelum app"; tiada "up -d --wait --wait-timeout 180 api web" "berhenti sebelum app"; tiada "curl" "berhenti sebelum app"
grep -q "api dan web belum dinyalakan" "$W/out" || { echo "GAGAL [berhenti sebelum app]: tidak ada petunjuk menyalakan"; cat "$W/out"; exit 1; }
echo "OK"
