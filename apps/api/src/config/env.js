'use strict';
// Konfigurasi dibaca sekali dan divalidasi saat boot. Tidak ada fallback untuk secret
// (keputusan B22: ELGOS punya secret & audience JWT sendiri, tanpa fallback hardcoded).
require('dotenv').config();
const { DEFAULT_PRICES: DEFAULT_VOICE_PRICES } = require('../voice/pricing');
const { voiceConsentCoversLocation, currentVoiceConsentVersion } = require('../core/consent');

// Domain internal yang boleh menerima email dari staging bila MAIL_ALLOWED_DOMAINS kosong.
const STAGING_DEFAULT_MAIL_DOMAINS = Object.freeze(['eliteacademy.id', 'elitery.com']);

function loadConfig(env = process.env) {
  const errors = [];
  const secret = env.EWI_JWT_SECRET || '';
  if (secret.length < 32) errors.push('EWI_JWT_SECRET wajib diisi, minimal 32 karakter');
  if (env.SESSION_SECRET && secret === env.SESSION_SECRET) {
    errors.push('EWI_JWT_SECRET tidak boleh sama dengan SESSION_SECRET EliteMentor');
  }
  if (!env.DATABASE_URL && env.NODE_ENV !== 'test') errors.push('DATABASE_URL wajib diisi');
  const mailProvider = env.MAIL_PROVIDER || (env.NODE_ENV === 'test' ? 'memory' : 'log');
  if (!['ses', 'log', 'memory'].includes(mailProvider)) errors.push('MAIL_PROVIDER harus ses, log, atau memory');
  // R3-2: di produksi link masuk harus benar-benar terkirim, bukan ditulis ke log
  if (env.NODE_ENV === 'production' && mailProvider !== 'ses') errors.push('MAIL_PROVIDER=ses wajib di produksi');
  if (mailProvider === 'ses' && !env.MAIL_FROM) errors.push('MAIL_FROM wajib diisi untuk MAIL_PROVIDER=ses');
  // PK-07 / I-5 (PD-19 butir 1): staging hanya boleh mengirim email ke domain internal. Kosong di staging =
  // domain internal bawaan; '*' = tanpa batas (hanya untuk produksi, ditolak di staging).
  const appEnv = env.EWI_ENV || '';
  const mailCredentials = loadKeyPair(env, 'MAIL_ACCESS_KEY_ID', 'MAIL_SECRET_ACCESS_KEY', errors);
  const mailConfigurationSet = (env.MAIL_CONFIGURATION_SET || '').trim();
  if (mailConfigurationSet && !/^[A-Za-z0-9_-]{1,64}$/.test(mailConfigurationSet)) {
    errors.push('MAIL_CONFIGURATION_SET hanya boleh huruf, angka, _ dan -, maksimal 64 karakter');
  }
  let allowedDomains = (env.MAIL_ALLOWED_DOMAINS || '').split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  if (!allowedDomains.length && appEnv === 'staging') allowedDomains = [...STAGING_DEFAULT_MAIL_DOMAINS];
  if (allowedDomains.includes('*')) {
    if (appEnv === 'staging') errors.push("MAIL_ALLOWED_DOMAINS='*' tidak boleh di staging");
    allowedDomains = [];
  }
  // R2-3: enkripsi kolom per tenant. Produksi wajib KMS; dev/staging di luar KMS memakai kunci induk lokal dari env.
  const encProvider = env.ENCRYPTION_PROVIDER || 'local';
  if (!['local', 'kms'].includes(encProvider)) errors.push('ENCRYPTION_PROVIDER harus local atau kms');
  if (env.NODE_ENV === 'production' && encProvider !== 'kms') errors.push('ENCRYPTION_PROVIDER=kms wajib di produksi');
  let localMasterKey = null;
  if (encProvider === 'local') {
    const raw = env.EWI_LOCAL_MASTER_KEY || '';
    localMasterKey = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : (raw ? Buffer.from(raw, 'base64') : null);
    if (localMasterKey && localMasterKey.length !== 32) errors.push('EWI_LOCAL_MASTER_KEY harus 32 byte (64 hex atau base64)');
    if (!localMasterKey) {
      // hanya test yang boleh tanpa kunci: kunci acak per proses (data uji dibuang setiap run)
      if (env.NODE_ENV === 'test') localMasterKey = require('crypto').randomBytes(32);
      else errors.push('EWI_LOCAL_MASTER_KEY wajib diisi untuk ENCRYPTION_PROVIDER=local (buat: openssl rand -hex 32)');
    }
  }
  // PK-16 / PD-10 ★B: di produksi semua login lewat link email. Login password hanya untuk dev/staging.
  const isProd = env.NODE_ENV === 'production';
  if (isProd && env.AUTH_PASSWORD_LOGIN === 'true') errors.push('AUTH_PASSWORD_LOGIN=true tidak diizinkan di produksi (PD-10)');
  // Keputusan user 19 Nov (PD-10 B): login lewat OTP link email. Sandi lokal hanya bila dinyalakan eksplisit di dev/uji.
  const allowLocalLogin = !isProd && envFlag(env.AUTH_PASSWORD_LOGIN, false);
  const etaAdminEmails = (env.ETA_ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (etaAdminEmails.some((e) => !/^[^@\s]+@[^@\s]+$/.test(e))) errors.push('ETA_ADMIN_EMAILS berisi alamat email yang tidak valid');
  const trustProxy = parseTrustProxy(env.TRUST_PROXY);
  if (trustProxy === undefined) errors.push('TRUST_PROXY harus angka jumlah hop, true/false, atau daftar alamat');
  const uploadMaxMb = Number(env.EWI_UPLOAD_MAX_MB || 25);
  if (!Number.isFinite(uploadMaxMb) || uploadMaxMb < 1 || uploadMaxMb > 200) errors.push('EWI_UPLOAD_MAX_MB harus angka 1 sampai 200');
  const ai = loadAiConfig(env, errors);
  const voice = loadVoiceConfig(env, errors);
  if (errors.length) {
    const err = new Error(`Konfigurasi tidak valid:\n- ${errors.join('\n- ')}`);
    err.code = 'CONFIG_INVALID';
    throw err;
  }
  return Object.freeze({
    nodeEnv: env.NODE_ENV || 'development',
    port: Number(env.PORT || 4100),
    databaseUrl: env.DATABASE_URL,
    dbSchema: env.DB_SCHEMA || 'ewi',
    // Daftar organisasi di halaman login. Hanya untuk dev/staging: di produksi daftar klien tidak boleh terbuka publik.
    loginTenantPicker: env.LOGIN_TENANT_PICKER === 'true',
    // Masukan demo 2 Des: kode perusahaan bawaan di halaman login, supaya pengguna cukup mengisi email (kolom disembunyikan)
    loginDefaultTenant: (env.LOGIN_DEFAULT_TENANT || '').trim() || null,
    // PK-06: penyedia AI teks. stub = tiruan deterministik (test/dev), bedrock = Amazon Bedrock (PD-1 A, PD-2 A)
    aiProvider: ai.provider,
    ai,
    // B19: suara live (Gemini Live di Vertex AI). Kunci SA hanya dibaca dari berkas, tidak disimpan di config.
    voice,
    corsOrigin: (env.CORS_ORIGIN || '').split(',').filter(Boolean),
    elitementor: Object.freeze({
      baseUrl: env.ELITEMENTOR_API_URL || '',
      tokenUrl: env.ELITEMENTOR_TOKEN_URL || '',
      clientId: env.ELITEMENTOR_CLIENT_ID || '',
      clientSecret: env.ELITEMENTOR_CLIENT_SECRET || '',
      webhookSecret: env.ELITEMENTOR_WEBHOOK_SECRET || '',
      // B7: penugasan course ke EliteMentor. Kontrak FR-EM belum final, jadi mati sampai dinyalakan dengan sengaja.
      assignmentsEnabled: env.ELITEMENTOR_ASSIGNMENTS_ENABLED === 'true',
    }),
    // EM-LTI (ADR 0003): ELGOS sebagai LTI 1.3 Platform. issuer default = APP_BASE_URL; kunci privat PEM/base64 PEM.
    lti: Object.freeze({
      issuer: (env.LTI_ISSUER || env.APP_BASE_URL || (env.CORS_ORIGIN || '').split(',')[0] || 'http://localhost:5174').replace(/\/+$/, ''),
      privateKey: env.ELGOS_LTI_PRIVATE_KEY || '',
    }),
    // Alamat web untuk link masuk (R3-2), mis. https://dev-elgos.eliteacademy.id
    appBaseUrl: (env.APP_BASE_URL || (env.CORS_ORIGIN || '').split(',')[0] || 'http://localhost:5174').replace(/\/$/, ''),
    encryption: Object.freeze({
      provider: encProvider,
      localMasterKey,
      kmsAliasPrefix: env.KMS_KEY_ALIAS_PREFIX || 'elgos-tenant',
      region: env.KMS_REGION || env.AWS_REGION || 'ap-southeast-3',
    }),
    // B14: folder berkas dokumentasi pelatihan (volume di VPS). Kosong = unggah dimatikan (API menjawab 501).
    uploads: Object.freeze({ dir: env.EWI_UPLOAD_DIR || '', maxBytes: Math.round(uploadMaxMb * 1024 * 1024) }),
    mail: Object.freeze(Object.defineProperty({
      provider: mailProvider,
      from: env.MAIL_FROM || '',
      region: env.MAIL_REGION || env.AWS_REGION || 'ap-southeast-3',
      // kosong = semua domain boleh (produksi, dev dengan MAIL_PROVIDER=log)
      allowedDomains: Object.freeze(allowedDomains),
      // ConfigurationSetName SES (tag Project=ELGOS untuk alokasi biaya); kosong = tidak dikirim
      configurationSet: mailConfigurationSet,
    }, 'credentials', { value: mailCredentials, enumerable: false })),
    appEnv,
    db: Object.freeze({
      requireNonSuperuser: env.DB_REQUIRE_NON_SUPERUSER === 'true',
    }),
    auth: Object.freeze({
      // Login dengan sandi lokal: selalu mati di produksi; di luar produksi mati kecuali AUTH_PASSWORD_LOGIN diisi true
      localLogin: allowLocalLogin,
      // Admin ETA hanya boleh masuk bila emailnya ada di daftar ini. Di produksi daftar kosong = tidak ada Admin ETA.
      etaAdminEmails: Object.freeze(etaAdminEmails),
      etaAdminRequireList: isProd || etaAdminEmails.length > 0,
    }),
    // Express 'trust proxy' agar req.ip = IP klien di belakang nginx (dipakai batas laju per IP)
    trustProxy,
    jwt: Object.freeze({
      secret,
      audience: env.EWI_JWT_AUDIENCE || 'ewi',
      issuer: env.EWI_JWT_ISSUER || 'ewi-api',
      ttl: env.EWI_JWT_TTL || '8h',
    }),
  });
}

/** Nilai boolean dari env: 'true' / 'false', selain itu nilai bawaan. */
function envFlag(raw, fallback) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

/** TRUST_PROXY: kosong/false = mati, true, angka hop, atau daftar alamat/subnet. undefined = tidak valid. */
function parseTrustProxy(raw) {
  if (raw === undefined || raw === '' || raw === 'false') return false;
  if (raw === 'true') return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return list.every((s) => /^[0-9a-f:.]+(\/\d+)?$/i.test(s) || ['loopback', 'linklocal', 'uniquelocal'].includes(s)) ? list : undefined;
}

// PD-2b (user, 19 Nov 20.28 WIB): lokasi pemrosesan AI dipilih yang latensinya paling rendah ke Indonesia dan memenuhi
// spek. Urutan untuk teks: Jakarta (ap-southeast-3) bila model tersedia in-region, lalu Singapura (ap-southeast-1),
// lalu profil inferensi lintas region APAC (apac.), ditambah profil global. sejak 23 Nov (spek bagian 7). Profil lain
// (us., eu., ...) ditolak kecuali AI_ALLOW_CROSS_REGION=true.
// Bawaan BEDROCK_REGION Singapura karena Claude tidak tersedia in-region di Jakarta (docs/designs/pd-2b-bedrock-singapura.md).
const JAKARTA = 'ap-southeast-3';
const SINGAPORE = 'ap-southeast-1';
const DEFAULT_AI_REGIONS = [JAKARTA, SINGAPORE];
const PROFILE_PREFIX = /(?:^|inference-profile\/)(global|apac|us|us-gov|eu|au|in|jp|ca)\./i;
// Profil lintas region yang lolos tanpa AI_ALLOW_CROSS_REGION. global. juga di sini, tetapi hanya dengan opt-in
// AI_ALLOW_GLOBAL_PROFILE=true per lingkungan (keputusan user 24 Nov, review PR #8): global. bisa memproses prompt di
// luar APAC, jadi transfer lintas negara (UU PDP) harus selalu pilihan sadar di .env, bukan bawaan.
const DEFAULT_ALLOWED_PROFILES = ['apac', 'global'];
// Application inference profile (profil bertag untuk alokasi biaya, thread infra 30 Nov). ARN tidak memuat awalan
// global./apac., jadi cakupan pemrosesannya dinyatakan lewat BEDROCK_PROFILE_SCOPE dan diperiksa dengan aturan yang sama.
const APP_PROFILE_ARN = /^arn:aws:bedrock:([a-z0-9-]+):\d{12}:application-inference-profile\/[a-z0-9]+$/i;
const PROFILE_SCOPES = ['global', 'apac', 'in-region'];

function numberOr(raw, fallback, { min = 0 } = {}) {
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min ? n : NaN;
}

function loadAiConfig(env, errors) {
  const production = env.NODE_ENV === 'production';
  // Tiruan menjadi bawaan di luar produksi; produksi wajib model sungguhan.
  const provider = env.AI_PROVIDER || (production ? 'bedrock' : 'stub');
  if (!['stub', 'bedrock'].includes(provider)) errors.push('AI_PROVIDER harus stub atau bedrock');
  if (production && provider === 'stub') errors.push('AI_PROVIDER=stub tidak boleh di produksi (pakai bedrock)');
  const allowCrossRegion = env.AI_ALLOW_CROSS_REGION === 'true';
  const allowGlobalProfile = env.AI_ALLOW_GLOBAL_PROFILE === 'true';
  const allowedRegions = (env.AI_ALLOWED_REGIONS || DEFAULT_AI_REGIONS.join(',')).split(',').map((r) => r.trim()).filter(Boolean);
  const region = env.BEDROCK_REGION || SINGAPORE;
  const modelId = (env.BEDROCK_MODEL_ID || '').trim();
  const appProfile = modelId.match(APP_PROFILE_ARN);
  const scope = (env.BEDROCK_PROFILE_SCOPE || '').trim().toLowerCase();
  // ARN yang menyebut application-inference-profile tetapi tidak cocok pola ditolak (gagal tertutup), supaya profil
  // global tidak lolos sebagai in-region. Scope tak sah tidak dipakai sebagai awalan profil (satu galat saja).
  const malformedAppProfile = !appProfile && /application-inference-profile/i.test(modelId);
  const profile = appProfile
    ? (PROFILE_SCOPES.includes(scope) && scope !== 'in-region' ? scope : '')
    : ((modelId.match(PROFILE_PREFIX) || [])[1] || '').toLowerCase();
  const credentials = loadKeyPair(env, 'BEDROCK_ACCESS_KEY_ID', 'BEDROCK_SECRET_ACCESS_KEY', errors);
  let extraFields = null;
  if (provider === 'bedrock') {
    if (!modelId) errors.push('BEDROCK_MODEL_ID wajib diisi untuk AI_PROVIDER=bedrock (ID model Claude, lihat docs/ewi/ai-teks.md)');
    if (malformedAppProfile) {
      errors.push('BEDROCK_MODEL_ID tidak sesuai format ARN application-inference-profile: arn:aws:bedrock:<region>:<akun 12 digit>:application-inference-profile/<id alfanumerik>');
    } else if (appProfile) {
      if (!scope) errors.push('BEDROCK_PROFILE_SCOPE wajib diisi (global, apac, atau in-region) untuk ARN application-inference-profile');
      else if (!PROFILE_SCOPES.includes(scope)) errors.push('BEDROCK_PROFILE_SCOPE harus global, apac, atau in-region');
      if (appProfile[1].toLowerCase() !== region) errors.push(`region ARN application-inference-profile (${appProfile[1]}) harus sama dengan BEDROCK_REGION (${region})`);
    } else if (scope) {
      errors.push('BEDROCK_PROFILE_SCOPE hanya untuk ARN application-inference-profile; untuk ID model biasa cakupan dibaca dari awalannya');
    }
    if (!allowCrossRegion && !allowedRegions.includes(region)) {
      errors.push(`BEDROCK_REGION harus salah satu dari ${allowedRegions.join(', ')} (PD-2b)`);
    }
    if (!allowCrossRegion && profile && !DEFAULT_ALLOWED_PROFILES.includes(profile)) {
      const izin = DEFAULT_ALLOWED_PROFILES.map((p) => `${p}.`).join('/');
      errors.push(`BEDROCK_MODEL_ID memakai profil lintas region "${profile}."; PD-2b hanya mengizinkan model in-region Jakarta/Singapura atau profil ${izin} (global. dengan AI_ALLOW_GLOBAL_PROFILE=true)`);
    } else if (!allowCrossRegion && profile === 'global' && !allowGlobalProfile) {
      errors.push('BEDROCK_MODEL_ID memakai profil global. butuh opt-in: isi AI_ALLOW_GLOBAL_PROFILE=true di lingkungan ini (prompt bisa diproses di luar APAC; DPIA wajib sebelum data karyawan sungguhan)');
    }
    if (env.BEDROCK_EXTRA_FIELDS) {
      try { extraFields = JSON.parse(env.BEDROCK_EXTRA_FIELDS); } catch { errors.push('BEDROCK_EXTRA_FIELDS harus JSON yang valid'); }
    }
  }
  const nums = {
    maxQuestions: numberOr(env.AI_MAX_QUESTIONS, 8, { min: 1 }),
    timeoutMs: numberOr(env.AI_TIMEOUT_MS, 30000, { min: 1000 }),
    priceInputPerMTok: numberOr(env.AI_PRICE_INPUT_PER_MTOK, null),
    priceOutputPerMTok: numberOr(env.AI_PRICE_OUTPUT_PER_MTOK, null),
  };
  for (const [k, v] of Object.entries(nums)) if (Number.isNaN(v)) errors.push(`Nilai ${k} untuk AI tidak valid`);
  // Lokasi pemrosesan untuk log dan DPIA: in-region atau profil lintas region (mis. global)
  const processing = profile ? `cross-region:${profile}` : `in-region:${region}`;
  const out = { provider, region, modelId, extraFields, allowCrossRegion, allowGlobalProfile, allowedRegions, processing, ...nums };
  // Tidak enumerable supaya kunci rahasia tidak ikut tercetak bila konfigurasi AI di-log atau di-JSON-kan.
  Object.defineProperty(out, 'credentials', { value: credentials, enumerable: false });
  return Object.freeze(out);
}

/**
 * Pasangan access key opsional untuk satu klien AWS (Bedrock, SES). Keduanya diisi atau keduanya kosong;
 * kosong = null (rantai kredensial bawaan SDK). Hanya satu terisi = galat konfigurasi (gagal tertutup).
 * Bedrock dan SES sementara di akun AWS management (keputusan user 30 Nov 11.41 dan 12.58 WIB); KMS tetap di akun ELGOS.
 */
function loadKeyPair(env, idKey, secretKey, errors) {
  const accessKeyId = (env[idKey] || '').trim();
  const secretAccessKey = (env[secretKey] || '').trim();
  if (!accessKeyId && !secretAccessKey) return null;
  if (!accessKeyId || !secretAccessKey) {
    errors.push(`${idKey} dan ${secretKey} harus diisi keduanya atau dikosongkan keduanya`);
    return null;
  }
  return Object.freeze({ accessKeyId, secretAccessKey });
}

const VOICE_PROVIDERS = ['gemini-vertex', 'fake', 'none'];
const DEFAULT_VOICE_LOCATIONS = 'asia-south1,us-central1';
const MAX_VOICE_LOCATIONS = 2;
// Sama dengan limits.readyTimeoutMs bawaan sesi gateway (src/modules/voice/session.js)
const VOICE_READY_TIMEOUT_MS = 10000;

/** B19 bagian 9: penyedia suara. Bawaan fake di luar produksi, none (suara tidak tersedia) di produksi. */
function loadVoiceConfig(env, errors) {
  const production = env.NODE_ENV === 'production';
  const provider = env.VOICE_PROVIDER || (production ? 'none' : 'fake');
  if (!VOICE_PROVIDERS.includes(provider)) errors.push(`VOICE_PROVIDER harus ${VOICE_PROVIDERS.join(', ')}`);
  if (production && provider === 'fake') errors.push('VOICE_PROVIDER=fake tidak boleh di produksi (pakai gemini-vertex atau none)');
  // B19b (ADR 0005): daftar lokasi berurutan, yang berikutnya dipakai bila yang sebelumnya gagal sebelum sambungan siap.
  // Tabel lokasi Vertex 10 Des + smoke 25 Nov: gemini-3.8-live ada di asia-south1 dan us-central1, tidak di global/asia-southeast1.
  const locations = String(env.VOICE_LOCATION || DEFAULT_VOICE_LOCATIONS).split(',').map((l) => l.trim()).filter(Boolean);
  if (!locations.length) errors.push('VOICE_LOCATION tidak boleh kosong (mis. asia-south1,us-central1)');
  if (locations.length > MAX_VOICE_LOCATIONS) errors.push(`VOICE_LOCATION paling banyak ${MAX_VOICE_LOCATIONS} lokasi (utama, cadangan)`);
  if (new Set(locations).size !== locations.length) errors.push('VOICE_LOCATION memuat lokasi yang sama dua kali');
  if (locations.some((l) => !/^[a-z0-9-]+$/.test(l))) errors.push('VOICE_LOCATION hanya boleh huruf kecil, angka, tanda hubung, dan koma (mis. asia-south1,us-central1)');
  // Spek 4.5: endpoint global bisa memproses audio di region mana pun; harus dipilih sadar saat deploy.
  if (locations.includes('global') && env.VOICE_ALLOW_GLOBAL !== 'true') errors.push('VOICE_LOCATION=global perlu VOICE_ALLOW_GLOBAL=true (audio bisa diproses di luar Asia)');
  if (provider === 'gemini-vertex') {
    // Audio hanya boleh diproses di wilayah yang disebut teks persetujuan suara yang disetujui karyawan.
    const uncovered = locations.filter((l) => !voiceConsentCoversLocation('tna', l));
    if (uncovered.length) errors.push(`VOICE_LOCATION ${uncovered.join(', ')} tidak disebut teks persetujuan suara ${currentVoiceConsentVersion('tna')}; ganti teks dan versinya dulu (src/core/consent)`);
  }
  const attemptTimeoutMs = numberOr(env.VOICE_ATTEMPT_TIMEOUT_MS, 4000);
  if (Number.isNaN(attemptTimeoutMs) || attemptTimeoutMs < 1000 || attemptTimeoutMs > 8000
    || attemptTimeoutMs * Math.max(locations.length - 1, 0) >= VOICE_READY_TIMEOUT_MS) {
    errors.push(`VOICE_ATTEMPT_TIMEOUT_MS harus 1000-8000 dan x (jumlah lokasi - 1) di bawah batas siap ${VOICE_READY_TIMEOUT_MS} ms`);
  }
  const credentialsFile = env.GOOGLE_APPLICATION_CREDENTIALS || '';
  let project = env.GOOGLE_CLOUD_PROJECT || '';
  if (provider === 'gemini-vertex') {
    if (!credentialsFile) {
      errors.push('GOOGLE_APPLICATION_CREDENTIALS wajib diisi untuk VOICE_PROVIDER=gemini-vertex (path kunci service account di container)');
    } else {
      let key = null;
      try { key = JSON.parse(require('fs').readFileSync(credentialsFile, 'utf8')); } catch (e) {
        errors.push(`Berkas GOOGLE_APPLICATION_CREDENTIALS tidak bisa dibaca sebagai JSON (${e.code || 'format salah'})`);
      }
      if (key && (key.type !== 'service_account' || !key.client_email || !key.private_key)) {
        errors.push('Berkas GOOGLE_APPLICATION_CREDENTIALS bukan kunci service account (butuh type, client_email, private_key)');
      } else if (key && !project) project = key.project_id || '';
      if (key && !project) errors.push('GOOGLE_CLOUD_PROJECT wajib diisi bila kunci tidak memuat project_id');
    }
  }
  const model = env.VOICE_MODEL || 'gemini-3.8-live';
  // Harga bawaan per model (src/voice/pricing.js) supaya biaya tidak kosong; env VOICE_PRICE_* menimpa
  const dp = DEFAULT_VOICE_PRICES[model] || {};
  const price = (name, key) => numberOr(env[name], dp[key] ?? null);
  const nums = {
    silenceMs: numberOr(env.VOICE_SILENCE_MS, 1200, { min: 100 }),
    priceInputPerMTok: price('VOICE_PRICE_INPUT_PER_MTOK', 'priceInputPerMTok'),
    priceOutputPerMTok: price('VOICE_PRICE_OUTPUT_PER_MTOK', 'priceOutputPerMTok'),
    priceAudioInputPerMTok: price('VOICE_PRICE_AUDIO_INPUT_PER_MTOK', 'priceAudioInputPerMTok'),
    priceAudioOutputPerMTok: price('VOICE_PRICE_AUDIO_OUTPUT_PER_MTOK', 'priceAudioOutputPerMTok'),
  };
  for (const [k, v] of Object.entries(nums)) if (Number.isNaN(v)) errors.push(`Nilai ${k} untuk suara tidak valid`);
  return Object.freeze({
    provider, model, locations: Object.freeze(locations), attemptTimeoutMs, project, credentialsFile,
    voiceName: env.VOICE_NAME || '', ...nums,
  });
}

module.exports = { loadConfig, loadAiConfig, loadVoiceConfig, JAKARTA, SINGAPORE, STAGING_DEFAULT_MAIL_DOMAINS };
