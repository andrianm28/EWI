#!/usr/bin/env bash
# Pemulihan backup ELGOS (PK-12, menutup I-8 + bagian P1-13). Dua mode:
#
#   restore.sh uji <sumber>            Uji pemulihan: pulihkan ke DB sementara yang terisolasi
#                                      (project compose elgos-restore-uji, tanpa API, tanpa port),
#                                      hitung baris tiap tabel, catat lamanya, lalu hapus. Data
#                                      produksi tidak pernah masuk staging (R2-4).
#   restore.sh pulihkan <env> <sumber> Pemulihan sungguhan ke staging/prod (insiden). Butuh
#                                      KONFIRMASI=<env> (staging juga: bisa memuat data pilot).
#                                      Membuat backup pengaman dulu. Opsi lewat environment:
#                                        TANPA_PENGAMAN=1       lewati backup pengaman (database
#                                                               kosong/rusak, pg_dump gagal)
#                                        BERHENTI_SEBELUM_APP=1 jangan nyalakan api dan web (mis.
#                                                               terapkan ulang penarikan persetujuan
#                                                               dulu sebelum penyapu analisis jalan).
#                                                               Berkas $DIR/.tahan-app menahan deploy.sh.
#   restore.sh nyalakan <env>          Nyalakan api dan web setelah BERHENTI_SEBELUM_APP=1, cek
#                                      /api/ready, lalu hapus .tahan-app.
#
# Asal backup diperiksa: nama berkas harus diawali elgos-<env>- (data prod tidak masuk staging, R2-4).
#
# <sumber>: path berkas .dump lokal, atau s3://bucket/key. Unduh dari S3 butuh kredensial baca
# (IAM user elgos-restore; access key dibuat saat dibutuhkan lalu dihapus, lihat runbook) lewat
# AWS_PROFILE atau AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY di environment pemanggil.
# Hasil uji dicatat di /srv/elgos-restore-uji.log (dipakai sebagai bukti RTO).
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="${1:?mode: uji | pulihkan | nyalakan}"
START="$(date +%s)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
elapsed() { echo $(( $(date +%s) - START )); }

# Muat common.sh dan pasang kunci ops untuk satu env (pulihkan, nyalakan). ELGOS_DIR (untuk uji
# lokal) harus berakhiran elgos-<env>, supaya ELGOS_DIR sisa dari env lain tidak membuat skema env
# itu yang terhapus.
siapkan_env() {
  # shellcheck source=deploy/vps/ops/common.sh
  . "$HERE/common.sh"
  DIR="${ELGOS_DIR:-/srv/elgos-$ENV}"; DIR="${DIR%/}"
  case "$DIR" in */elgos-"$ENV") ;; *) echo "ELGOS_DIR=$DIR bukan folder elgos-$ENV." >&2; exit 1 ;; esac
  exec 9>"$DIR/.ops.lock"
  flock -n 9 || { echo "Deploy/backup/restore lain sedang berjalan di $ENV ($DIR/.ops.lock). Coba lagi nanti." >&2; exit 1; }
}

nyalakan_app() {
  env_compose "$ENV" up -d --wait --wait-timeout 180 api web
  # /api/health tidak memeriksa KMS; /api/ready iya (kunci aplikasi bisa ditolak di host baru,
  # runbook-dr.md). Diperiksa lewat port lokal seperti deploy.sh: saat pemulihan bencana DNS
  # publik belum pindah ke host ini.
  local val port code
  val() { sed -n "s/^$1=//p" "$DIR/.env" | tail -1 | tr -d '"'"'"'\r'; }
  port="$(val WEB_PORT)"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:${port:-80}/api/ready" || true)"
  if [ "$code" != 200 ]; then
    echo "127.0.0.1:${port:-80}/api/ready menjawab ${code:-?}, bukan 200. Cek kunci KMS aplikasi (IP) dan log api; deploy tetap ditahan (.tahan-app)." >&2
    exit 1
  fi
  rm -f "$DIR/.tahan-app"
  echo "Siap di host ini. Cek juga $(val PUBLIC_URL)/api/ready dari luar setelah DNS mengarah ke sini."
}

