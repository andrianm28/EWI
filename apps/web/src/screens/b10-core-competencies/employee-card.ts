// P-C AIV-3/AIV-5 (docs/designs/poc30-pc.md 6.3): isi kartu wawancara di tampilan karyawan.
// Label khusus kartu ini; STATUS_LABEL bersama tetap untuk tabel atasan/HR.
import { fmtDate, type Assignment, type AssignmentStatus } from '@/api/cca'

const ASSIGNED_TEXT = 'Atasan Anda menugaskan wawancara singkat tentang pemahaman Anda terhadap visi, misi, dan nilai perusahaan. Hasilnya dibandingkan dengan hasil wawancara pimpinan.'
const BY_STATUS: Partial<Record<AssignmentStatus, { chip: string; action: string }>> = {
  assigned: { chip: 'Ditugaskan atasan', action: 'Mulai wawancara' },
  in_progress: { chip: 'Sedang berjalan', action: 'Lanjutkan wawancara' },
  completed: { chip: 'Selesai', action: 'Lihat ringkasan' },
}

export interface EmployeeCard {
  status: AssignmentStatus
  chip: string
  text: string
  points: string[]
  /** Tombol yang bisa dipakai; null berarti tombol nonaktif "Menunggu penugasan atasan". */
  action: string | null
}

export function employeeCard(a: Assignment | null, questionCount?: number): EmployeeCard {
  const status = a?.status ?? 'none'
  const minutes = a?.durationMinutes ?? 10
  const points = [
    questionCount ? `Sekitar ${minutes} menit, ${questionCount} pertanyaan singkat.` : `Sekitar ${minutes} menit.`,
    'Dipakai untuk rencana belajar, bukan penilaian kinerja.',
    'Atasan hanya melihat status selesai atau belum.',
  ]
  const known = BY_STATUS[status]
  if (a?.dueDate && known) points.push(`Batas waktu ${fmtDate(a.dueDate)}.`)
  if (!known) return { status, chip: 'Belum ada penugasan', text: 'Atasan Anda belum menugaskan wawancara ini.', points, action: null }
  return { status, chip: known.chip, text: ASSIGNED_TEXT, points, action: known.action }
}
