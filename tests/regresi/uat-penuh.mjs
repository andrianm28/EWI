// Runner suite regresi ELGOS (dulu master UAT 25 Nov; gerbang staging/prod sejak 10 Des, lihat tests/regresi/README.md).
// Playwright, stack asli. Satu konteks + satu video per kasus.
// Pakai: node uat-penuh.mjs <BASE_URL> <tokens.json> <folder-keluaran> [ID atau awalan ...]
//        node uat-penuh.mjs --katalog <folder-keluaran>   (tulis katalog tanpa browser)
// Hasil: hasil-uat.json, video/<ID>.webm. Kasus GAGAL ditandai caption merah "GAGAL" di videonya = video reproduksi.
import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'
import { KASUS } from './kasus.mjs'

const [BASE, TOKFILE, OUT, ...PILIH] = process.argv.slice(2)
const TOK = JSON.parse(fs.readFileSync(TOKFILE, 'utf8'))
fs.mkdirSync(path.join(OUT, 'video'), { recursive: true })
const LEBAR = 1440, TINGGI = 900
const JEDA = Number(process.env.JEDA || 900)
const BERKAS = path.join(path.dirname(new URL(import.meta.url).pathname), 'contoh-dokumentasi.jpg')
const OVERLAY = () => {
  const pasang = () => {
    if (document.getElementById('__demo_cap')) return
    const st = document.createElement('style')
    st.textContent = `#__demo_cap{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;max-width:80%;
      background:rgba(17,24,39,.88);color:#fff;font:600 18px/1.35 system-ui,sans-serif;padding:10px 18px;border-radius:10px;
      box-shadow:0 4px 18px rgba(0,0,0,.25);pointer-events:none;text-align:center}#__demo_cap:empty{display:none}
      #__demo_cap small{display:block;font-weight:400;font-size:14px;opacity:.85;margin-top:2px}
      #__demo_cur{position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;z-index:2147483646;pointer-events:none;
      background:rgba(239,68,68,.35);border:2px solid rgba(220,38,38,.9);transition:transform .12s;left:-40px;top:-40px}
      #__demo_cur.klik{transform:scale(.6);background:rgba(239,68,68,.7)}`
    document.documentElement.appendChild(st)
    const cap = document.createElement('div'); cap.id = '__demo_cap'; cap.setAttribute('aria-hidden', 'true')
    cap.innerHTML = sessionStorage.getItem('__demo_cap') || ''
    const cur = document.createElement('div'); cur.id = '__demo_cur'; cur.setAttribute('aria-hidden', 'true')
    document.documentElement.append(cap, cur)
    addEventListener('mousemove', (e) => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px' }, true)
    addEventListener('mousedown', () => cur.classList.add('klik'), true)
    addEventListener('mouseup', () => cur.classList.remove('klik'), true)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pasang); else pasang()
}

function perekam(nama, page, galat) {
  const S = {
    async cap(judul, sub = '') {
      const html = judul ? `${judul}${sub ? `<small>${sub}</small>` : ''}` : ''
      await page.evaluate((h) => { sessionStorage.setItem('__demo_cap', h); const c = document.getElementById('__demo_cap'); if (c) c.innerHTML = h }, html).catch(() => {})
    },
    async jeda(ms = JEDA) { await page.waitForTimeout(ms) },
    async tunggu() { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(400) },
    async klik(loc, opsi = {}) {
      const l = loc.first()
      await l.scrollIntoViewIfNeeded()
      const box = await l.boundingBox()
      if (box) { await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 }); await page.waitForTimeout(350) }
      await l.click(opsi)
      await S.tunggu()
    },
    async ketik(loc, teks) {
      await S.klik(loc)
      await loc.first().pressSequentially(teks, { delay: 28 })
    },
    async gulir(px = 500) { await page.mouse.wheel(0, px); await page.waitForTimeout(700) },
    async menu(label) { await S.klik(page.getByRole('navigation').getByRole('link', { name: label, exact: true })) },
    async tab(label) { await S.klik(page.getByRole('tab', { name: label, exact: true })); await S.jeda() },
    async ke(p) { await page.goto(BASE + p); await S.tunggu() },
    async adegan(judul, sub, fn) {
      const awal = galat.length
      await S.cap(judul, sub)
      try { await fn(); await S.jeda() } catch (e) {
        const pesan = String(e.message).split('\n')[0]
        laporan.push({ video: nama, adegan: judul, gagal: pesan, url: page.url() })
        console.log(`  ✗ ${nama} · ${judul}: ${pesan}`)
        await page.screenshot({ path: path.join(OUT, '_mentah', `gagal-${nama}-${laporan.length}.png`) }).catch(() => {})
      }
      const baru = galat.slice(awal)
      if (baru.length) laporan.push({ video: nama, adegan: judul, galatApi: baru })
    },
  }
  return S
}


