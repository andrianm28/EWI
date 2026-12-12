'use strict';
// Label peran di layar (keputusan user 13 Des 2026, docs/designs/label-admin-platform-organisasi.md):
// eta_admin = "Admin Platform", tenant_admin = "Admin Organisasi"; kata "tenant" di teks layar = "organisasi".
// Kode peran, rute, flag, dan kode galat tetap.
const fs = require('fs');
const path = require('path');
const { VIEWS } = require('../../src/core/rbac/roles');
const { ROLE_LABELS } = require('../../src/modules/tenant-admin/access');
const { resolveView } = require('../../src/modules/assistant/views');

const ROOT = path.resolve(__dirname, '../../../..');

function files(dir, exts) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p, exts));
    else if (exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}

/** Buang komentar (JS/TS dan HTML) supaya catatan sejarah di kode tidak ikut dinilai. */
const stripComments = (src) => src
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

/** Literal string dan teks templat Vue: hanya yang berisi spasi (kalimat), bukan pengenal kode. */
function visibleTexts(src) {
  const s = stripComments(src);
  const out = [];
  for (const m of s.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`|>([^<>{}]+)</g)) {
    const t = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (t && /\S \S/.test(t)) out.push(t);
  }
  return out;
}

const ROLE_WORDS = /Super ?Admin|Admin [Tt]enant/;
// Kalimat yang memakai kata tenant; abaikan SQL dan pengenal (tenant_id, tenant-admin, tenant.id).
const TENANT_WORD = /(^|[\s(])[Tt]enant(?=$|[\s.,;:)])/;
const SQL = /\b(SELECT|FROM|WHERE|INSERT|UPDATE|JOIN|DELETE)\b/;
// Petunjuk untuk operator infra: ID di Terraform memang bernama tenant (spek §3.2).
const ALLOW = [/tenant UUID di Terraform/];

function offenders(list, pattern) {
  const hits = [];
  for (const f of list) {
    for (const t of visibleTexts(fs.readFileSync(f, 'utf8'))) {
      if (pattern.test(t) && !SQL.test(t) && !ALLOW.some((a) => a.test(t))) hits.push(`${path.relative(ROOT, f)}: ${t.trim().slice(0, 90)}`);
    }
  }
  return hits;
}

describe('label peran Admin Platform dan Admin Organisasi', () => {
  it('label tampilan API sama dengan web', () => {
    expect(VIEWS.super.label).toBe('Admin Platform');
    expect(VIEWS.admin.label).toBe('Admin Organisasi');
  });

  it('dropdown peran di Pengguna & peran', () => {
    expect(ROLE_LABELS.eta_admin).toBe('Admin Platform');
    expect(ROLE_LABELS.tenant_admin).toBe('Admin Organisasi');
  });

  it('asisten memakai label yang sama', () => {
    expect(resolveView('eta_admin')).toMatchObject({ roleLabel: 'Admin Platform', views: [{ key: 'super', label: 'Admin Platform' }] });
  });

  it('teks layar web tidak lagi memakai Super Admin, Admin Tenant, atau kata tenant', () => {
    const web = files(path.join(ROOT, 'apps/web/src'), ['.vue', '.ts']);
    expect(offenders(web, ROLE_WORDS)).toEqual([]);
    expect(offenders(web, TENANT_WORD)).toEqual([]);
  });

  it('pesan API yang tampil di layar tidak lagi memakai Super Admin atau Admin Tenant', () => {
    const api = files(path.join(ROOT, 'apps/api/src'), ['.js']);
    expect(offenders(api, ROLE_WORDS)).toEqual([]);
  });

  it('pesan API konsol platform, admin organisasi, dan onboarding memakai kata organisasi', () => {
    const rel = [
      'app.js', 'modules/platform/service.js', 'modules/platform/routes.js', 'modules/tenant-admin/index.js',
      'modules/tenant-admin/access.js', 'core/rbac/role-routes.js', 'core/tenant/onboarding.js',
    ].map((p) => path.join(ROOT, 'apps/api/src', p));
    expect(offenders(rel, TENANT_WORD)).toEqual([]);
  });
});
