'use strict';
// RV-1.14: profil flag tahap ukur dan uji ulang (spek docs/designs/rv-1-14-profil-flag.md bagian 5, 6, 9).
const { FLAGS } = require('../../src/core/flags');
const { loadProfile, validateProfile, compareProfile, WAJIB_MATI } = require('../../src/core/flags/profiles');

const SEBELAS = [
  'admin.tenant', 'auth.multi_role', 'dashboard.main', 'learner.home', 'module.dna', 'dna.development',
  'dna.dacum_package', 'module.tna', 'tna.gap_board', 'tna.interview_assignment', 'tna.interview_summary',
];
const TAMBAHAN_UJI_ULANG = [
  'tna.review_workspace', 'tna.review_per_employee', 'tna.catalog_fallback', 'module.li',
  'module.ina', 'ina.dashboard', 'ina.workflow', 'ina.evidence_file', 'ina.impact_interview',
  'em.lti', 'module.ld', 'promotion.recommendation', 'assistant', 'ui.alur_modul', 'uji.menu_terkunci', 'dashboard.people_first',
  'dna.certifications', 'tna.finding_basis',
  'dna.pareto', // UAT ketiga: wawancara kompetensi Pareto (spek pareto-wawancara-kompetensi.md)
];
const menyala = (p) => Object.keys(p.flag).filter((k) => p.flag[k].nilai).sort();
const known = Object.values(FLAGS);

/** Profil sah kecil untuk menguji validator: semua flag mati kecuali yang disebut. */
function profilUji(on = {}) {
  const flag = Object.fromEntries(known.map((k) => [k, { nilai: false, alasan: 'uji', pemilik: 'Andrian' }]));
  for (const [k, v] of Object.entries(on)) flag[k] = { ...flag[k], ...v };
  return { nama: 'uji', keterangan: 'uji', flag };
}

describe('profil di repo', () => {
  test('tahap ukur menyalakan tepat sebelas flag usulan Fable', () => {
    expect(menyala(loadProfile('tahap-ukur'))).toEqual([...SEBELAS].sort());
  });

  test('uji ulang = tahap ukur ditambah flag fungsi 6 sampai 9 dan perbaikan UAT ketiga (30 flag)', () => {
    expect(menyala(loadProfile('uji-ulang'))).toEqual([...SEBELAS, ...TAMBAHAN_UJI_ULANG].sort());
  });

  test.each(['tahap-ukur', 'uji-ulang'])('%s: setiap flag dikenal tercatat dengan nilai, alasan, pemilik, dan lolos validasi', (nama) => {
    const p = loadProfile(nama);
    expect(Object.keys(p.flag).sort()).toEqual([...known].sort());
    expect(validateProfile(p)).toEqual([]);
  });

  test.each(['tahap-ukur', 'uji-ulang'])('%s: ina.ai_verification dan voice.realtime mati', (nama) => {
    const p = loadProfile(nama);
    expect(p.flag['ina.ai_verification'].nilai).toBe(false);
    expect(p.flag['voice.realtime'].nilai).toBe(false);
  });

  test('uji ulang menulis ulang alasan flag yang berubah, bukan mewarisi alasan "mati" tahap ukur', () => {
    const ukur = loadProfile('tahap-ukur'); const ulang = loadProfile('uji-ulang');
    for (const k of TAMBAHAN_UJI_ULANG) expect(ulang.flag[k].alasan).not.toBe(ukur.flag[k].alasan);
  });

  test('profil tidak dikenal ditolak', () => {
    expect(() => loadProfile('produksi')).toThrow('Profil flag tidak dikenal: produksi');
    expect(() => loadProfile('../tahap-ukur')).toThrow('Profil flag tidak dikenal');
  });
});

