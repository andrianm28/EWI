#!/usr/bin/env bash
# Uji batas umur backup di monitor.sh (keputusan pengguna 26 Des: staging dicadangkan tiap jam kerja).
# Cadangan tiap jam: prod Senin-Jumat, staging Senin-Sabtu, pukul 08.05-18.05 WIB. Batas 2 jam
# berlaku mulai 09.00 WIB (agar cadangan 08.05 sempat ada); di luar itu 26 jam.
# Lalu simulasi satu pekan: tiap 5 menit, umur cadangan terakhir tidak boleh melewati batas.
#   bash deploy/vps/ops/tests/uji-batas-umur-backup.sh
set -Eeuo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OPS_ENV=/dev/null
# shellcheck source=deploy/vps/ops/common.sh
. "$HERE/../common.sh"

t() { date -u -d "$1" +%s; }   # waktu UTC
cek() {   # cek <env> <waktu UTC> <jam harapan> [hourly_aktif, bawaan 1]
  local got; got=$(( $(batas_umur_backup "$1" "$(t "$2")" "${4:-1}") / 3600 ))
  [ "$got" = "$3" ] || { echo "GAGAL: $1 $2 batas ${got} jam, harap $3"; exit 1; }
}
# 2026-12-28 = Senin.
cek staging "2026-12-28 01:30" 26   # Senin 08.30 WIB: cadangan pertama baru 08.05, masih longgar
cek staging "2026-12-28 02:00" 2    # Senin 09.00 WIB
cek staging "2026-12-28 11:59" 2    # Senin 18.59 WIB
cek staging "2026-12-28 12:00" 26   # Senin 19.00 WIB
cek staging "2027-01-02 05:00" 2    # Sabtu 12.00 WIB: staging juga tiap jam
cek staging "2027-01-03 05:00" 26   # Minggu
cek prod    "2027-01-02 05:00" 26   # Sabtu: prod hanya Senin-Jumat
cek prod    "2026-12-28 02:00" 2
cek staging "2026-12-28 05:00" 26 0   # timer hourly mati (pilot selesai): kembali 26 jam

# Simulasi satu pekan (Senin 00.00 UTC sampai Senin berikutnya), jadwal seperti setup-etavm2.sh.
jadwal_ada() {   # jadwal_ada <env> <epoch> : apakah ada cadangan pada menit ini
  local d h m; d="$(date -u -d "@$2" +%u)"; h="$(date -u -d "@$2" +%H)"; m="$(date -u -d "@$2" +%M)"; h="${h#0}"
  local hari=5; [ "$1" = staging ] && hari=6
  { [ "$m" = 05 ] && [ "$d" -le "$hari" ] && [ "$h" -ge 1 ] && [ "$h" -le 11 ]; } && return 0
  [ "$1" = staging ] && [ "$h:$m" = "19:45" ] && return 0       # staging-nightly
  [ "$1" = prod ] && [ "$h:$m" = "19:15" ] && return 0          # prod-nightly
  return 1
}
for env in staging prod; do
  awal="$(t "2026-12-27 19:45")"; [ "$env" = prod ] && awal="$(t "2026-12-27 19:15")"   # nightly Minggu malam
  terakhir="$awal"
  for ((now = $(t "2026-12-28 00:00"); now < $(t "2027-01-04 00:00"); now += 300)); do
    jadwal_ada "$env" "$now" && terakhir="$now"
    batas="$(batas_umur_backup "$env" "$now" 1)"
    [ $((now - terakhir)) -le "$batas" ] || { echo "GAGAL: alarm palsu $env pada $(date -u -d "@$now")"; exit 1; }
  done
done
echo "OK"
