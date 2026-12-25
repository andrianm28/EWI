'use strict';
// Uji ulang UAT 15 Des (persetujuan user): teks persetujuan wawancara TNA menyebut topik sesuai jenis gap -> versi v1.1,
// v1.0 dicabut sehingga karyawan menyetujui teks baru.
const { currentConsentVersion, isAcceptedConsentVersion } = require('../../src/core/consent');

describe('versi teks persetujuan TNA', () => {
  it('v1.1 berlaku, v1.0 tidak lagi diterima', () => {
    expect(currentConsentVersion('tna')).toBe('tna-consent-id-v1.1');
    expect(isAcceptedConsentVersion('tna', 'tna-consent-id-v1.1')).toBe(true);
    expect(isAcceptedConsentVersion('tna', 'tna-consent-id-v1.0')).toBe(false);
  });
});
