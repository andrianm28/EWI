#!/usr/bin/env bash
# Dipakai skrip ops lain (source). Variabel ops host di /etc/elgos/ops.env (dibuat setup-etavm2.sh):
#   ALERT_TOPIC_ARN, BACKUP_BUCKET, AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY (IAM user
#   elgos-ops-etavm2: hanya PutObject backup + Publish SNS), PROD_URL, STAGING_URL.
OPS_ENV="${OPS_ENV:-/etc/elgos/ops.env}"
# shellcheck disable=SC1090
if [ -r "$OPS_ENV" ]; then set -a; . "$OPS_ENV"; set +a; fi

# Kirim peringatan: selalu ke journal; ke SNS (email) bila ALERT_TOPIC_ARN diisi. Peringatan dengan
# kunci yang sama paling sering sekali per ALERT_DEDUP_MIN menit.
alert() {
  local level="$1" key="$2" msg="$3" stamp now pri=warning
  local dir="${ALERT_STATE_DIR:-/var/tmp/elgos-alert}"
  [ "$level" = kritis ] && pri=crit
  logger -t elgos-alert -p "user.$pri" "[$level] $key: $msg" 2>/dev/null || true
  echo "[$level] $key: $msg" >&2
  mkdir -p "$dir" 2>/dev/null || true
  stamp="$dir/$(printf '%s' "$key" | tr -c 'A-Za-z0-9_-' '_')"
  now="$(date +%s)"
  if [ -f "$stamp" ] && [ $((now - $(cat "$stamp"))) -lt $((${ALERT_DEDUP_MIN:-60} * 60)) ]; then return 0; fi
  echo "$now" > "$stamp" 2>/dev/null || true
  if [ -n "${ALERT_TOPIC_ARN:-}" ] && command -v aws >/dev/null; then
    aws sns publish --topic-arn "$ALERT_TOPIC_ARN" \
      --subject "[ELGOS $level] $(hostname -s): $key" --message "$msg" >/dev/null \
      || logger -t elgos-alert "gagal kirim SNS untuk $key" 2>/dev/null || true
  fi
}

# Pulihkan status "ok" sebuah kunci peringatan (agar peringatan berikutnya langsung terkirim).
alert_clear() {
  rm -f "${ALERT_STATE_DIR:-/var/tmp/elgos-alert}/$(printf '%s' "$1" | tr -c 'A-Za-z0-9_-' '_')" 2>/dev/null || true
}

# Compose untuk satu lingkungan, dari salinan yang dipasang deploy.sh di /srv/elgos-<env>.
env_compose() {
  local env="$1" dir="/srv/elgos-$1"
  [ -n "${ELGOS_DIR:-}" ] && dir="$ELGOS_DIR"
  # shellcheck disable=SC1091
  [ -f "$dir/current.env" ] && . "$dir/current.env"
  ELGOS_ENV="$env" ELGOS_ENV_FILE="$dir/.env" ELGOS_DB_ENV_FILE="$dir/db.env" ELGOS_SECRETS_DIR="$dir/secrets" \
  ELGOS_API_IMAGE="${ELGOS_API_IMAGE:-none}" ELGOS_WEB_IMAGE="${ELGOS_WEB_IMAGE:-none}" \
    docker compose -f "$dir/docker-compose.yml" --env-file "$dir/.env" "${@:2}"
}

# Periksa dump -Fc terbaca dan memuat tabel skema ewi. Daftar isi dibaca sampai habis dulu, baru
# dicari: pola `pg_restore --list | grep -q` gagal acak di bawah pipefail karena grep -q menutup
# pipa lebih awal (SIGPIPE), sehingga dump yang sah dianggap rusak (OPS-1, P0-8).
dump_valid() {   # dump_valid <env> <berkas.dump>
  local list
  [ -s "$2" ] || return 1
  list="$(env_compose "$1" exec -T db pg_restore --list < "$2")" || return 1
  grep -q 'TABLE ewi ' <<<"$list" || return 1
  # Daftar isi ada di awal berkas: dump terpotong tetap punya daftar lengkap. Baca seluruh isi
  # (pg_restore ke /dev/null) supaya bagian data yang hilang ketahuan sebelum dump dipakai.
  env_compose "$1" exec -T db pg_restore -f /dev/null < "$2" >/dev/null 2>&1
}

# Batas umur backup terakhir (detik) untuk monitor.sh. Backup tiap jam berjalan 08.05-18.05 WIB:
# prod Senin-Jumat, staging Senin-Sabtu selama pilot (keputusan 26 Des; Sabtu ikut supaya pemeriksa
# luar server tidak mengirim alarm palsu tiap Minggu). Batas 2 jam mulai 09.00 WIB, setelah backup
# pertama hari itu sempat jalan, dan hanya bila timer hourly env itu aktif (argumen ke-3 = 1);
# selain itu 26 jam (backup malam). Jadi mematikan timer hourly tidak memicu alarm palsu.
batas_umur_backup() {   # batas_umur_backup <env> <epoch> <hourly_aktif 0|1>
  local now="$2" d h hari=5
  d="$(date -u -d "@$now" +%u)"; h="$(date -u -d "@$now" +%H)"; h="${h#0}"
  [ "$1" = staging ] && hari=6
  if [ "$3" = 1 ] && [ "$d" -le "$hari" ] && [ "$h" -ge 2 ] && [ "$h" -le 11 ]; then
    echo $((2 * 3600))
  else
    echo $((26 * 3600))
  fi
}
