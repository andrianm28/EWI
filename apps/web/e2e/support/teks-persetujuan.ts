import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, type Locator, type Page } from '@playwright/test'
import type { ConsentText } from '../../src/api/consent-texts'
import type { ResponsApi } from './api'

// RV-1.4: teks persetujuan untuk API tiruan. Isinya dari berkas teks awal yang dipasang migrasi dan disusun dengan kode API
// yang sama, jadi e2e menampilkan teks dan kode yang sama dengan yang dibaca karyawan.
const MIGRASI = '../../../api/migrations/20261225010410-consent-text-drafts'
const { prepare, textsOf } = createRequire(import.meta.url)('../../../api/src/core/consent-texts/document.js')

/** Teks `<jenis>-v1.<n>`. n = nomor kalimat lokasi AI; untuk wawancara ketik 1 = Singapura dan 2 = Jakarta. */
export function teksPersetujuan(jenis: string, n = 1): ConsentText {
  const dokumen = JSON.parse(readFileSync(new URL(`${MIGRASI}/${jenis}-v1.json`, import.meta.url), 'utf8'))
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
