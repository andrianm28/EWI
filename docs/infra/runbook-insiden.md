# Runbook insiden dan jadwal siaga ELGOS

PK-21, menutup P1-13 dan N-3. Asumsi: PO-9 opsi B (layanan jam kerja selama pilot) sampai dijawab.

## Jadwal siaga selama pilot (2 Des s.d. evaluasi 21 Des)

| Waktu | Siaga utama | Cadangan | Target respons |
|---|---|---|---|
| Senin–Jumat 08.00–18.00 WIB | Andrian | Pringgo | 30 menit |
| Di luar jam kerja, akhir pekan, libur | tidak ada siaga | – | hari kerja berikutnya 09.00 WIB |

Kebocoran data atau dugaan akses tidak sah ditangani kapan pun begitu diketahui (lihat bagian
"Keamanan"). Bila PO-9 dijawab 24/7, tabel ini harus diganti dengan rotasi siaga dan kompensasinya.

## Sumber peringatan

| Peringatan | Dari | Ke |
|---|---|---|
| `elgos-prod-down` / `elgos-staging-down` | Route 53 health check `/api/ready` dari luar, 3 kali gagal berturut (±90 detik) | SNS `elgos-alerts-uptime` → email |
| disk ≥ 80% (peringatan), ≥ 90% (kritis) | `elgos-monitor.timer` tiap 5 menit | SNS `elgos-alerts` → email, journal |
| container db/api/web tidak sehat, Caddy mati, aplikasi tidak siap | `elgos-monitor.timer` | sama |
| backup gagal, atau backup > 2 jam (09.00–18.59 WIB; prod Sen–Jum, staging Sen–Sab) / > 26 jam | `backup.sh`, `elgos-monitor.timer`, `OnFailure` unit | sama |
| job terjadwal gagal | `run-job.sh` | sama |
| laporan biaya AWS mingguan (PO-10 C, tanpa plafon), Senin 08.00 WIB | `elgos-cost-report.timer` | SNS `elgos-alerts` → email, dibahas di cadence |

Semua peringatan di etavm2 juga tercatat: `journalctl -t elgos-alert --since today`.

## Langkah pertama untuk setiap insiden

1. Akui di grup tim: "Saya pegang insiden <apa>, mulai <jam>".
2. Masuk etavm2: `ssh <admin>@etavm2`, lalu `sudo -iu elgos-deploy`.
3. Gambaran cepat:
   ```
   docker ps --format 'table {{.Names}}\t{{.Status}}'
   df -h / /var/lib/docker
   tail -50 /srv/elgos-prod/deploy.log
   journalctl -t elgos-alert --since -2h
   curl -s localhost:8180/api/ready
   ```
4. Catat linimasa (jam, temuan, tindakan) di catatan insiden.

## Skenario

### Aplikasi produksi mati / tidak siap
- `cd /srv/elgos-prod && docker compose -f docker-compose.yml --env-file .env logs --tail 200 api`
  (setel `ELGOS_ENV=prod ELGOS_ENV_FILE=/srv/elgos-prod/.env ELGOS_DB_ENV_FILE=/srv/elgos-prod/db.env`
  dan `. current.env` dulu, atau pakai `. ops/common.sh; env_compose prod logs --tail 200 api`).
- Baru saja deploy? Rollback: Actions > Deploy > Run workflow `prod` dengan SHA di `previous.env`.

### Rollback dengan skema baru (deploy prod gagal setelah migrasi)
Deploy prod yang gagal sesudah migrasi hanya memasang image lama; skema `ewi` tetap versi baru
(audit 3-2). Job menampilkan `::warning::` dengan path backup pra-deploy.
1. Cek image lama sehat: `curl -s localhost:8180/api/ready`, log API tanpa error kolom/tabel.
   Bila sehat, biarkan: aturan migrasi tambah-dulu (alur-rilis.md) membuat image lama jalan di skema baru.
   Perbaiki rilisnya lalu deploy ulang ke depan.
2. Restore skema hanya bila image lama rusak karena skema baru, dan setelah sadar tulisan pengguna
   sejak backup akan hilang. Catat jamnya, lalu:
   `KONFIRMASI=prod /srv/elgos-prod/ops/restore.sh pulihkan prod /srv/elgos-prod/backups/<...-before-<sha>.dump>`
   (restore.sh membuat backup pengaman dulu; ekspor tulisan baru dari backup itu bila perlu).
   Sebelum aplikasi dibuka lagi untuk pengguna: hubungi Admin Platform dan ikuti bagian 5 "Memulihkan basis data
   dari backup" di `docs/ewi/teks-persetujuan.md` (skrip pemulihan tidak menjalankan migrasi).
