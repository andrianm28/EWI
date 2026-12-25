import { test, expect, type Page, type WebSocketRoute } from '@playwright/test'
import type { ConsentText } from '../src/api/consent-texts'
import { loginSebagai } from './support/sesi'
import { mockApi, permintaanBelumDimock, responsData as data, cocok, type Penangan } from './support/api'
import { sesiWawancara } from './support/wawancara'
import { persetujuanTiruan, teksPersetujuan, tolakPersetujuan } from './support/teks-persetujuan'

// B19 wawancara suara di layar `iv`: pilihan Suara di Persetujuan, panel suara dengan caption dan giliran, Ubah,
// Ketik saja, dan pindah otomatis ke teks saat sambungan suara gagal. API di-mock; WebSocket di-mock page.routeWebSocket.
// Spek: docs/designs/b19-wawancara-suara.md bagian 2, 7, 10, 11. Alur sungguhan: apps/api/tests/integration/b19-suara.test.js.

const FLAGS = { 'tna.interview_summary': true, 'voice.realtime': true }

/** Pesan tiket dan gateway suara saat teks persetujuan utamanya berganti. */
const SUARA_DITOLAK = 'Teks persetujuan wawancara ini sudah berubah. Setujui teks yang baru untuk melanjutkan.'

/** 'tunggu' = jendela izin browser terbuka sampai test memanggil window.izinkan(). */
type Izin = 'boleh' | 'tolak' | 'tunggu'

/** Mikrofon palsu (osilator) atau izin ditolak, dipasang sebelum halaman dimuat. `mintaMikrofon` menghitung permintaan izinnya. */
async function mikrofon(page: Page, izin: Izin) {
  // Skrip berupa teks: tsconfig e2e tidak memuat tipe DOM
  await page.addInitScript(`window.mintaMikrofon = 0; navigator.mediaDevices.getUserMedia = async () => {
    window.mintaMikrofon += 1
    if (${JSON.stringify(izin)} === 'tolak') throw new DOMException('ditolak', 'NotAllowedError')
    if (${JSON.stringify(izin)} === 'tunggu') await new Promise((lanjut) => { window.izinkan = lanjut })
    const ctx = new AudioContext(); const osc = ctx.createOscillator(); const dest = ctx.createMediaStreamDestination()
    osc.connect(dest); osc.start(); window.jalurMikrofon = dest.stream.getTracks(); return dest.stream
  }`)
}

/**
 * Sesi s1 B6 ditambah bidang dan endpoint suara. teks dan teksSuara = teks persetujuan utama dan suara yang berlaku saat itu
 * (null = tidak ada). tahanSetuju = jawaban persetujuan suara baru datang setelah promise ini selesai.
 */
function penangan(teks: () => ConsentText | null, teksSuara: () => ConsentText | null, tahanSetuju?: Promise<void>) {
  const base = sesiWawancara({ pemilik: 'u-karyawan', teks })
  const { terkirim, persetujuan } = base
  /** `turns` = giliran yang disimpan gateway. */
  const st = { mode: 'text', turns: [] as Record<string, unknown>[], suaraDisetujui: false, aiDone: false }
  const p: Penangan = async (req) => {
    if (cocok(req, 'GET /tna/sessions/s1')) {
      const r = await base.penangan(req)
      const d = (r!.json as { data: Record<string, unknown> }).data
      return data({
        ...d, mode: st.mode, turns: st.turns, voiceAvailable: Boolean(teksSuara()), hasVoiceConsent: st.suaraDisetujui, aiDone: st.aiDone,
        ...('consentText' in d && { voiceConsentText: d.reconsent ? null : teksSuara() }),
      })
    }
    if (cocok(req, 'GET /tna/sessions/s0')) return data({ id: 's0', status: 'completed', step: 'done', summaryState: 'confirmed', turns: [], transcriptVisible: true })
    if (cocok(req, 'POST /tna/sessions/s1/consent')) {
      const b = req.body as { mode?: string; consentVersion?: string; voiceConsentVersion?: string }
      if (b.mode !== 'voice') return base.penangan(req)
      const ditolak = tolakPersetujuan(teks(), b.consentVersion) ?? tolakPersetujuan(teksSuara(), b.voiceConsentVersion, 'Teks persetujuan suara')
      if (ditolak) { terkirim.push({ path: 'consent', body: b }); return ditolak }
      await base.penangan(req)
      await tahanSetuju
      st.mode = 'voice'; st.suaraDisetujui = true
      return data({ status: 'in_progress', consentVersion: b.consentVersion, mode: 'voice', question: null })
    }
    if (cocok(req, 'POST /tna/sessions/s1/voice/ticket')) {
      terkirim.push({ path: 'ticket', body: null })
      if (persetujuan.tolakLangkah()) return { status: 409, json: { error: { code: 'CONSENT_VERSION_OUTDATED', message: SUARA_DITOLAK } } }
      return data({ ticket: 'tiket-uji', path: '/api/voice/sessions/s1/stream', expiresIn: 60 })
    }
    if (cocok(req, 'POST /tna/sessions/s1/voice/switch')) {
      const b = req.body as { to: string }
      terkirim.push({ path: 'switch', body: b })
      const ditolak = persetujuan.tolakLangkah()
      if (ditolak) return ditolak
      st.mode = b.to
      return data(b.to === 'text' ? { mode: 'text', question: null } : { mode: 'voice' })
    }
    if (cocok(req, 'PATCH /tna/sessions/s1/turns/2')) {
      const b = req.body as { text: string }
      terkirim.push({ path: 'correct', body: b })
      return data({ id: 2, speaker: 'human', text: b.text, at: '', mode: 'voice', interrupted: false, corrected: true, originalText: 'Tools tiket lambet' })
    }
    return base.penangan(req)
  }
  return { penangan: p, terkirim, st }
}

