// Sertifikat butir 1 (MoM UAT 23 Des, action item 10): langkah impor 5.4 "Sertifikat karyawan".
// Spek: docs/designs/sertifikat-kompetensi.md bagian 7.
const { getKind, KINDS } = require('../../src/modules/imports/kinds');
const { suggestMapping } = require('../../src/modules/imports/mapping');
const { IMPORT_STEPS } = require('../../src/modules/tenant-admin/import-steps');
const { FLAGS } = require('../../src/core/flags');

const kind = getKind('dna_certifications');
const people = [{ id: 'u-1', employeeId: 'E-1', email: 'a@x.test' }, { id: 'u-2', employeeId: 'E-2', email: 'b@x.test' }];
const ctx = (existing = []) => ({
  find: (row) => people.find((p) => p.employeeId === row.employeeId || p.email === row.email) || null,
  seen: new Set(),
  existing,
  today: '2026-12-31',
});
const row = (o = {}) => ({ employeeId: 'E-1', title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', passedAt: '2026-06-01', ...o });

describe('Sertifikat 5.4: jenis impor', () => {
  it('terdaftar di akhir KINDS, langkah 5.4 area dna, di balik flag dna.certifications, data karyawan', () => {
    expect(kind).toBeTruthy();
    expect(KINDS[KINDS.length - 1].key).toBe('dna_certifications');
    expect(IMPORT_STEPS.find((s) => s.no === '5.4')).toEqual({ no: '5.4', key: 'dna_certifications', areas: ['dna'] });
    expect(kind.flag).toBe(FLAGS.DNA_CERTIFICATIONS);
    expect(FLAGS.DNA_CERTIFICATIONS).toBe('dna.certifications');
    expect(kind.configData).toBe(false);
    expect(kind.submodules).toEqual(['dna']);
  });

  it('kolom sesuai permintaan: judul, penyelenggara, tanggal lulus, tanggal kedaluwarsa; tanpa kolom email tambahan', () => {
    const headers = kind.fields.map((f) => f.header);
    expect(headers).toEqual(['ID Karyawan', 'Email', 'Judul Sertifikasi', 'Penyelenggara', 'Tanggal Lulus', 'Tanggal Kedaluwarsa']);
    expect(kind.fields.filter((f) => f.required).map((f) => f.key)).toEqual(['title', 'issuer', 'passedAt']);
  });

  it('header bahasa sehari-hari HR dikenali', () => {
    const m = suggestMapping(['NIK', 'Nama Sertifikasi', 'Issued by', 'Tgl Lulus', 'Berlaku Sampai'], kind.fields);
    expect(m).toMatchObject({ employeeId: 'NIK', title: 'Nama Sertifikasi', issuer: 'Issued by', passedAt: 'Tgl Lulus', expiresAt: 'Berlaku Sampai' });
  });

  it('baris sah menjadi nilai siap simpan; kedaluwarsa kosong = tidak kedaluwarsa', () => {
    expect(kind.validate(row({ expiresAt: '01/06/2029' }), ctx())).toEqual({
      value: { userId: 'u-1', title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', passedAt: '2026-06-01', expiresAt: '2029-06-01' },
    });
    expect(kind.validate(row(), ctx()).value.expiresAt).toBeNull();
  });

  it.each([
    [{ title: '' }, 'Judul Sertifikasi wajib diisi'],
    [{ issuer: ' ' }, 'Penyelenggara wajib diisi'],
    [{ title: 'x'.repeat(201) }, 'Judul Sertifikasi paling banyak 200 karakter'],
    [{ passedAt: '' }, 'Tanggal Lulus wajib diisi'],
    [{ passedAt: '31/02/2026' }, 'Tanggal Lulus tidak valid'],
    [{ passedAt: '2027-01-05' }, 'Tanggal Lulus tidak boleh di masa depan'],
    [{ expiresAt: 'besok' }, 'Tanggal Kedaluwarsa tidak valid'],
    [{ expiresAt: '2026-05-01' }, 'Tanggal Kedaluwarsa tidak boleh sebelum Tanggal Lulus'],
    [{ employeeId: 'E-9' }, 'Karyawan tidak ditemukan di organisasi ini (impor Data Karyawan dulu)'],
    [{ employeeId: '' }, 'ID Karyawan atau Email wajib diisi'],
  ])('baris %j ditolak: %s', (o, msg) => {
    expect(kind.validate(row(o), ctx())).toEqual({ error: msg });
  });

  it('karyawan + judul + penyelenggara yang sama dua kali di berkas ditolak (tanpa beda huruf besar/kecil)', () => {
    const c = ctx();
    expect(kind.validate(row(), c).value).toBeTruthy();
    expect(kind.validate(row({ title: 'aws certified cloud practitioner ', issuer: 'AMAZON WEB SERVICES' }), c))
      .toEqual({ error: 'Karyawan dengan judul dan penyelenggara sertifikat yang sama muncul lebih dari sekali' });
    expect(kind.validate(row({ employeeId: 'E-2' }), c).value.userId).toBe('u-2');
  });

  it('sertifikat yang diunggah karyawan tidak ditimpa impor', () => {
    const c = ctx([{ userId: 'u-1', title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', source: 'upload' }]);
    expect(kind.validate(row(), c)).toEqual({ error: 'Sertifikat ini diunggah karyawan; ubah di layar sertifikat' });
    const c2 = ctx([{ userId: 'u-1', title: 'AWS Certified Cloud Practitioner', issuer: 'Amazon Web Services', source: 'import' }]);
    expect(kind.validate(row(), c2).value).toBeTruthy();
  });
});
