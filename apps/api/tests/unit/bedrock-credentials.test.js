// Kredensial Bedrock terpisah (keputusan user 30 Nov 11.41 WIB): AI prod memakai akun AWS management sementara,
// KMS dan SES tetap di akun ELGOS. Pasangan BEDROCK_ACCESS_KEY_ID/BEDROCK_SECRET_ACCESS_KEY hanya untuk klien Bedrock.
const { loadConfig } = require('../../src/config/env');
const { bedrockClientOptions } = require('../../src/ai/bedrock-provider');

const base = { NODE_ENV: 'test', EWI_JWT_SECRET: 'x'.repeat(40), AI_PROVIDER: 'bedrock', BEDROCK_MODEL_ID: 'anthropic.model-uji' };

describe('kredensial Bedrock terpisah', () => {
  it('kosong: credentials null, klien memakai rantai bawaan SDK', () => {
    const ai = loadConfig(base).ai;
    expect(ai.credentials).toBeNull();
    expect(bedrockClientOptions(ai)).toEqual({ region: 'ap-southeast-1', maxAttempts: 3 });
  });

  it('keduanya diisi: hanya klien Bedrock memakai pasangan itu', () => {
    const cfg = loadConfig({ ...base, BEDROCK_ACCESS_KEY_ID: 'AKIAUJI', BEDROCK_SECRET_ACCESS_KEY: 'rahasia-uji', AWS_ACCESS_KEY_ID: 'AKIALAIN' });
    expect(bedrockClientOptions(cfg.ai)).toEqual({ region: 'ap-southeast-1', maxAttempts: 3, credentials: { accessKeyId: 'AKIAUJI', secretAccessKey: 'rahasia-uji' } });
  });

  it.each([
    [{ BEDROCK_ACCESS_KEY_ID: 'AKIAUJI' }],
    [{ BEDROCK_SECRET_ACCESS_KEY: 'rahasia-uji' }],
  ])('hanya satu diisi: boot ditolak (%o)', (extra) => {
    expect(() => loadConfig({ ...base, ...extra })).toThrow(/BEDROCK_ACCESS_KEY_ID dan BEDROCK_SECRET_ACCESS_KEY/);
  });

  it('nilai spasi saja dianggap kosong', () => {
    expect(loadConfig({ ...base, BEDROCK_ACCESS_KEY_ID: '  ', BEDROCK_SECRET_ACCESS_KEY: '' }).ai.credentials).toBeNull();
  });

  it('rahasia tidak ikut terlihat bila konfigurasi AI dicetak', () => {
    const ai = loadConfig({ ...base, BEDROCK_ACCESS_KEY_ID: 'AKIAUJI', BEDROCK_SECRET_ACCESS_KEY: 'rahasia-uji' }).ai;
    expect(JSON.stringify(ai)).not.toMatch(/rahasia-uji/);
  });
});

// Biaya AI di akun management dialokasikan ke ELGOS lewat application inference profile bertag (thread infra 30 Nov).
// ARN tidak memuat awalan global./apac., jadi cakupan pemrosesan dinyatakan lewat BEDROCK_PROFILE_SCOPE.
describe('ARN application inference profile', () => {
  const arn = 'arn:aws:bedrock:ap-southeast-1:123456789012:application-inference-profile/abc123xyz';
  const withArn = { ...base, BEDROCK_MODEL_ID: arn };

  it('ARN tanpa BEDROCK_PROFILE_SCOPE ditolak', () => {
    expect(() => loadConfig(withArn)).toThrow(/BEDROCK_PROFILE_SCOPE/);
  });

  it('scope global butuh AI_ALLOW_GLOBAL_PROFILE=true', () => {
    expect(() => loadConfig({ ...withArn, BEDROCK_PROFILE_SCOPE: 'global' })).toThrow(/AI_ALLOW_GLOBAL_PROFILE=true/);
    const ai = loadConfig({ ...withArn, BEDROCK_PROFILE_SCOPE: 'global', AI_ALLOW_GLOBAL_PROFILE: 'true' }).ai;
    expect(ai).toMatchObject({ modelId: arn, processing: 'cross-region:global' });
  });

  it('scope apac dan in-region lolos tanpa opt-in', () => {
    expect(loadConfig({ ...withArn, BEDROCK_PROFILE_SCOPE: 'apac' }).ai.processing).toBe('cross-region:apac');
    expect(loadConfig({ ...withArn, BEDROCK_PROFILE_SCOPE: 'in-region' }).ai.processing).toBe('in-region:ap-southeast-1');
  });

  it('nilai scope lain ditolak', () => {
    expect(() => loadConfig({ ...withArn, BEDROCK_PROFILE_SCOPE: 'us' })).toThrow(/BEDROCK_PROFILE_SCOPE harus global, apac, atau in-region/);
  });

  it('region ARN harus sama dengan BEDROCK_REGION', () => {
    const jakarta = 'arn:aws:bedrock:ap-southeast-3:123456789012:application-inference-profile/abc123xyz';
    expect(() => loadConfig({ ...base, BEDROCK_MODEL_ID: jakarta, BEDROCK_PROFILE_SCOPE: 'apac' })).toThrow(/region ARN/);
  });

  it('BEDROCK_PROFILE_SCOPE tanpa ARN ditolak agar tidak menutupi awalan ID model', () => {
    expect(() => loadConfig({ ...base, BEDROCK_PROFILE_SCOPE: 'apac' })).toThrow(/hanya untuk ARN application-inference-profile/);
  });

  it('provider meneruskan ARN apa adanya ke Converse', async () => {
    const { createBedrockProvider } = require('../../src/ai/bedrock-provider');
    const sent = [];
    const client = { async send(cmd) { sent.push(cmd); return { output: { message: { content: [{ text: '{"text":"Apa?","options":[]}' }] } }, usage: {}, metrics: {} }; } };
    const ai = loadConfig({ ...withArn, BEDROCK_PROFILE_SCOPE: 'apac' }).ai;
    await createBedrockProvider(ai, { client }).limQuestion({ competency: null, competencies: [{ id: 'c', name: 'K', definition: null, indicators: [] }], kind: 'apply', position: 1, total: 3, turns: [] });
    expect(sent[0].input.modelId).toBe(arn);
  });
});

