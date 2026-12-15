// Uji ulang UAT 15 Des: teks undangan dan persetujuan wawancara TNA menyebut topik sesuai jenis gap
// (kompetensi, atau target kerja OKR/KPI/SLA). Tanpa fokus = undangan alur lama dari data kinerja (KPI).
export interface TopikSesi { focusKind?: string | null; focusLabel?: string | null; focusMetricType?: string | null }

const jenisTarget = (t: TopikSesi) => (t.focusMetricType ? t.focusMetricType.toUpperCase() : 'OKR')

/** Frasa setelah "wawancara singkat tentang …" di Hasil saya. */
export function topikUndangan(t: TopikSesi): string {
  if (t.focusKind === 'competency' && t.focusLabel) return `kompetensi "${t.focusLabel}" yang skornya di bawah target jabatan`
  if (t.focusKind === 'okr' && t.focusLabel) return `target kerja ${jenisTarget(t)} "${t.focusLabel}" yang belum tercapai`
  return 'target kerja (KPI) Anda yang belum tercapai'
}

/** Tujuan wawancara di layar persetujuan, dan kalimat apa yang dibahas asisten AI. */
export function topikPersetujuan(t: TopikSesi): { tujuan: string; dibahas: string } {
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
