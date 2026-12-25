'use strict';
// RV-1.14: argumen skrip profil flag ditolak sebelum menyentuh database (spek bagian 6 dan 9).
const { parseArgs, formatReport } = require('../../scripts/flag-profile');

describe('parseArgs', () => {
  test('bandingkan', () => {
    expect(parseArgs(['bandingkan', 'tahap-ukur', 'elitery', '--json'])).toMatchObject({ cmd: 'bandingkan', profil: 'tahap-ukur', slug: 'elitery', json: true });
  });

  test('terapkan --periksa tidak butuh --oleh atau --konfirmasi', () => {
    expect(parseArgs(['terapkan', 'tahap-ukur', 'elitery', '--periksa'])).toMatchObject({ cmd: 'terapkan', periksa: true });
  });

  test('terapkan sungguhan wajib --oleh dan --konfirmasi yang sama dengan slug', () => {
    expect(() => parseArgs(['terapkan', 'tahap-ukur', 'elitery'])).toThrow('--oleh');
    expect(() => parseArgs(['terapkan', 'tahap-ukur', 'elitery', '--oleh', 'Andrian'])).toThrow('--konfirmasi');
    expect(() => parseArgs(['terapkan', 'tahap-ukur', 'elitery', '--oleh', 'Andrian', '--konfirmasi', 'uat'])).toThrow('--konfirmasi');
    expect(parseArgs(['terapkan', 'tahap-ukur', 'elitery', '--oleh', 'Andrian', '--konfirmasi', 'elitery']))
      .toMatchObject({ cmd: 'terapkan', periksa: false, oleh: 'Andrian', konfirmasi: 'elitery' });
  });

  test('review diff: opsi bernilai tanpa nilai ditolak, bukan menelan opsi berikutnya', () => {
    expect(() => parseArgs(['terapkan', 'tahap-ukur', 'elitery', '--oleh', '--periksa'])).toThrow('--oleh butuh nilai');
    expect(() => parseArgs(['terapkan', 'tahap-ukur', 'elitery', '--periksa', '--konfirmasi'])).toThrow('--konfirmasi butuh nilai');
  });

  test('perintah, profil, atau opsi yang tidak dikenal ditolak', () => {
    expect(() => parseArgs([])).toThrow('Pakai:');
    expect(() => parseArgs(['hapus', 'tahap-ukur', 'elitery'])).toThrow('Pakai:');
    expect(() => parseArgs(['bandingkan', 'produksi', 'elitery'])).toThrow('Profil flag tidak dikenal');
    expect(() => parseArgs(['bandingkan', 'tahap-ukur', 'elitery', '--paksa'])).toThrow('Opsi tidak dikenal: --paksa');
  });
});

describe('formatReport', () => {
  test('baris beda, kunci lama, dan modul tanpa hak akses tertulis jelas', () => {
    const text = formatReport({
      slug: 'elitery', profil: 'tahap-ukur', sesuai: false, peringatan: [],
      rows: [{ key: 'assistant', profil: false, tenant: true, killSwitch: false, efektif: true, sama: false }],
      beda: [{ key: 'assistant', profil: false, tenant: true, killSwitch: false, efektif: true, sama: false }],
      tidakDikenal: ['flag.lama'], tanpaHakAkses: ['module.ina'],
    });
    expect(text).toContain('Profil tahap-ukur vs tenant elitery: BERBEDA');
    expect(text).toContain('assistant');
    expect(text).toContain('flag.lama');
    expect(text).toContain('module.ina');
  });
});