describe('validateProfile', () => {
  test('daftar wajib mati', () => {
    expect([...WAJIB_MATI].sort()).toEqual(['ina.ai_verification', 'voice.realtime']);
  });

  test('flag tidak dikenal dan flag dikenal yang hilang', () => {
    const p = profilUji();
    p.flag['fitur.baru'] = { nilai: false, alasan: 'x', pemilik: 'y' };
    delete p.flag['assistant'];
    expect(validateProfile(p)).toEqual(expect.arrayContaining([
      'flag tidak dikenal: fitur.baru', 'flag tidak tercantum: assistant',
    ]));
  });

  test('nilai bukan boolean, alasan atau pemilik kosong', () => {
    const p = profilUji({ assistant: { nilai: 'ya' }, 'lang.en': { alasan: ' ' }, 'voice.tts': { pemilik: '' } });
    expect(validateProfile(p)).toEqual(expect.arrayContaining([
      'nilai assistant harus true atau false', 'alasan lang.en kosong', 'pemilik voice.tts kosong',
    ]));
  });

  test('flag wajib mati yang menyala ditolak', () => {
    const p = profilUji({ 'module.tna': { nilai: true }, 'voice.realtime': { nilai: true } });
    expect(validateProfile(p)).toContain('voice.realtime wajib mati di setiap profil');
    const q = profilUji({ 'module.ina': { nilai: true }, 'ina.dashboard': { nilai: true }, 'ina.ai_verification': { nilai: true } });
    expect(validateProfile(q)).toEqual(['ina.ai_verification wajib mati di setiap profil']);
  });

  test('prasyarat mati ditolak, termasuk promosi tanpa module.dna dan bukti berkas tanpa alur INA', () => {
    const p = profilUji({ 'promotion.recommendation': { nilai: true }, 'module.ina': { nilai: true }, 'ina.dashboard': { nilai: true }, 'ina.evidence_file': { nilai: true } });
    expect(validateProfile(p)).toEqual(expect.arrayContaining([
      'promotion.recommendation butuh module.dna menyala', 'ina.evidence_file butuh ina.workflow menyala',
    ]));
  });

  test('em.module_start butuh em.lti: pendaratan di modul hanya ada di peluncuran EliteMentor lewat LTI', () => {
    expect(validateProfile(profilUji({ 'em.module_start': { nilai: true } }))).toEqual(['em.module_start butuh em.lti menyala']);
    expect(validateProfile(profilUji({ 'em.lti': { nilai: true }, 'em.module_start': { nilai: true } }))).toEqual([]);
  });

  test('tna.new_module_options butuh tna.catalog_fallback dan module.li: tombolnya hanya ada di pilihan tanpa modul dan membuka Learning Intervention', () => {
    expect(validateProfile(profilUji({ 'module.tna': { nilai: true }, 'tna.new_module_options': { nilai: true } }))).toEqual([
      'tna.new_module_options butuh tna.catalog_fallback menyala', 'tna.new_module_options butuh module.li menyala',
    ]);
  });

  test('em.gap_mentor butuh em.lti dan em.module_start: gap dan pretest dibaca saat mentor membuka modul (em-gap-pretest.md E1)', () => {
    expect(validateProfile(profilUji({ 'em.lti': { nilai: true }, 'em.gap_mentor': { nilai: true } }))).toEqual(['em.gap_mentor butuh em.module_start menyala']);
    expect(validateProfile(profilUji({ 'em.lti': { nilai: true }, 'em.module_start': { nilai: true }, 'em.gap_mentor': { nilai: true } }))).toEqual([]);
  });
});

describe('compareProfile', () => {
  const p = profilUji({ 'module.tna': { nilai: true }, 'tna.gap_board': { nilai: true }, 'module.ina': { nilai: true }, 'ina.dashboard': { nilai: true } });

  test('baris kosong dibaca mati; beda, kill switch, kunci tak dikenal, dan modul tanpa hak akses dilaporkan', () => {
    const r = compareProfile(p, {
      tenantFlags: { 'module.tna': true, 'tna.gap_board': true, 'module.ina': true, 'ina.dashboard': true, assistant: true, 'fitur.lama': true },
      killSwitches: { 'tna.gap_board': true },
      products: ['tna'],
    });
    const row = (k) => r.rows.find((x) => x.key === k);
    expect(row('lang.en')).toEqual({ key: 'lang.en', profil: false, tenant: false, killSwitch: false, efektif: false, sama: true });
    expect(row('assistant')).toMatchObject({ profil: false, tenant: true, efektif: true, sama: false });
    expect(row('tna.gap_board')).toMatchObject({ profil: true, tenant: true, killSwitch: true, efektif: false, sama: false });
    expect(r.beda.map((x) => x.key).sort()).toEqual(['assistant', 'tna.gap_board']);
    expect(r.tidakDikenal).toEqual(['fitur.lama']);
    expect(r.tanpaHakAkses).toEqual(['module.ina']);
    expect(r.sesuai).toBe(false);
  });

  test('tenant sama dengan profil dan entitlement full_suite: sesuai', () => {
    const r = compareProfile(p, {
      tenantFlags: { 'module.tna': true, 'tna.gap_board': true, 'module.ina': true, 'ina.dashboard': true, 'lang.en': false },
      killSwitches: {}, products: ['full_suite'],
    });
    expect(r).toMatchObject({ beda: [], tidakDikenal: [], tanpaHakAkses: [], sesuai: true });
  });

  test('li, ld, dan lim hanya terbuka lewat full_suite', () => {
    const q = profilUji({ 'module.li': { nilai: true }, 'module.ld': { nilai: true } });
    const flags = { 'module.li': true, 'module.ld': true };
    expect(compareProfile(q, { tenantFlags: flags, killSwitches: {}, products: ['dna', 'tna', 'ina', 'cca'] }).tanpaHakAkses).toEqual(['module.ld', 'module.li']);
    expect(compareProfile(q, { tenantFlags: flags, killSwitches: {}, products: ['full_suite'] }).tanpaHakAkses).toEqual([]);
  });
});
