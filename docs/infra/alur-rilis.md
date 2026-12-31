# Alur rilis ELGOS

PD-6 opsi A (produksi manual berpenyetuju) dan PD-11 opsi A (tiga pengaman pipeline). Menutup P1-5,
P1-6, I-1, I-2, N-2 (PK-10). Asumsi: nilai ★ dipakai sampai PD-6 dan PD-11 dijawab.

## Alur

```
branch fitur (dev per worktree di etavm2) ──PR (review)──> dev ──> deploy dev
dev ──PR (review)──> main ──> CI + suite regresi penuh ──> image ghcr.io/andrianm28/ewi-{api,web}:<sha>
    ──> staging (otomatis) ──> cek baca-saja staging
UAT di staging ──> Actions > "Deploy staging/prod" > Run workflow (branch main, prod, image_tag=<sha>, uat_bukti=<tautan>)
    ──> gerbang prod (SHA lulus regresi + staging) ──> environment prod menunggu penyetuju ──> deploy produksi
```

| Peran | Orang |
|---|---|
| Penyetuju produksi | Andrian; cadangan Pringgo (PD-5/PD-6) |
| Reviewer PR | Zava utama; Pringgo untuk auth, migrasi, enkripsi, deploy (PD-5) |
| Pemilik berkas deploy/infra/workflow | lihat `.github/CODEOWNERS` |

## Pengaman yang ditegakkan

1. **Deploy hanya dari main.** `deploy.yml` menolak run dari branch lain (job `guard`), dan job
   `deploy` sendiri mensyaratkan `refs/heads/main`.
2. **SHA produksi harus commit di main.** `image_tag` wajib SHA 40 karakter dan diperiksa dengan
   `git merge-base --is-ancestor <sha> origin/main`. Image dari branch yang belum direview tidak bisa
   dipromosikan.
3. **Environment `prod` berpenyetuju dan hanya dari main.** Diatur di GitHub (bukan di repo), lihat
   langkah di bawah.
4. **Gerbang regresi dan UAT (keputusan user 10 Des).** Staging hanya menerima SHA yang lulus CI penuh termasuk
   job `ci / regresi` (110 kasus + NFR di stack sementara, `tests/regresi/README.md`); setelah deploy, job
   `cek-lingkungan` menjalankan cek baca-saja. Prod hanya menerima SHA yang sudah punya run staging dari push ke
   main dengan ketiga job itu lulus (`tests/regresi/gerbang-sha.sh prod`), plus tautan bukti UAT (`uat_bukti`) yang
   diperiksa penyetuju environment `prod`.
5. **Berkas sensitif lewat review.** `.github/CODEOWNERS` mencakup `.github/workflows/`, `deploy/`,
   `infra/`, `docs/infra/`, `apps/api/migrations/`.
6. **Terraform lewat role terbatas dan plan di PR** (`.github/workflows/terraform.yml`): PR yang
   mengubah `infra/` menjalankan plan dengan role baca-saja; apply hanya dari main lewat environment
   `infra` berpenyetuju. Tidak ada lagi apply manual dengan profil admin.
7. **Profil SSO akun management tidak ada di etavm1** (P1-6): setelah akun ELGOS dan role Terraform
   ada, hapus `~/.aws/config` profil `eta-andrian` dan cache SSO di etavm1
   (`rm -rf ~/.aws/sso/cache ~/.aws/cli/cache`); login SSO dilakukan dari laptop admin saja.

## Pengaturan GitHub (sekali, oleh admin repo)

- Settings > Environments > `prod`: Required reviewers = Andrian (+ Pringgo); Deployment branches =
  Selected branches `main`; centang "Prevent self-review" bila tersedia.
- Settings > Environments > `staging`: Deployment branches = `main`.
- Settings > Environments > `infra`: Required reviewers = Andrian; Deployment branches = `main`.
- Settings > Branches > `main` dan `dev`: Require pull request, Require review from Code Owners,
  Require status checks (CI), larang force push.
- Catatan (diperiksa ulang ke dokumentasi GitHub, 25 Des 2026): untuk repo **privat**, environment dan
  pembatasan branch deployment tersedia di GitHub Pro dan Team, tetapi **required reviewers dan wait
  timer hanya untuk repo publik** di paket Free, Pro, dan Team ("required reviewers are only available
  for public repositories"); di repo privat keduanya butuh GitHub Enterprise. Di paket Free, mengubah
  repo menjadi privat membuat semua aturan environment dan secret environment diabaikan.
  Jadi setelah repo privat tanpa Enterprise, persetujuan `prod` dan `infra` di atas **tidak lagi menahan**
  deploy produksi dan `terraform apply`. Penggantinya harus dipilih sebelum repo dijadikan privat:
  jalankan deploy prod dan apply hanya dari `workflow_dispatch` yang memeriksa `github.actor` terhadap
  daftar penyetuju, di atas branch `main` yang terlindungi (PR + review CODEOWNERS); atau jalur produksi
  terpisah (PD-11 opsi C); atau paket Enterprise. Pengaman 1, 2, 5, dan 6 tetap berlaku tanpa paket berbayar.

## Aturan migrasi (I-1)

Rollback otomatis memasang image lama. Di prod skema tidak pernah direstore otomatis (audit 3-2), jadi
image lama harus tetap jalan di atas skema baru:

- **Tambah dulu, hapus belakangan.** Kolom/tabel baru boleh di rilis N. Menghapus atau mengganti
  nama kolom yang masih dipakai image N-1 hanya di rilis N+1, setelah N stabil di produksi.
- Kolom baru `NOT NULL` wajib punya `DEFAULT`, atau diisi bertahap dalam dua rilis.
- Setiap migrasi wajib punya `down` dan lulus naik-turun-naik di CI (aturan 6 CLAUDE.md).
- Migrasi dijalankan deploy.sh sebagai pemilik skema sebelum container diganti; aplikasi memakai
  role `elgos_app` tanpa hak DDL (PD-8).
- Bila deploy gagal setelah migrasi, deploy.sh hanya memasang image lama (staging dan prod); skema
  tidak direstore otomatis kecuali `ROLLBACK_RESTORE_DB=1`. Perintah restore manual dan nama dump
  pra-deploy ditulis di log. Catatan: migrasi yang gagal di tengah (sebagian sudah tersimpan) belum
  terdeteksi sebagai "sudah migrasi"; periksa `sequelize_meta` setelah deploy yang gagal (temuan terbuka).

## Checklist rilis produksi

1. PR dev → main disetujui, CI hijau termasuk `regresi`, staging terdeploy otomatis dengan SHA itu dan `cek-lingkungan` lulus.
2. UAT di staging untuk SHA itu; simpan bukti (lembar hasil UAT, tanda tangan HR pilot) di satu tautan https.
3. Catat SHA dan ringkasan perubahan di deskripsi run.
4. Run workflow `prod` + `image_tag` + `uat_bukti`; gerbang prod memeriksa regresi, penyetuju memeriksa bukti UAT lalu menyetujui.
5. Setelah sukses: cek `https://elgos.eliteacademy.id/api/ready` dan log `/srv/elgos-prod/deploy.log`.
6. Rollback manual: Run workflow `prod` dengan SHA sebelumnya (`/srv/elgos-prod/previous.env`) dan `uat_bukti` UAT SHA itu; SHA lama lolos gerbang karena run staging-nya dulu lulus.
   Ikuti `docs/ewi/teks-persetujuan.md` bagian 5 ("Kembali ke rilis sebelum setuju ulang"; bila
   basis data dipulihkan: "Memulihkan basis data dari backup").