describe('review egm: ARN cacat, scope, dan jalur kunci ke klien', () => {
  it.each([
    'arn:aws-us-gov:bedrock:ap-southeast-1:123456789012:application-inference-profile/abc123',
    'arn:aws:bedrock:ap-southeast-1:12345:application-inference-profile/abc123',
    'arn:aws:bedrock:ap-southeast-1:123456789012:application-inference-profile/abc_123',
  ])('ARN application-inference-profile cacat ditolak (gagal tertutup): %s', (modelId) => {
    expect(() => loadConfig({ ...base, BEDROCK_MODEL_ID: modelId, BEDROCK_PROFILE_SCOPE: 'apac' })).toThrow(/format ARN application-inference-profile/);
  });

  it('scope tak sah hanya memberi satu galat yang jelas', () => {
    const arn = 'arn:aws:bedrock:ap-southeast-1:123456789012:application-inference-profile/abc123';
    let msg = '';
    try { loadConfig({ ...base, BEDROCK_MODEL_ID: arn, BEDROCK_PROFILE_SCOPE: 'us' }); } catch (e) { msg = e.message; }
    expect(msg).toMatch(/BEDROCK_PROFILE_SCOPE harus global, apac, atau in-region/);
    expect(msg).not.toMatch(/profil lintas region "us\."/);
  });

  it('scope huruf besar diterima', () => {
    const arn = 'arn:aws:bedrock:ap-southeast-1:123456789012:application-inference-profile/abc123';
    expect(loadConfig({ ...base, BEDROCK_MODEL_ID: arn, BEDROCK_PROFILE_SCOPE: 'APAC' }).ai.processing).toBe('cross-region:apac');
  });

  it('rahasia tidak muncul di util.inspect', () => {
    const util = require('node:util');
    const ai = loadConfig({ ...base, BEDROCK_ACCESS_KEY_ID: 'AKIAUJI', BEDROCK_SECRET_ACCESS_KEY: 'rahasia-uji' }).ai;
    expect(util.inspect(ai)).not.toMatch(/rahasia-uji/);
  });

  it('kunci sampai ke klien Bedrock lewat createAiProvider(config.ai)', () => {
    let opts;
    jest.isolateModules(() => {
      const sdk = require('@aws-sdk/client-bedrock-runtime');
      jest.spyOn(sdk, 'BedrockRuntimeClient').mockImplementation(function (o) { opts = o; this.send = async () => ({}); });
      const { createAiProvider } = require('../../src/ai');
      createAiProvider(loadConfig({ ...base, BEDROCK_ACCESS_KEY_ID: 'AKIAUJI', BEDROCK_SECRET_ACCESS_KEY: 'rahasia-uji' }).ai);
    });
    expect(opts).toMatchObject({ credentials: { accessKeyId: 'AKIAUJI', secretAccessKey: 'rahasia-uji' } });
  });
});
