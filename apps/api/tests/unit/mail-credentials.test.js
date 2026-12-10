const util = require('util');
const { loadConfig } = require('../../src/config/env');

const base = { NODE_ENV: 'production', EWI_JWT_SECRET: 'x'.repeat(40), DATABASE_URL: 'postgres://x', MAIL_PROVIDER: 'ses', MAIL_FROM: 'a@b.c', ENCRYPTION_PROVIDER: 'kms', BEDROCK_MODEL_ID: 'anthropic.claude-test-v1:0' };

describe('SES dengan kunci terpisah dan configuration set (keputusan user 30 Nov 12.58 WIB)', () => {
  it('tanpa MAIL_ACCESS_KEY_ID/SECRET: tidak ada kredensial khusus, perilaku lama', () => {
    const { mail } = loadConfig(base);
    expect(mail.credentials).toBeNull();
    expect(mail.configurationSet).toBe('');
  });

  it('pasangan kunci dibaca (spasi dibuang) dan tidak ikut tercetak', () => {
    const { mail } = loadConfig({ ...base, MAIL_ACCESS_KEY_ID: ' AKIAMAIL ', MAIL_SECRET_ACCESS_KEY: ' rahasia-mail ' });
    expect(mail.credentials).toEqual({ accessKeyId: 'AKIAMAIL', secretAccessKey: 'rahasia-mail' });
    expect(JSON.stringify(mail)).not.toContain('rahasia-mail');
    expect(util.inspect(mail, { depth: 5 })).not.toContain('rahasia-mail');
  });

  it('hanya satu kunci diisi: konfigurasi ditolak', () => {
    expect(() => loadConfig({ ...base, MAIL_ACCESS_KEY_ID: 'AKIAMAIL' })).toThrow(/MAIL_ACCESS_KEY_ID dan MAIL_SECRET_ACCESS_KEY harus diisi keduanya/);
    expect(() => loadConfig({ ...base, MAIL_SECRET_ACCESS_KEY: 'x' })).toThrow(/harus diisi keduanya/);
  });

  it('MAIL_CONFIGURATION_SET dibaca; nama tidak sah ditolak', () => {
    expect(loadConfig({ ...base, MAIL_CONFIGURATION_SET: ' elgos-prod ' }).mail.configurationSet).toBe('elgos-prod');
    expect(() => loadConfig({ ...base, MAIL_CONFIGURATION_SET: 'elgos prod' })).toThrow(/MAIL_CONFIGURATION_SET/);
    expect(() => loadConfig({ ...base, MAIL_CONFIGURATION_SET: 'a'.repeat(65) })).toThrow(/MAIL_CONFIGURATION_SET/);
  });
});

describe('klien SES memakai kunci terpisah dan meneruskan ConfigurationSetName', () => {
  function withSesSpy(fn) {
    jest.isolateModules(() => {
      const sdk = require('@aws-sdk/client-sesv2');
      const sent = [];
      const ctor = jest.spyOn(sdk, 'SESv2Client').mockImplementation((opts) => ({ opts, send: async (cmd) => { sent.push(cmd.input); } }));
      const { createMailer } = require('../../src/integrations/mailer');
      fn({ createMailer, ctor, sent });
    });
  }

  it('dengan kunci + configuration set', async () => {
    let p;
    withSesSpy(({ createMailer, ctor, sent }) => {
      const { mail } = loadConfig({ ...base, MAIL_REGION: 'ap-southeast-1', MAIL_ACCESS_KEY_ID: 'AKIAMAIL', MAIL_SECRET_ACCESS_KEY: 's', MAIL_CONFIGURATION_SET: 'elgos-prod' });
      const m = createMailer(mail);
      expect(ctor).toHaveBeenCalledWith({ region: 'ap-southeast-1', credentials: { accessKeyId: 'AKIAMAIL', secretAccessKey: 's' } });
      p = m.send({ to: 'x@eliteacademy.id', subject: 'S', text: 'T' }).then(() => {
        expect(sent[0].ConfigurationSetName).toBe('elgos-prod');
      });
    });
    await p;
  });

  it('tanpa kunci dan tanpa configuration set: opsi klien dan perintah seperti sebelumnya', async () => {
    let p;
    withSesSpy(({ createMailer, ctor, sent }) => {
      const { mail } = loadConfig({ ...base, MAIL_REGION: 'ap-southeast-1' });
      const m = createMailer(mail);
      expect(ctor).toHaveBeenCalledWith({ region: 'ap-southeast-1' });
      p = m.send({ to: 'x@eliteacademy.id', subject: 'S', text: 'T' }).then(() => {
        expect(sent[0]).not.toHaveProperty('ConfigurationSetName');
      });
    });
    await p;
  });
});

describe('sesClientOptions', () => {
  const { sesClientOptions } = require('../../src/integrations/mailer');
  it('menyalin kunci ke objek baru; tanpa kunci hanya region', () => {
    const credentials = Object.freeze({ accessKeyId: 'A', secretAccessKey: 'S' });
    const opts = sesClientOptions({ region: 'ap-southeast-1', credentials });
    expect(opts).toEqual({ region: 'ap-southeast-1', credentials: { accessKeyId: 'A', secretAccessKey: 'S' } });
    expect(opts.credentials).not.toBe(credentials);
    expect(sesClientOptions({ region: 'ap-southeast-1', credentials: null })).toEqual({ region: 'ap-southeast-1' });
  });
});
