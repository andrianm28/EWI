# Runbook disaster recovery ELGOS (staging)

Rancangan 25 Des 2026, pilihan A: backup ke S3 dengan salinan terkunci, plus AMI siap pakai. Tidak ada server DR yang menyala (pilot light). Sumber daya AWS di `infra/live/shared/dr.tf` dan `main.tf`.

## Yang dilindungi dan di mana

| Data | Jadwal | Tempat | Simpan |
|---|---|---|---|
| Dump skema `ewi` (pg_dump -Fc) + arsip folder unggahan | tiap jam 08.05–18.05 WIB Senin–Sabtu (selama pilot), tiap malam 02.45 WIB, tiap Minggu 03.15 WIB | etavm2 `/srv/elgos-staging/backups/<jenis>/` dan bucket utama `elgos-backup-jkt-<akun>` (Jakarta, SSE-KMS) | lokal dan S3: tiap jam 7 hari, malam 30 hari, mingguan 84 hari |
| Salinan kedua | otomatis (replikasi S3) | bucket `elgos-backup-<akun>` (Singapura), Object Lock GOVERNANCE 14 hari; host tidak punya izin ke bucket ini | harian ≤ 31 hari, mingguan 84 hari |
| Image api/web | tiap deploy (`deploy.sh` -> `ops/push-ecr.sh`, aktif bila `ECR_REGISTRY` diisi di `/etc/elgos/ops.env`) | ECR `elgos-api`, `elgos-web` (Singapura) | 10 image terakhir |
| Server siap pakai | tiap Minggu 03.00 WIB | AMI `elgos-dr-host-*` (Singapura) | 2 versi terakhir |

Konfigurasi rahasia (`.env`, `db.env`, kunci GCP) tidak dibackup ke S3. Salinannya disimpan pemilik akun di pengelola rahasia; saat pemulihan kunci aplikasi dibuat ulang (lihat `rotasi-kunci.md`).

## Target

- Data hilang paling banyak 1 jam pada jam kerja (Senin–Sabtu 08.05–18.05 WIB) dan paling lama 24 jam di luar itu, terpanjang Minggu (keputusan pengguna 26 Des, KP-13 A, berlaku sampai masa pilot berakhir).
- Waktu pulih sekitar 1 jam bila AMI, image ECR dan rahasia sudah siap; batas atas 4 jam (sama dengan `runbook-insiden.md`).

## Peringatan

- `elgos-backup-kesegaran` (Lambda, tiap hari 09.00 WIB): backup terbaru lebih tua dari batas per awalan (`staging/nightly/` 26 jam, `staging/hourly/` 18 jam: saat dicek umurnya paling lama 14,9 jam pada Minggu, jadi timer tiap jam yang mati ketahuan dalam sehari), di bucket utama Jakarta atau salinan Singapura (replikasi rusak) -> email lewat topik `elgos-alerts`.
- `elgos-staging-down` (Route 53, us-east-1): `/api/ready` tidak menjawab dari luar.
- `monitor.sh` di etavm2: disk, kontainer, umur backup lokal (lebih dari 2 jam pada 09.00–18.59 WIB Senin–Sabtu, lebih dari 26 jam di luar itu).

## Backup staging tiap jam selama pilot (keputusan 26 Des)

Berlaku sejak sebelum uji beban Hari 2 sampai masa pilot berakhir. `monitor.sh` memakai batas 2 jam hanya bila timer `elgos-backup@staging-hourly` aktif, jadi urutan pemasangan dan pelepasan cukup diperhatikan untuk pemeriksa S3.

Memasang di etavm2 yang sudah berjalan (butuh izin pengguna):
1. Pasang dan nyalakan timer `elgos-backup@staging-hourly` dengan unit yang sama seperti di `setup-etavm2.sh` (tanpa menjalankan ulang skrip itu).
2. Tunggu backup tiap jam pertama tiba di `staging/hourly/` (cek `aws s3 ls`).
3. Baru apply `infra/live/shared` yang memuat `staging/hourly/` di `dr_freshness_prefixes`.

