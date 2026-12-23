'use strict';
// UI ringkas versi D (docs/designs/ui-ringkas-versi-d.md bagian 2): flag tampilan per tenant, default mati, bukan flag demo.
const { FLAGS, createFlagService } = require('../../src/core/flags');
const { DEMO_FLAGS } = require('../../scripts/demo-flags');

describe('flag ui.ringkas', () => {
  test('terdaftar dengan kunci ui.ringkas', () => {
    expect(FLAGS.UI_RINGKAS).toBe('ui.ringkas');
  });

  test('default mati untuk tenant tanpa pengaturan', async () => {
    const flags = createFlagService({ getTenantFlags: async () => ({}) });
    expect(await flags.isEnabled('t1', 'ui.ringkas')).toBe(false);
    expect((await flags.all('t1'))['ui.ringkas']).toBe(false);
  });

  test('tidak dinyalakan di tenant demo (uji ulang dan panduan UAT memakai tampilan lama)', () => {
    expect(DEMO_FLAGS).not.toContain('ui.ringkas');
  });
});