fetch() {
  local src="$1" out="$TMP/backup.dump"
  if [[ "$src" == s3://* ]]; then
    aws s3 cp --only-show-errors "$src" "$out"
  else
    cp "$src" "$out"
  fi
  [ -s "$out" ] || { echo "Backup kosong: $src" >&2; exit 1; }
  echo "$out"
}

case "$MODE" in
  uji)
    SRC="${2:?sumber backup wajib}"
    FILE="$(fetch "$SRC")"
    T_FETCH="$(elapsed)"
    P=elgos-restore-uji
    PW="$(openssl rand -hex 16)"
    docker rm -f "$P-db" >/dev/null 2>&1 || true
    docker run -d --name "$P-db" --network none -e POSTGRES_USER=elgos -e POSTGRES_DB=elgos \
      -e POSTGRES_PASSWORD="$PW" pgvector/pgvector:pg16 >/dev/null
    trap 'docker rm -f "$P-db" >/dev/null 2>&1; rm -rf "$TMP"' EXIT
    for _ in $(seq 60); do docker exec "$P-db" pg_isready -U elgos -d elgos >/dev/null 2>&1 && break; sleep 1; done
    sleep 2
    docker exec -i "$P-db" pg_restore -U elgos -d elgos --no-owner --no-privileges --exit-on-error < "$FILE"
    COUNTS="$(docker exec "$P-db" psql -U elgos -d elgos -tA -c \
      "SELECT string_agg(format('%s=%s', relname, n_live_tup), ' ' ORDER BY relname)
         FROM (SELECT c.relname, (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM ewi.%I', c.relname), false, true, '')))[1]::text::bigint AS n_live_tup
                 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'ewi' AND c.relkind = 'r') t")"
    TABLES="$(docker exec "$P-db" psql -U elgos -d elgos -tAc "SELECT count(*) FROM pg_tables WHERE schemaname='ewi'")"
    [ "$TABLES" -gt 0 ] || { echo "Tidak ada tabel ewi setelah restore" >&2; exit 1; }
    LINE="$(date -u +%FT%TZ) uji-pemulihan sumber=$SRC unduh=${T_FETCH}s total=$(elapsed)s tabel=$TABLES $COUNTS"
    LOG="${RESTORE_LOG:-/srv/elgos-restore-uji.log}"
    [ -w "$LOG" ] || [ -w "$(dirname "$LOG")" ] || LOG="$HOME/elgos-restore-uji.log"   # user deploy tak bisa menulis /srv
    echo "$LINE" | tee -a "$LOG"
    echo "Uji pemulihan OK dalam $(elapsed) detik (target RTO 4 jam)."
    ;;
  pulihkan)
    ENV="${2:?env wajib staging atau prod}"
    SRC="${3:?sumber backup wajib}"
    case "$ENV" in staging | prod) ;; *) echo "env harus staging atau prod"; exit 1 ;; esac
    case "$(basename "$SRC")" in
      elgos-"$ENV"-*.dump) ;;
      *) echo "Backup $SRC bukan milik $ENV (nama harus diawali elgos-$ENV-)." >&2; exit 1 ;;
    esac
    if [ "${KONFIRMASI:-}" != "$ENV" ]; then
      echo "Pemulihan menimpa seluruh data $ENV. Ulangi dengan KONFIRMASI=$ENV bila yakin." >&2; exit 1
    fi
    # Unduh SEBELUM common.sh dimuat: ops.env berisi kunci user ops (hanya PutObject) yang akan
    # menimpa kredensial baca elgos-restore dari pemanggil (OPS-4).
    FILE="$(fetch "$SRC")"
    siapkan_env
    # Di host baru atau setelah crash, db belum tentu menyala; api/web sengaja tidak ikut.
    env_compose "$ENV" up -d --wait --wait-timeout 120 db \
      || { echo "Container db $ENV tidak mau menyala; perbaiki dulu (lihat docker logs), lalu ulangi." >&2; exit 1; }
    dump_valid "$ENV" "$FILE" || { echo "Backup tidak terbaca" >&2; exit 1; }
    if [ "${TANPA_PENGAMAN:-0}" = 1 ]; then
      echo "PERINGATAN: backup pengaman dilewati (TANPA_PENGAMAN=1). Isi database $ENV sekarang tidak disimpan." >&2
    else
      SAFETY="$DIR/backups/elgos-$ENV-$(date -u +%Y%m%dT%H%M%SZ)-sebelum-pemulihan.dump"
      if ! (umask 077 && env_compose "$ENV" exec -T db pg_dump -U elgos -d elgos -n ewi -Fc > "$SAFETY"); then
        rm -f "$SAFETY"
        echo "Backup pengaman gagal (database kosong atau rusak?). Tidak ada yang diubah." >&2
        echo "Bila isi database $ENV memang tidak perlu disimpan, ulangi dengan TANPA_PENGAMAN=1." >&2
        exit 1
      fi
      echo "Backup pengaman: $SAFETY"
    fi
    # Job terjadwal (elgos-job-$ENV-*.timer) memakai container sendiri dan tidak ikut berhenti.
    echo "Catatan: timer elgos-job-$ENV-* tidak dihentikan skrip ini (butuh sudo); hentikan lewat admin bila perlu." >&2
    touch "$DIR/.tahan-app"
    trap 'echo "Pemulihan gagal: api dan web masih mati (data lama utuh bila gagal di dalam transaksi). Nyalakan lagi: $HERE/restore.sh nyalakan $ENV" >&2' ERR
    env_compose "$ENV" stop api web
    # Hapus skema dan isi dump dalam SATU transaksi: bila gagal di tengah, data lama tetap utuh.
    { echo 'DROP SCHEMA IF EXISTS ewi CASCADE;'
      env_compose "$ENV" exec -T db pg_restore -f - --no-owner --no-privileges < "$FILE"; } \
      | env_compose "$ENV" exec -T db psql -U elgos -d elgos -q --single-transaction -v ON_ERROR_STOP=1 >/dev/null
    APP_PW="$(sed -n 's/^DB_PASSWORD=//p' "$DIR/.env" | tail -1)"
    OWNER_PW="$(sed -n 's/^DB_MIGRATION_PASSWORD=//p' "$DIR/db.env" | tail -1)"
    # Hasil restore milik superuser: kepemilikan dipindah ke elgos_owner dan hak aplikasi dipasang ulang.
    { printf '\\set owner_user elgos_owner\n\\set owner_password %s\n\\set app_user elgos_app\n\\set app_password %s\n\\set db_name elgos\n' "$OWNER_PW" "$APP_PW"
      cat "$HERE/app-role.sql"; } \
      | env_compose "$ENV" exec -T db psql -U elgos -d elgos -q -tA -v ON_ERROR_STOP=1 >/dev/null
    if [ "${BERHENTI_SEBELUM_APP:-0}" = 1 ]; then
      echo "$(date -u +%FT%TZ) pemulihan env=$ENV sumber=$SRC total=$(elapsed)s (api dan web belum dinyalakan)" | tee -a "$DIR/deploy.log"
      echo "Database pulih; api dan web belum dinyalakan (BERHENTI_SEBELUM_APP=1), deploy.sh ditahan oleh $DIR/.tahan-app."
      echo "Jalankan langkah lanjutan (mis. env_compose $ENV run --rm --no-deps -T api node scripts/<nama>.js), lalu:"
      echo "  $HERE/restore.sh nyalakan $ENV"
      exit 0
    fi
    nyalakan_app
    echo "$(date -u +%FT%TZ) pemulihan env=$ENV sumber=$SRC total=$(elapsed)s" | tee -a "$DIR/deploy.log"
    ;;
  nyalakan)
    ENV="${2:?env wajib staging atau prod}"
    case "$ENV" in staging | prod) ;; *) echo "env harus staging atau prod"; exit 1 ;; esac
    siapkan_env
    nyalakan_app
    echo "$(date -u +%FT%TZ) aplikasi dinyalakan setelah pemulihan env=$ENV" | tee -a "$DIR/deploy.log"
    ;;
  *) sed -n '2,/^set -Eeuo/p' "$0" | sed '$d'; exit 1 ;;
esac