Saat pilot berakhir: `systemctl disable --now elgos-backup@staging-hourly.timer`, hapus `staging/hourly/` dari `dr_freshness_prefixes` lalu apply, dan hapus baris timer itu dari `setup-etavm2.sh`. Berkas lama habis sendiri setelah 7 hari (salinan Singapura 31 hari).

## Penerapan pertama (urutan wajib)

1. Aktifkan region Jakarta: `aws account enable-region --region-name ap-southeast-3`, tunggu `aws account get-region-opt-status --region-name ap-southeast-3` = `ENABLED`.
2. Apply `infra/bootstrap` dengan profil admin (izin tambahan role apply untuk DR).
3. Apply `infra/live/shared`. Lewat pipeline: teruskan juga variabel QA malam (`TF_VAR_qa_bedrock_*`), kalau tidak role `elgos-qa-malam` ikut terhapus; periksa plan sebelum menyetujui.
4. Isi `/etc/elgos/ops.env` di etavm2 dari output Terraform: `BACKUP_BUCKET`, `BACKUP_KMS_KEY_ARN` (wajib: kebijakan bucket menolak unggahan tanpa kunci ini), `BACKUP_REGION=ap-southeast-3`, `ALERT_TOPIC_ARN`, `ECR_REGISTRY` (output `ecr_repositories`), kunci user `elgos-ops-etavm2`.
5. Di etavm2 (tanpa menjalankan ulang `setup-etavm2.sh`, karena skrip itu menimpa Caddyfile): pasang timer `elgos-backup@staging-hourly` dan `elgos-backup@staging-weekly` dengan unit yang sama seperti di `setup-etavm2.sh`, lalu `systemctl enable --now` keduanya.
6. Deploy staging berikutnya menyalin skrip `ops/` baru dan mendorong image ke ECR.
7. Jalankan `ELGOS_ENV=staging /srv/elgos-staging/ops/backup.sh manual` sebagai `elgos-deploy`, cek dump dan arsip unggahan ada di kedua bucket, lalu uji pemulihan di bawah.

Replikasi hanya menyalin objek baru. Isi lama bucket Singapura (sebelum penerapan) tidak terkunci.

Object Lock memakai mode GOVERNANCE, bukan COMPLIANCE: salinan tidak bisa dihapus oleh user ops atau role apply, tetapi admin akun dengan `s3:BypassGovernanceRetention` masih bisa menghapusnya bila benar-benar perlu (misalnya data harus dihapus atas permintaan subjek data). Jangan berikan izin bypass ke user atau role lain.

## Uji pemulihan (wajib tiap bulan dan setelah perubahan skrip backup)

Di etavm2 dengan kredensial baca `elgos-restore` (access key dibuat pemilik akun saat uji, diberikan lewat variabel lingkungan, lalu dihapus):

```
AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... AWS_REGION=ap-southeast-3 \
  /srv/elgos-staging/ops/restore.sh uji s3://elgos-backup-jkt-<akun>/staging/nightly/<berkas>.dump
```

Untuk salinan Singapura pakai `AWS_REGION=ap-southeast-1` dan `s3://elgos-backup-<akun>/...`.

Hasil (lama unduh, lama total, jumlah tabel dan baris) tercatat di `/srv/elgos-restore-uji.log`.

## Pemulihan bila etavm2 hilang

1. Di konsol EC2 Singapura, nyalakan instance dari AMI `elgos-dr-host-*` terbaru: t3.medium, disk 30 GB, Elastic IP baru, security group hanya 80/443 dan SSH dari alamat admin.
2. Ganti IP etavm2 ke Elastic IP baru di DUA stack lalu apply keduanya: `infra/live/shared` (user ops: backup, peringatan, ECR) dan `infra/live/staging` (user aplikasi dan kunci KMS tenant). Lewat pipeline: ganti dulu variabel repo `ETAVM2_IP`. Tanpa stack `staging`, aplikasi pulih tetapi data terenkripsi tidak bisa dibuka (`/api/ready` 503).
3. Clone repo, lalu jalankan `ACME_EMAIL=<email admin> SETUP_DEV=0 sudo -E deploy/vps/setup-etavm2.sh` (host baru, jadi aman: membuat user `elgos-deploy`, proxy Caddy, timer, folder `uploads`). Isi `/srv/elgos-staging/.env`, `db.env` dan `/etc/elgos/ops.env` dari pengelola rahasia.
4. Tarik image dari ECR dan deploy, sebagai `elgos-deploy`:
   ```
   aws ecr get-login-password --region ap-southeast-1 | docker login --username AWS --password-stdin <akun>.dkr.ecr.ap-southeast-1.amazonaws.com
   IMAGE_PREFIX=<akun>.dkr.ecr.ap-southeast-1.amazonaws.com/elgos SKIP_PUBLIC_CHECK=1 ELGOS_ENV=staging deploy/vps/deploy.sh <sha terakhir di ECR>
   ```
