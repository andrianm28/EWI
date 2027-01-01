'use strict';
// Sesi wawancara AI (teks) yang dipakai DNA dan TNA. Suara (voice) di balik flag dan menyusul.
// Pertanyaan dan analisis memakai port AI (src/ai): Bedrock di produksi, tiruan (stub) di test/dev (PK-06).
// Setiap panggilan model dicatat di ai_usage_logs (R3-6). Analisis setelah sesi ditutup berjalan sebagai job
// terpisah (analysis.js, PK-14 / PD-13 ★A); hasil TNA berstatus draf sampai direview HR.
const express = require('express');
const { buildContext, aiContext, callAi } = require('./ai-calls');
const { requireRole, denyRoles, ROLES } = require('../../core/rbac');
const { scopeFor, inScope } = require('../../core/rbac/scope');
const { badRequest, forbidden, notFound, HttpError } = require('../../core/errors');
const { inviteExpiry, isExpired, extendedExpiry, parseExtendDays, OPEN_STATUSES, EXTEND_MAX_DAYS } = require('./invitation');
const { FLAGS, requireFlag } = require('../../core/flags');
const { MAX_INTERVIEW_RUNS_PER_GAP } = require('../tna/assignment');
const { createRateLimiter } = require('../../core/auth/rate-limit');
const { parseAfterTurnId, lastTurnId, staleTurn } = require('./turn-order');
const { needsReconsent, sessionConsent, reconsent, resultHeldError } = require('../../core/consent-texts/reconsent');
const { VOICE_CONSENT_KIND } = require('../voice/eligibility');
const { isImpactLabel } = require('./focus-impact');
const { MAX_RESTARTS, NOTE_MIN, NOTE_MAX, questionLimit, publicSummary, sessionView, listView, summaryStateOf, parseConfirmation } = require('./summary');
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// RV-1.4: untuk HR yang menutup wawancara karyawan, padahal teks yang disetujui karyawan itu tidak berlaku lagi
const EMPLOYEE_MUST_AGREE = 'Persetujuan karyawan untuk wawancara ini perlu diperbarui. Minta karyawan membuka wawancaranya dan menyetujui teks yang baru, lalu tutup lagi. Bila teks yang baru belum terbit, hubungi Admin Platform.';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function interviewRouter({ submodule, stores, ai, aiConfig = {}, audit, analysis, flags, voice = null, consentTexts }) {
  const r = express.Router();
  // Regresi staging 11 Des (SEC-10/SEC-12): ID sesi yang bukan UUID tidak diteruskan ke Postgres (galat tipe = 500).
  // Diperlakukan sama dengan sesi yang tidak ada, jadi tidak membocorkan apa pun.
  r.param('id', (req, res, next, id) => (UUID_RE.test(id) ? next() : next(notFound('Sesi wawancara tidak ditemukan'))));
  // B19: wawancara suara hanya untuk TNA, di balik flag voice.realtime dan penyedia suara deploy ini
  const voiceSupported = submodule === 'tna' && Boolean(flags && voice);
  const voiceEnabled = async (tenantId) => voiceSupported && flags.isEnabled(tenantId, FLAGS.VOICE_REALTIME);
  const voiceAvailable = async (tenantId) => voiceSupported && voice.available(tenantId);
  const stopVoice = (sessionId, reason) => (voice ? voice.registry.stop(sessionId, reason) : Promise.resolve(false));
  // B6: langkah ringkasan hanya untuk wawancara TNA (router ini juga dipakai DNA tanpa `flags`)
  const summarySupported = submodule === 'tna' && Boolean(flags);
  const summaryEnabled = async (tenantId) => summarySupported && flags.isEnabled(tenantId, FLAGS.TNA_INTERVIEW_SUMMARY);

  /** RV-1.4: jenis teks persetujuan sesi ini. Wawancara lama /api/dna/sessions tidak punya teks, jadi langkah persetujuannya tertutup. */
  const consentKind = (s) => (submodule !== 'tna' ? null : isImpactLabel(s.focusLabel) ? 'tna-dampak' : 'tna');

  /** Hasil wawancara yang selesai tertahan: analisisnya gagal, dan lokasi AI yang disetujui karyawan bukan lokasi AI server ini. */
  const resultHeld = async (tenantId, s) => s.status === 'completed' && !s.consentWithdrawnAt
    && (await stores.analysis.forSession(tenantId, s.id))?.status === 'failed' && !(await consentTexts.locationAgreed(s.consentVersion));
  /** Wawancara yang jenisnya tidak punya teks tidak bisa disetujui ulang. */
  const mustReconsent = async (tenantId, s) => Boolean(consentKind(s)) && needsReconsent(consentTexts, s, () => resultHeld(tenantId, s));

  /** Pertanyaan berikutnya dari transkrip (termasuk jawaban yang belum disimpan). Batas kuota ditegakkan di sini. */
  async function nextQuestion(tenantId, session, transcript) {
    const askedCount = transcript.filter((t) => t.speaker === 'ai').length;
    const maxQuestions = questionLimit(session, aiConfig); // sesi 15 menit lebih pendek (B6 A10)
    if (askedCount >= maxQuestions) return null;
    const ctx = aiContext(await buildContext(stores, tenantId, session), session);
    const { question } = await callAi({ stores, aiConfig, tenantId, session },
      () => ai.nextQuestion({ submodule, transcript, askedCount, context: ctx, maxQuestions }));
    return question;
  }

  async function loadVisible(req) {
    const s = await stores.interviews.get(req.tenantId, req.params.id);
    if (!s || s.submodule !== submodule) throw notFound('Sesi wawancara tidak ditemukan');
    const scope = await scopeFor(req, stores.people);
    if (!inScope(scope, s.intervieweeId)) throw notFound('Sesi wawancara tidak ditemukan');
    return s;
  }
  const mustBeInterviewee = (req, s) => {
    if (s.intervieweeId !== req.user.id) throw forbidden('NOT_INTERVIEWEE', 'Hanya karyawan yang diwawancarai yang bisa menjawab');
  };

  r.get('/', wrap(async (req, res) => {
    const scope = await scopeFor(req, stores.people);
    const rows = await stores.interviews.list(req.tenantId, submodule, scope, { projectId: req.query.projectId });
    res.json({ data: listView(rows, { userId: req.user.id, hr: req.user.role === ROLES.HR_ADMIN }) });
  }));

  // DNA: HR menjadwalkan asesmen per karyawan. TNA dibuat massal lewat POST /tna/projects/:id/interviews.
  if (submodule === 'dna') {
    r.post('/', requireRole(ROLES.HR_ADMIN), wrap(async (req, res) => {
      const { projectId, intervieweeIds } = req.body || {};
      if (!projectId || !Array.isArray(intervieweeIds) || !intervieweeIds.length) throw badRequest('projectId dan intervieweeIds wajib diisi');
      if (!(await stores.projectsExtra.exists(req.tenantId, projectId))) throw notFound('Proyek tidak ditemukan');
      const open = await stores.interviews.openFor(req.tenantId, { projectId, submodule });
      const created = [];
      for (const id of intervieweeIds) {
        if (open.has(id)) continue;
        const person = await stores.people.get(req.tenantId, id);
        if (!person) continue;
        created.push(await stores.interviews.create(req.tenantId, { projectId, submodule, intervieweeId: id, jobRoleId: person.jobRoleId, inviteExpiresAt: inviteExpiry() }));
      }
      res.status(201).json({ data: created });
    }));
  }

  // PO-6 A (17 Nov): transkrip mentah hanya untuk karyawan yang diwawancarai. Atasan, HR, dan Admin ETA
  // tetap melihat status sesi, tetapi tidak percakapannya; mereka melihat temuan lewat /findings.
  const isInterviewee = (req, s) => s.intervieweeId === req.user.id;

  // B2: lapis kedua di atas PO-6 (transkrip sudah TRANSCRIPT_PRIVATE untuk semua selain yang diwawancarai).
  // Super Admin tetap melihat status sesi, tetapi tidak ikut dalam percakapan atau menutup sesi.
  const noSuperAdmin = denyRoles([ROLES.ETA_ADMIN], 'INTERVIEW_CONTENT_PRIVATE', 'Isi wawancara tidak dibuka untuk Admin Platform');

  r.get('/:id', wrap(async (req, res) => {
    const s = await loadVisible(req);
    // B6 (A11): kolom ringkasan mentah tidak pernah ikut; peran lain hanya melihat langkah sesi, dan HR juga status ringkasannya
    if (!isInterviewee(req, s)) {
      return res.json({ data: { ...sessionView(s, { hr: req.user.role === ROLES.HR_ADMIN }), turns: undefined, transcriptVisible: false } });
    }
    const turns = await stores.interviews.turns(req.tenantId, s.id);
    const view = sessionView(s, { interviewee: true, answerCount: turns.filter((t) => t.speaker === 'human').length, aiConfig });
    // R2-2: baca transkrip individu selalu dicatat
    await audit.readIndividual(req, `${submodule}.interview_transcript`, { employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id] });
    const canUseVoice = await voiceAvailable(req.tenantId);
    const voiceFields = voiceSupported ? { aiDone: Boolean(s.aiDoneAt), hasVoiceConsent: await voice.eligibility.hasVoiceConsent(s), voiceAvailable: canUseVoice } : {};
    const consent = await sessionConsent(consentTexts, { kind: consentKind(s), step: view.step, reconsent: await mustReconsent(req.tenantId, s) });
    // Cara menjawab dipilih sekali, saat persetujuan pertama
    if ('consentText' in consent) consent.voiceConsentText = canUseVoice && !consent.reconsent ? await consentTexts.current(VOICE_CONSENT_KIND) : null;
    return res.json({ data: { ...view, ...voiceFields, ...consent, turns, transcriptVisible: true } });
  }));

  r.get('/:id/transcript', wrap(async (req, res) => {
    const s = await loadVisible(req);
    if (!isInterviewee(req, s)) throw forbidden('TRANSCRIPT_PRIVATE', 'Transkrip wawancara hanya bisa dibaca karyawan yang diwawancarai');
    const turns = await stores.interviews.turns(req.tenantId, s.id);
    await audit.readIndividual(req, `${submodule}.interview_transcript`, { employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id] });
    res.json({ data: turns });
  }));

  // PM-9 A, RV-1.4: persetujuan menyebut kode teks yang dibaca karyawan. Kodenya disimpan bersama waktunya, dan hash teksnya masuk log audit.
  r.post('/:id/consent', wrap(async (req, res) => {
    const s = await loadVisible(req);
    mustBeInterviewee(req, s);
    const body = req.body || {};
    const resource = `${submodule}.interview_consent`;
    const meta = { employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id] };
    if (await mustReconsent(req.tenantId, s)) {
      let job = null;
      const consentVersion = await reconsent(req, {
        consentTexts, audit, store: stores.interviews, kind: consentKind(s), session: s, sent: body.consentVersion, resource, meta,
        andThen: async (transaction) => { if (s.status === 'completed') job = await stores.analysis.requeue(req.tenantId, s.id, { transaction }); },
      });
      if (job) analysis.kick(req.tenantId, job.id);
      return res.json({ data: { status: s.status, consentVersion, question: null } });
    }
    if (s.status !== 'scheduled') throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah dimulai atau selesai');
    // Q38: undangan berlaku 7 hari. Sesi yang sudah berjalan boleh diselesaikan (BT-28 belum dibangun).
    if (isExpired(s.inviteExpiresAt)) throw new HttpError(409, 'INVITATION_EXPIRED', 'Undangan wawancara sudah berakhir. Minta HR memperpanjang undangan Anda.');
    const { code: consentVersion, textHash } = await consentTexts.agree(consentKind(s), body.consentVersion);
    // B19 7.1: mode suara butuh flag dan persetujuan suara berversi; pertanyaan pertama diucapkan gateway, bukan dibuat di sini
    if (body.mode === 'voice') {
      if (!(await voiceEnabled(req.tenantId))) throw forbidden('FEATURE_DISABLED', 'Wawancara suara belum diaktifkan untuk organisasi Anda');
      const { code: voiceConsentVersion, textHash: voiceTextHash } = await consentTexts.agree(VOICE_CONSENT_KIND, body.voiceConsentVersion);
      const startedVoice = await stores.interviews.start(req.tenantId, s.id, { consentAt: new Date(), consentVersion, mode: 'voice', voiceConsentVersion });
      if (!startedVoice) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah dimulai, selesai, atau dihentikan');
      await audit.record(req, 'create', resource, { ...meta, consentVersion, textHash });
      await audit.record(req, 'create', `${submodule}.interview_voice_consent`, { ...meta, voiceConsentVersion, textHash: voiceTextHash });
      return res.json({ data: { status: 'in_progress', consentVersion, mode: 'voice', question: null } });
    }
    // Pertanyaan dibuat dulu: bila AI gagal, sesi tetap 'scheduled' dan persetujuan bisa diulang.
    const q = await nextQuestion(req.tenantId, s, []);
    // B8: mulai bersyarat, supaya penarikan persetujuan atau permintaan ganda yang tiba bersamaan tidak tertimpa.
    const started = await stores.interviews.start(req.tenantId, s.id, { consentAt: new Date(), consentVersion });
    if (!started) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah dimulai, selesai, atau dihentikan');
    await audit.record(req, 'create', resource, { ...meta, consentVersion, textHash });
    const turn = q ? await stores.interviews.addTurn(req.tenantId, s.id, 'ai', q) : null;
    if (q && !turn) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah dihentikan');
    res.json({ data: { status: 'in_progress', consentVersion, question: turn } });
  }));

  // Q38: HR memperpanjang undangan (default 7 hari, maksimal 30). Dihitung dari batas lama, atau dari
  // sekarang bila undangan sudah lewat. Pengingat H-3/H-1 dikirim ulang untuk batas baru.
  r.post('/:id/extend', requireRole(ROLES.HR_ADMIN), wrap(async (req, res) => {
    const s = await loadVisible(req);
    if (!OPEN_STATUSES.includes(s.status)) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah selesai, undangan tidak perlu diperpanjang');
    const days = parseExtendDays((req.body || {}).days);
    if (days === null) throw badRequest(`days harus bilangan bulat 1-${EXTEND_MAX_DAYS}`);
    const until = extendedExpiry(s.inviteExpiresAt, days);
    const row = await stores.interviews.extendInvite(req.tenantId, s.id, until);
    await audit.record(req, 'update', `${submodule}.interview_invitation`, {
      employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id], days,
      from: s.inviteExpiresAt, to: until.toISOString(),
    });
    res.json({ data: row });
  }));

  r.post('/:id/turns', noSuperAdmin, wrap(async (req, res) => {
    const s = await loadVisible(req);
    mustBeInterviewee(req, s);
    if (s.status !== 'in_progress') throw new HttpError(409, 'INVALID_STATE', 'Sesi belum dimulai atau sudah selesai');
    // B6 (A4): sesudah ringkasan dibuat, percakapan terkunci. Berdasarkan data, bukan flag.
    if (s.summaryAt) throw new HttpError(409, 'SUMMARY_PENDING', 'Ringkasan sudah dibuat. Kirim ke HR atau ulangi wawancara.');
    // B19: di mode suara giliran ditulis gateway; jalur teks dibuka lagi lewat /voice/switch
    if (s.mode === 'voice') throw new HttpError(409, 'VOICE_ACTIVE', 'Wawancara sedang di mode suara. Pilih "Ketik saja" untuk menjawab dengan mengetik.');
    const text = String((req.body || {}).text || '').trim();
    if (!text) throw badRequest('Jawaban tidak boleh kosong');
    const answer = text.slice(0, 8000);
    const afterTurnId = parseAfterTurnId(req.body || {});
    // Pertanyaan dibuat sebelum jawaban disimpan: bila AI gagal, tidak ada yang tersimpan dan jawaban bisa dikirim ulang.
    const turns = await stores.interviews.turns(req.tenantId, s.id);
    // RV-1.29: kiriman ulang untuk pertanyaan yang sudah dijawab ditolak sebelum AI dipanggil
    if (afterTurnId !== undefined && lastTurnId(turns) !== afterTurnId) throw staleTurn(turns, afterTurnId, answer);
    // RV-1.4: sesudah pemeriksaan kiriman ulang. Bila lebih dulu, jawaban yang sudah tersimpan kembali ke kotak teks, dan karyawan
    // mengirimnya lagi sebagai jawaban pertanyaan berikutnya.
    await consentTexts.requireAgreed(s.consentVersion);
    const q = await nextQuestion(req.tenantId, s, [...turns, { speaker: 'human', text: answer }]);
    // B8: giliran hanya tersimpan selama sesi masih berjalan (sesi bisa dihentikan saat AI menyusun pertanyaan).
    // Penjaga di store: bila ringkasan dibuat atau sesi diulang saat AI masih bekerja, giliran ini tidak tersimpan.
    const opts = { guard: { restartCount: s.restartCount, mode: 'text' } };
    // RV-1.29: kiriman bersamaan lolos pemeriksaan di atas; store memeriksa ulang secara atomik saat menyimpan jawaban
    const saved = await stores.interviews.addTurn(req.tenantId, s.id, 'human', answer, afterTurnId === undefined ? opts : { guard: { ...opts.guard, afterTurnId } });
    if (saved && saved.error === 'TURN_STALE') throw staleTurn(await stores.interviews.turns(req.tenantId, s.id), afterTurnId, answer);
    if (!saved) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah berubah. Muat ulang halaman ini.');
    const turn = q ? await stores.interviews.addTurn(req.tenantId, s.id, 'ai', q, opts) : null;
    // Ringkasan atau ulangi masuk di antara dua simpan: jangan biarkan layar menunggu pertanyaan yang tidak tersimpan
    if (q && !turn) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah berubah. Muat ulang halaman ini.');
    res.json({ data: { question: turn, done: !q } });
  }));

  r.post('/:id/complete', noSuperAdmin, wrap(async (req, res) => {
    const s = await loadVisible(req);
    // Super Admin sudah ditolak noSuperAdmin; selain karyawan sendiri hanya HR yang boleh menutup
    if (s.intervieweeId !== req.user.id && req.user.role !== ROLES.HR_ADMIN) {
      throw forbidden('ROLE_FORBIDDEN', 'Peran Anda tidak bisa menutup sesi ini');
    }
    if (s.status !== 'in_progress') throw new HttpError(409, 'INVALID_STATE', 'Sesi belum dimulai atau sudah selesai');
    // B6 (A7): orang yang diwawancarai (apa pun perannya) mengirim lewat langkah ringkasan, bukan /complete.
    // HR dan Admin ETA tetap bisa menutup sesi orang lain; ringkasannya lalu bertanda tidak diperiksa.
    if (s.intervieweeId === req.user.id && (await summaryEnabled(req.tenantId))) {
      throw new HttpError(409, 'SUMMARY_REQUIRED', 'Periksa ringkasan temuan sebelum mengirim ke HR.');
    }
    await consentTexts.requireAgreed(s.consentVersion, isInterviewee(req, s) ? undefined : EMPLOYEE_MUST_AGREE);
    const transcript = await stores.interviews.turns(req.tenantId, s.id);
    if (!transcript.some((t) => t.speaker === 'human')) throw badRequest('Belum ada jawaban di sesi ini');
    // Penutupan bersyarat: dari dua permintaan bersamaan hanya satu yang lolos, jadi job tidak dibuat ganda.
    const closed = await stores.interviews.close(req.tenantId, s.id);
    if (!closed) throw new HttpError(409, 'INVALID_STATE', 'Sesi belum dimulai atau sudah selesai');
    const job = await stores.analysis.enqueue(req.tenantId, { sessionId: s.id, submodule });
    analysis.kick(req.tenantId, job.id);
    const aiUsage = stores.aiUsage ? await stores.aiUsage.sessionTotals(req.tenantId, s.id) : null;
    res.status(202).json({ data: { status: 'completed', analysis: { status: job.status }, aiProvider: ai.name, aiModel: ai.model, aiUsage } });
  }));

  // --- B6: ringkasan temuan diperiksa karyawan sebelum dikirim ke HR (flag tna.interview_summary) ---
  if (summarySupported) {
    const summaryFlag = requireFlag(flags, FLAGS.TNA_INTERVIEW_SUMMARY, 'Langkah ringkasan temuan belum diaktifkan untuk organisasi Anda');
    const RESOURCE = `${submodule}.interview_summary`;
    // A12: ringkasan adalah data pribadi karyawan sampai ia mengirimnya; HR melihat temuan lewat antrean review
    const mustOwnSummary = (req, s) => {
      if (!isInterviewee(req, s)) throw forbidden('SUMMARY_PRIVATE', 'Ringkasan temuan hanya bisa dibaca karyawan yang diwawancarai');
    };
    const basisOn = (tenantId) => flags.isEnabled(tenantId, FLAGS.TNA_FINDING_BASIS);
    const present = (sum, basis) => ({
      findings: publicSummary(sum.findings, { basis }), createdAt: sum.summaryAt, confirmedAt: sum.summaryConfirmedAt || null, state: summaryStateOf(sum),
    });
    const readAudit = (req, s) => audit.readIndividual(req, RESOURCE, { employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id] });

    // A2: ringkasan = penilaian pertama analisis, dibuat sekali. Permintaan ulang mengembalikan isi yang sama.
    r.post('/:id/summary', summaryFlag, wrap(async (req, res) => {
      const s = await loadVisible(req);
      mustOwnSummary(req, s);
      if (s.status !== 'in_progress') throw new HttpError(409, 'INVALID_STATE', 'Sesi belum dimulai atau sudah selesai');
      await consentTexts.requireAgreed(s.consentVersion);
      const existing = await stores.interviews.getSummary(req.tenantId, s.id);
      if (existing) {
        await readAudit(req, s);
        return res.json({ data: present(existing, await basisOn(req.tenantId)) });
      }
      // B19 (UAT 25 Nov): hentikan sesi suara yang masih berjalan sebelum transkrip dibaca. Giliran terbukanya disimpan,
      // dan tidak ada giliran baru selama AI meringkas (beberapa detik di Bedrock), jadi penjaga turnCount tidak gagal.
      await stopVoice(s.id, 'summary');
      const transcript = await stores.interviews.turns(req.tenantId, s.id);
      if (!transcript.some((t) => t.speaker === 'human')) throw badRequest('Belum ada jawaban di sesi ini');
      const ctx = aiContext(await buildContext(stores, req.tenantId, s), s);
      const basis = await basisOn(req.tenantId);
      const out = await callAi({ stores, aiConfig, tenantId: req.tenantId, session: s },
        () => ai.analyzeTna({ transcript, triggers: ctx.triggers, competencies: ctx.competencies, focus: ctx.focus, pass: 1, basis }));
      const saved = await stores.interviews.saveSummary(req.tenantId, s.id, out.findings, {
        restartCount: s.restartCount, turnCount: transcript.length, editedAt: s.transcriptEditedAt || null, aiMeta: out.meta || null,
      });
      const stored = await stores.interviews.getSummary(req.tenantId, s.id);
      // Kalah balapan: pakai ringkasan pemenang; bila sesi sudah diulang atau ditutup, hasil ini dibuang.
      if (!stored || stored.status !== 'in_progress' || stored.restartCount !== s.restartCount) {
        throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah berubah. Muat ulang halaman ini.');
      }
      if (saved) {
        await stopVoice(s.id, 'session_changed');
        await audit.record(req, 'create', RESOURCE, { employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id], findings: out.findings.length });
      }
      await readAudit(req, s);
      return res.status(saved ? 201 : 200).json({ data: present(stored, basis) });
    }));

    r.get('/:id/summary', summaryFlag, wrap(async (req, res) => {
      const s = await loadVisible(req);
      mustOwnSummary(req, s);
      const sum = await stores.interviews.getSummary(req.tenantId, s.id);
      if (!sum) throw notFound('Ringkasan belum dibuat untuk sesi ini');
      await readAudit(req, s);
      res.json({ data: present(sum, await basisOn(req.tenantId)) });
    }));

    // A5/A5b: "Sesuai, kirim ke HR", atau kirim dengan catatan bila karyawan menilai ringkasan tidak sesuai
    r.post('/:id/summary/confirm', summaryFlag, wrap(async (req, res) => {
      const s = await loadVisible(req);
      mustBeInterviewee(req, s);
      if (s.status !== 'in_progress') throw new HttpError(409, 'INVALID_STATE', 'Sesi belum dimulai atau sudah selesai');
      await consentTexts.requireAgreed(s.consentVersion);
      const decision = parseConfirmation(req.body);
      if (!decision) throw badRequest(`Bila ringkasan tidak sesuai, tulis catatan ${NOTE_MIN}-${NOTE_MAX} karakter untuk HR`);
      if (!s.summaryAt) throw new HttpError(409, 'SUMMARY_MISSING', 'Ringkasan temuan belum dibuat');
      const sum = await stores.interviews.getSummary(req.tenantId, s.id);
      const done = await stores.interviews.confirmSummary(req.tenantId, s.id, { submodule, ...decision });
      if (!done) throw new HttpError(409, 'INVALID_STATE', 'Ringkasan sudah dikirim atau sesi sudah berubah');
      analysis.kick(req.tenantId, done.job.id);
      await audit.record(req, 'update', RESOURCE, {
        employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id],
        decision: decision.disputed ? 'disputed' : 'confirmed', findings: sum ? sum.findings.length : 0,
      });
      res.status(202).json({ data: { status: 'completed', analysis: { status: done.job.status }, summaryState: decision.disputed ? 'disputed' : 'confirmed' } });
    }));

    // A6: "Ulangi wawancara" menghapus jawaban dan ringkasan, lalu kembali ke langkah persetujuan
    r.post('/:id/restart', summaryFlag, wrap(async (req, res) => {
      const s = await loadVisible(req);
      mustBeInterviewee(req, s);
      if (s.status !== 'in_progress') throw new HttpError(409, 'INVALID_STATE', 'Sesi belum dimulai atau sudah selesai');
      if ((s.restartCount || 0) >= MAX_RESTARTS) {
        throw new HttpError(409, 'RESTART_LIMIT', `Wawancara hanya bisa diulang ${MAX_RESTARTS} kali. Kirim ringkasan ke HR, dengan catatan bila tidak sesuai.`);
      }
      // MoM UAT final (c): biaya token, paling banyak 3 run per karyawan per gap per proyek (sesi tanpa fokus gap: tidak berlaku)
      const used = submodule === 'tna' ? await stores.interviews.runsUsed(req.tenantId, s.id) : null;
      if (used !== null && used >= MAX_INTERVIEW_RUNS_PER_GAP) {
        throw new HttpError(409, 'INTERVIEW_LIMIT', `Batas ${MAX_INTERVIEW_RUNS_PER_GAP} wawancara untuk gap ini sudah tercapai. Kirim ringkasan ke HR, dengan catatan bila tidak sesuai.`);
      }
      // Ditolak sebelum apa pun dihapus: persetujuan ulang pasti gagal bila undangan sudah lewat
      if (isExpired(s.inviteExpiresAt)) {
        throw new HttpError(409, 'INVITATION_EXPIRED', 'Undangan sudah berakhir, jadi wawancara tidak bisa diulang. Kirim ringkasan atau minta HR memperpanjang undangan.');
      }
      const row = await stores.interviews.restart(req.tenantId, s.id);
      if (!row) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah berubah. Muat ulang halaman ini.');
      await stopVoice(s.id, 'session_changed');
      await audit.record(req, 'delete', `${submodule}.interview_transcript`, {
        employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id], reason: 'restart', turns: row.deletedTurns, restartCount: row.restartCount,
      });
      res.json({ data: { status: row.status, restartCount: row.restartCount, restartsLeft: Math.max(0, MAX_RESTARTS - row.restartCount) } });
    }));
  }

  // --- B19: wawancara suara (tiket WS, pindah mode, koreksi jawaban). Spek docs/designs/b19-wawancara-suara.md bagian 7.1 ---
  if (voiceSupported) {
    const voiceFlag = requireFlag(flags, FLAGS.VOICE_REALTIME, 'Wawancara suara belum diaktifkan untuk organisasi Anda');
    const asHttp = (e) => (e && e.code && e.status ? new HttpError(e.status, e.code, e.message) : e);
    const ticketRate = createRateLimiter({ windowMs: 60000, max: 10, message: 'Terlalu banyak permintaan sambungan suara. Coba lagi sebentar lagi.' });

    r.post('/:id/voice/ticket', noSuperAdmin, voiceFlag, wrap(async (req, res) => {
      const s = await loadVisible(req);
      mustBeInterviewee(req, s);
      try { ticketRate.consume(`${req.tenantId}:${req.user.id}`); } catch (e) { throw Object.assign(e, { code: 'VOICE_RATE' }); }
      try { await voice.eligibility.assertVoiceEligible({ claims: req.user, sessionId: s.id, checkLogin: false }); } catch (e) { throw asHttp(e); }
      const epoch = await stores.interviews.bumpVoiceEpoch(req.tenantId, s.id);
      const ticket = voice.tickets.issue(req.user, { sessionId: s.id, epoch });
      res.json({ data: { ticket, path: `/api/voice/sessions/${s.id}/stream`, expiresIn: voice.tickets.ttl } });
    }));

    r.post('/:id/voice/switch', noSuperAdmin, wrap(async (req, res) => {
      const s = await loadVisible(req);
      mustBeInterviewee(req, s);
      const { to, voiceConsentVersion } = req.body || {};
      if (!['text', 'voice'].includes(to)) throw badRequest("to harus 'text' atau 'voice'");
      if (s.status !== 'in_progress' || s.summaryAt || s.aiDoneAt) throw new HttpError(409, 'INVALID_STATE', 'Sesi tidak bisa berpindah mode sekarang');
      await consentTexts.requireAgreed(s.consentVersion);
      if (to === 'voice') {
        if (!(await voiceEnabled(req.tenantId))) throw forbidden('FEATURE_DISABLED', 'Wawancara suara belum diaktifkan untuk organisasi Anda');
        let agreed = null;
        if (!(await voice.eligibility.hasVoiceConsent(s))) {
          // Tombol "Kembali ke suara" tidak mengirim kode: teks yang pernah disetujui karyawan sudah berganti
          if (s.voiceConsentAt && !voiceConsentVersion) throw new HttpError(409, 'CONSENT_VERSION_OUTDATED', 'Teks persetujuan suara sudah berubah. Lanjutkan dengan mengetik.');
          agreed = await consentTexts.agree(VOICE_CONSENT_KIND, voiceConsentVersion);
        }
        // B19b: setuju ulang juga dicatat bila sesi sudah di mode suara
        if (s.mode !== 'voice' || agreed) {
          const row = await stores.interviews.setMode(req.tenantId, s.id, 'voice', { voiceConsentVersion: agreed && agreed.code });
          if (!row) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah berubah. Muat ulang halaman ini.');
          const meta = { employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id] };
          if (agreed) await audit.record(req, 'create', `${submodule}.interview_voice_consent`, { ...meta, voiceConsentVersion: agreed.code, textHash: agreed.textHash });
          await audit.record(req, 'update', `${submodule}.interview_mode`, { ...meta, to: 'voice' });
        }
        return res.json({ data: { mode: 'voice' } });
      }
      // Sudah di mode teks: 200 tanpa perubahan (7.1)
      if (s.mode === 'text') return res.json({ data: { mode: 'text', question: null, done: false } });
      // Hentikan sesi suara dulu supaya giliran terbukanya tersimpan dengan epoch lama (6.1), baru epoch dinaikkan
      await stopVoice(s.id, 'switched');
      // Giliran terakhir bukan pertanyaan AI yang utuh: buat pertanyaan teks berikutnya supaya karyawan tidak menunggu.
      // RV-1.19: dibuat sebelum mode dipindah (seperti /consent), jadi bila AI gagal "Ketik saja" bisa diulang.
      const turns = await stores.interviews.turns(req.tenantId, s.id);
      const last = turns[turns.length - 1];
      const needed = !last || last.speaker !== 'ai' || last.interrupted;
      const q = needed ? await nextQuestion(req.tenantId, s, turns.filter((t) => !(t.speaker === 'ai' && t.interrupted))) : null;
      const row = await stores.interviews.setMode(req.tenantId, s.id, 'text');
      if (!row) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah berubah. Muat ulang halaman ini.');
      await audit.record(req, 'update', `${submodule}.interview_mode`, { employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id], to: 'text' });
      const question = q ? await stores.interviews.addTurn(req.tenantId, s.id, 'ai', q, { guard: { restartCount: s.restartCount, mode: 'text' } }) : null;
      if (q && !question) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah berubah. Muat ulang halaman ini.');
      // RV-1.19: tidak ada pertanyaan lagi dan sudah ada jawaban, jadi layar lanjut ke ringkasan (sama dengan done di /turns)
      const done = needed && !q && turns.some((t) => t.speaker === 'human');
      return res.json({ data: { mode: 'text', question, done } });
    }));
  }

  // B19 (V5): karyawan membetulkan jawaban terakhirnya (salah dengar di mode suara, salah ketik di mode teks)
  if (voiceSupported) {
    r.patch('/:id/turns/:turnId', noSuperAdmin, requireFlag(flags, FLAGS.VOICE_REALTIME, 'Wawancara suara belum diaktifkan untuk organisasi Anda'), wrap(async (req, res) => {
      const s = await loadVisible(req);
      mustBeInterviewee(req, s);
      if (s.status !== 'in_progress' || s.summaryAt) throw new HttpError(409, 'INVALID_STATE', 'Jawaban tidak bisa diubah lagi');
      const text = String((req.body || {}).text || '').trim();
      if (!text || text.length > 8000) throw badRequest('Jawaban harus 1-8000 karakter');
      if (!/^\d+$/.test(String(req.params.turnId))) throw notFound('Jawaban tidak ditemukan');
      const out = await stores.interviews.correctTurn(req.tenantId, s.id, req.params.turnId, text, { restartCount: s.restartCount });
      if (!out) throw new HttpError(409, 'INVALID_STATE', 'Sesi sudah berubah. Muat ulang halaman ini.');
      if (out.error) throw new HttpError(409, out.error, 'Hanya jawaban terakhir Anda yang bisa diubah');
      const live = voice && voice.registry.get(s.id);
      if (live) live.correction(text);
      await audit.record(req, 'update', `${submodule}.interview_transcript`, { employeeIds: [s.intervieweeId], objectType: 'interview_session', objectIds: [s.id], turnId: out.id, reason: 'correction' });
      res.json({ data: out });
    }));
  }

  // Status analisis. HR melihat jumlah hasil dan kode galat; karyawan dan atasan hanya status.
  r.get('/:id/analysis', wrap(async (req, res) => {
    const s = await loadVisible(req);
    const job = await stores.analysis.forSession(req.tenantId, s.id);
    if (!job) throw notFound('Analisis belum dibuat untuk sesi ini');
    const isHr = [ROLES.HR_ADMIN, ROLES.ETA_ADMIN].includes(req.user.role);
    res.json({ data: isHr ? job : { status: job.status } });
  }));

  // HR mengulang analisis yang gagal permanen (setelah batas percobaan otomatis habis).
  r.post('/:id/analysis/retry', requireRole(ROLES.HR_ADMIN), wrap(async (req, res) => {
    const s = await loadVisible(req);
    if (await resultHeld(req.tenantId, s)) throw resultHeldError();
    const job = await stores.analysis.requeue(req.tenantId, s.id);
    if (!job) throw new HttpError(409, 'INVALID_STATE', 'Hanya analisis yang gagal yang bisa diulang');
    analysis.kick(req.tenantId, job.id);
    res.status(202).json({ data: { status: job.status } });
  }));

  return r;
}

module.exports = { interviewRouter, wrap, aiContext };
