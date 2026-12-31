#!/usr/bin/env bash
# Uji lokal deploy.sh dan jalan kembalinya, dengan docker dan curl tiruan. Docker tiruan menyimpan isi
# database dan image yang menyala, jadi yang diperiksa keadaan akhirnya, bukan hanya perintah yang dipanggil.
#   1. staging: image yang dibangun di host dipakai tanpa pull (tidak ada di registry), api dan web
#      diperiksa sendiri-sendiri; pull gagal = berhenti sebelum backup dan migrasi;
#   2. prod: selalu pull, supaya image buatan tangan bertag sama tidak ikut terpasang;
#   3. kembali ke versi lama: pasang versi lama lewat skrip versi ini, lalu pulihkan backup dari sebelum
#      versi baru. Versi lama menyala di atas data lama, dan skrip operasionalnya tidak ikut mundur;
#   4. pemasangan gagal di tengah: image lama menyala di atas skema baru; backup yang sama memulihkannya;
#   5. gagal cek publik: kode keluarnya gagal, tetapi versi baru sudah terpasang (lihat current.env).
#   bash deploy/vps/ops/tests/uji-pasang-dan-kembali.sh
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
mkdir -p "$W/bin"

cat > "$W/bin/docker" <<'STUB'
#!/usr/bin/env bash
# Keadaan: image (yang ada di host), menyala (api dan web), db (isi database, satu baris satu objek).
echo "docker $*" >> "$UJI/log"
a=" $* "
case "$a" in
  " image inspect "*) grep -qxF -- "$3" "$UJI/image" || exit 1 ;;
  " pull "*) [ "${PULL_GAGAL:-0}" != 1 ] || exit 1; echo "$3" >> "$UJI/image" ;;
  *" npm run migrate "*)
    if [[ "$ELGOS_API_IMAGE" == *:versi-baru ]] && ! grep -q 'skema baru' "$UJI/db"; then
      echo 'skema baru' >> "$UJI/db"; echo '== 20261231000100-contoh: migrated (0.010s)'
    fi ;;
  *" up -d "*" api web "*)
    echo "$ELGOS_API_IMAGE $ELGOS_WEB_IMAGE" > "$UJI/menyala"
    [[ "${GAGAL_MENYALA:-tidak ada}" != "${ELGOS_API_IMAGE##*:}" ]] || exit 1 ;;
  *" pg_dump "*) cat "$UJI/db" ;;
  *" pg_restore --list "*) cat >/dev/null; echo '1; 1259 1 TABLE ewi users elgos' ;;
  *" pg_restore -f /dev/null "*) cat >/dev/null ;;
  *" pg_restore -f - "*) cat ;;
  *" --single-transaction "*)
    while IFS= read -r baris; do
      case "$baris" in 'DROP SCHEMA'*) : > "$UJI/db" ;; *) echo "$baris" >> "$UJI/db" ;; esac
    done ;;
  *" -tAc "*) echo 1 ;;
  *" psql "*) cat >/dev/null; echo 'f|f|f|f|f' ;;
esac
exit 0
STUB
cat > "$W/bin/curl" <<'STUB'
#!/usr/bin/env bash
if [ "${PUBLIK_GAGAL:-0}" = 1 ] && [[ "$*" == *contoh.invalid* ]]; then echo 503; else echo 200; fi
STUB
printf '#!/bin/sh\n' > "$W/bin/sleep"
chmod +x "$W/bin/"*

