// Uji ulang UAT 15 Des: teks undangan dan persetujuan wawancara TNA menyebut topik sesuai jenis gap
// (kompetensi, atau target kerja OKR/KPI/SLA). Tanpa fokus = undangan alur lama dari data kinerja (KPI).
// INA 11.2: sesi ukur dampak (focusImpact) disebut sebagai wawancara ulang setelah tindakan perbaikan.
export interface TopikSesi { focusKind?: string | null; focusLabel?: string | null; focusMetricType?: string | null; focusImpact?: boolean | null }

const jenisTarget = (t: TopikSesi) => (t.focusMetricType ? t.focusMetricType.toUpperCase() : 'OKR')
// Label sesi ukur dampak berakhiran "(ukur dampak)" (spek 11.2, tetap tampil di daftar dan judul sesi); kalimat undangan dan persetujuan memakai nama topiknya saja.
const label = (t: TopikSesi) => String(t.focusLabel ?? '').replace(/ \(ukur dampak\)$/, '')
const dampak = (t: TopikSesi) => Boolean(t.focusImpact) && (t.focusKind === 'competency' || t.focusKind === 'okr') && Boolean(t.focusLabel)
/** "kompetensi "X"" atau "target kerja KPI "X"". */
const namaTopik = (t: TopikSesi) => (t.focusKind === 'okr' ? `target kerja ${jenisTarget(t)} "${label(t)}"` : `kompetensi "${label(t)}"`)

/** Kalimat undangan di Hasil saya: "ada 1 … ." beserta kegunaan hasilnya. */
export function kalimatUndangan(t: TopikSesi): { isi: string; kegunaan: string } {
  if (dampak(t)) {
    return {
      isi: `ada 1 wawancara ulang singkat tentang hasil tindakan perbaikan untuk ${namaTopik(t)}`,
      kegunaan: 'Hasilnya dipakai untuk mengukur dampak tindakan perbaikan, bukan untuk penilaian kinerja.',
    }
  }
  return { isi: `ada 1 wawancara singkat tentang ${topikUndangan(t)}`, kegunaan: 'Hasilnya dipakai untuk menyusun rencana belajar, bukan untuk penilaian kinerja.' }
}

/** Frasa setelah "wawancara singkat tentang …" di Hasil saya. */
export function topikUndangan(t: TopikSesi): string {
  if (t.focusKind === 'competency' && t.focusLabel) return `kompetensi "${t.focusLabel}" yang skornya di bawah target jabatan`
  if (t.focusKind === 'okr' && t.focusLabel) return `target kerja ${jenisTarget(t)} "${t.focusLabel}" yang belum tercapai`
  return 'target kerja (KPI) Anda yang belum tercapai'
}

/** Tujuan wawancara di layar persetujuan, dan kalimat apa yang dibahas asisten AI. */
export function topikPersetujuan(t: TopikSesi): { tujuan: string; dibahas: string } {
  if (dampak(t)) {
    return {
      tujuan: `menilai apakah tindakan perbaikan untuk ${namaTopik(t)} sudah membantu pekerjaan Anda`,
      dibahas: `Ini wawancara ulang setelah tindakan perbaikan selesai. Asisten AI akan menanyakan apa yang berubah pada ${namaTopik(t)} sejak itu.`,
    }
  }
  if (t.focusKind === 'competency' && t.focusLabel) {
    return { tujuan: `memahami kendala Anda pada kompetensi "${t.focusLabel}"`, dibahas: `Asisten AI akan membahas kompetensi "${t.focusLabel}" dan pekerjaan Anda yang terkait.` }
  }
  if (t.focusKind === 'okr' && t.focusLabel) {
    const jenis = jenisTarget(t)
    return {
      tujuan: `memahami mengapa target kerja ${jenis} "${t.focusLabel}" belum tercapai`,
      dibahas: `Asisten AI akan membahas target kerja ${jenis} "${t.focusLabel}" beserta target dan realisasinya. Bila angkanya salah, sampaikan saat wawancara.`,
    }
  }
  return {
    tujuan: 'memahami mengapa sebagian target kerja Anda belum tercapai',
    dibahas: 'Asisten AI akan menyebut KPI Anda yang belum tercapai beserta target dan realisasinya. Bila angkanya salah, sampaikan saat wawancara.',
  }
}