/** Gateway suara tiruan: setelah auth mengirim ready, sapaan AI, dan menjawab end_turn dengan giliran (juga tersimpan di sesi). */
async function gateway(page: Page, st: { turns: Record<string, unknown>[] }, { gagal = false, pesanAuth, disela = false, ganda = false }: { gagal?: boolean; pesanAuth?: Record<string, unknown>; disela?: boolean; ganda?: boolean } = {}) {
  let sisaGagal = gagal ? 1 : 0 // hanya sambungan pertama yang gagal
  const diterima: Record<string, unknown>[] = []
  let soket: WebSocketRoute | null = null
  await page.routeWebSocket(/\/api\/voice\/sessions\/s1\/stream$/, (ws) => {
    soket = ws
    const kirim = (m: { type: string; turn?: Record<string, unknown>; [k: string]: unknown }) => {
      if (m.turn && !st.turns.some((t) => t.id === m.turn!.id)) st.turns.push(m.turn)
      ws.send(JSON.stringify(m))
    }
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw))
      diterima.push(m)
      if (m.type === 'auth') {
        if (sisaGagal > 0) { sisaGagal -= 1; kirim({ type: 'error', code: 'VOICE_UNAVAILABLE', message: 'Wawancara suara sedang tidak tersedia. Lanjutkan dengan mengetik.' }); ws.close({ code: 1000 }); return }
        if (pesanAuth) { kirim(pesanAuth as { type: string }); return }
        kirim({ type: 'ready' })
        kirim({ type: 'caption', speaker: 'ai', text: 'Halo, apa kendala' })
        if (ganda) {
          // dua potong giliran AI tak disela berturut-turut (satu pertanyaan) = satu
          kirim({ type: 'turn', turn: { id: 1, speaker: 'ai', text: 'Halo, terima kasih sudah bersedia.', at: '', mode: 'voice', interrupted: false, corrected: false } })
          kirim({ type: 'turn', turn: { id: 2, speaker: 'ai', text: 'Apa kendala terbesar Anda bulan ini?', at: '', mode: 'voice', interrupted: false, corrected: false } })
          return
        }
        if (disela) {
          // UAT E-12: suara masuk memotong AI, giliran AI tersimpan dengan tanda interrupted
          kirim({ type: 'turn', turn: { id: 1, speaker: 'ai', text: 'Halo, apa kendala terbesar (disela)', at: '', mode: 'voice', interrupted: true, corrected: false } })
          kirim({ type: 'turn', turn: { id: 2, speaker: 'ai', text: 'Apa kendala terbesar Anda bulan ini? (disela)', at: '', mode: 'voice', interrupted: true, corrected: false } })
          return
        }
        kirim({ type: 'turn', turn: { id: 1, speaker: 'ai', text: 'Halo, apa kendala terbesar Anda?', at: '', mode: 'voice', interrupted: false, corrected: false } })
      }
      if (m.type === 'end_turn' && disela) {
        kirim({ type: 'turn', turn: { id: 3, speaker: 'human', text: 'Tools tiket lambat', at: '', mode: 'voice', interrupted: false, corrected: false } })
        kirim({ type: 'turn', turn: { id: 4, speaker: 'ai', text: 'Sejak kapan tools itu lambat? (disela)', at: '', mode: 'voice', interrupted: true, corrected: false } })
        return
      }
      if (m.type === 'end_turn') {
        kirim({ type: 'caption', speaker: 'human', text: 'Tools tiket' })
        kirim({ type: 'turn', turn: { id: 2, speaker: 'human', text: 'Tools tiket lambet', at: '', mode: 'voice', interrupted: false, corrected: false } })
      }
    })
  })
  return { diterima, putus: () => soket?.close({ code: 1011 }), kirim: (m: Record<string, unknown>) => soket?.send(JSON.stringify(m)) }
}

