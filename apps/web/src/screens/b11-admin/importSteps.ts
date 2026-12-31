// PK-U4 (docs/designs/pk-u4-impor-di-admin.md bagian 2.1): kartu dan prasyarat langkah impor di Admin › Impor data &
// integrasi. Nomor dan urutan langkah dari API (`summary.steps`); teks prasyarat dan pengelompokan kartu milik layar.
import type { ImportStep } from '@/api/tenantAdmin'
import { formatList } from '@/ui/format'

export interface ImportCard { id: string; title: string; lead: string; keys: string[] }

export const IMPORT_CARDS: ImportCard[] = [
  { id: 'cfg-kamus', title: '1. Model kompetensi', lead: 'Hasil DACUM Tool 1 sampai 3 (xlsx), per jabatan.', keys: ['dna_job_levels', 'dna_job_functions', 'dna_competencies', 'li_modules'] },
  { id: 'cfg-katalog', title: '2. Katalog pembelajaran', lead: 'Course di LMS atau EliteMentor, dipetakan ke kompetensi.', keys: ['catalog_courses'] },
  { id: 'cfg-karyawan', title: '3. Karyawan', lead: 'Daftar karyawan, atasan langsung, jabatan, dan jenjang.', keys: ['employees'] },
  { id: 'cfg-kpi', title: '4. KPI dan OKR', lead: 'Data kinerja per periode dari HRIS atau berkas.', keys: ['tna_performance'] },
  { id: 'cfg-hasil', title: '5. Hasil penilaian dan kelulusan', lead: 'Skor kompetensi dari wawancara manual, status lulus program atau course, dan sertifikat karyawan.', keys: ['dna_results', 'dna_completions', 'catalog_completions', 'dna_certifications'] },
  { id: 'cfg-program', title: '6. Hasil program', lead: 'Hasil program nilai korporasi dan skor dampak belajar per karyawan.', keys: ['cca_program_results', 'lim_measurements'] },
]

/** Nama data yang disiapkan tiap langkah, dipakai bila langkah prasyarat tidak tampil untuk tenant ini. */
const DATA_NAME: Record<string, string> = {
  dna_job_levels: 'data jabatan dan jenjang',
  dna_job_functions: 'data job function',
  dna_competencies: 'kamus kompetensi',
  catalog_courses: 'katalog course',
  employees: 'data karyawan',
}

/**
 * Prasyarat tiap langkah: langkah yang harus diimpor lebih dulu, plus catatan. Langkah yang disebut di `needs` harus punya
 * `dataReady` dari API (prerequisiteData() di db/tenant-admin-stores.js); tanpa itu ia tidak pernah diperingatkan.
 */
const PREREQ: Record<string, { needs: string[]; note?: string }> = {
  dna_job_levels: { needs: [], note: 'Mulai dari sini. Langkah ini membuat jabatan beserta jenjangnya; jangan membuat jabatan manual tanpa jenjang.' },
  dna_job_functions: { needs: ['dna_job_levels'] },
  dna_competencies: { needs: ['dna_job_levels'], note: 'Bila berkas memakai kolom Job Function, impor 1.2 dulu. Setelah disimpan, HR mengesahkan kamus di Developmental Needs.' },
  li_modules: { needs: ['dna_job_levels', 'dna_competencies'] },
  catalog_courses: { needs: ['dna_competencies'], note: 'Kompetensi dipakai untuk memetakan course.' },
  employees: { needs: [], note: 'Bila berkas memakai kolom Job Role atau Jenjang, impor 1.1 dulu.' },
  tna_performance: { needs: ['employees'] },
  dna_results: { needs: ['dna_competencies', 'employees'] },
  dna_completions: { needs: ['dna_job_levels', 'employees'] },
  catalog_completions: { needs: ['catalog_courses', 'employees'] },
  dna_certifications: { needs: ['employees'], note: 'Sertifikat dari luar ELGOS. Kolom: judul, penyelenggara, tanggal lulus, dan tanggal kedaluwarsa (kosong bila tidak kedaluwarsa).' },
  cca_program_results: { needs: ['employees'], note: 'Program dibuat HR lebih dulu di Core Competencies.' },
  lim_measurements: { needs: [], note: 'Rencana pengukuran dibuat HR lebih dulu di Impact Measurement.' },
}

/** Kalimat prasyarat, mis. "Langkah 1.1 Jenjang & program dan 3.1 Data karyawan & posisi." */
export function prerequisiteText(key: string, steps: ImportStep[]): string {
  const p = PREREQ[key] ?? { needs: [] }
  const names = p.needs.map((k) => {
    const s = steps.find((x) => x.key === k)
    return s ? `${s.no} ${s.label}` : DATA_NAME[k] ?? k
  })
  const head = names.length ? `Langkah ${formatList(names)} sudah diimpor.` : ''
  return [head, p.note ?? ''].filter(Boolean).join(' ') || 'Tidak ada.'
}

/** Nama langkah dalam kalimat, mis. "1.3 Kamus kompetensi dan 3.1 Data karyawan & posisi". */
const stepNames = (steps: ImportStep[]) => formatList(steps.map((s) => `${s.no} ${s.label}`))

/** Akun karyawan bisa dilengkapi tanpa impor, jadi satu orang tanpa jabatan tidak memaksa impor ulang seluruh berkas. */
const byHand = (missing: ImportStep[]) => {
  const s = missing.find((x) => x.key === 'employees')
  return s ? ` Untuk ${s.no}, mengisi jabatan semua karyawan di Pengguna & peran juga cukup.` : ''
}

/** RV-1.19: prasyarat yang belum siap, yaitu tampil, belum pernah diimpor, dan datanya belum ada dengan cara lain. */
const missingPrerequisites = (key: string, steps: ImportStep[]) =>
  steps.filter((s) => PREREQ[key]?.needs.includes(s.key) && !s.lastImport && s.dataReady === false)

/** RV-1.19: peringatan di lipatan sebuah langkah sebelum berkas dipilih; kosong bila semua prasyaratnya siap. */
export function missingText(key: string, steps: ImportStep[]): string {
  const missing = missingPrerequisites(key, steps)
  if (!missing.length) return ''
  return `Belum diimpor: ${stepNames(missing)}. Impor langkah itu dulu. Bila dilewati, baris bisa ditolak, atau diterima tetapi hasilnya tidak tampil.${byHand(missing)}`
}

/** RV-1.19: urutan yang terlewat, satu kalimat per langkah yang belum siap padahal langkah yang membutuhkannya sudah diimpor. */
export function skippedText(steps: ImportStep[]): string {
  const done = steps.filter((s) => s.lastImport)
  const skipped = steps
    .map((missing) => ({ missing, imported: done.filter((s) => missingPrerequisites(s.key, steps).includes(missing)) }))
    .filter((x) => x.imported.length)
  if (!skipped.length) return ''
  const order = skipped.map((x) => `${stepNames([x.missing])} belum diimpor, padahal ${stepNames(x.imported)} sudah.`).join(' ')
  return `${order} Hasilnya bisa tidak tampil sampai langkah itu diimpor.${byHand(skipped.map((x) => x.missing))}`
}
