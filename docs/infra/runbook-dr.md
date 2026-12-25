# Runbook disaster recovery ELGOS (staging)

Rancangan 25 Des 2026, pilihan A: backup ke S3 dengan salinan terkunci, plus AMI siap pakai. Tidak ada server DR yang menyala (pilot light). Sumber daya AWS di `infra/live/shared/dr.tf` dan `main.tf`.

## Yang dilindungi dan di mana

| Data | Jadwal | Tempat | Simpan |
|---|---|---|---|
| Dump skema `ewi` (pg_dump -Fc) + arsip folder unggahan | tiap malam 02.45 WIB, tiap Minggu 03.15 WIB | etavm2 `/srv/elgos-staging/backups/<jenis>/` dan bucket `elgos-backup-<akun>` (Singapura, SSE-KMS) | lokal dan S3: malam 30 hari, mingguan 84 hari |
| Salinan kedua | otomatis (replikasi S3) | bucket `elgos-backup-dr-<akun>` (Jakarta), Object Lock GOVERNANCE 14 hari | 90 hari |
| Image api/web | tiap deploy (`deploy.sh` -> `ops/push-ecr.sh`, aktif bila `ECR_REGISTRY` diisi di `/etc/elgos/ops.env`) | ECR `elgos-api`, `elgos-web` (Singapura) | 10 image terakhir |
| Server siap pakai | tiap Minggu 03.00 WIB | AMI `elgos-dr-host-*` (Singapura) | 2 versi terakhir |

Konfigurasi rahasia (`.env`, `db.env`, kunci GCP) tidak dibackup ke S3. Salinannya disimpan pemilik akun di pengelola rahasia; saat pemulihan kunci aplikasi dibuat ulang (lihat `rotasi-kunci.md`).

## Target

- Data hilang paling banyak 24 jam (backup malam).
- Waktu pulih sekitar 1 jam bila AMI, image ECR dan rahasia sudah siap; batas atas 4 jam (sama dengan `runbook-insiden.md`).

## Peringatan

- `elgos-backup-kesegaran` (Lambda, tiap hari 09.00 WIB): backup terbaru di `staging/nightly/` lebih tua dari 26 jam, di bucket Singapura atau salinan Jakarta (replikasi rusak) -> email lewat topik `elgos-alerts`.
- `elgos-staging-down` (Route 53, us-east-1): `/api/ready` tidak menjawab dari luar.
- `monitor.sh` di etavm2: disk, kontainer, umur backup lokal.

## Penerapan pertama (urutan wajib)

1. Aktifkan region Jakarta: `aws account enable-region --region-name ap-southeast-3`, tunggu `aws account get-region-opt-status --region-name ap-southeast-3` = `ENABLED`.
2. Apply `infra/bootstrap` dengan profil admin (izin tambahan role apply untuk DR).
3. Apply `infra/live/shared`.
4. Isi `/etc/elgos/ops.env` di etavm2: `BACKUP_BUCKET`, `ALERT_TOPIC_ARN`, `ECR_REGISTRY` (output `ecr_repositories`), kunci user `elgos-ops-etavm2`.
5. Di etavm2 (tanpa menjalankan ulang `setup-etavm2.sh`, karena skrip itu menimpa Caddyfile): pasang timer `elgos-backup@staging-weekly` dengan unit yang sama seperti di `setup-etavm2.sh`.
6. Deploy staging berikutnya menyalin skrip `ops/` baru dan mendorong image ke ECR.
7. Jalankan `ops/backup.sh staging manual`, cek dump dan arsip unggahan ada di kedua bucket, lalu uji pemulihan di bawah.

Backup yang dibuat sebelum replikasi aktif tetap hanya di Singapura.

Object Lock memakai mode GOVERNANCE, bukan COMPLIANCE: salinan tidak bisa dihapus oleh user ops atau role apply, tetapi admin akun dengan `s3:BypassGovernanceRetention` masih bisa menghapusnya bila benar-benar perlu (misalnya data harus dihapus atas permintaan subjek data). Jangan berikan izin bypass ke user atau role lain.