mulai() {   # mulai <nama> <env> <image yang ada di host ...>: versi lama menyala dengan data lama
  NAMA="$1"; ENV_UJI="$2"; shift 2
  DIR="$W/elgos-$ENV_UJI"; export UJI="$W/keadaan"
  rm -rf "$DIR" "$UJI"; mkdir -p "$UJI" "$DIR/backups" "$DIR/uploads" "$DIR/ops"
  printf '%s=x\n' EWI_JWT_SECRET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY MAIL_FROM BEDROCK_MODEL_ID DB_PASSWORD TRUST_PROXY ETA_ADMIN_EMAILS > "$DIR/.env"
  printf 'PUBLIC_URL=http://contoh.invalid\nWEB_PORT=8181\nKMS_KEY_ALIAS_PREFIX=elgos-%s-tenant\nDB_USER=elgos_app\n' "$ENV_UJI" >> "$DIR/.env"
  printf 'POSTGRES_PASSWORD=y\nDB_MIGRATION_PASSWORD=z\n' > "$DIR/db.env"
  printf 'ELGOS_API_IMAGE=%s\nELGOS_WEB_IMAGE=%s\nELGOS_SHA=versi-lama\n' "$(image api versi-lama)" "$(image web versi-lama)" > "$DIR/current.env"
  echo 'skrip lama' | tee "$DIR/ops/backup.sh" "$DIR/ops/monitor.sh" > "$DIR/ops/restore.sh"
  echo 'data lama' > "$UJI/db"; : > "$UJI/log"
  echo "$(image api versi-lama) $(image web versi-lama)" > "$UJI/menyala"
  : > "$UJI/image"; [ $# = 0 ] || printf '%s\n' "$@" > "$UJI/image"
}
image() { echo "ghcr.io/andrianm28/ewi-$1:$2"; }
salah() { echo "GAGAL [$NAMA]: $1"; cat "$UJI/log" "$UJI/out"; exit 1; }
jalankan() {   # jalankan <harapan: 0|gagal> [VAR=nilai ...] <perintah ...>
  local harap="$1" rc=0; shift
  env -i PATH="$W/bin:$PATH" HOME="$W" UJI="$UJI" OPS_ENV=/dev/null ELGOS_ENV="$ENV_UJI" ELGOS_DIR="$DIR" "$@" \
    < /dev/null > "$UJI/out" 2>&1 || rc=$?
  if [ "$harap" = 0 ]; then [ $rc -eq 0 ] || salah "kode keluar $rc"; else [ $rc -ne 0 ] || salah "seharusnya gagal"; fi
}
pasang() { local harap="$1" versi="$2"; shift 2; jalankan "$harap" SKIP_PUBLIC_CHECK=1 "$@" bash "$HERE/../../deploy.sh" "$versi"; }
pulihkan() {   # pulihkan <restore.sh> <versi>: backup yang dibuat tepat sebelum <versi> dipasang
  local dump; dump="$(ls "$DIR/backups/"*"-before-$2.dump")"
  jalankan 0 KONFIRMASI="$ENV_UJI" bash "$1" pulihkan "$ENV_UJI" "$dump"
}
ada()    { grep -q -- "$1" "$UJI/log" || salah "tidak ada panggilan '$1'"; }
tiada()  { if grep -q -- "$1" "$UJI/log"; then salah "ada panggilan '$1'"; fi; }
menyala() { [ "$(cat "$UJI/menyala")" = "$(image api "$1") $(image web "$1")" ] || salah "yang menyala $(cat "$UJI/menyala"), bukan $1"; }
tercatat() { grep -qx "ELGOS_SHA=$1" "$DIR/current.env" || salah "current.env bukan $1"; }
isi_db() { [ "$(cat "$UJI/db")" = "$1" ] || salah "isi database: $(tr '\n' ';' < "$UJI/db")"; }

mulai "image dibangun di host" staging "$(image api versi-baru)" "$(image web versi-baru)"
pasang 0 versi-baru
tiada "docker pull"; menyala versi-baru; tercatat versi-baru

mulai "hanya api yang ada di host" staging "$(image api versi-baru)"
pasang 0 versi-baru
tiada "docker pull -q $(image api versi-baru)"; ada "docker pull -q $(image web versi-baru)"; menyala versi-baru

mulai "pull gagal" staging
pasang gagal versi-baru PULL_GAGAL=1
tiada "pg_dump"; tiada "npm run migrate"; menyala versi-lama; tercatat versi-lama; isi_db 'data lama'

mulai "prod tidak memakai image buatan host" prod "$(image api versi-baru)" "$(image web versi-baru)"
pasang 0 versi-baru
ada "docker pull -q $(image api versi-baru)"; ada "docker pull -q $(image web versi-baru)"

mulai "kembali ke versi lama" staging "$(image api versi-baru)" "$(image web versi-baru)" "$(image api versi-lama)" "$(image web versi-lama)"
pasang 0 versi-baru; menyala versi-baru
echo 'data sesudah pemasangan' >> "$UJI/db"
pasang 0 versi-lama; menyala versi-lama; tercatat versi-lama
for f in restore.sh backup.sh monitor.sh; do cmp -s "$HERE/../$f" "$DIR/ops/$f" || salah "ops/$f ikut mundur"; done
pulihkan "$DIR/ops/restore.sh" versi-baru; menyala versi-lama; isi_db 'data lama'

mulai "gagal di tengah" staging "$(image api versi-baru)" "$(image web versi-baru)"
pasang gagal versi-baru GAGAL_MENYALA=versi-baru
tiada "DROP SCHEMA"; menyala versi-lama; tercatat versi-lama; isi_db $'data lama\nskema baru'
# ops/ di server baru disalin sesudah pemasangan berhasil, jadi perintah yang dicetak harus menunjuk restore.sh repo ini.
grep -qF "$(cd "$HERE/.." && pwd)/restore.sh pulihkan" "$UJI/out" || salah "perintah restore tidak menunjuk restore.sh repo"
grep -qF "$DIR/ops/restore.sh" "$UJI/out" && salah "perintah restore menunjuk ops/ server yang mungkin versi lama"
pulihkan "$HERE/../restore.sh" versi-baru; menyala versi-lama; isi_db 'data lama'

mulai "cek publik gagal" staging "$(image api versi-baru)" "$(image web versi-baru)"
pasang gagal versi-baru SKIP_PUBLIC_CHECK=0 PUBLIK_GAGAL=1
menyala versi-baru; tercatat versi-baru
echo "OK"
