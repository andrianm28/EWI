'use strict';
// B19: adapter Gemini Live (Vertex AI, WebSocket BidiGenerateContent). Fakta protokol: docs/research/gemini-live-vertex.md.
// Satu openSession = satu sambungan ke Google. Gateway (modules/voice) yang memegang aturan bisnis.
const { EventEmitter } = require('events');

const PATH = '/ws/google.cloud.aiplatform.v1.LlmBidiService/BidiGenerateContent';
const liveUrl = (location) => (location === 'global'
  ? `wss://aiplatform.googleapis.com${PATH}`
  : `wss://${location}-aiplatform.googleapis.com${PATH}`);

function setupMessage(config, { systemInstruction, tools = [], resumptionHandle, languageCode = 'id-ID' }, location) {
  const speechConfig = { languageCode };
  if (config.voiceName) speechConfig.voiceConfig = { prebuiltVoiceConfig: { voiceName: config.voiceName } };
  const setup = {
    model: `projects/${config.project}/locations/${location}/publishers/google/models/${config.model}`,
    generationConfig: { responseModalities: ['AUDIO'], speechConfig },
    systemInstruction: { parts: [{ text: systemInstruction }] },
  };
  if (tools.length) setup.tools = [{ functionDeclarations: tools }];
  Object.assign(setup, {
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: config.silenceMs } },
    sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
    // Tanpa kompresi sesi audio dibatasi 15 menit; batas wawancara 18/36 menit (spek 6.3).
    contextWindowCompression: { slidingWindow: {} },
  });
  return { setup };
}

/** Pesan server Gemini -> event adapter (lihat kontrak di src/voice/index.js). */
function dispatch(emitter, msg, location) {
  if (msg.setupComplete) emitter.emit('ready', { location });
  const sc = msg.serverContent;
  if (sc) {
    if (sc.inputTranscription && sc.inputTranscription.text) emitter.emit('inputText', { text: sc.inputTranscription.text });
    for (const part of (sc.modelTurn && sc.modelTurn.parts) || []) {
      if (part.inlineData && part.inlineData.data) emitter.emit('audio', { data: part.inlineData.data });
    }
    if (sc.outputTranscription && sc.outputTranscription.text) emitter.emit('outputText', { text: sc.outputTranscription.text });
    if (sc.interrupted) emitter.emit('interrupted');
    if (sc.turnComplete) emitter.emit('turnComplete');
  }
  if (msg.toolCall) emitter.emit('toolCall', { calls: msg.toolCall.functionCalls || [] });
  if (msg.sessionResumptionUpdate && msg.sessionResumptionUpdate.resumable && msg.sessionResumptionUpdate.newHandle) {
    emitter.emit('resumption', { handle: msg.sessionResumptionUpdate.newHandle, location });
  }
  if (msg.goAway) emitter.emit('goAway', { timeLeft: msg.goAway.timeLeft });
  if (msg.usageMetadata) {
    const u = msg.usageMetadata;
    emitter.emit('usage', {
      inputTokens: u.promptTokenCount || 0,
      // Token berpikir ditagih dengan harga keluaran
      outputTokens: (u.responseTokenCount ?? u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount || 0),
      totalTokens: u.totalTokenCount || 0,
      // Rincian modalitas untuk harga audio vs teks; null bila Google tidak mengirim rincian
      inputAudioTokens: audioTokens(u.promptTokensDetails),
      outputAudioTokens: audioTokens(u.responseTokensDetails ?? u.candidatesTokensDetails),
    });
  }
}

/** Jumlah token AUDIO dari daftar rincian modalitas; null bila daftar tidak ada. */
function audioTokens(details) {
  if (!Array.isArray(details)) return null;
  return details.filter((d) => d && d.modality === 'AUDIO').reduce((n, d) => n + (d.tokenCount || 0), 0);
}

// 6.4: upgrade ditolak 401/403/404/429 tidak dicoba ulang oleh gateway. B19b: hanya 404 (model tidak ada di wilayah),
// 429 (kuota wilayah), dan 5xx yang bisa khusus satu wilayah, jadi hanya itu yang pindah lokasi; 401/403/4xx lain sama
// di semua lokasi.
const REJECTED = [401, 403, 404, 429];
const regional = (status) => status === 404 || status === 429 || status >= 500;
const noop = () => {};

