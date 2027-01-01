import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, type Locator, type Page } from '@playwright/test'
import type { ConsentText } from '../../src/api/consent-texts'
import type { ResponsApi } from './api'

// RV-1.4: teks persetujuan untuk API tiruan. Isinya dari berkas teks awal yang dipasang migrasi dan disusun dengan kode API
// yang sama, jadi e2e menampilkan teks dan kode yang sama dengan yang dibaca karyawan.
const MIGRASI = '../../../api/migrations/20261225010410-consent-text-drafts'
/** Jenis yang teks awalnya datang lewat migrasinya sendiri. */
const MIGRASI_LAIN: Record<string, string> = { 'dna-pareto': '../../../api/migrations/20261231000400-teks-persetujuan-dna-pareto' }
const { prepare, textsOf } = createRequire(import.meta.url)('../../../api/src/core/consent-texts/document.js')

/** Pesan API untuk langkah yang ditolak karena teks yang disetujui karyawan tidak berlaku lagi. */
const LANGKAH_DITOLAK = 'Langkah tadi belum dijalankan, karena persetujuan Anda untuk wawancara ini perlu diperbarui.'
/** Catatan layar di atas teks yang baru. */
const CATATAN_BERUBAH = 'Teks persetujuan wawancara ini sudah berubah. Jawaban Anda tetap tersimpan, dan baru diproses lagi setelah Anda menyetujui teks yang baru.'

/** Teks `<jenis>-v1.<n>`. n = nomor kalimat lokasi AI; untuk wawancara ketik 1 = Singapura dan 2 = Jakarta. */
export function teksPersetujuan(jenis: string, n = 1): ConsentText {
  const dokumen = JSON.parse(readFileSync(new URL(`${MIGRASI_LAIN[jenis] ?? MIGRASI}/${jenis}-v1.json`, import.meta.url), 'utf8'))
  const { code, kind, blocks, statement, textHash } = textsOf(prepare(dokumen))[n - 1]
  return { code, kind, blocks, statement, textHash }
}

/** Seperti `agree` di API: persetujuan hanya diterima untuk kode teks yang berlaku. undefined = diterima. */
export function tolakPersetujuan(berlaku: ConsentText | null, dikirim: unknown, nama = 'Teks persetujuan'): ResponsApi | undefined {
  const tolak = (status: number, code: string, message: string) => ({ status, json: { error: { code, message } } })
  if (!berlaku) return tolak(409, 'CONSENT_TEXT_PENDING', `${nama} untuk wawancara ini belum terbit`)
  if (!dikirim) return tolak(400, 'BAD_REQUEST', `consentVersion wajib diisi (kode teks yang berlaku: ${berlaku.code})`)
  if (dikirim === berlaku.code) return undefined
  return tolak(409, 'CONSENT_VERSION_OUTDATED', `${nama} sudah berubah. Baca dan setujui teks ${berlaku.code}. Bila teksnya belum berganti, muat ulang halaman.`)
}

/**
 * Persetujuan sebuah wawancara di API tiruan. `teks` = teks yang berlaku saat itu (null = belum terbit); `disetujui` = teks yang
 * sudah disetujui karyawan sebelum test mulai. Aturannya sama dengan `requireAgreed` dan `sessionConsent` di API.
 */
export function persetujuanTiruan(teks: () => ConsentText | null, disetujui: ConsentText | null = null) {
  const perluLagi = () => !disetujui || teks()?.textHash !== disetujui.textHash
  return {
    /** Menerima kode teks yang dikirim. undefined = diterima dan tersimpan. */
    setuju(dikirim: unknown): ResponsApi | undefined {
      const ditolak = tolakPersetujuan(teks(), dikirim)
      if (!ditolak) disetujui = teks()
      return ditolak
    },
    /** Penolakan untuk langkah yang mengirim jawaban, bila teks yang disetujui tidak berlaku lagi. */
    tolakLangkah(): ResponsApi | undefined {
      if (!perluLagi()) return undefined
      return { status: 409, json: { error: { code: 'CONSENT_VERSION_OUTDATED', message: LANGKAH_DITOLAK } } }
    },
    /** Langkah dan teks persetujuan untuk jawaban GET sesi. `tertahan` = wawancara selesai yang hasilnya menunggu setuju ulang. */
    sesi(step: string, tertahan = false) {
      if (step === 'consent') return { step, consentText: teks() }
      const berjalan = ['chat', 'scoring', 'summary'].includes(step)
      if (!(berjalan || tertahan) || !perluLagi()) return { step }
      return { step: berjalan ? 'consent' : step, consentText: teks(), reconsent: true }
    },
  }
}

export interface UjiPersetujuan {
  jenis: string
  /** Teks yang berlaku menurut API tiruan; skenario di bawah menggantinya di tengah jalan. */
  berlaku: { teks: ConsentText | null }
  /** Membuka langkah persetujuan dari awal. */
  buka: () => Promise<void>
  layar: Locator
  /** Fakta sesi yang ditulis aplikasi di atas teks, dan kalimat teks jenis ini tentang siapa melihat apa. */
  fakta: string
  khas: readonly string[]
}

/**
 * Layar Core Competencies, Developmental Needs, dan wawancara ulang: tertutup bila teksnya belum terbit, lalu menampilkan teks
 * dari API. Lokasi AI server pindah dari Singapura ke Jakarta sesaat sebelum "Mulai" ditekan, jadi karyawan membaca dan setuju lagi.
 */