interface Opsi {
  gagal?: boolean; pesanAuth?: Record<string, unknown>; disela?: boolean; ganda?: boolean
  teks?: () => ConsentText | null; teksSuara?: () => ConsentText | null; tahanSetuju?: Promise<void>; mulai?: string; flags?: Record<string, boolean>
}
async function setup(page: Page, izin: Izin = 'boleh', { teks = () => teksPersetujuan('tna'), teksSuara = () => teksPersetujuan('tna-suara'), tahanSetuju, mulai = '/iv/s1', flags = FLAGS, ...opsi }: Opsi = {}) {
  await mikrofon(page, izin)
  const { penangan: p, terkirim, st } = penangan(teks, teksSuara, tahanSetuju)
  await mockApi(page, p)
  const gw = await gateway(page, st, opsi)
  await loginSebagai(page, 'karyawan', { submodules: ['cca', 'dna', 'tna', 'ina'], flags })
  await page.goto(mulai)
  return { terkirim, gw, st, penangan: p }
}
/** Keadaan jalur mikrofon terakhir yang diberikan ke halaman: 'live' = menyala, 'ended' = dimatikan. */
const jalurMikrofon = (page: Page) => () => page.evaluate('window.jalurMikrofon?.map((jalur) => jalur.readyState)')
async function setujuSuara(page: Page) {
  await page.getByTestId('consent-check').check()
  await page.getByRole('radio', { name: 'Suara' }).check()
  await page.getByTestId('voice-consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
}

/** Setuju ulang setelah teks utamanya berganti ke lokasi Jakarta. "Cara menjawab" tidak ditawarkan lagi. */
async function setujuUlang(page: Page) {
  const persetujuan = page.getByTestId('consent')
  await expect(persetujuan.getByRole('note')).toContainText('Teks persetujuan wawancara ini sudah berubah.')
  await expect(page.getByTestId('mode-jawab')).toHaveCount(0)
  await persetujuan.getByRole('checkbox').check()
  await persetujuan.getByRole('button', { name: 'Setujui dan lanjutkan' }).click()
  await expect(persetujuan).toHaveCount(0)
}

test.afterEach(({ page }) => { expect(permintaanBelumDimock(page)).toEqual([]) })

test('Suara: persetujuan suara terkirim, panel menampilkan status, caption, dan giliran; Ubah jawaban terakhir', async ({ page }) => {
  const { terkirim, gw } = await setup(page)
  const mode = page.getByRole('group', { name: 'Cara menjawab' })
  await expect(mode.getByRole('radio', { name: 'Ketik' })).toBeChecked()
  // Suara tanpa centang persetujuan suara: ringkasan galat
  await page.getByTestId('consent-check').check()
  await mode.getByRole('radio', { name: 'Suara' }).check()
  // Teks persetujuan suara menyebut penyedia dan wilayah pemrosesan yang sebenarnya, bukan Singapura
  await expect(mode).toContainText('Google Gemini Live di Google Cloud wilayah Mumbai, India, atau, bila wilayah itu sedang tidak tersedia, wilayah Amerika Serikat')
  await expect(mode).not.toContainText('Singapura')
  // B19b: teks persetujuan terhubung ke kotak centangnya untuk pembaca layar
  await expect(page.getByTestId('voice-consent-check')).toHaveAccessibleDescription(/wilayah Amerika Serikat/)
  await expect(mode).toContainText('ELGOS tidak menyimpan rekaman suara')
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByRole('alert')).toContainText('Centang persetujuan suara')
  await page.getByTestId('voice-consent-check').check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()

  const panel = page.getByTestId('panel-suara')
  await expect(panel.getByRole('status')).toHaveText('Mendengarkan')
  expect(terkirim.find((t) => t.path === 'consent')!.body).toEqual({ consentVersion: 'tna-v1.1', mode: 'voice', voiceConsentVersion: 'tna-suara-v1.1' })
  await expect(page.getByTestId('turn-ai')).toHaveText(/Halo, apa kendala terbesar Anda\?/)
  await expect(page.getByLabel('Jawaban', { exact: true })).toHaveCount(0) // kotak teks diganti panel suara
  expect(gw.diterima[0]).toEqual({ type: 'auth', ticket: 'tiket-uji' })

  const bisu = panel.getByRole('button', { name: 'Bisukan mikrofon' })
  await expect(bisu).toHaveAttribute('aria-pressed', 'false')
  await bisu.click()
  await expect(bisu).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.getByRole('status')).toHaveText('Mikrofon dibisukan')
  await bisu.click()
  await panel.getByRole('button', { name: 'Selesai menjawab' }).click()
  await expect(page.getByTestId('turn-human')).toContainText('Tools tiket lambet')
  expect(gw.diterima.map((m) => m.type)).toEqual(expect.arrayContaining(['auth', 'mute', 'end_turn']))

  await page.getByTestId('turn-human').getByRole('button', { name: 'Ubah' }).click()
  await page.getByLabel('Ubah jawaban terakhir').fill('Tools tiket lambat')
  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByTestId('turn-human')).toContainText('Tools tiket lambat')
  await expect(page.getByTestId('turn-human')).toContainText('diubah')
  expect(terkirim.find((t) => t.path === 'correct')!.body).toEqual({ text: 'Tools tiket lambat' })
})

test('RV-1.4: teks suara dan lokasinya datang dari jawaban API, dan kode itu yang dikirim', async ({ page }) => {
  const { terkirim } = await setup(page, 'boleh', { teksSuara: () => teksPersetujuan('tna-suara', 2) })
  await page.getByRole('radio', { name: 'Suara' }).check()
  const mode = page.getByRole('group', { name: 'Cara menjawab' })
  await expect(mode).toContainText('diproses oleh Google Gemini Live di Google Cloud wilayah Mumbai, India.')
  await expect(mode).not.toContainText('Amerika Serikat')
  await expect(mode).toContainText('tna-suara-v1.2')
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  expect(terkirim.find((t) => t.path === 'consent')!.body).toEqual({ consentVersion: 'tna-v1.1', mode: 'voice', voiceConsentVersion: 'tna-suara-v1.2' })
})

test('RV-1.4: teks suara tidak berlaku lagi saat setuju: pilihan kembali ke Ketik, dan setuju berikutnya tanpa mikrofon', async ({ page }) => {
  let teksSuara: ConsentText | null = teksPersetujuan('tna-suara')
  const { terkirim } = await setup(page, 'boleh', { teksSuara: () => teksSuara })
  await expect(page.getByTestId('mode-jawab')).toBeVisible()
  teksSuara = null
  await setujuSuara(page)
  await expect(page.getByRole('alert')).toContainText('Teks persetujuan suara untuk wawancara ini belum terbit')
  await expect(page.getByTestId('mode-jawab')).toHaveCount(0)
  await expect(page.getByTestId('consent-check')).toBeChecked() // teks utamanya tidak berganti
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  expect(terkirim.filter((t) => t.path === 'consent').map((t) => t.body)).toEqual([
    { consentVersion: 'tna-v1.1', mode: 'voice', voiceConsentVersion: 'tna-suara-v1.1' }, { consentVersion: 'tna-v1.1' },
  ])
  expect(await page.evaluate('window.mintaMikrofon')).toBe(1)
})

// Browser bisa lama menunggu jawaban izin, dan selama itu pilihan di layar tetap bisa diubah
for (const [apa, ubah] of [
  ['pindah ke Ketik', (page) => page.getByRole('radio', { name: 'Ketik' }).check()],
  ['centang suara dilepas', (page) => page.getByTestId('voice-consent-check').uncheck()],
  // Izin dijawab pada langkah yang sama, jadi layar persetujuan belum sempat diganti layar berikutnya
  ['"Tidak sekarang" ditekan', (page) => page.getByRole('button', { name: 'Tidak sekarang' })
    .evaluate((tombol) => { tombol.click(); (globalThis as unknown as { izinkan(): void }).izinkan() })],
] as [string, (page: Page) => Promise<void>][]) {
  test(`RV-1.4: ${apa} selagi izin mikrofon diminta: persetujuan suara tidak terkirim dan mikrofonnya dimatikan`, async ({ page }) => {
    const { terkirim } = await setup(page, 'tunggu')
    await setujuSuara(page)
    await expect.poll(() => page.evaluate('window.mintaMikrofon')).toBe(1)
    await ubah(page)
    await page.evaluate('window.izinkan()')
    await expect.poll(jalurMikrofon(page)).toEqual(['ended'])
    expect(terkirim).toEqual([])
  })
}