## Uji pemulihan (wajib tiap bulan dan setelah perubahan skrip backup)

Di etavm2 dengan kredensial baca `elgos-restore` (access key dibuat pemilik akun saat uji, diberikan lewat variabel lingkungan, lalu dihapus):

```
AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... AWS_REGION=ap-southeast-1 \
  /srv/elgos-staging/ops/restore.sh uji s3://elgos-backup-<akun>/staging/nightly/<berkas>.dump
```

Untuk salinan Jakarta pakai `AWS_REGION=ap-southeast-3` dan `s3://elgos-backup-dr-<akun>/...`.

Hasil (lama unduh, lama total, jumlah tabel dan baris) tercatat di `/srv/elgos-restore-uji.log`.

## Pemulihan bila etavm2 hilang

1. Di konsol EC2 Singapura, nyalakan instance dari AMI `elgos-dr-host-*` terbaru: t3.medium, disk 30 GB, Elastic IP baru, security group hanya 80/443 dan SSH dari alamat admin.
2. Ganti `etavm2_ip` di Terraform (`infra/live/shared`) ke Elastic IP baru lalu apply. Tanpa ini user ops (backup, peringatan, ECR) dan kunci aplikasi yang dibatasi IP ditolak dari host baru.
3. Clone repo, lalu jalankan `ACME_EMAIL=<email admin> SETUP_DEV=0 sudo -E deploy/vps/setup-etavm2.sh` (host baru, jadi aman: membuat user `elgos-deploy`, proxy Caddy, timer, folder `uploads`). Isi `/srv/elgos-staging/.env`, `db.env` dan `/etc/elgos/ops.env` dari pengelola rahasia.
4. Tarik image dari ECR dan deploy, sebagai `elgos-deploy`:
   ```
   aws ecr get-login-password --region ap-southeast-1 | docker login --username AWS --password-stdin <akun>.dkr.ecr.ap-southeast-1.amazonaws.com
   IMAGE_PREFIX=<akun>.dkr.ecr.ap-southeast-1.amazonaws.com/elgos SKIP_PUBLIC_CHECK=1 ELGOS_ENV=staging deploy/vps/deploy.sh <sha terakhir di ECR>
   ```
5. Pulihkan data dari bucket Singapura (atau Jakarta bila Singapura tidak tersedia, lihat uji pemulihan untuk kredensial):
   ```
   /srv/elgos-staging/ops/restore.sh pulihkan staging s3://<bucket>/staging/nightly/<berkas>.dump
   aws s3 cp s3://<bucket>/staging/nightly/<berkas>-uploads.tar.gz /tmp/
   sudo tar -xzf /tmp/<berkas>-uploads.tar.gz -C /srv/elgos-staging/uploads && sudo chown -R 1000:1000 /srv/elgos-staging/uploads
   ```
6. Arahkan DNS `stg-elgos` (Cloudflare) ke Elastic IP baru, lalu cek `/api/ready` dari luar.
7. Catat waktu tiap langkah di `deploy.log` sebagai bukti RTO.

ECR dan AMI ada di Singapura. Runbook ini menutup kehilangan host, bukan kehilangan seluruh region Singapura; untuk itu data tetap aman di Jakarta, tetapi image dibangun ulang dari repo.

## Produksi (belum dipasang)

Saat produksi ada: tambah `prod/hourly/` ke `dr_freshness_prefixes`, pasang replika PostgreSQL di t3.small (Jakarta) lewat WireGuard, dan aktifkan lagi timer backup prod (`systemctl enable --now elgos-backup@prod-hourly.timer elgos-backup@prod-nightly.timer`). Di etavm2 keduanya dimatikan 25 Des karena prod belum dideploy; `setup-etavm2.sh` tetap mengaktifkannya di host baru, dan itu aman karena `backup.sh` melewati env yang belum punya `current.env`.
