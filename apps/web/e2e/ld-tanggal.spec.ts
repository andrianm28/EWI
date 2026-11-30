// P-D LD-10: parser tanggal Indonesia untuk form tambah pelatihan offline (fungsi murni, tanpa peramban).
import { test, expect } from '@playwright/test'
import { parseTanggal } from '../src/screens/b14-ld/tanggal'

test('parseTanggal menerima format mockup (nama bulan Indonesia) dan ISO', () => {
  expect(parseTanggal('20 Jan 2027')).toBe('2027-01-20')
  expect(parseTanggal('  20 januari 2027 ')).toBe('2027-01-20')
  expect(parseTanggal('1 Mei 2027')).toBe('2027-05-01')
  expect(parseTanggal('17 Agustus 2027')).toBe('2027-08-17')
  expect(parseTanggal('17 Agu 2027')).toBe('2027-08-17')
  expect(parseTanggal('17 Agt 2027')).toBe('2027-08-17')
  expect(parseTanggal('5 Okt 2027')).toBe('2027-10-05')
  expect(parseTanggal('24 Des 2026')).toBe('2026-12-24')
  expect(parseTanggal('5 Sept. 2027')).toBe('2027-09-05')
  expect(parseTanggal('2027-01-20')).toBe('2027-01-20')
  expect(parseTanggal('29 Feb 2028')).toBe('2028-02-29')
})

test('parseTanggal menolak tanggal yang tidak sah atau ambigu', () => {
  for (const s of ['', 'besok', '20 Jan', '20 Jan 27', '31 Feb 2027', '29 Feb 2027', '32 Jan 2027', '0 Jan 2027', '20 Janu 2027', '01/02', '20/13/2027', '2027-02-30', '20 Jan 2027 lagi',
    // triase review: format angka (hari/bulan ambigu) dan nama bulan Inggris ditolak
    '20/01/2027', '01/02/2027', '20-1-2027', '5 Oct 2027', '24 Dec 2026', '1 May 2027', '17 Aug 2027',
    // kunci bawaan objek bukan nama bulan
    '20 constructor 2027', '20 tostring 2027', '20 __proto__ 2027',
    // code-review Spec: ISO wajib dua digit, titik hanya setelah singkatan, tahun empat digit tanpa nol depan
    '2027-1-5', '20 januari. 2027', '20 Jan 0999', '0999-01-20', '20 Jan 0000'])
    expect(parseTanggal(s), s).toBeNull()
})
