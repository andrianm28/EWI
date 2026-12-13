// Ambil JWT akun seed (seed:dev) lewat alur login link email yang sungguhan: minta link, baca token dari log API
// (MAIL_PROVIDER=log), verifikasi. Hanya untuk stack regresi sementara; tidak pernah dipakai di staging/prod.
// Pakai: node token.mjs <API_URL> <berkas-log-API> <keluaran tokens.json>
import fs from 'node:fs'

const [API, LOG, OUT] = process.argv.slice(2)
const AKUN = ['hr', 'spv', 'learner', 'dimas', 'admin', 'eta', 'pimpinan'].map((a) => [a, 'demo', `${a}@demo.test`])
  // Tenant acuan TNA (apps/api/scripts/seed-regresi-tna.js, kasus TNA-xx)
  .concat([['acuan-hr', 'acuan', 'hr@acuan.test'], ['acuan-spv', 'acuan', 'spv-a@acuan.test']])
  // Tenant uat dari DB kosong (apps/api/scripts/seed-uat-kosong.js, kasus UAT-xx)
  .concat(['hr', 'atasan', 'k1', 'k2'].map((a) => [`uat-${a}`, 'uat', `${a}@uat.test`]))
const jeda = (ms) => new Promise((r) => setTimeout(r, ms))
// Batas laju link masuk 10 per IP per 15 menit (PK-16) lebih kecil dari jumlah akun suite. Stack sementara memakai
// TRUST_PROXY=loopback (jalankan.sh), jadi tiap akun mengirim alamat bayangan sendiri lewat X-Forwarded-For.
const post = (p, body, ip) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body) })

const tok = {}
for (const [i, [a, tenant, email]] of AKUN.entries()) {
  const ip = `10.99.0.${i + 1}`
  const r = await post('/api/auth/email-link', { tenant, email }, ip)
  if (!r.ok) throw new Error(`minta link ${email}: HTTP ${r.status}`)
  let token = null
  for (let i = 0; i < 20 && !token; i += 1) {
    await jeda(300)
    const log = fs.readFileSync(LOG, 'utf8')
    const potong = log.slice(log.lastIndexOf(email))
    token = (potong.match(/token=([A-Za-z0-9_-]+)/) || [])[1] || null
  }
  if (!token) throw new Error(`token link ${email} tidak ditemukan di log API`)
  const v = await post('/api/auth/email-link/verify', { token }, ip)
  const j = await v.json().catch(() => ({}))
  if (!v.ok || !j.token) throw new Error(`verifikasi ${email}: HTTP ${v.status}`)
  tok[a] = j.token
}
fs.writeFileSync(OUT, JSON.stringify(tok, null, 2), { mode: 0o600 })
console.log(`token: ${Object.keys(tok).length} akun`)
