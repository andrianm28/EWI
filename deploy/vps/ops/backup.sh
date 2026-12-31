#!/usr/bin/env bash
# Backup schema ewi satu lingkungan (PD-20 opsi A, menutup N-1):
#   ELGOS_ENV=prod  /srv/elgos-prod/ops/backup.sh hourly    # timer: tiap jam kerja (prod Senin-Jumat,
#                                                           # staging Senin-Sabtu selama pilot)
#   ELGOS_ENV=prod  /srv/elgos-prod/ops/backup.sh nightly   # timer: tiap malam
#   ELGOS_ENV=staging /srv/elgos-staging/ops/backup.sh weekly # timer: tiap Minggu (simpan 12 minggu)
# Selain dump, folder unggahan (berkas bukti INA, $DIR/uploads) dikemas tar.gz dan ikut diunggah.
# Dump diverifikasi (pg_restore --list), disimpan lokal, lalu diunggah ke
# s3://$BACKUP_BUCKET/<env>/<jenis>/ dengan SSE-KMS (kunci backup akun ELGOS). Bucket versioned,
# user ops hanya bisa PutObject (tidak bisa menghapus/menimpa versi lama). Gagal = peringatan.
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=deploy/vps/ops/common.sh
. "$HERE/common.sh"
ENV="${ELGOS_ENV:?ELGOS_ENV wajib staging atau prod}"
KIND="${1:-manual}"
case "$KIND" in hourly | nightly | weekly | manual) ;; *) echo "jenis: hourly | nightly | weekly | manual"; exit 1 ;; esac
DIR="${ELGOS_DIR:-/srv/elgos-$ENV}"
# Lingkungan yang belum pernah dideploy (mis. prod di etavm2) dilewati tanpa peringatan palsu.
[ -f "$DIR/current.env" ] || { echo "Lewati: $ENV belum pernah dideploy ($DIR/current.env tidak ada)"; exit 0; }
# Retensi lokal berdasarkan umur (masukan PK-17): per jam 7 hari, mingguan 84 hari (12 minggu),
# malam dan manual 30 hari.
# Di S3 aturan yang sama dijalankan lifecycle bucket (infra/live/shared).
case "$KIND" in hourly) KEEP_DAYS="${KEEP_DAYS:-7}" ;; weekly) KEEP_DAYS="${KEEP_DAYS:-84}" ;; *) KEEP_DAYS="${KEEP_DAYS:-30}" ;; esac

fail() { alert kritis "backup-$ENV" "Backup $KIND $ENV gagal: $1"; exit 1; }
trap 'fail "baris $LINENO"' ERR

# Satu kunci per lingkungan dengan deploy.sh dan restore.sh: backup menunggu (maks 1 jam).
exec 9>"$DIR/.ops.lock"
flock -w 3600 9 || fail "kunci $DIR/.ops.lock dipegang deploy/restore lebih dari 1 jam"

mkdir -p "$DIR/backups/$KIND"
NAME="elgos-$ENV-$(date -u +%Y%m%dT%H%M%SZ).dump"
OUT="$DIR/backups/$KIND/$NAME"
(umask 077 && env_compose "$ENV" exec -T db pg_dump -U elgos -d elgos -n ewi -Fc > "$OUT.tmp")
dump_valid "$ENV" "$OUT.tmp" || fail "dump tidak terbaca"
mv "$OUT.tmp" "$OUT"

# Folder unggahan: dikemas utuh (kecil; berkas bukti PDF/gambar). Kosong tetap dibuat agar pemulihan
# tahu tidak ada berkas, bukan berkasnya hilang. Folder milik uid 1000 mode 700 (user node di API),
# jadi dibaca lewat container sekali pakai, bukan oleh user deploy. Berkas yang berubah saat dibaca
# (tar exit 1) tidak menggagalkan backup; galat lain (exit 2) menggagalkan.
UP_DIR="${ELGOS_UPLOAD_DIR:-$DIR/uploads}"   # nama sama dengan docker-compose.yml
UP_OUT="${OUT%.dump}-uploads.tar.gz"
if [ -d "$UP_DIR" ]; then
  rc=0
  umask 077
  docker run --rm --network none -v "$UP_DIR:/d:ro" "${BACKUP_TOOL_IMAGE:-pgvector/pgvector:pg16}" \
    tar --warning=no-file-changed -czf - -C /d . > "$UP_OUT.tmp" || rc=$?
  umask 022
  [ "$rc" -le 1 ] || fail "arsip unggahan gagal (tar exit $rc)"
  tar -tzf "$UP_OUT.tmp" >/dev/null || fail "arsip unggahan tidak terbaca"
  chmod 600 "$UP_OUT.tmp"
  mv "$UP_OUT.tmp" "$UP_OUT"
else
  fail "folder unggahan $UP_DIR tidak ada: berkas bukti tidak bisa dibackup"
fi

put() {   # put <berkas>
  # Kebijakan bucket menolak unggahan tanpa ARN kunci backup (output Terraform backup_kms_key_arn).
  [ -n "${BACKUP_KMS_KEY_ARN:-}" ] || fail "BACKUP_KMS_KEY_ARN kosong di ops.env: unggah S3 pasti ditolak"
  local f="$1" sha
  sha="$(sha256sum "$f" | cut -d' ' -f1)"
  # Bucket utama di Jakarta (ap-southeast-3), sedangkan AWS_REGION ops.env untuk SNS di Singapura.
  aws s3api put-object --region "${BACKUP_REGION:-ap-southeast-3}" --bucket "$BACKUP_BUCKET" --key "$ENV/$KIND/$(basename "$f")" --body "$f" \
    --server-side-encryption aws:kms --ssekms-key-id "$BACKUP_KMS_KEY_ARN" --checksum-algorithm SHA256 \
    --metadata "sha256=$sha,host=$(hostname -s)" >/dev/null || fail "unggah S3 gagal: $(basename "$f")"
}

if [ -n "${BACKUP_BUCKET:-}" ]; then
  put "$OUT"
  put "$UP_OUT"
  WHERE="s3://$BACKUP_BUCKET/$ENV/$KIND/$NAME"
else
  [ "$ENV" = prod ] && fail "BACKUP_BUCKET kosong: backup prod hanya lokal"
  WHERE="lokal saja (BACKUP_BUCKET kosong)"
fi

find "$DIR/backups/$KIND" -maxdepth 1 \( -name '*.dump' -o -name '*-uploads.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
# Sisa berkas sementara dari run yang terhenti tidak pernah dipakai lagi.
find "$DIR/backups/$KIND" -maxdepth 1 -name '*.tmp' -mtime +2 -delete
date -u +%s > "$DIR/backups/last-success"
alert_clear "backup-$ENV"
echo "Backup $KIND $ENV OK: $OUT ($(du -h "$OUT" | cut -f1))${UP_OUT:+ + $(basename "$UP_OUT")} -> $WHERE"
