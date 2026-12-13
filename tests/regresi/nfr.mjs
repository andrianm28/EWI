// NFR-01 lebar ponsel, NFR-02 waktu muat, NFR-03 nama aksesibel tombol/tautan. Pakai: node nfr.mjs BASE tok.json hasil-dir
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
const [BASE, TOKF, OUT] = process.argv.slice(2)
fs.mkdirSync(path.join(OUT, 'video'), { recursive: true }) // regresi 8 Des T-06: folder hasil baru tidak lagi galat ENOENT
const TOK = JSON.parse(fs.readFileSync(TOKF, 'utf8'))
const LAYAR = { hr: ['/dashboard', '/tna', '/lib', '/ld', '/lim', '/cp'], spv: ['/dashboard', '/tna', '/ina'], learner: ['/my', '/li'], admin: ['/admin/pengguna'], eta: ['/tenants'] }
const b = await chromium.launch()
const r1 = [], r2 = [], r3 = []
for (const [akun, rute] of Object.entries(LAYAR)) {
  if (!TOK[akun]) continue
  for (const lebar of [390, 1440]) {
    const ctx = await b.newContext({ viewport: { width: lebar, height: lebar === 390 ? 844 : 900 }, locale: 'id-ID', ...(lebar === 390 ? { recordVideo: { dir: path.join(OUT, '_nfr'), size: { width: 390, height: 844 } } } : {}) })
    await ctx.addInitScript((t) => { if (!sessionStorage.getItem('ewi.token')) sessionStorage.setItem('ewi.token', t) }, TOK[akun])
    const p = await ctx.newPage()
    for (const r of rute) {
      const t0 = Date.now()
      await p.goto(BASE + r, { waitUntil: 'load' }); await p.locator('h1').first().waitFor({ timeout: 15000 }).catch(() => {})
      const ms = Date.now() - t0
      await p.waitForTimeout(700)
      if (lebar === 390) {
        const sw = await p.evaluate(() => document.documentElement.scrollWidth)
        r1.push({ akun, r, sw, ok: sw <= 392 })
        if (sw > 392) await p.screenshot({ path: path.join(OUT, 'video', `NFR-01-${akun}${r.replace(/\//g, '_')}.png`) })
      } else {
        r2.push({ akun, r, ms, ok: ms < 3000 })
        const tanpaNama = await p.evaluate(() => [...document.querySelectorAll('button, a[href], [role=button], input, select, textarea')].filter((e) => e.offsetParent !== null && !e.closest('#__demo_cap,#__uat_log')).filter((e) => {
          const n = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('title') || e.value || (e.labels && e.labels[0] && e.labels[0].innerText) || e.getAttribute('placeholder') || (e.id && document.querySelector(`[aria-labelledby~="${e.id}"]`)) || '').toString().trim()
          return !n && !e.getAttribute('aria-labelledby')
        }).map((e) => e.outerHTML.slice(0, 90)))
        r3.push({ akun, r, n: tanpaNama.length, contoh: tanpaNama.slice(0, 2), ok: tanpaNama.length === 0 })
      }
    }
    const v = p.video(); await ctx.close()
    if (v) fs.renameSync(await v.path(), path.join(OUT, 'video', `NFR-01-${akun}.webm`))
  }
}
await b.close()
const H = new Date().toISOString()
const fmt = (a, f) => a.filter((x) => !x.ok).map(f).join('; ')
const timpaF = path.join(OUT, 'timpa.json'); const timpa = fs.existsSync(timpaF) ? JSON.parse(fs.readFileSync(timpaF, 'utf8')) : {}
timpa['NFR-01'] = { status: r1.every((x) => x.ok) ? 'PASS' : 'FAIL', catatan: `${r1.filter((x) => x.ok).length}/${r1.length} layar di 390 px tanpa gulir horizontal.` + (r1.some((x) => !x.ok) ? ' Melebar: ' + fmt(r1, (x) => `${x.akun} ${x.r} (${x.sw}px)`) : ''), video: 'video/NFR-01-hr.mp4', waktu: H.slice(0, 10) }
const ms = r2.map((x) => x.ms).sort((a, b) => a - b)
timpa['NFR-02'] = { status: r2.every((x) => x.ok) ? 'PASS' : 'FAIL', catatan: `${r2.filter((x) => x.ok).length}/${r2.length} halaman termuat < 3 detik lewat URL publik (median ${ms[Math.floor(ms.length / 2)]} ms, maks ${ms[ms.length - 1]} ms).` + (r2.some((x) => !x.ok) ? ' Lambat: ' + fmt(r2, (x) => `${x.akun} ${x.r} ${x.ms} ms`) : ''), waktu: H.slice(0, 10) }
timpa['NFR-03'] = { status: r3.every((x) => x.ok) ? 'PASS' : 'FAIL', catatan: `${r3.filter((x) => x.ok).length}/${r3.length} layar: semua kontrol terlihat punya nama aksesibel.` + (r3.some((x) => !x.ok) ? ' Tanpa nama: ' + fmt(r3, (x) => `${x.akun} ${x.r} ${x.n} kontrol, mis. ${x.contoh[0]}`) : '') + ' Navigasi keyboard penuh belum diuji manual.', waktu: H.slice(0, 10) }
fs.writeFileSync(timpaF, JSON.stringify(timpa, null, 2))
console.log(JSON.stringify({ n1: timpa['NFR-01'], n2: timpa['NFR-02'], n3: timpa['NFR-03'] }, null, 1))
if (['NFR-01', 'NFR-02', 'NFR-03'].some((k) => timpa[k].status !== 'PASS')) process.exitCode = 1 // gerbang rilis 10 Des