function createGeminiVertexProvider({ config, tokenSource, WebSocket = require('ws'), log = console }) {
  const locations = config.locations;
  return {
    name: 'gemini-vertex',
    model: config.model,
    locations,
    /**
     * opts.location hanya dipakai bersama resumptionHandle: handle hanya berlaku di lokasi penerbitnya (B19b), jadi
     * sambung ulang dengan handle mencoba lokasi itu saja. Tanpa handle, daftar lokasi dicoba berurutan sampai satu siap.
     */
    async openSession(opts) {
      const token = await tokenSource.getToken();
      // Handle tanpa lokasi (tidak terjadi dari penyedia ini) tetap tidak boleh menyebar ke lokasi lain
      const candidates = opts.resumptionHandle ? [opts.location || locations[0]] : locations;
      const s = new EventEmitter();
      const queue = [];
      let ws = null;
      let ready = false;
      let closed = false;
      let timer = null;
      const send = (obj) => {
        if (!ready) return queue.push(obj);
        if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
        return undefined;
      };

      const abandon = (sock) => {
        sock.removeAllListeners();
        sock.on('error', noop);
        try { sock.terminate(); } catch { /* sudah tertutup */ }
      };

      function attempt(i) {
        const location = candidates[i];
        const last = i === candidates.length - 1;
        const sock = new WebSocket(liveUrl(location), { headers: { Authorization: `Bearer ${token}` } });
        ws = sock;
        // Belum siap di lokasi ini: pindah ke berikutnya. Percobaan terakhir mengikuti batas siap gateway (10 dtk).
        const fallback = () => {
          if (ready || closed || last) return false;
          clearTimeout(timer);
          abandon(sock);
          log.warn(`Suara: Gemini Live di ${location} belum siap, pindah ke ${candidates[i + 1]}`);
          attempt(i + 1);
          return true;
        };
        if (!last) timer = setTimeout(fallback, config.attemptTimeoutMs);
        sock.on('open', () => {
          sock.send(JSON.stringify(setupMessage(config, opts, location)));
          // Setup memuat instruksi sistem dan transkrip: lokasi ini sudah menerima data (jejak residensi)
          s.emit('attempt', { location });
        });
        sock.on('message', (data) => {
          let msg;
          try { msg = JSON.parse(Buffer.isBuffer(data) ? data.toString('utf8') : String(data)); } catch {
            s.emit('error', { code: 'VOICE_PROTOCOL', message: 'Pesan Gemini tidak bisa dibaca' });
            return;
          }
          if (msg.setupComplete && !ready) {
            ready = true;
            clearTimeout(timer);
            while (queue.length) send(queue.shift());
          }
          dispatch(s, msg, location);
        });
        // Kegagalan yang tidak pindah lokasi tetap mengakhiri percobaan: timer dibatalkan supaya tidak pindah belakangan
        const giveUp = () => { if (!ready) clearTimeout(timer); };
        sock.on('error', (e) => {
          if (fallback()) return;
          giveUp();
          s.emit('error', { code: 'VOICE_UPSTREAM', message: e.message });
        });
        sock.on('unexpected-response', (req, res) => {
          try { req.destroy(); } catch { /* */ }
          if (regional(res.statusCode) && fallback()) return;
          if (!ready && !closed) { clearTimeout(timer); abandon(sock); }
          const rejected = REJECTED.includes(res.statusCode);
          s.emit('error', { code: rejected ? 'VOICE_UPSTREAM_REJECTED' : 'VOICE_UPSTREAM', status: res.statusCode, message: `Upgrade Gemini ditolak (${res.statusCode})` });
        });
        sock.on('close', (code, reason) => {
          if (fallback()) return;
          s.emit('close', { code, reason: reason ? reason.toString() : '' });
        });
      }

      Object.assign(s, {
        sendAudio: (data) => send({ realtimeInput: { audio: { data, mimeType: 'audio/pcm;rate=16000' } } }),
        endAudio: () => send({ realtimeInput: { audioStreamEnd: true } }),
        sendText: (text) => send({ clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true } }),
        sendToolResponse: (functionResponses) => send({ toolResponse: { functionResponses } }),
        close: () => {
          if (closed) return;
          closed = true;
          clearTimeout(timer);
          // Sebelum siap: hentikan tanpa event susulan (ws memancarkan error lalu close untuk soket CONNECTING)
          if (!ready) { abandon(ws); return; }
          try { ws.close(1000); } catch { /* sudah tertutup */ }
        },
      });
      // Peringatan EventEmitter: 'error' tanpa pendengar melempar. Gateway selalu memasang pendengar; ini jaring pengaman.
      s.on('error', () => {});
      attempt(0);
      return s;
    },
  };
}

module.exports = { createGeminiVertexProvider, liveUrl, setupMessage };
