# RV-1.31 Menu di luar skrip uji tampil terkunci

Sumber: MoM UAT 23 Des butir 1 (sembunyikan fitur di luar skrip agar penguji tidak bingung), cadence 30 Des (modul
yang dimatikan tetap terlihat tetapi terkunci), dan keputusan pengguna 31 Des 08.26 WIB: di UAT ketiga menu di luar
skrip **tampil terkunci**. Dibangun di atas tampilan terkunci `ui.alur_modul` (branch claude/project-thread-kw9qz1,
`docs/designs/ui-alur-modul.md`).

## Perilaku

- Flag baru `uji.menu_terkunci` (default mati; mati di tahap-ukur, menyala di uji-ulang). Hanya web.
- Menu terkunci: `req` Permintaan & pengembangan, `ld` Learning Delivery (HR), `lib` Library, `prog` Program & Course
  (Admin Organisasi). Daftarnya `UJI_TERKUNCI` di `apps/web/src/router/index.ts`.
- `module.li` dan `module.ld` tetap menyala: impor DACUM berlembar Modul, langkah 5-5, dan jalur nilai EliteMentor
  membutuhkannya. Jadi kunci ini per layar, bukan per modul.
- `routeGate` memberi status baru `uji` bila gerbang rute sebenarnya terbuka. Menu alur (HR) dan menu lama (Admin
  Organisasi) menampilkan butir dengan gembok dan "(terkunci)" untuk pembaca layar; tautannya ke `/modul/:key`.
- Alamat langsung (`/req`, `/ld`, `/lib`, `/prog`) dibelokkan penjaga rute ke `/modul/:key`.
- Layar terkunci: "Tidak dipakai di uji ini. Menu ini dibuka lagi setelah uji selesai." (tidak menyebut plan).
- Rute `modul-terkunci` kini juga boleh untuk tampilan Admin Organisasi.
- API tidak berubah: endpoint tetap diputus entitlement dan flag modul.

## Mengganti ke sembunyi

Bila nanti dipilih disembunyikan: hapus cabang `uji` di `buildMenu`/`buildFlowMenu` (butir lalu tidak tampil karena
`isVisible` gagal), penjaga rute tetap membelokkan alamat langsung.

## Test

`apps/web/e2e/menu-terkunci-uji.spec.ts` (HR, alamat langsung, Admin Organisasi, flag mati),
`apps/api/tests/unit/flag-profiles.test.js`, `apps/web/e2e/profil-flag.spec.ts` (48 flag).