test('RV-1.4: izin mikrofon tidak dijawab: karyawan tetap bisa pindah ke Ketik dan memulai wawancara', async ({ page }) => {
  const { terkirim } = await setup(page, 'tunggu')
  await setujuSuara(page)
  await expect.poll(() => page.evaluate('window.mintaMikrofon')).toBe(1)
  await page.getByRole('radio', { name: 'Ketik' }).check()
  await page.getByRole('button', { name: 'Lanjut ke wawancara' }).click()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  await page.evaluate('window.izinkan()')
  await expect.poll(jalurMikrofon(page)).toEqual(['ended'])
  expect(terkirim).toEqual([{ path: 'consent', body: { consentVersion: 'tna-v1.1' } }])
})

test('RV-1.4: halaman ditinggalkan selagi persetujuan suara dikirim: mikrofonnya dimatikan', async ({ page }) => {
  let jawab = () => {}
  const { terkirim } = await setup(page, 'boleh', { tahanSetuju: new Promise((selesai) => { jawab = selesai }) })
  await setujuSuara(page)
  await expect.poll(() => terkirim.map((t) => t.path)).toEqual(['consent'])
  const dijawab = page.waitForResponse('**/api/tna/sessions/s1/consent')
  await page.getByRole('button', { name: 'Tidak sekarang' }).click()
  await expect(page).toHaveURL(/\/iv$/)
  jawab()
  await (await dijawab).finished()
  await expect.poll(jalurMikrofon(page)).toEqual(['ended'])
})

test('RV-1.4: pindah ke wawancara lain selagi bersuara: mikrofonnya dimatikan', async ({ page }) => {
  await setup(page, 'boleh', { mulai: '/iv/s0' })
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByRole('link', { name: /Analisis insiden/ }).click()
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  await page.evaluate('history.go(-2)')
  await expect(page).toHaveURL(/\/iv\/s0$/)
  await expect.poll(jalurMikrofon(page)).toEqual(['ended'])
})

test('RV-1.4: pindah ke wawancara lain selagi persetujuan suara dikirim: jawabannya tidak membuka suara di sana', async ({ page }) => {
  let jawab = () => {}
  const { terkirim } = await setup(page, 'boleh', { mulai: '/iv/s0', tahanSetuju: new Promise((selesai) => { jawab = selesai }) })
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByRole('link', { name: /Analisis insiden/ }).click()
  await setujuSuara(page)
  await expect.poll(() => terkirim.map((t) => t.path)).toEqual(['consent'])
  const dijawab = page.waitForResponse('**/api/tna/sessions/s1/consent')
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Terima kasih.')).toBeVisible()
  jawab()
  await (await dijawab).finished()
  await page.waitForTimeout(300)
  await expect(page.getByText('Terima kasih.')).toBeVisible()
  expect(await page.evaluate('window.mintaMikrofon')).toBe(1)
  expect(await jalurMikrofon(page)()).toEqual(['ended'])
})