async function bukaKonteks(b, akun, nama) {
  const ctx = await b.newContext({
    viewport: { width: LEBAR, height: TINGGI }, locale: 'id-ID', timezoneId: 'Asia/Jakarta',
    recordVideo: { dir: path.join(OUT, '_mentah', nama), size: { width: LEBAR, height: TINGGI } }, acceptDownloads: true,
  })
  await ctx.addInitScript(OVERLAY)
  const page = await ctx.newPage()
  // Token hanya untuk tab pertama: tab yang dibuka aplikasi (mis. EliteMentor) harus masuk lewat salinan sessionStorage dari browser
  if (akun) await page.addInitScript((t) => { if (!sessionStorage.getItem('ewi.token')) sessionStorage.setItem('ewi.token', t) }, TOK[akun])
  page.setDefaultTimeout(12000)
  const galat = []
  const pantau = (pg) => {
    pg.on('response', (r) => { const u = r.url(); if (r.status() >= 400 && u.includes('/api/') && !u.includes('/auth/tenants')) galat.push({ s: r.status(), m: r.request().method(), p: new URL(u).pathname }) })
    pg.on('pageerror', (e) => galat.push({ s: 'JS', m: '', p: String(e.message).slice(0, 160) }))
  }
  pantau(page)
  ctx.on('page', (pg) => { if (pg !== page) pantau(pg) })
  return { ctx, page, galat }
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
async function cari(page, x, tunggu = 5000) {
  const t0 = Date.now()
  for (;;) { const l = await cari1(page, x); if (l || Date.now() - t0 > tunggu) return l; await page.waitForTimeout(400) }
}
async function cari1(page, x) {
  if (x && typeof x === 'object' && typeof x.count === 'function') { const v = x.filter({ visible: true }); return (await v.count()) ? v.first() : null }
  const re = x instanceof RegExp ? x : new RegExp(esc(String(x)), 'i')
  const exact = typeof x === 'string'
  const cands = [
    exact && page.getByRole('button', { name: x, exact: true }), exact && page.getByRole('link', { name: x, exact: true }), exact && page.getByRole('tab', { name: x, exact: true }),
    page.getByRole('button', { name: re }), page.getByRole('link', { name: re }), page.getByRole('tab', { name: re }), page.getByRole('radio', { name: re }),
    page.getByRole('checkbox', { name: re }), page.getByLabel(re), page.getByPlaceholder(re), page.getByText(re),
  ].filter(Boolean)
  for (const c of cands) { const v = c.filter({ visible: true }); if (await v.count().catch(() => 0)) return v.first() }
  return null
}

function buatU(page, S, hasil) {
  const lbl = (x) => (x instanceof RegExp ? x.source : typeof x === 'string' ? x : 'elemen')
  const U = {
    page, S, berkasContoh: BERKAS,
    jeda: (ms) => S.jeda(ms),
    catat(t) { hasil.catatan.push(t) },
    gagal(t) { hasil.langkah.push({ ok: false, t }); },
    harap(c, t) { hasil.langkah.push({ ok: !!c, t }) },
    async ke(p) { await S.ke(p); if (/\/login/.test(page.url()) && !/^\/login/.test(p)) U.gagal(`dialihkan ke Masuk saat membuka ${p} (sesi tidak berlaku)`) },
    async tab(x) { const l = x instanceof RegExp ? page.getByRole('tab', { name: x }) : page.getByRole('tab', { name: x, exact: true }); if (!(await l.count())) { U.gagal(`tab "${lbl(x)}" tidak ada`); return } await S.klik(l); await S.jeda() },
    async ada(x, ket, o = {}) {
      const l = await cari(page, x); const t = `ada: ${ket || lbl(x)}`
      if (l) { const box = await l.boundingBox().catch(() => null); if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 }); hasil.langkah.push({ ok: true, t }) }
      else if (o.lunak) { hasil.langkah.push({ ok: true, t: t + ' (tidak ada; catatan)' }); hasil.catatan.push(`tidak ditemukan (minor): ${ket || lbl(x)}`) }
      else hasil.langkah.push({ ok: false, t: t + ' — TIDAK ADA' })
      return l
    },
    async klik(x) {
      const l = await cari(page, x); const t = `klik: ${lbl(x)}`
      if (!l) { hasil.langkah.push({ ok: false, t: t + ' — elemen tidak ada' }); return false }
      if (!(await l.isEnabled().catch(() => true))) { hasil.langkah.push({ ok: false, t: t + ' — tombol nonaktif' }); return false }
      try { await S.klik(l); hasil.langkah.push({ ok: true, t }); return true } catch (e) { hasil.langkah.push({ ok: false, t: t + ' — ' + String(e.message).split('\n')[0] }); return false }
    },
    async api(m, p, o = {}) {
      p = p.replace('{SESI}', SESI)
      const r = await page.evaluate(async ({ m, p, o }) => {
        let tok = sessionStorage.getItem('ewi.token')
        if (o.rusak && tok) tok = tok.slice(0, -4) + (tok.endsWith('AAAA') ? 'BBBB' : 'AAAA')
        const h = { 'content-type': 'application/json' }; if (tok && !o.tanpaToken) h.authorization = 'Bearer ' + tok
        const res = await fetch(p, { method: m, headers: h, body: o.body ? JSON.stringify(o.body) : undefined })
        const txt = await res.text()
        let pan = document.getElementById('__uat_log')
        if (!pan) { pan = document.createElement('pre'); pan.id = '__uat_log'; pan.style.cssText = 'position:fixed;right:16px;top:80px;width:560px;max-height:60vh;overflow:auto;z-index:2147483647;background:#0f172a;color:#e2e8f0;font:13px/1.45 ui-monospace,monospace;padding:14px;border-radius:10px;white-space:pre-wrap;box-shadow:0 6px 24px #0006'; document.documentElement.appendChild(pan) }
        pan.textContent += `> ${m} ${p}${o.body ? '\n  ' + JSON.stringify(o.body) : ''}${o.tanpaToken ? '\n  (tanpa token)' : ''}${o.rusak ? '\n  (token diubah)' : ''}\n< ${res.status}  ${txt.slice(0, 380)}\n\n`
        return { status: res.status, txt: txt.slice(0, 2000) }
      }, { m, p, o })
      const ok = o.ok.includes(r.status)
      hasil.langkah.push({ ok, t: `${m} ${p} → ${r.status} (harap ${o.ok.join('/')})` }); hasil.catatan.push(`respons: ${r.txt.slice(0, 200)}`)
      await S.jeda(2500)
      return r
    },
    // Tombol yang membuka tab baru (mis. peluncuran EliteMentor): klik, tunggu tab baru, pastikan tab asal tidak pindah,
    // lalu kembalikan U untuk tab baru (null bila tab tidak terbuka).
    async klikTabBaru(x) {
      const u0 = page.url()
      const tabBaru = page.context().waitForEvent('page', { timeout: 8000 }).catch(() => null)
      if (!(await U.klik(x))) return null
      const tab = await tabBaru
      hasil.langkah.push({ ok: !!tab, t: `tab baru terbuka: ${lbl(x)}` })
      hasil.langkah.push({ ok: page.url() === u0, t: 'tab asal tetap di halaman yang sama' })
      if (!tab) return null
      tab.setDefaultTimeout(12000)
      await tab.waitForLoadState('networkidle').catch(() => {})
      await tab.bringToFront()
      return buatU(tab, perekam(hasil.id + '-tab', tab, []), hasil)
    },
    async klikPindah(x, t) { const u0 = page.url(); if (!(await U.klik(x))) return; const ok = await page.waitForURL((u) => u.toString() !== u0, { timeout: 6000 }).then(() => true, () => false); hasil.langkah.push({ ok, t }) },
    async isi(x, v) {
      const re = x instanceof RegExp ? x : new RegExp(esc(x), 'i'); const l = page.getByLabel(re).filter({ visible: true })
      if (!(await l.count())) { hasil.langkah.push({ ok: false, t: `isi: ${lbl(x)} — kolom tidak ada` }); return }
      await S.klik(l.first()); await l.first().fill(v); hasil.langkah.push({ ok: true, t: `isi: ${lbl(x)} = ${v}` })
    },
  }
  return U
}

