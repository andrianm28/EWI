#!/usr/bin/env bash
# Uji lokal untuk verifikasi dump (OPS-1/P0-8): pola `pg_restore --list | grep -q` gagal acak di
# bawah `set -o pipefail` karena grep -q menutup pipa lebih dulu (SIGPIPE). dump_valid di common.sh
# harus lolos setiap kali untuk daftar isi yang memuat TABLE ewi, dan menolak daftar tanpa itu.
#   bash deploy/vps/ops/tests/uji-verifikasi-dump.sh
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OPS_ENV=/dev/null
# shellcheck source=deploy/vps/ops/common.sh
. "$HERE/../common.sh"

# Pengganti compose: "pg_restore --list" mencetak daftar isi panjang (seperti dump 73 tabel + data).
ISI="baik"
env_compose() {
  cat >/dev/null
  # pg_restore -f /dev/null membaca seluruh isi: dump terpotong gagal di sini, daftar isinya tetap utuh.
  if [[ " $* " == *" -f /dev/null "* ]]; then [ "$ISI" != terpotong ]; return; fi
  if [ "$ISI" = baik ] || [ "$ISI" = terpotong ]; then
    echo "; Archive created at 2026-12-25"
    echo "123; 1259 16400 TABLE ewi users elgos"
    awk 'BEGIN { for (i = 1; i <= 20000; i++) print i "; 0 0 TABLE DATA ewi t" i " elgos" }'
  else
    for i in $(seq 200); do echo "$i; 0 0 SEQUENCE public s$i elgos"; done
  fi
}

DUMP="$(mktemp)"; trap 'rm -f "$DUMP"' EXIT
echo x > "$DUMP"
gagal=0
for _ in $(seq 300); do dump_valid staging "$DUMP" || gagal=$((gagal + 1)); done
echo "dump sah: $gagal/300 ditolak"
[ "$gagal" -eq 0 ] || { echo "GAGAL: dump sah ditolak"; exit 1; }

ISI="terpotong"
if dump_valid staging "$DUMP"; then echo "GAGAL: dump terpotong diterima"; exit 1; fi

ISI="rusak"
if dump_valid staging "$DUMP"; then echo "GAGAL: dump tanpa TABLE ewi diterima"; exit 1; fi
: > "$DUMP"
if dump_valid staging "$DUMP"; then echo "GAGAL: berkas kosong diterima"; exit 1; fi
echo "OK"