5. Pulihkan data dari bucket utama Jakarta (atau salinan Singapura bila Jakarta tidak tersedia, lihat uji pemulihan untuk kredensial). Pakai berkas terbaru di antara `staging/hourly/` dan `staging/nightly/` (`aws s3 ls s3://<bucket>/staging/hourly/` dan `.../nightly/`), beserta pasangan `-uploads.tar.gz`-nya:
   ```
   # Host baru: isi database hanya hasil migrasi langkah 4, jadi backup pengaman dilewati; api/web dinyalakan setelah langkah di bawah.
   KONFIRMASI=staging TANPA_PENGAMAN=1 BERHENTI_SEBELUM_APP=1 \
     /srv/elgos-staging/ops/restore.sh pulihkan staging s3://<bucket>/staging/<hourly|nightly>/<berkas>.dump
   aws s3 cp s3://<bucket>/staging/<hourly|nightly>/<berkas>-uploads.tar.gz /tmp/
   sudo tar -xzf /tmp/<berkas>-uploads.tar.gz -C /srv/elgos-staging/uploads && sudo chown -R 1000:1000 /srv/elgos-staging/uploads
   ```
   Sebelum aplikasi dibuka untuk pengguna: hubungi Admin Platform dan ikuti bagian 5 "Memulihkan basis data dari backup" di `docs/ewi/teks-persetujuan.md` (skrip pemulihan tidak menjalankan migrasi). Lalu nyalakan api dan web: `/srv/elgos-staging/ops/restore.sh nyalakan staging` (deploy.sh menolak jalan sampai langkah ini selesai).
6. Arahkan DNS `stg-elgos` (Cloudflare) ke Elastic IP baru, lalu cek `/api/ready` dari luar.
7. Catat waktu tiap langkah di `deploy.log` sebagai bukti RTO.

ECR, AMI, dan kunci KMS per tenant ada di Singapura. Runbook ini menutup kehilangan host, bukan kehilangan seluruh region Singapura. Bila Singapura hilang, dump di bucket Jakarta bisa dipulihkan tetapi kolom terenkripsi (transkrip, jawaban, hasil individu) tidak bisa dibaca, karena kunci tenant bukan kunci multi-region. Menutup celah ini butuh keputusan terpisah: kunci multi-region baru lalu bungkus ulang `tenant_keys`.

## Catatan letak bucket

Keputusan pemilik proyek 25 Des: backup utama di Jakarta, salinan terkunci di Singapura (sesuai rancangan). Bucket Singapura yang sudah ada sejak November menjadi salinan, dan Object Lock dinyalakan padanya. Lama simpan: utama harian 30 hari dan mingguan 84 hari; salinan Singapura harian paling lama 31 hari (16 hari + 15 hari versi lama), mingguan 84 + 15 hari.

## Produksi (belum dipasang)

Saat produksi ada: hapus `"prod"` dari `uptime_alarm_muted` (alarm `elgos-prod-down` mulai mengirim email), tambah `"prod/hourly/" = 42` ke `dr_freshness_prefixes` (Senin–Jumat: Minggu pagi umurnya 39 jam), pasang replika PostgreSQL di t3.small (Jakarta) lewat WireGuard, dan aktifkan lagi timer backup prod (`systemctl enable --now elgos-backup@prod-hourly.timer elgos-backup@prod-nightly.timer`). Di etavm2 keduanya dimatikan 25 Des karena prod belum dideploy; `setup-etavm2.sh` tetap mengaktifkannya di host baru, dan itu aman karena `backup.sh` melewati env yang belum punya `current.env`.
