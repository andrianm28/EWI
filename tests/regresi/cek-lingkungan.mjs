// Cek baca-saja setelah deploy (gerbang rilis 10 Des): hanya GET publik, tanpa login, tanpa menulis data.
// Staging dan prod berisi data asli, jadi suite 110 kasus tidak dijalankan di sini (lihat README.md).
// Pakai: node cek-lingkungan.mjs <BASE_URL>   Kode keluar 1 bila ada cek wajib yang gagal.
const BASE = (process.argv[2] || '').replace(/\/+$/, '')
if (!/^https?:\/\//.test(BASE)) { console.error('Pakai: node cek-lingkungan.mjs <BASE_URL>'); process.exit(2) }

async function ambil(p) {
  const mulai = Date.now()
  try {
    const r = await fetch(BASE + p, { redirect: 'manual', signal: AbortSignal.timeout(15000) })
    return { status: r.status, ms: Date.now() - mulai, teks: await r.text(), tipe: r.headers.get('content-type') || '', hdr: r.headers }
  } catch (e) { return { status: 0, ms: Date.now() - mulai, teks: '', tipe: '', hdr: new Headers(), galat: e.name } }
}

const cek = []
const tambah = (nama, ok, catatan, wajib = true) => cek.push({ nama, ok, catatan, wajib })

const ready = await ambil('/api/ready')
tambah('API siap (database, enkripsi)', ready.status === 200 && /"status":"ready"/.test(ready.teks), `GET /api/ready ${ready.status}`)
const login = await ambil('/login')
tambah('Halaman masuk termuat', login.status === 200 && login.tipe.includes('text/html'), `GET /login ${login.status}, ${login.ms} ms`)
// runner GitHub (AS) ke VPS Indonesia: hanya peringatan; NFR-02 resmi diukur dari Jakarta (serah terima uji manusia)
tambah('Halaman masuk < 3 detik (NFR-02)', login.status === 200 && login.ms < 3000, `${login.ms} ms dari runner CI`, false)
tambah('Header keamanan (CSP)', !!login.hdr.get('content-security-policy'), login.hdr.get('content-security-policy') ? 'ada' : 'tidak ada', false)
const tanpaToken = await fetch(BASE + '/api/auth/me', { signal: AbortSignal.timeout(15000) }).then((r) => r.status).catch(() => 0)
tambah('API menolak tanpa login', tanpaToken === 401, `GET /api/auth/me tanpa token ${tanpaToken}`)
const jwks = await ambil('/api/lti/jwks')
let kunci = 0
try { kunci = JSON.parse(jwks.teks).keys.filter((k) => k.kty === 'RSA' && k.kid).length } catch { /* bukan JSON */ }
// LTI baru wajib setelah kunci diisi infra (runbook docs/designs/em-lti-platform.md §13); sebelum itu hanya peringatan
tambah('JWKS LTI EliteMentor', jwks.status === 200 && kunci > 0, `GET /api/lti/jwks ${jwks.status}, ${kunci} kunci RSA`, process.env.LTI_WAJIB === 'true')

for (const c of cek) console.log(`${c.ok ? '✓' : c.wajib ? '✗' : '!'} ${c.nama}: ${c.catatan}`)
if (process.env.GITHUB_STEP_SUMMARY) {
  const fs = await import('node:fs')
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`### Cek baca-saja ${BASE}`, '', ...cek.map((c) => `- ${c.ok ? '✅' : c.wajib ? '❌' : '⚠️'} ${c.nama}: ${c.catatan}`), ''].join('\n'))
}
if (cek.some((c) => c.wajib && !c.ok)) process.exitCode = 1
