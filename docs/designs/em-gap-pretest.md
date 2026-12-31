# EliteMentor menyebut gap, pretest, skor sebelum/sesudah, dan kompetensi terpenuhi

Status: draf, 31 Des 2026 (UAT 23 Des butir aksi 13, MoM §4.7; cadence 30 Des).
Lanjutan `em-mulai-modul.md`. Pasangan di EliteMentor: `elitery/lti-dashboard-backend`
`docs/designs/elgos-gap-pretest.md`.

## 1. Alur yang diminta

Wawancara → gap kompetensi → modul Pareto ditugaskan (thread "Arahkan wawancara ke
kompetensi Pareto", branch `claude/project-thread-q8qyqm`) → **karyawan membuka
EliteMentor dari Rencana belajar → mentor menyebut gap → pretest → belajar →
posttest ≥ 70 → skor sebelum/sesudah dan status kompetensi terlihat di ELGOS**.
Spek ini mencakup bagian yang ditebalkan.

## 2. Titik serah dengan thread wawancara Pareto (disepakati 31 Des)

- Baris yang diluncurkan: hasil `activePlanItem(items)` milik thread Pareto
  (status `new`/`in_progress`, `assignment_status='sent'`, TNA dulu). Spek ini tidak mengubah urutan.
- Kompetensi baris: `lna_findings.competency_id` (TNA). Kolom `lna_training_plan_items.competency_id`
  (baris DNA tanpa temuan) dibuat thread Pareto; begitu masuk, `gapForPlanItem` memakai
  `COALESCE(p.competency_id, f.competency_id)` (satu baris SQL).
- `score_before` = skor pretest (persen 0–100), `score_after` = skor posttest terbaik (persen) di
  **modul yang sama** dengan pretest (satuan ukur EliteMentor, spek pasangan D5). Thread Pareto
  membaca keduanya untuk usulan pemenuhan DNA (disahkan manusia).

## 3. Perubahan ELGOS

| # | Perubahan |
|---|---|
| E1 | Flag baru `em.gap_mentor` (default mati, prasyarat `em.lti` dan `em.module_start`): `flags/index.js`, `profiles.js` PRASYARAT_KHUSUS, `flag-profiles.test.js`. Tercatat **mati** di profil `tahap-ukur` (setiap flag dikenal wajib tercatat); dinyalakan per tenant setelah DPIA. |
| E2 | `gapForPlanItem(tenantId, planItemId)` di `lti-stores`: nama kompetensi temuan, `required_score` dari `lna_competencies`, skor asesmen terbaru (`COALESCE(assessed_at, created_at)` terakhir, sama dengan wawancara DNA) karyawan untuk kompetensi itu. Fungsi murni `gapPct({required, current})` = `round((required − current) / required × 100)`; `null` bila tanpa asesmen, target ≤ 0, atau hasil ≤ 0; dijepit ke 100. |
| E3 | `buildIdToken({..., mentor})`: online + `mentor` → `custom.em_pretest='1'`; bila `mentor.gap` juga `em_gap_competency` (≤120 karakter) dan `em_gap_pct` (string). Offline tidak berubah. Rute launch mengisi `mentor` hanya bila flag hidup. |
| E4 | `toSyncEvent`: Score dengan ekstensi `https://elgos.eliteacademy.id/lti/score_phase` = `pretest`/`posttest` dan skor valid (0 ≤ scoreGiven ≤ scoreMaximum, `Number.isFinite`) → `{ kind: 'phase', phase, score: persen }`. Fase tidak dikenal → `error`. Tanpa ekstensi perilaku lama. |
| E5 | Rute skor AGS: `phase` hanya diproses bila TNA aktif **dan** `em.gap_mentor` hidup; selain itu 204 tanpa efek (diaudit). Tidak diteruskan ke Learning Delivery (B14 tetap menerima kemajuan dari Score biasa). `recordPhaseScore`: pretest → `score_before` bila masih kosong + status `new → in_progress`; posttest → `score_after = GREATEST(score_after, skor)`. |
| E6 | Kelulusan course (Score `Completed` lulus, alur lama) pada baris bertemuan → temuan `resolved` (`resolveFindingOfPlan`, hanya dari `open/planned/in_progress`). Baris DNA tanpa temuan tidak diubah: pemenuhan diputus manusia (thread Pareto). |
| E7 | Migrasi `score_before`, `score_after` `numeric(4,2)` → `numeric(5,2)` + CHECK 0–100 (kolom belum pernah dipakai). Down: kosongkan nilai > 99,99, hapus CHECK, kembali ke `numeric(4,2)`. |
| E8 | `/api/my/learning-plan`: kartu membawa `scoreBefore`, `scoreAfter`, `findingResolved`. Kartu menampilkan "Pretest 40 → Posttest 85" bila ada skor; chip "Kompetensi terpenuhi" **hanya** bila temuan baris itu `resolved` dan baris itu sendiri `completed`. Tanpa skor tampilan tidak berubah. |

## 4. Privasi

Nama kompetensi dan persen gap karyawan dikirim ke EliteMentor (prosesor yang sama dengan
skor kuis hari ini) dan masuk ke prompt penyedia AI tenant. Butir DPIA baru; flag mati sampai disetujui.

## 5. Uji

- unit `lti-domain.test.js`: klaim E3 (dengan/tanpa gap, offline), `toSyncEvent` fase (E4, termasuk skor 0 dan fase asing), `gapPct` (E2).
- integrasi `lti.test.js`: launch dengan flag → klaim; flag mati → tanpa klaim; pretest → `score_before` sekali; posttest naik/turun → `score_after` terbaik; fase saat flag mati → tanpa efek; kelulusan course → temuan `resolved`, gagal → tetap.
- migrasi naik-turun-naik (CI).
- web unit `view.test.ts` (label skor dan chip), e2e Rencana belajar dengan API mock.

## 6. Di luar lingkup

`em_module` per modul Pareto (menunggu `li_module_id` + `li_modules.em_module_ref` dari thread Pareto);
jalur Moodle (keputusan KP-20); bank soal pretest terpisah.

## 7. Triase review egm (31 Des)

Diterima: skor sebelum/sesudah satu satuan (modul pretest, baris posttest terpisah dari kelulusan);
bentuk hasil `toSyncEvent` dan cabang rute (E4, E5); sumber dan aturan gap ≤ 0 (E2); pemakaian
flag di rute skor (E5); jalur data kartu dan chip hanya untuk temuan `resolved` (E8); nama berkas
uji dan registrasi flag (E1, §5); efek ke Learning Delivery dinyatakan (E5).
Review diff egm (31 Des, 10 temuan): join temuan kini memfilter tenant; chip butuh baris `completed`;
E1 dan E2 diselaraskan dengan kode; uji kelulusan gagal membiarkan temuan terbuka ditambah.