test('RV-1.4: suara ditolak karena teksnya berganti, lalu wawancara lain dibuka: isi dan galatnya tidak muncul di sana', async ({ page }) => {
  const { gw } = await setup(page, 'boleh', { mulai: '/iv/s0' })
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByRole('link', { name: /Analisis insiden/ }).click()
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  let jawab = () => {}
  const ditahan = new Promise<void>((selesai) => { jawab = selesai })
  await mockApi(page, async (req) => { if (cocok(req, 'GET /tna/sessions/s1')) await ditahan; return undefined })
  const dimuatUlang = page.waitForRequest('**/api/tna/sessions/s1')
  const dijawab = page.waitForResponse('**/api/tna/sessions/s1')
  gw.kirim({ type: 'error', code: 'CONSENT_VERSION_OUTDATED', message: SUARA_DITOLAK })
  await dimuatUlang
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Terima kasih.')).toBeVisible()
  jawab()
  await (await dijawab).finished()
  await page.waitForTimeout(300)
  await expect(page.getByText('Terima kasih.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('RV-1.4: "Ketik saja" selagi panel suara meminta izin mikrofon: mikrofonnya dimatikan dan sambungan tidak dibuka', async ({ page }) => {
  const { terkirim } = await setup(page, 'tunggu')
  await setujuSuara(page)
  await expect.poll(() => page.evaluate('window.mintaMikrofon')).toBe(1)
  await page.evaluate('window.izinkan()')
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  const tiket = () => terkirim.filter((t) => t.path === 'ticket').length
  expect(tiket()).toBe(1)
  await page.reload() // setelah dimuat ulang, panel meminta izinnya sendiri
  await expect.poll(() => page.evaluate('window.mintaMikrofon')).toBe(1)
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  await page.evaluate('window.izinkan()')
  await expect.poll(jalurMikrofon(page)).toEqual(['ended'])
  expect(tiket()).toBe(1)
})

test('RV-1.4: "Ketik saja" ditolak karena teksnya berganti: setelah setuju ulang, mengetik tanpa tiket atau mikrofon baru', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const { terkirim } = await setup(page, 'boleh', { teks: () => teks })
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  teks = teksPersetujuan('tna', 2)
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await setujuUlang(page)
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  await expect(page.getByTestId('turn-ai')).toContainText('Halo, apa kendala terbesar Anda?')
  await expect(page.getByRole('button', { name: 'Kembali ke suara' })).toHaveCount(0)
  expect(terkirim.map((t) => t.path)).toEqual(['consent', 'ticket', 'switch', 'consent', 'switch'])
  expect(terkirim[3].body).toEqual({ consentVersion: 'tna-v1.2' })
  expect(await page.evaluate('window.mintaMikrofon')).toBe(1)
  expect(await jalurMikrofon(page)()).toEqual(['ended'])
})

test('RV-1.4: "Akhiri wawancara" ditolak selagi bersuara: mikrofonnya dimatikan, dan suaranya dilanjutkan setelah setuju ulang', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const { terkirim } = await setup(page, 'boleh', { teks: () => teks, flags: { 'voice.realtime': true } })
  await setujuSuara(page)
  const panel = page.getByTestId('panel-suara')
  await expect(panel.getByRole('status')).toHaveText('Mendengarkan')
  await panel.getByRole('button', { name: 'Selesai menjawab' }).click()
  await expect(page.getByTestId('turn-human')).toBeVisible()
  teks = teksPersetujuan('tna', 2)
  await page.getByRole('button', { name: 'Akhiri wawancara' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Akhiri dan kirim' }).click()
  await expect(page.getByTestId('consent')).toBeVisible()
  await expect.poll(jalurMikrofon(page)).toEqual(['ended'])
  await setujuUlang(page)
  await expect(panel.getByRole('status')).toHaveText('Mendengarkan')
  await expect(page.getByTestId('turn-human')).toContainText('Tools tiket lambet')
  expect(terkirim.map((t) => t.path)).toEqual(['consent', 'ticket', 'complete', 'consent', 'ticket'])
})

test('RV-1.4: "Lihat ringkasan temuan" ditolak setelah AI selesai bertanya lewat suara: setelah setuju ulang, tombolnya ada lagi', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const { terkirim, gw, st } = await setup(page, 'boleh', { teks: () => teks })
  await setujuSuara(page)
  await page.getByTestId('panel-suara').getByRole('button', { name: 'Selesai menjawab' }).click()
  await expect(page.getByTestId('turn-human')).toBeVisible()
  st.aiDone = true
  gw.kirim({ type: 'ended', reason: 'done' })
  teks = teksPersetujuan('tna', 2)
  await page.getByRole('button', { name: 'Lihat ringkasan temuan' }).click()
  await setujuUlang(page)
  await page.getByRole('button', { name: 'Lihat ringkasan temuan' }).click()
  await expect(page.getByRole('heading', { name: 'Ringkasan temuan AI' })).toBeVisible()
  expect(terkirim.map((t) => t.path)).toEqual(['consent', 'ticket', 'summary', 'consent', 'summary'])
})

test('RV-1.4: sambungan suara terputus saat teksnya berganti: setelah setuju ulang, mengetik dengan tombol Kembali ke suara', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const { terkirim, gw } = await setup(page, 'boleh', { teks: () => teks })
  await setujuSuara(page)
  const status = page.getByTestId('panel-suara').getByRole('status')
  await expect(status).toHaveText('Mendengarkan')
  teks = teksPersetujuan('tna', 2)
  await gw.putus()
  await setujuUlang(page)
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  await expect(page.getByText('Sambungan suara terputus. Anda bisa melanjutkan dengan mengetik.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Kembali ke suara' }).click()
  await expect(status).toHaveText('Mendengarkan')
  expect(terkirim.map((t) => t.path)).toEqual(['consent', 'ticket', 'switch', 'consent', 'switch', 'switch', 'ticket'])
})

test('RV-1.4: pindah ke mengetik gagal sesudah setuju ulang: galatnya tampil, dan Ketik saja bisa diulang', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  let gagal = true
  const { penangan: p, st } = await setup(page, 'boleh', { teks: () => teks })
  // Seperti di API: AI gagal menyusun pertanyaan berikutnya, jadi modenya belum berpindah
  await mockApi(page, async (req) => {
    if (!cocok(req, 'POST /tna/sessions/s1/voice/switch')) return undefined
    const r = await p(req)
    if (r?.status === 409 || !gagal) return r
    gagal = false
    st.mode = 'voice'
    return { status: 502, json: { error: { code: 'AI_UNAVAILABLE', message: 'AI sedang tidak tersedia. Coba lagi.' } } }
  })
  await setujuSuara(page)
  const panel = page.getByTestId('panel-suara')
  await expect(panel.getByRole('status')).toHaveText('Mendengarkan')
  await panel.getByRole('button', { name: 'Selesai menjawab' }).click()
  await expect(page.getByTestId('turn-human')).toBeVisible()
  teks = teksPersetujuan('tna', 2)
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await setujuUlang(page)
  await expect(page.getByRole('alert')).toContainText('AI sedang tidak tersedia. Coba lagi.')
  await expect(page.getByTestId('iv-ai-selesai')).toHaveCount(0)
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
})

test('RV-1.4: tiket suara ditolak karena teksnya berganti: suaranya dibuka lagi setelah setuju ulang', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  const { terkirim } = await setup(page, 'tunggu', { teks: () => teks })
  const diminta = (kali: number) => expect.poll(() => page.evaluate('window.mintaMikrofon')).toBe(kali)
  await setujuSuara(page)
  await diminta(1)
  await page.evaluate('window.izinkan()')
  const status = page.getByTestId('panel-suara').getByRole('status')
  await expect(status).toHaveText('Mendengarkan')
  await page.reload() // setelah dimuat ulang, panel meminta izinnya sendiri
  await diminta(1)
  teks = teksPersetujuan('tna', 2)
  await page.evaluate('window.izinkan()')
  await expect(page.getByRole('alert')).toContainText(SUARA_DITOLAK)
  await setujuUlang(page)
  await diminta(2)
  await page.evaluate('window.izinkan()')
  await expect(status).toHaveText('Mendengarkan')
  expect(terkirim.map((t) => t.path)).toEqual(['consent', 'ticket', 'ticket', 'consent', 'ticket'])
})