// Regresi 8 Des T-06: sesi wawancara TNA selesai milik dimas@ dicari lewat API stack yang diuji, bukan ID database demo
async function cariSesi() {
  if (!TOK.dimas) return 'tidak-ada'
  const r = await fetch(BASE + '/api/tna/sessions', { headers: { authorization: 'Bearer ' + TOK.dimas } }).catch(() => null)
  const j = r && r.ok ? await r.json() : { data: [] }
  const me = JSON.parse(Buffer.from(TOK.dimas.split('.')[1], 'base64url').toString()).sub
  const s = (j.data || []).find((x) => x.status === 'completed' && (!me || x.intervieweeId === me)) || (j.data || [])[0]
  return s ? s.id : 'tidak-ada'
}
const SESI = await cariSesi()
console.log('sesi uji privasi:', SESI)
const pilih = (k) => !PILIH.length || PILIH.some((p) => k.id === p || k.id.startsWith(p) || k.akun === p)
const daftar = KASUS.filter(pilih)
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream'] })
const semua = []
const fileHasil = path.join(OUT, 'hasil-uat.json')
const lama = fs.existsSync(fileHasil) ? JSON.parse(fs.readFileSync(fileHasil, 'utf8')) : []
for (const k of daftar) {
  const mulai = Date.now()
  const hasil = { id: k.id, peran: k.peran, akun: k.akun, modul: k.modul, layar: k.layar, judul: k.judul, langkah: [], catatan: [], galat: [], status: 'NOT RUN', waktu: new Date().toISOString() }
  if (k.akun && !TOK[k.akun]) { hasil.status = 'BLOCKED'; hasil.catatan.push(`token akun ${k.akun} belum tersedia`); semua.push(hasil); console.log('⏸', k.id, 'BLOCKED (token)'); continue }
  const { ctx, page, galat } = await bukaKonteks(b, k.akun, k.id)
  const S = perekam(k.id, page, [])
  const U = buatU(page, S, hasil)
  await S.cap(`UAT ${k.id} · ${k.judul}`, `${k.peran} · ${k.modul}`)
  try { await k.jalan(U) } catch (e) { hasil.langkah.push({ ok: false, t: 'galat skrip: ' + String(e.message).split('\n')[0] }) }
  await S.jeda(600)
  hasil.galat = galat.slice()
  const berat = galat.filter((g) => g.s === 'JS' || g.s >= 500 || (!k.id.match(/^(SEC|VAL|PRV)/) && (g.s === 401 || g.s === 403)))
  const gagalLangkah = hasil.langkah.filter((l) => !l.ok)
  hasil.status = gagalLangkah.length || berat.length ? 'FAIL' : 'PASS'
  if (berat.length) hasil.catatan.push('galat: ' + berat.map((g) => `${g.s} ${g.m} ${g.p}`).join('; '))
  if (hasil.status === 'FAIL') {
    const alasan = [...gagalLangkah.map((l) => l.t), ...berat.map((g) => `${g.s} ${g.m} ${g.p}`)].slice(0, 3).join(' · ')
    await page.evaluate(() => { const c = document.getElementById('__demo_cap'); if (c) c.style.background = 'rgba(180,35,24,.95)' }).catch(() => {})
    await S.cap(`GAGAL ${k.id} · ${k.judul}`, alasan.slice(0, 220)); await S.jeda(3500)
    await page.screenshot({ path: path.join(OUT, 'video', `${k.id}.png`) }).catch(() => {})
  }
  hasil.durasiDetik = Math.round((Date.now() - mulai) / 1000)
  // token bisa diputar server (pindah tampilan, penyegaran). Ambil token terbaru bila perannya sama, supaya kasus berikut tetap jalan.
  if (k.akun) {
    const baru = await page.evaluate(() => sessionStorage.getItem('ewi.token')).catch(() => null)
    if (baru && baru !== TOK[k.akun]) {
      const peran = (t) => { try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).role } catch { return null } }
      if (peran(baru) === peran(TOK[k.akun])) { TOK[k.akun] = baru; fs.writeFileSync(TOKFILE, JSON.stringify(TOK, null, 2), { mode: 0o600 }); console.log('↻', k.id, `token ${k.akun} diperbarui`) }
      else { TOK[k.akun] = baru; fs.writeFileSync(TOKFILE, JSON.stringify(TOK, null, 2), { mode: 0o600 }); console.log('⚠', k.id, `token ${k.akun} diputar ke peran ${peran(baru)}; disimpan`) }
    }
  }
  const tabLain = ctx.pages().filter((pg) => pg !== page).map((pg) => pg.video()).filter(Boolean)
  const vid = page.video(); await ctx.close()
  const src = await vid.path(); fs.renameSync(src, path.join(OUT, 'video', `${k.id}.webm`))
  // Video tab baru (mis. alur EliteMentor) disimpan sebagai <ID>-tab<n>.webm
  for (const [i, v] of tabLain.entries()) { const t = await v.path().catch(() => null); if (t && fs.existsSync(t)) fs.renameSync(t, path.join(OUT, 'video', `${k.id}-tab${i + 1}.webm`)) }
  fs.rmSync(path.join(OUT, '_mentah', k.id), { recursive: true, force: true })
  semua.push(hasil)
  console.log(hasil.status === 'PASS' ? '✓' : '✗', k.id, hasil.status, hasil.status === 'FAIL' ? '— ' + [...gagalLangkah.map((l) => l.t), ...berat.map((g) => `${g.s} ${g.p}`)].join(' | ').slice(0, 300) : '')
  const gabung = [...lama.filter((x) => !semua.some((y) => y.id === x.id)), ...semua]
  fs.writeFileSync(fileHasil, JSON.stringify(gabung, null, 2))
}
await b.close()
console.log(`selesai: ${semua.filter((h) => h.status === 'PASS').length} PASS, ${semua.filter((h) => h.status === 'FAIL').length} FAIL, ${semua.filter((h) => h.status === 'BLOCKED').length} BLOCKED`)
// Gerbang rilis (keputusan user 10 Des): kode keluar 1 bila ada FAIL/BLOCKED, atau run penuh tidak menjalankan semua kasus
const lulus = semua.filter((h) => h.status === 'PASS').length
if (lulus !== semua.length || (!PILIH.length && semua.length !== KASUS.length)) process.exitCode = 1