3. Deploy ulang SHA di `current.env` (deploy yang gagal tidak mengubahnya) agar role dan container sesuai. Ikuti juga
   `docs/ewi/teks-persetujuan.md` bagian 5 "Kembali ke rilis sebelum setuju ulang".
- Container berhenti tanpa deploy: `env_compose prod up -d --wait`. Cek OOM: `dmesg | grep -i oom`.
- KMS/SES gagal (log menyebut AccessDenied): cek kunci IAM aplikasi (kedaluwarsa, salah IP sumber
  setelah IP etavm2 berubah) dan [rotasi-kunci.md](rotasi-kunci.md).

### Disk penuh
- Dev per worktree (user `elgos-dev`, Docker rootless) ikut memakai disk yang sama:
  `sudo -iu elgos-dev docker system df`, hapus worktree yang tidak dipakai dengan `dev.sh down --purge`.
- `docker system df`, `du -sh /srv/elgos-*/backups/*`, `journalctl --disk-usage`.
- Aman dihapus: backup lokal lebih tua dari retensi (salinan ada di S3), log journal
  (`journalctl --vacuum-size=500M`), dan image lama satu per satu (`docker image rm <image>:<sha>`) selain SHA di
  `current.env` dan `previous.env` tiap lingkungan. Jangan `docker image prune -a`: image staging yang dibangun di
  etavm2 tidak ada di GHCR, jadi versi sebelumnya tidak bisa dipasang lagi.
- Jangan hapus volume `elgos-prod_db-data`.

### Backup gagal
- `journalctl -u 'elgos-backup@prod-*' --since today`.
- Penyebab umum: kredensial `/etc/elgos/ops.env` salah/kedaluwarsa, IP berubah, disk penuh.
- Jalankan ulang manual: `ELGOS_ENV=prod /srv/elgos-prod/ops/backup.sh manual`.

### Server etavm2 hilang/rusak (pemulihan bencana)
1. Siapkan VPS baru, jalankan `setup-etavm2.sh`, pulihkan `.env`/`db.env` dari brankas password tim.
2. Deploy SHA terakhir (`ELGOS_SHA`) ke prod lewat workflow (DB kosong).
3. Buat access key sementara `elgos-restore` (lihat bawah), lalu:
   `KONFIRMASI=prod /srv/elgos-prod/ops/restore.sh pulihkan prod s3://<bucket>/prod/hourly/<terbaru>.dump`
   Sebelum aplikasi dibuka lagi untuk pengguna: hubungi Admin Platform dan ikuti bagian 5 "Memulihkan basis data
   dari backup" di `docs/ewi/teks-persetujuan.md` (skrip pemulihan tidak menjalankan migrasi).
4. Arahkan DNS ke IP baru, perbarui `ETAVM2_IP` di variabel repo dan apply Terraform (IP sumber IAM).
5. Hapus access key `elgos-restore`. Target: pulih ≤ 4 jam (RTO), kehilangan data ≤ 1 jam (PD-20 A).

### Keamanan (dugaan kebocoran, akses tidak sah)
- Segera: nonaktifkan kunci yang dicurigai (`aws iam update-access-key --status Inactive`), aktifkan
  kill switch flag tenant (R2-1) bila perlu, simpan log (`deploy.log`, journal, log container).
- Kabari Andrian dan penanggung jawab DPA/DPIA (PO-7). Kewajiban pemberitahuan UU PDP: 3×24 jam.

## Kredensial pemulihan sementara

```
aws iam create-access-key --user-name elgos-restore     # dari laptop admin, profil akun ELGOS
# pakai sebagai AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY saat menjalankan restore.sh, lalu:
aws iam delete-access-key --user-name elgos-restore --access-key-id <id>
```

## Uji pemulihan berkala

Sebelum data nyata diimpor (24 Nov) dan setiap bulan selama pilot:
```
ELGOS_ENV=prod /srv/elgos-prod/ops/backup.sh manual
AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… /srv/elgos-prod/ops/restore.sh uji s3://<bucket>/prod/manual/<berkas>.dump
```
Hasil (lama, jumlah baris per tabel) tercatat di `/srv/elgos-restore-uji.log`. Pemulihan uji
memakai DB sementara tanpa jaringan dan langsung dihapus, sehingga data produksi tidak masuk staging.