// Dua sebab suara dihentikan gateway: teksnya berganti (suaranya dibuka lagi), atau hal lain selagi teksnya juga berganti (mengetik)
for (const [sebab, galat, lanjut] of [
  ['teksnya berganti: suaranya dibuka lagi setelah setuju ulang', { code: 'CONSENT_VERSION_OUTDATED', message: SUARA_DITOLAK }, 'suara'],
  ['fiturnya dimatikan, dan teksnya juga berganti: setelah setuju ulang, mengetik tanpa tiket atau mikrofon baru', { code: 'FEATURE_DISABLED', message: 'Wawancara suara belum diaktifkan untuk organisasi Anda.' }, 'ketik'],
] as const) {
  test(`RV-1.4: suara dihentikan karena ${sebab}`, async ({ page }) => {
    let teks = teksPersetujuan('tna')
    const { terkirim, gw } = await setup(page, 'boleh', { teks: () => teks })
    await setujuSuara(page)
    const status = page.getByTestId('panel-suara').getByRole('status')
    await expect(status).toHaveText('Mendengarkan')
    teks = teksPersetujuan('tna', 2)
    gw.kirim({ type: 'error', ...galat })
    await setujuUlang(page)
    if (lanjut === 'suara') await expect(status).toHaveText('Mendengarkan')
    else {
      await expect(page.getByText('Wawancara suara belum diaktifkan untuk organisasi Anda. Lanjutkan dengan mengetik.', { exact: true })).toBeVisible()
      await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
    }
    expect(terkirim.map((t) => t.path)).toEqual(lanjut === 'suara' ? ['consent', 'ticket', 'consent', 'ticket'] : ['consent', 'ticket', 'switch', 'consent', 'switch'])
    expect(await page.evaluate('window.mintaMikrofon')).toBe(lanjut === 'suara' ? 2 : 1)
  })
}