export async function ujiPersetujuan(page: Page, { jenis, berlaku, buka, layar, fakta, khas }: UjiPersetujuan): Promise<void> {
  const centang = layar.getByRole('checkbox', { name: /^Saya sudah membaca keterangan di atas dan setuju mengikuti wawancara/ })
  const mulai = layar.getByRole('button', { name: 'Mulai wawancara' })
  berlaku.teks = null
  await buka()
  await expect(layar).toContainText('Teks persetujuan untuk wawancara ini belum terbit. Hubungi HR.')
  await expect(centang).toHaveCount(0)
  await expect(mulai).toHaveCount(0)

  berlaku.teks = teksPersetujuan(jenis, 1)
  await buka()
  await expect(layar.getByRole('paragraph').first()).toHaveText(fakta)
  for (const kalimat of khas) await expect(layar).toContainText(kalimat)
  await expect(layar).toContainText('Percakapan diproses oleh model AI Claude melalui Amazon Web Services di Singapura.')
  await centang.check()
  berlaku.teks = teksPersetujuan(jenis, 2)
  await mulai.click()
  await expect(page.getByRole('alert')).toContainText(`Teks persetujuan sudah berubah. Baca dan setujui teks ${jenis}-v1.2.`)
  await expect(layar).toContainText('Percakapan diproses oleh model AI Claude melalui Amazon Web Services di Jakarta, Indonesia.')
  await expect(layar).not.toContainText('Singapura')
  await expect(layar).toContainText(`${jenis}-v1.2`)

  await expect(centang).not.toBeChecked()
  await mulai.click()
  await expect(page.getByRole('alert')).toContainText('Centang persetujuan untuk melanjutkan')
  await centang.check()
  await mulai.click()
  await expect(layar).toHaveCount(0)
}

/**
 * Keempat layar wawancara, dimulai dari wawancara berjalan yang masih menunggu dua jawaban. Lokasi AI server pindah ke Jakarta
 * sebelum "Kirim" ditekan: jawabannya ditolak, karyawan setuju ulang, lalu melanjutkan percakapan yang sama dengan jawaban yang
 * tadi ditulisnya. Setelah itu server tidak punya teks yang berlaku.
 */
export async function ujiSetujuUlang(page: Page, { jenis, berlaku, layar, fakta }: Pick<UjiPersetujuan, 'jenis' | 'berlaku' | 'layar' | 'fakta'>): Promise<void> {
  const giliran = page.getByTestId(/turn-(ai|human|participant)$/)
  const jawaban = page.getByLabel('Jawaban', { exact: true })
  const kirim = page.getByRole('button', { name: 'Kirim', exact: true })
  const lanjut = layar.getByRole('button', { name: 'Setujui dan lanjutkan' })
  const ditolak = page.getByRole('alert').filter({ hasText: LANGKAH_DITOLAK })

  await expect(jawaban).toBeVisible()
  const percakapan = await giliran.allTextContents()
  berlaku.teks = teksPersetujuan(jenis, 2)
  await jawaban.fill('Jawaban yang sempat ditolak.')
  await kirim.click()
  await expect(ditolak).toBeFocused()
  await expect(layar.getByRole('paragraph').first()).toHaveText(fakta)
  await expect(layar.getByRole('note')).toHaveText(CATATAN_BERUBAH)
  await expect(layar).toContainText('diproses oleh model AI Claude melalui Amazon Web Services di Jakarta, Indonesia.')
  await expect(layar).toContainText(`${jenis}-v1.2`)

  await lanjut.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Centang persetujuan untuk melanjutkan' })).toBeVisible()
  await layar.getByRole('checkbox').check()
  await lanjut.click()
  await expect(giliran).toHaveText(percakapan)
  await expect(layar).toHaveCount(0)
  await expect(jawaban).toHaveValue('Jawaban yang sempat ditolak.')
  await kirim.click()
  await expect(giliran).toHaveCount(percakapan.length + 2)
  await expect(giliran.nth(percakapan.length)).toContainText('Jawaban yang sempat ditolak.')

  berlaku.teks = null
  await jawaban.fill('Jawaban berikutnya.')
  await kirim.click()
  await expect(ditolak).toBeFocused()
  await expect(layar.getByRole('note')).toHaveText('Teks persetujuan yang baru untuk wawancara ini belum terbit. Jawaban Anda tetap tersimpan. Hubungi HR.')
  await expect(layar.getByRole('checkbox')).toHaveCount(0)
  await expect(layar.getByRole('button')).toHaveCount(0)
}

/**
 * Layar hasil wawancara Training Needs dan Developmental Needs yang hasilnya tertahan: persetujuan diminta di tempat catatan
 * "terkirim", tanpa kalimat fakta sesi, dan `isi` (percakapan atau ringkasannya) tetap terbaca.
 */
export async function ujiHasilTertahan({ layar, terkirim, isi }: { layar: Locator; terkirim: Locator; isi: Locator }): Promise<void> {
  await expect(layar.getByRole('note')).toHaveText(CATATAN_BERUBAH)
  await expect(layar).toContainText('diproses oleh model AI Claude melalui Amazon Web Services di Jakarta, Indonesia.')
  await expect(layar).not.toContainText(/Asisten AI (akan|mengajukan)/)
  await expect(terkirim).toHaveCount(0)
  await expect(isi).toBeVisible()
  await layar.getByRole('checkbox').check()
  await layar.getByRole('button', { name: 'Setujui dan lanjutkan' }).click()
  await expect(terkirim).toBeVisible()
  await expect(layar).toHaveCount(0)
  await expect(isi).toBeVisible()
}
