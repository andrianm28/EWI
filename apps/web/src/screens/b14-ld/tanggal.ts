// P-D LD-10: tanggal pelatihan diketik bebas ("20 Jan 2027", placeholder mockup). Fungsi murni tanpa Date lokal,
// jadi tidak ada geseran zona waktu. Hasil YYYY-MM-DD atau null bila tidak dikenali; tahun wajib empat digit.
// Hanya "D Bulan YYYY" dengan nama bulan Indonesia dan ISO; format angka 01/02/2027 ditolak karena urutan hari/bulan ambigu.
const MONTHS = new Map<string, number>(Object.entries({
  jan: 1, januari: 1, feb: 2, februari: 2, mar: 3, maret: 3, apr: 4, april: 4, mei: 5, jun: 6, juni: 6,
  jul: 7, juli: 7, agu: 8, agt: 8, ags: 8, agustus: 8, sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, nov: 11, november: 11, des: 12, desember: 12,
}))

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1) return null
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!
  if (d > days) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

const YEAR = '([1-9]\\d{3})' // empat digit tanpa nol depan; tahun < 1000 ditolak API (validDate)
const ISO = new RegExp(`^${YEAR}-(\\d{2})-(\\d{2})$`)
const TEXT = new RegExp(`^(\\d{1,2})\\s+([a-z]+)(\\.?)\\s+${YEAR}$`)

export function parseTanggal(input: string): string | null {
  const s = input.trim().toLowerCase()
  let m = ISO.exec(s)
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]))
  m = TEXT.exec(s)
  const month = m ? MONTHS.get(m[2]!) : undefined
  // titik hanya setelah singkatan ("Sept."), bukan setelah nama bulan lengkap
  if (!m || !month || (m[3] && m[2]!.length > 4)) return null
  return iso(Number(m[4]), month, Number(m[1]))
}