test('RV-1.4: wawancara lain dibuka sesudah suaranya terputus: pesannya dan tombol Kembali ke suara tidak muncul di sana', async ({ page }) => {
  await setup(page, 'boleh', { mulai: '/iv/s0', gagal: true })
  await mockApi(page, (req) => (cocok(req, 'GET /tna/sessions/s0')
    ? data({ id: 's0', status: 'in_progress', step: 'chat', turns: [{ speaker: 'ai', text: 'Pertanyaan di wawancara lain.', at: '' }], transcriptVisible: true, voiceAvailable: true, hasVoiceConsent: true })
    : undefined))
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByRole('link', { name: /Analisis insiden/ }).click()
  await setujuSuara(page)
  await expect(page.getByRole('button', { name: 'Kembali ke suara' })).toBeVisible()
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Pertanyaan di wawancara lain.')).toBeVisible()
  await expect(page.getByText(/Wawancara suara sedang tidak tersedia/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Kembali ke suara' })).toHaveCount(0)
})

test('RV-1.4: "Ketik saja" dibalas setelah wawancara lain dibuka: pertanyaannya tidak muncul di sana', async ({ page }) => {
  await setup(page, 'boleh', { mulai: '/iv/s0' })
  let jawab = () => {}
  const ditahan = new Promise<void>((selesai) => { jawab = selesai })
  await mockApi(page, async (req) => {
    if (cocok(req, 'GET /tna/sessions/s0')) return data({ id: 's0', status: 'in_progress', step: 'chat', turns: [{ speaker: 'ai', text: 'Pertanyaan di wawancara lain.', at: '' }], transcriptVisible: true })
    if (!cocok(req, 'POST /tna/sessions/s1/voice/switch')) return undefined
    await ditahan
    return data({ mode: 'text', question: { id: 9, speaker: 'ai', text: 'Sejak kapan tools itu lambat?', at: '' }, done: false })
  })
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByRole('link', { name: /Analisis insiden/ }).click()
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  const dijawab = page.waitForResponse('**/api/tna/sessions/s1/voice/switch')
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Pertanyaan di wawancara lain.')).toBeVisible()
  jawab()
  await (await dijawab).finished()
  await page.waitForTimeout(300)
  await expect(page.getByTestId('turn-ai')).toHaveCount(1)
  await expect(page.getByTestId('turn-ai')).toContainText('Pertanyaan di wawancara lain.')
})

test('RV-1.19: "Ketik saja", lalu wawancara lain dibuka selagi percakapannya dimuat ulang: percakapan itu tidak muncul di sana', async ({ page }) => {
  await setup(page, 'boleh', { mulai: '/iv/s0' })
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByRole('link', { name: /Analisis insiden/ }).click()
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  let jawab = () => {}
  const ditahan = new Promise<void>((selesai) => { jawab = selesai })
  await mockApi(page, async (req) => { if (cocok(req, 'GET /tna/sessions/s1')) await ditahan; return undefined })
  const dimuatUlang = page.waitForRequest('**/api/tna/sessions/s1')
  const dijawab = page.waitForResponse('**/api/tna/sessions/s1')
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await dimuatUlang
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Terima kasih.')).toBeVisible()
  jawab()
  await (await dijawab).finished()
  await page.waitForTimeout(300)
  await expect(page.getByText('Terima kasih.')).toBeVisible()
})

for (const kapan of ['sebelum', 'sesudah']) {
  test(`RV-1.4: "Ketik saja" yang ditolak ${kapan} wawancara lain dibuka tidak diulang saat setuju ulang di sana`, async ({ page }) => {
    let teks = teksPersetujuan('tna')
    const { terkirim } = await setup(page, 'boleh', { teks: () => teks, mulai: '/iv/s0' })
    const lain = persetujuanTiruan(() => teksPersetujuan('tna', 2), teksPersetujuan('tna'))
    let jawab = () => {}
    const ditahan = new Promise<void>((selesai) => { jawab = selesai })
    if (kapan === 'sebelum') jawab()
    await mockApi(page, async (req) => {
      if (cocok(req, 'GET /tna/sessions/s0')) return data({ id: 's0', status: 'in_progress', ...lain.sesi('chat'), turns: [{ speaker: 'ai', text: 'Pertanyaan di wawancara lain.', at: '' }], transcriptVisible: true })
      if (cocok(req, 'POST /tna/sessions/s0/consent')) return lain.setuju((req.body as { consentVersion: string }).consentVersion) ?? data({ status: 'in_progress', question: null })
      if (cocok(req, 'POST /tna/sessions/s1/voice/switch')) await ditahan
      return undefined
    })
    await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
    await page.getByRole('link', { name: /Analisis insiden/ }).click()
    await setujuSuara(page)
    await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
    teks = teksPersetujuan('tna', 2)
    const ditolak = page.waitForResponse('**/api/tna/sessions/s1/voice/switch')
    await page.getByRole('button', { name: 'Ketik saja' }).click()
    if (kapan === 'sebelum') await expect(page.getByTestId('consent')).toBeVisible()
    await page.evaluate('history.go(-2)')
    await expect(page).toHaveURL(/\/iv\/s0$/)
    await expect(page.getByTestId('consent')).toBeVisible()
    jawab()
    await (await ditolak).finished()
    await page.waitForTimeout(300)
    await setujuUlang(page)
    await expect(page.getByText('Pertanyaan di wawancara lain.')).toBeVisible()
    // Pindah mode di s0 tidak di-mock, jadi permintaannya juga akan menggagalkan pemeriksaan di afterEach
    expect(terkirim.map((t) => t.path)).toEqual(['consent', 'ticket', 'switch'])
  })
}

test('RV-1.4: wawancara lain dibuka selagi setuju ulang dikirim: "Ketik saja" yang tadi ditolak tidak dijalankan di sana', async ({ page }) => {
  let teks = teksPersetujuan('tna')
  let jawab = () => {}
  const ditahan = new Promise<void>((selesai) => { jawab = selesai })
  const { terkirim } = await setup(page, 'boleh', { teks: () => teks, mulai: '/iv/s0' })
  await page.getByRole('link', { name: 'Wawancara akar masalah' }).click()
  await page.getByRole('link', { name: /Analisis insiden/ }).click()
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  teks = teksPersetujuan('tna', 2)
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await mockApi(page, async (req) => { if (cocok(req, 'POST /tna/sessions/s1/consent')) await ditahan; return undefined })
  const persetujuan = page.getByTestId('consent')
  await persetujuan.getByRole('checkbox').check()
  const dijawab = page.waitForResponse('**/api/tna/sessions/s1/consent')
  await persetujuan.getByRole('button', { name: 'Setujui dan lanjutkan' }).click()
  await page.evaluate('history.go(-2)')
  await expect(page.getByText('Terima kasih.')).toBeVisible()
  jawab()
  await (await dijawab).finished()
  await page.waitForTimeout(300)
  // Pindah mode di s0 tidak di-mock, jadi permintaannya juga akan menggagalkan pemeriksaan di afterEach
  expect(terkirim.map((t) => t.path)).toEqual(['consent', 'ticket', 'switch', 'consent'])
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('mikrofon ditolak: galat di ringkasan galat dan pilihan kembali ke Ketik', async ({ page }) => {
  const { terkirim } = await setup(page, 'tolak')
  await setujuSuara(page)
  await expect(page.getByRole('alert')).toContainText('Mikrofon tidak bisa dipakai')
  await expect(page.getByRole('radio', { name: 'Ketik' })).toBeChecked()
  expect(terkirim.filter((t) => t.path === 'consent')).toEqual([])
})

test('Ketik saja pindah ke mode teks; sambungan suara gagal pindah otomatis dengan tombol Kembali ke suara', async ({ page }) => {
  const { terkirim } = await setup(page)
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  expect(terkirim.filter((t) => t.path === 'switch').map((t) => t.body)).toEqual([{ to: 'text' }])
})

test('ended provider (gateway gagal) -> teks dengan pesan dan Kembali ke suara', async ({ page }) => {
  const { terkirim } = await setup(page, 'boleh', { gagal: true })
  await setujuSuara(page)
  await expect(page.getByText('Wawancara suara sedang tidak tersedia. Anda bisa melanjutkan dengan mengetik.', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Kembali ke suara' }).click()
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  expect(terkirim.filter((t) => t.path === 'switch').map((t) => t.body)).toEqual([{ to: 'text' }, { to: 'voice' }])
})

test('sambungan suara putus saat pertanyaan AI sudah habis -> langsung ke ringkasan, tanpa ajakan mengetik (RV-1.19)', async ({ page }) => {
  const { gw } = await setup(page)
  await mockApi(page, (req) => (cocok(req, 'POST /tna/sessions/s1/voice/switch') ? data({ mode: 'text', question: null, done: true }) : undefined))
  await setujuSuara(page)
  await page.getByTestId('panel-suara').getByRole('button', { name: 'Selesai menjawab' }).click()
  await expect(page.getByTestId('turn-human')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Lihat ringkasan temuan' })).toHaveCount(0)
  gw.putus()
  await expect(page.getByRole('button', { name: 'Lihat ringkasan temuan' })).toBeVisible()
  await expect(page.getByLabel('Jawaban', { exact: true })).toHaveCount(0)
  await expect(page.getByText(/dengan mengetik/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Kembali ke suara' })).toHaveCount(0)
})

test('wawancara suara selesai: tombol ringkasan tampil dan panel suara hilang (RV-1.19)', async ({ page }) => {
  const { gw, terkirim } = await setup(page)
  await setujuSuara(page)
  await page.getByTestId('panel-suara').getByRole('button', { name: 'Selesai menjawab' }).click()
  await expect(page.getByTestId('turn-human')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Lihat ringkasan temuan' })).toHaveCount(0)
  gw.kirim({ type: 'ended', reason: 'done' })
  await expect(page.getByRole('button', { name: 'Lihat ringkasan temuan' })).toBeVisible()
  await expect(page.getByTestId('panel-suara')).toHaveCount(0)
  expect(terkirim.filter((t) => t.path === 'switch')).toEqual([])
})

test('AI gagal saat pindah ke mengetik: galatnya tampil, Ketik saja bisa diulang, dan ketukan ganda tidak meminta dua pertanyaan (RV-1.19)', async ({ page }) => {
  const { st } = await setup(page)
  let permintaan = 0
  let gagalkan = () => {}
  const ditahan = new Promise<void>((r) => { gagalkan = r })
  await mockApi(page, async (req) => {
    if (!cocok(req, 'POST /tna/sessions/s1/voice/switch')) return undefined
    permintaan += 1
    if (permintaan === 1) {
      await ditahan
      return { status: 503, json: { error: { code: 'AI_THROTTLED', message: 'Penyedia AI sedang sibuk. Coba lagi beberapa saat lagi.' } } }
    }
    const question = { id: 9, speaker: 'ai', text: 'Sejak kapan tools itu lambat?', at: '', mode: 'text', interrupted: false, corrected: false }
    st.mode = 'text'; st.turns.push(question)
    return data({ mode: 'text', question, done: false })
  })
  await setujuSuara(page)
  const panel = page.getByTestId('panel-suara')
  await expect(panel.getByRole('status')).toHaveText('Mendengarkan')
  await panel.getByRole('button', { name: 'Ketik saja' }).dblclick()
  await expect(panel.getByRole('status')).toHaveText('Sambungan suara selesai')
  gagalkan()
  await expect(page.getByText('Penyedia AI sedang sibuk. Coba lagi beberapa saat lagi.')).toBeVisible()
  expect(permintaan).toBe(1)
  await panel.getByRole('button', { name: 'Ketik saja' }).click()
  await expect(page.getByText('Sejak kapan tools itu lambat?')).toBeVisible()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
})

test('Ketik saja saat AI masih bicara: pertanyaan yang baru tersimpan di server tetap tampil (RV-1.19)', async ({ page }) => {
  const { gw, st } = await setup(page, 'boleh', { pesanAuth: { type: 'ready' } })
  await setujuSuara(page)
  await expect(page.getByTestId('panel-suara').getByRole('status')).toHaveText('Mendengarkan')
  gw.kirim({ type: 'caption', speaker: 'ai', text: 'Halo, apa kendala' })
  await expect(page.getByText('Halo, apa kendala')).toBeVisible()
  // Gateway menyimpan giliran yang terbuka saat sambungan ditutup, tetapi browser sudah tidak menerimanya
  st.turns.push({ id: 1, speaker: 'ai', text: 'Halo, apa kendala terbesar', at: '', mode: 'voice', interrupted: false, corrected: false })
  await page.getByRole('button', { name: 'Ketik saja' }).click()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  await expect(page.getByTestId('turn-ai')).toHaveCount(1)
  await expect(page.getByTestId('turn-ai')).toContainText('Halo, apa kendala terbesar')
})

test('dibuka di tab lain (superseded): tidak pindah mode, tawarkan Lanjutkan di sini', async ({ page }) => {
  const { terkirim } = await setup(page, 'boleh', { pesanAuth: { type: 'ended', reason: 'superseded' } })
  await setujuSuara(page)
  await expect(page.getByTestId('suara-di-tab-lain')).toContainText('dibuka di tab atau perangkat lain')
  expect(terkirim.filter((t) => t.path === 'switch')).toEqual([])
  await expect(page.getByRole('button', { name: 'Lanjutkan di sini' })).toBeVisible()
})

test('galat keadaan (batas waktu) -> teks tanpa Kembali ke suara', async ({ page }) => {
  const { terkirim } = await setup(page, 'boleh', { pesanAuth: { type: 'error', code: 'INVALID_STATE', message: 'Batas waktu suara habis.' } })
  await setujuSuara(page)
  await expect(page.getByText('Batas waktu suara habis. Lanjutkan dengan mengetik.')).toBeVisible()
  await expect(page.getByLabel('Jawaban', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Kembali ke suara' })).toHaveCount(0)
  expect(terkirim.filter((t) => t.path === 'switch').map((t) => t.body)).toEqual([{ to: 'text' }])
})

// poc30-pa A2 (UAT E-12): penghitung naik per giliran pertanyaan AI di mode suara, walau giliran AI disela.
// Rangkaian AI berturut-turut sebelum jawaban (mengulang pertanyaan yang disela) dihitung satu.
test('A2: Pertanyaan n dari 5 naik per giliran pertanyaan AI walau AI disela', async ({ page }) => {
  await setup(page, 'boleh', { disela: true })
  await setujuSuara(page)
  await expect(page.getByTestId('turn-ai')).toHaveCount(2)
  await expect(page.getByText('Pertanyaan ke-1', { exact: true })).toBeVisible()
  await page.getByTestId('panel-suara').getByRole('button', { name: 'Selesai menjawab' }).click()
  await expect(page.getByTestId('turn-ai')).toHaveCount(3)
  await expect(page.getByText('Pertanyaan ke-2', { exact: true })).toBeVisible()
})

test('A2: dua giliran AI tak disela berturut-turut tanpa jawaban dihitung satu pertanyaan', async ({ page }) => {
  await setup(page, 'boleh', { ganda: true })
  await setujuSuara(page)
  await expect(page.getByTestId('turn-ai')).toHaveCount(2)
  await expect(page.getByText('Pertanyaan ke-1', { exact: true })).toBeVisible()
})
