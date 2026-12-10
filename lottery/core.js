// 進行コントローラ（状態機械）・抽選の消費・台詞再生・音声コマンド・保存と復帰。
// 画面（index.html）の中で動き、操作パネル（panel.html）は BroadcastChannel で命令を送り、状態を受け取る。
// 音声コマンドもボタンも、同じ dispatch(name, payload, source) を通る（挙動・ログが完全に同一）。
import { makeCommitment, verifyCommitment, AuditLog, cardInfo, verifyChain } from './engine.js?v=20261211d';
import { LINES, GROUPS, ALL_IDS } from './lines.js?v=20261211d';

const NS = 'lottery.';                     // スタジオ側と混ざらないよう、保存キーはすべてこの接頭辞
export const MIRU_MODEL_BASE = '../studio/'; // みるのモデルの共通参照先（1か所で定数化。置き場所を変えるときはここだけ）
export const MODELS = { miru: { label: 'みる', file: 'miru-v105-pro.mavatar' }, tsukimi: { label: 'つきみ', file: 'tsukimi-v102-pro.mavatar' } }; // 選べるモデル（既定は みる）
export const MIRU_MODEL_FILE = MODELS.miru.file;

export const PHASES = ['SETUP', 'COMMITTED', 'OPENING', 'INTRO', 'SPINNING', 'DECELERATING', 'REVEALED', 'FINISHED', 'VERIFIED'];
// 6回の抽選：3等×3 → 2等×2 → 1等×1（3等の景品の割り当て順は仮。変えるなら item を並べ替える）
export const DRAWS = [
  { tier: '3rd', label: '3等', nth: 1, of: 3, item: 'スタバカード 3,000円分' },
  { tier: '3rd', label: '3等', nth: 2, of: 3, item: 'ハーゲンダッツギフト券セット' },
  { tier: '3rd', label: '3等', nth: 3, of: 3, item: '星麦みるグッズセット' },
  { tier: '2nd', label: '2等', nth: 1, of: 2, item: 'カタログギフト 5,000円コース' },
  { tier: '2nd', label: '2等', nth: 2, of: 2, item: 'カタログギフト 5,000円コース' },
  { tier: '1st', label: '1等', nth: 1, of: 1, item: 'JTBトラベルギフト 10,000円分' }
];
export const REDRAW_REASONS = { absent: '不在', decline: '辞退', won: '当選済み' };
const SEQUENTIAL = ['rules', 'closing'];           // a→b(→c) と流れる場面は順番に全部しゃべる。ほかは「_a/_b/_c＝バリエーション」として毎回ランダムに1本
const DECEL_MS = 2600;                               // 減速して止まるまで（2〜3秒）

// 音声コマンドのキーワード（仕様 5.2）
const KEYWORDS = {
  open: ['はじめて', 'スタート', '開始'],
  rules: ['ルール', '説明'],
  spin: ['回して', 'まわして', 'ルーレット'],
  stop: ['ストップ', '止めて', 'とめて'],
  next: ['次', 'つぎ', '進んで'],
  redraw: ['もう一回', '引き直し'],
  close: ['締めて', 'おわり', '終わり', 'ありがとう']
};
const PRIORITY = ['stop', 'redraw', 'spin', 'rules', 'open', 'close', 'next'];
export const CMD_LABEL = { commit: 'コミット', open: '開会', rules: 'ルール説明', spin: '回す', stop: 'ストップ', next: '次へ', redraw: '再抽選', close: '締め', reveal: '開示' };

const store = {
  get(k, d = null) { try { const v = localStorage.getItem(NS + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch { /* 容量オーバー等は無視 */ } },
  del(k) { try { localStorage.removeItem(NS + k); } catch { /* */ } }
};

const pick = (arr, avoid) => {
  // 抽選とは無関係な「台詞の選択」。直前と同じものは避ける（暗号乱数を使い、Math.random は使わない）
  const pool = arr.length > 1 ? arr.filter(x => x !== avoid) : arr;
  const b = new Uint32Array(1); crypto.getRandomValues(b);
  return pool[b[0] % pool.length];
};

export function createCore() {
  const listeners = new Set(), eventListeners = new Set();
  const ch = 'BroadcastChannel' in globalThis ? new BroadcastChannel('lottery') : null;
  const audit = new AuditLog(store.get('audit', []));

  const fresh = () => ({ phase: 'SETUP', cur: 0, consumed: 0, history: [], commit: null, secret: null, pending: null, startedAt: null, recommits: [], verified: null, seq: 0 });
  let S = Object.assign(fresh(), store.get('state', {}));
  let restored = false;
  const settings = Object.assign({ rate: 1.05, pitch: 1.3, volume: 1.0, tts: 'browser', avatar: 'miru', gModel: 'gemini-3.8-flash-lite-tts', gVoice: 'voice_tw8nzk6afkkb', gStyle: '明るくかわいい声で、友達に話しかけるように', miruScale: 1, miruX: 0, miruY: 0, gapMs: 3000 }, store.get('settings', {}));
  if (!String(settings.gVoice).startsWith('voice_')) settings.gVoice = 'voice_tw8nzk6afkkb'; // 既定の声（Leda/Kore等）は使わない。みる専用ボイスに固定
  let gKey = store.get('geminiKey', '') || '';                 // APIキーはこのPCのlocalStorage（lottery.geminiKey）にだけ置く。ログ・状態通知には含めない

  const rt = { expr: 'smile', subtitle: '', speaking: null, notice: null, recog: { on: false, supported: false, status: '', last: null }, recordings: { have: 0, total: ALL_IDS.length, ready: false }, gem: { status: gKey ? '準備OK' : 'キー未設定', cached: 0, prefetch: null }, audioUnlocked: false, model: null, screenSeen: true };
  const have = new Set(); // 収録音声（lines/<ID>.mp3）がある場面ID
  let lastLine = {};      // グループごとの直前の台詞（連続同一を避ける）

  // ---------- 保存・通知 ----------
  const save = () => store.set('state', S);
  const snapshot = () => ({
    phase: S.phase, cur: S.cur, draw: DRAWS[Math.min(S.cur, DRAWS.length - 1)], draws: DRAWS,
    consumed: S.consumed, history: S.history, pending: S.pending && { cur: S.pending.cur, card: S.pending.card },
    commit: S.commit && { hash: S.commit.hash, at: S.commit.at }, recommits: S.recommits,
    remaining: ['3rd', '2nd', '1st'].map(t => ({ tier: t, label: { '3rd': '3等', '2nd': '2等', '1st': '1等' }[t], left: DRAWS.filter(d => d.tier === t).length - S.history.filter(h => h.status === 'won' && h.tier === t).length })),
    reveal: S.phase === 'VERIFIED' ? { salt: S.secret.salt, order: S.secret.order, verified: S.verified } : null,
    subtitle: rt.subtitle, speaking: !!rt.speaking, notice: rt.notice, recog: rt.recog, recordings: rt.recordings,
    audioUnlocked: rt.audioUnlocked, model: rt.model, settings, auditCount: audit.entries.length, restored, archiveCount: archiveKeys().length, ttsVoice: ttsVoiceName(), expr: rt.expr, hasKey: !!gKey, gem: rt.gem,
    micTip: '※ 音声コマンドは話者認証をしません。新郎以外の声でも、キーワードが合えば発火します。'
  });
  const notify = () => { const s = snapshot(); listeners.forEach(f => f(s)); ch && ch.postMessage({ type: 'state', s }); };
  const emit = (name, data) => eventListeners.forEach(f => f(name, data));
  const setNotice = (text, kind = 'info') => { rt.notice = { text, kind, at: Date.now() }; notify(); };
  const log = (type, data) => audit.append(type, data).then(() => store.set('audit', audit.entries));

  // ---------- 台詞の再生（収録音声があればそれ、なければ speechSynthesis） ----------
  const synth = globalThis.speechSynthesis;
  let jaVoice = null;
  const pickVoice = () => { if (!synth) return; const v = synth.getVoices(); jaVoice = v.find(x => /^ja/i.test(x.lang) && /(kyoko|o-ren|female|google|nanami)/i.test(x.name)) || v.find(x => /^ja/i.test(x.lang)) || null; };
  if (synth) { pickVoice(); synth.addEventListener?.('voiceschanged', pickVoice); }
  const ttsVoiceName = () => (jaVoice ? jaVoice.name : synth ? '（日本語の声が見つかりません）' : '（非対応）');

  let queue = [], playing = false, gen = 0, curAudio = null, clearSub = 0;
  const busy = () => playing || queue.length > 0;
  function stopSpeech() {
    gen++; queue = [];
    try { synth && synth.cancel(); } catch { /* */ }
    if (curAudio) { try { curAudio.pause(); } catch { /* */ } curAudio = null; }
    playing = false; rt.speaking = null; rt.subtitle = ''; notify();
  }
  function speakText(text, myGen) {
    return new Promise(res => {
      if (!synth) return setTimeout(res, 800 + text.length * 120);
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP'; if (jaVoice) u.voice = jaVoice;
      u.rate = settings.rate; u.pitch = settings.pitch; u.volume = settings.volume;
      let done = false; const fin = () => { if (!done) { done = true; clearTimeout(tm); res(); } };
      const tm = setTimeout(fin, 3000 + text.length * 380); // onend が来ない環境の保険
      u.onend = fin; u.onerror = fin;
      if (gen === myGen) synth.speak(u); else fin();
    });
  }
  function playFile(id, myGen) {
    return new Promise(res => {
      const a = new Audio(`lines/${id}.mp3`); a.volume = Math.min(1, settings.volume); curAudio = a; attachAnalyser(a);
      let done = false; const fin = () => { if (!done) { done = true; res(); } };
      a.onended = fin; a.onerror = () => { have.delete(id); updRec(); speakText(LINES[id], myGen).then(fin); };
      a.play().catch(() => speakText(LINES[id], myGen).then(fin)); // 再生できなければ代用TTSへ
    });
  }
  // ---------- Gemini TTS（任意）。失敗・遅延・キー無しのときは自動でブラウザ読み上げに戻る ----------
  const GURL = m => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
  const idb = (() => { let p; const open = () => p ||= new Promise((res, rej) => { const r = indexedDB.open('lottery-tts', 1); r.onupgradeneeded = () => r.result.createObjectStore('wav'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); const tx = async (mode, f) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('wav', mode), o = f(t.objectStore('wav')); t.oncomplete = () => res(o.result); t.onerror = () => rej(t.error); }); }; return { get: k => tx('readonly', s => s.get(k)).catch(() => null), put: (k, v) => tx('readwrite', s => s.put(v, k)).catch(() => null), keys: () => tx('readonly', s => s.getAllKeys()).catch(() => []) }; })();
  const gkey = text => `${settings.gModel}|${settings.gVoice}|${settings.gStyle}|${text}`;
  const wav = (pcm, rate) => { const h = new DataView(new ArrayBuffer(44)), w = (o, s) => [...s].forEach((ch, i) => h.setUint8(o + i, ch.charCodeAt(0))); w(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); w(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); w(36, 'data'); h.setUint32(40, pcm.length, true); return new Blob([h, pcm], { type: 'audio/wav' }); };
  const inflight = new Map();
  /** 台詞テキストの音声（Blob）を、キャッシュ→APIの順で取得 */
  function gemBlob(text, timeoutMs = 9000) {
    const k = gkey(text);
    if (inflight.has(k)) return inflight.get(k);
    const p = (async () => {
      const hit = await idb.get(k); if (hit) return hit;
      if (!gKey) throw new Error('APIキー未設定');
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), timeoutMs);
      try {
        // スタジオの読み上げテストと同じ呼び出し方：専用ボイスは voiceConfig.voice、スタイルは speechMetadata。モデルは失敗時に切替
        const vc = String(settings.gVoice).startsWith('voice_') ? { voice: settings.gVoice } : { prebuiltVoiceConfig: { voiceName: settings.gVoice } };
        const call = (m, withStyle) => fetch(GURL(m), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': gKey }, signal: ac.signal, body: JSON.stringify({ contents: [{ role: 'user', parts: [withStyle && settings.gStyle ? { text, speechMetadata: { style: settings.gStyle } } : { text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: vc } } }) });
        const order = settings.gModel === 'gemini-3.8-flash-tts' ? ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'] : ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
        let r = null, lastErr = '';
        for (const m of order) {
          r = await call(m, true);
          if (!r.ok && r.status === 400) { const t = await r.clone().json().catch(() => ({})); if (/speechMetadata|Unknown name/i.test(String(t.error?.message || ''))) r = await call(m, false); }
          if (r.ok) break;
          lastErr = 'Gemini ' + r.status + (r.status === 400 || r.status === 403 || r.status === 401 ? '（キーまたはモデル名を確認）' : r.status === 429 ? '（回数制限）' : '');
          if (r.status === 401 || r.status === 403) break;
        }
        if (!r || !r.ok) throw new Error(lastErr || 'Gemini エラー');
        const j = await r.json(), part = j.candidates?.[0]?.content?.parts?.find(x => x.inlineData)?.inlineData;
        if (!part) throw new Error('音声が返りませんでした');
        const bin = Uint8Array.from(atob(part.data), ch => ch.charCodeAt(0));
        const blob = /wav/i.test(part.mimeType) ? new Blob([bin], { type: 'audio/wav' }) : wav(bin, +(/rate=(\d+)/.exec(part.mimeType || '') || [])[1] || 24000);
        idb.put(k, blob); return blob;
      } finally { clearTimeout(tm); }
    })();
    inflight.set(k, p); p.finally(() => inflight.delete(k)); return p;
  }
  const useGem = () => settings.tts === 'gemini'; // キーが無くても、保存済み（アーカイブ）の音声があればそれを再生する。無ければ自動でブラウザ読み上げ
  function playGem(text, myGen) {
    return new Promise(async res => {
      try {
        const blob = await gemBlob(text); if (gen !== myGen) return res();
        const a = new Audio(URL.createObjectURL(blob)); a.volume = Math.min(1, settings.volume); curAudio = a; attachAnalyser(a);
        const fin = () => { URL.revokeObjectURL(a.src); res(); };
        a.onended = fin; a.onerror = () => speakText(text, myGen).then(res);
        a.play().catch(() => speakText(text, myGen).then(res));
      } catch (e) { rt.gem.status = 'エラー→ブラウザ読み上げで代用：' + (e.name === 'AbortError' ? '応答が遅い' : e.message); notify(); speakText(text, myGen).then(res); }
    });
  }
  async function countCache() { const ks = (await idb.keys()).map(String); rt.gem.total = ks.length; rt.gem.cached = ks.filter(k => k.startsWith(`${settings.gModel}|${settings.gVoice}|${settings.gStyle}|`)).length; notify(); }
  // 保存した音声の書き出し・読み込み（別のPCやブラウザのデータ消去に備えたバックアップ）
  const toB64 = async blob => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  async function voiceExport() {
    const ks = await idb.keys(), items = [];
    for (const k of ks) { const b = await idb.get(k); if (b) items.push({ key: k, mime: b.type || 'audio/wav', data: await toB64(b) }); }
    ch && ch.postMessage({ type: 'voiceArchive', json: JSON.stringify({ app: 'lottery-voice', version: 1, exportedAt: new Date().toISOString(), items }), count: items.length });
  }
  async function voiceImport(json) {
    let n = 0;
    try { const o = JSON.parse(json); for (const it of o.items || []) { const bin = Uint8Array.from(atob(it.data), c => c.charCodeAt(0)); await idb.put(it.key, new Blob([bin], { type: it.mime || 'audio/wav' })); n++; } rt.gem.status = `音声を${n}本、読み込みました`; }
    catch (e) { rt.gem.status = '読み込み失敗：' + e.message; }
    await countCache();
  }
  async function prefetchAll() { // 本番前に全台詞（108本）を生成して端末に保存。会場ネットが無くても同じ声で再生できる
    if (!gKey) { setNotice('先にGeminiのAPIキーを保存してください', 'warn'); return; }
    if (rt.gem.prefetch && rt.gem.prefetch.running) return;
    const ids = ALL_IDS.filter(id => !have.has(id)), pf = rt.gem.prefetch = { running: true, done: 0, total: ids.length, errors: 0, last: '' }; notify();
    let i = 0;
    await Promise.all(Array.from({ length: 2 }, async () => { while (i < ids.length && pf.running) { const id = ids[i++]; try { await gemBlob(LINES[id], 30000); } catch (e) { try { await new Promise(r => setTimeout(r, 1500)); await gemBlob(LINES[id], 30000); } catch (e2) { pf.errors++; pf.last = id + '：' + e2.message; } } pf.done++; notify(); } }));
    pf.running = false; await countCache(); rt.gem.status = pf.errors ? `生成完了（失敗 ${pf.errors} 本。再実行で補完）` : '全台詞を生成して保存しました'; notify();
  }
  async function setGemKey(k) { gKey = (k || '').trim(); store.set('geminiKey', gKey); rt.gem.status = gKey ? '準備OK（キー保存済み）' : 'キー未設定'; await countCache(); }

  // ---------- 表情・口パク（みる＝スタジオのアバターへ画面側から送る） ----------
  const EXPR = [['opening', 'smile'], ['self1', 'smile'], ['self2', 'sparkle'], ['rules', 'smile'], ['intro_3rd', 'smile'], ['intro_2nd', 'smug'], ['intro_1st', 'shy'], ['spin_start', 'sparkle'], ['hype', 'sparkle'], ['filler', 'smile'], ['clap', 'sparkle'], ['decel', 'surprise'], ['reveal', 'surprise'], ['card_', 'sparkle'], ['win_', 'sparkle'], ['next', 'smile'], ['redraw', 'sad'], ['mishear', 'sad'], ['closing', 'smile'], ['__test', 'smile']];
  const exprFor = id => (EXPR.find(([p]) => id.startsWith(p)) || [, 'smile'])[1];
  let actx = null, an = null, anBuf = null;
  const attachAnalyser = a => { // 収録音声／Gemini音声の実際の音量で口を動かす
    try {
      actx ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)(); if (actx.state !== 'running') { actx.resume(); return; }
      if (!an) { an = actx.createAnalyser(); an.fftSize = 1024; anBuf = new Float32Array(an.fftSize); an.connect(actx.destination); }
      actx.createMediaElementSource(a).connect(an); a._lip = true;
    } catch { /* 取り付け失敗時は疑似口パク */ }
  };
  function mouthLevel() {
    if (!rt.speaking) return 0;
    if (curAudio && curAudio._lip && an) { an.getFloatTimeDomainData(anBuf); let e = 0; for (let i = 0; i < anBuf.length; i++) e += anBuf[i] * anBuf[i]; return Math.max(0, Math.min(1, (Math.sqrt(e / anBuf.length) - 0.008) * 7)); }
    const t = performance.now() / 1000; return Math.max(0.08, 0.35 + 0.28 * Math.sin(t * 14.5) + 0.14 * Math.cos(t * 23)); // ブラウザ読み上げは音を取り出せないので疑似
  }

  async function pump() {
    if (playing) return; playing = true; const myGen = gen; let played = false;
    while (queue.length && gen === myGen) {
      const { id, gap } = queue.shift(), text = LINES[id]; if (!text) continue;
      if (played && gap > 0) { // 台詞と台詞の間に「間」を入れる（字幕と口は閉じておく）
        clearTimeout(clearSub); rt.subtitle = ''; rt.speaking = null; notify();
        for (let t = 0; t < gap && gen === myGen; t += 100) await new Promise(r => setTimeout(r, 100));
        if (gen !== myGen) return;
      }
      played = true;
      clearTimeout(clearSub); rt.subtitle = text; rt.expr = exprFor(id); rt.speaking = { id, text, source: have.has(id) ? 'file' : 'tts' }; notify();
      await (have.has(id) ? playFile(id, myGen) : useGem() ? playGem(text, myGen) : speakText(text, myGen));
    }
    if (gen !== myGen) return; // stopSpeech 済み
    playing = false; rt.speaking = null; notify();
    clearSub = setTimeout(() => { if (!busy()) { rt.subtitle = ''; notify(); } }, 1600);
  }
  /** 台詞IDの配列をそのまま順番に再生 */
  const sayIds = (ids, gap = settings.gapMs) => { queue.push(...ids.map(id => ({ id, gap }))); if (useGem()) ids.forEach(id => !have.has(id) && LINES[id] && gemBlob(LINES[id]).catch(() => {})); pump(); }; // 連結再生が途切れないよう、先に全部の生成を始めておく
  /** 場面グループから台詞を選んで再生。SEQUENTIAL は a→b→c を全部、それ以外はランダムに1本 */
  function sayGroup(group, opts = {}) {
    const ids = GROUPS[group]; if (!ids) return [];
    const out = SEQUENTIAL.includes(group) ? ids.slice() : [lastLine[group] = pick(ids, lastLine[group])];
    if (opts.replace) stopSpeech();
    sayIds(out); return out;
  }
  const updRec = () => { rt.recordings = { have: have.size, total: ALL_IDS.length, ready: true }; notify(); };
  async function scanRecordings() { // 起動時に収録音声の有無を確認（無いIDは代用TTS）
    const ids = ALL_IDS.slice(); let i = 0;
    await Promise.all(Array.from({ length: 8 }, async () => { while (i < ids.length) { const id = ids[i++]; try { const r = await fetch(`lines/${id}.mp3`, { method: 'HEAD', cache: 'no-store' }); if (r.ok && /audio|octet/i.test(r.headers.get('content-type') || 'audio')) have.add(id); } catch { /* */ } } }));
    updRec();
  }

  // 回転中の実況（4〜6秒間隔。重ね再生しない）
  let hypeTimer = 0;
  const hypeDelay = () => { const b = new Uint32Array(1); crypto.getRandomValues(b); return 4000 + (b[0] % 2001); };
  function startHype() { stopHype(); const tick = () => { hypeTimer = setTimeout(() => { if (S.phase !== 'SPINNING') return; if (!busy()) sayGroup('hype'); tick(); }, hypeDelay()); }; tick(); }
  function stopHype() { clearTimeout(hypeTimer); hypeTimer = 0; }

  // ---------- 状態機械 ----------
  const curDraw = () => DRAWS[Math.min(S.cur, DRAWS.length - 1)];
  const lastDrawIdx = DRAWS.length - 1;
  const nextCardFromOrder = () => { const id = S.secret.order[S.consumed]; if (!id) throw new Error('抽選順序を使い切りました'); return { id, idx: S.consumed++ }; };

  function revealSequence(card, isRedraw) {
    const tier = DRAWS[S.pending ? S.pending.cur : S.cur].tier;
    const a = lastLine.reveal = pick(GROUPS.reveal, lastLine.reveal);
    const w = lastLine['win_' + tier] = pick(GROUPS['win_' + tier], lastLine['win_' + tier]);
    stopSpeech(); sayIds(isRedraw ? [pickRedraw(), 'card_' + card, w] : [a, 'card_' + card, w], 0); // reveal → card → win を間を空けず連結
  }
  const pickRedraw = () => (lastLine.redraw = pick(GROUPS.redraw, lastLine.redraw));

  function finalizeDraw() { // 減速が終わり、当選カードが確定
    if (S.phase !== 'DECELERATING' || !S.pending) return;
    const p = S.pending, d = DRAWS[p.cur];
    S.history.push({ no: ++S.seq, cur: p.cur, tier: d.tier, label: d.label, nth: d.nth, item: d.item, card: p.card, consumeIndex: p.consumeIndex, status: 'won', redrawOf: p.redrawOf || null, at: new Date().toISOString() });
    S.phase = 'REVEALED'; save(); log('draw_confirmed', { cur: p.cur, tier: d.tier, nth: d.nth, card: p.card, consumeIndex: p.consumeIndex, startedAt: p.startedAt, confirmedAt: new Date().toISOString() });
    emit('reveal', { card: p.card, tier: d.tier }); revealSequence(p.card, !!p.redrawOf); notify();
  }

  /** 最短 minMs 待ち、かつ台詞の読み上げが終わってから確定（上限20秒） */
  function finalizeAfterSpeech(minMs) {
    const t0 = Date.now();
    const poll = () => {
      if (S.phase !== 'DECELERATING') return;
      const dt = Date.now() - t0;
      if ((dt >= minMs && !busy()) || dt > 20000) finalizeDraw(); else setTimeout(poll, 120);
    };
    setTimeout(poll, 120);
  }

  const valid = {
    commit: () => S.phase === 'SETUP' || S.phase === 'COMMITTED',
    open: () => S.phase === 'COMMITTED',
    rules: () => ['OPENING', 'INTRO'].includes(S.phase),
    spin: () => S.phase === 'INTRO' || (S.phase === 'REVEALED' && S.cur < lastDrawIdx),
    stop: () => S.phase === 'SPINNING',
    next: () => S.phase === 'OPENING' || S.phase === 'REVEALED',
    redraw: (pl) => S.phase === 'REVEALED' && !!REDRAW_REASONS[pl && pl.reason],
    close: () => S.phase === 'FINISHED',
    reveal: () => S.phase === 'FINISHED'
  };

  const enterIntro = (withNext) => { S.phase = 'INTRO'; save(); stopSpeech(); const ids = []; if (withNext) ids.push(lastLine.next = pick(GROUPS.next, lastLine.next)); ids.push(lastLine['intro_' + curDraw().tier] = pick(GROUPS['intro_' + curDraw().tier], lastLine['intro_' + curDraw().tier])); sayIds(ids); };

  const handlers = {
    async commit(pl) {
      const first = S.phase === 'SETUP';
      const cm = await makeCommitment();
      const old = S.commit;
      S.secret = { salt: cm.salt, order: cm.order }; S.consumed = 0; S.commit = { hash: cm.hash, at: new Date().toISOString() };
      if (!first) S.recommits.push({ oldHash: old && old.hash, newHash: cm.hash, at: S.commit.at, reason: (pl && pl.reason) || '' });
      S.phase = 'COMMITTED'; save();
      await log(first ? 'commit' : 'recommit', first ? { hash: cm.hash } : { oldHash: old && old.hash, newHash: cm.hash, reason: (pl && pl.reason) || '' });
    },
    open() { S.phase = 'OPENING'; S.startedAt = new Date().toISOString(); save(); log('open', {}); stopSpeech(); sayGroup('opening'); sayGroup('self1'); sayGroup('self2'); }, // 挨拶 → 自己紹介(A) → お祝い(B)
    rules() { log('rules', {}); stopSpeech(); sayGroup('rules0'); sayGroup('rules'); }, // 抽選会の説明（ていねい）→ 引き方 → 景品
    next() {
      if (S.phase === 'OPENING') { enterIntro(false); return; }
      if (S.cur >= lastDrawIdx) { S.phase = 'FINISHED'; save(); log('finished', {}); stopSpeech(); notify(); return; } // 全6回終了。締めは「締め」で再生
      S.cur++; enterIntro(true);
    },
    spin() {
      if (S.phase === 'REVEALED') S.cur++;
      S.phase = 'SPINNING'; S.pending = null; save();
      log('draw_start', { cur: S.cur, tier: curDraw().tier, nth: curDraw().nth, startedAt: new Date().toISOString() });
      emit('spin', {}); stopSpeech(); sayGroup('spin_start'); startHype();
    },
    stop() {
      stopHype();
      const c = nextCardFromOrder(); // ★ここで初めて、事前に固定された順序の先頭から1枚を消費する。ルーレットはこの結果に合わせて止まる
      S.pending = { cur: S.cur, card: c.id, consumeIndex: c.idx, startedAt: new Date().toISOString() };
      S.phase = 'DECELERATING'; save();
      log('draw_stop', { cur: S.cur, card: c.id, consumeIndex: c.idx });
      emit('decel', { card: c.id, ms: DECEL_MS }); stopSpeech(); sayGroup('decel');
      finalizeAfterSpeech(DECEL_MS); // 「ストップ、聞こえた！…」を読み終わってから、カードを表示する
    },
    redraw(pl) {
      const last = [...S.history].reverse().find(h => h.status === 'won' && h.cur === S.cur);
      const c = nextCardFromOrder(); // 引き直しは乱数の再生成ではなく「順序の次のカード」。コミットメント検証は有効なまま
      if (last) { last.status = 'redrawn'; last.reason = pl.reason; last.replacedBy = c.id; }
      S.pending = { cur: S.cur, card: c.id, consumeIndex: c.idx, startedAt: new Date().toISOString(), redrawOf: last ? last.no : null };
      S.phase = 'DECELERATING'; save();
      log('redraw', { cur: S.cur, reason: pl.reason, reasonLabel: REDRAW_REASONS[pl.reason], before: last && last.card, after: c.id, consumeIndex: c.idx });
      emit('decel', { card: c.id, ms: 1400 }); finalizeAfterSpeech(1400);
    },
    close() { log('close', {}); stopSpeech(); sayGroup('closing'); },
    async reveal() {
      S.phase = 'VERIFIED'; S.verified = await verifyCommitment(S.secret.salt, S.secret.order, S.commit.hash); save();
      await log('reveal', { verified: S.verified, salt: S.secret.salt, order: S.secret.order });
    }
  };

  /** すべての操作の入口。音声でもボタンでも同じここを通る */
  async function dispatch(name, payload = {}, source = 'button', meta = {}) {
    // 補助操作（状態を変えない）
    if (name === 'selfintro') { stopSpeech(); sayGroup('self1'); sayGroup('self2'); log('aux', { name, source }); return { ok: true }; }
    if (name === 'clap') { stopSpeech(); sayGroup('clap'); log('aux', { name, source }); return { ok: true }; } // 当選者が呼ばれたあとの「拍手」の声かけ
    if (name === 'filler') { sayGroup('filler', { replace: false }); log('aux', { name, source }); return { ok: true }; }
    if (name === 'hype') { sayGroup('hype'); log('aux', { name, source }); return { ok: true }; }
    if (name === 'stopSpeech') { stopSpeech(); return { ok: true }; }
    if (name === 'mic') { setMic(!!payload.on); return { ok: true }; }
    if (name === 'gemKey') { await setGemKey(payload.key); return { ok: true }; }
    if (name === 'gemKeyFromStudio') { let k = ''; try { k = localStorage.getItem('miru_gemini_tts_api_key') || ''; } catch { /* */ } if (!k) { setNotice('スタジオ側にキーが見つかりません', 'warn'); return { ok: false }; } await setGemKey(k.replace(/^"|"$/g, '')); setNotice('スタジオのキーを取り込みました', 'info'); return { ok: true }; }
    if (name === 'voiceExport') { voiceExport(); return { ok: true }; }
    if (name === 'voiceImport') { voiceImport(payload.json); return { ok: true }; }
    if (name === 'gemPrefetch') { prefetchAll(); return { ok: true }; }
    if (name === 'gemPrefetchStop') { if (rt.gem.prefetch) rt.gem.prefetch.running = false; return { ok: true }; }
    if (name === 'ttsTest') { LINES.__test = String(payload.text || 'こんにちは、星麦みるです。声のテストだよ。'); stopSpeech(); sayIds(['__test']); return { ok: true }; }
    if (name === 'settings') { if ('gVoice' in payload && !String(payload.gVoice).startsWith('voice_')) { setNotice('既定の声は選べません（みる専用ボイスのみ）', 'warn'); delete payload.gVoice; } Object.assign(settings, payload); store.set('settings', settings); if ('gModel' in payload || 'gVoice' in payload || 'gStyle' in payload) countCache(); if ('avatar' in payload) { rt.model = null; loadModel(); } notify(); return { ok: true }; }
    if (name === 'modelReload') { emit('modelReload', {}); log('aux', { name, source }); rt.model = null; loadModel(); return { ok: true }; }
    if (name === 'reset') return doReset(source, payload.purge);
    if (name === 'purgeArchive') { purgeArchive(); notify(); return { ok: true }; }
    const h = handlers[name];
    const ok = !!h && valid[name](payload);
    log('command', { name, source, ok, ...meta, ...(payload && payload.reason ? { reason: payload.reason } : {}) });
    if (!ok) { setNotice(`無効なコマンド：「${CMD_LABEL[name] || name}」は、いまの状態（${S.phase}）では使えません`, 'warn'); return { ok: false }; }
    try { await h(payload); } catch (e) { setNotice('エラー：' + (e.message || e), 'error'); return { ok: false }; }
    notify(); return { ok: true };
  }

  const archiveKeys = () => { const ks = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(NS + 'archive.')) ks.push(k); } } catch { /* */ } return ks; };
  const purgeArchive = () => { archiveKeys().forEach(k => { try { localStorage.removeItem(k); } catch { /* */ } }); };
  async function doReset(source, purge) {
    await log('reset', { source, phase: S.phase, purge: !!purge });
    if (!purge) { try { store.set('archive.' + new Date().toISOString(), { state: S, audit: audit.entries }); } catch { /* */ } } // 「完全削除」のときは旧データを保管しない
    stopSpeech(); stopHype();
    if (purge) purgeArchive();
    S = fresh(); audit.entries.length = 0; store.set('audit', []); save(); rt.notice = null;
    emit('reset', {}); notify(); return { ok: true };
  }

  // ---------- 音声コマンド認識（Web Speech API） ----------
  const SR = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  rt.recog.supported = !!SR;
  let rec = null, wantMic = false, lastMishear = 0;
  const norm = t => String(t || '').replace(/\s+/g, '').replace(/1回/g, '一回').replace(/一度/g, '一回');
  const matchCmd = text => { const t = norm(text); return PRIORITY.find(c => KEYWORDS[c].some(k => t.includes(k))) || null; };
  function onResult(ev) {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i]; if (!r.isFinal) continue;
      let best = r[0]; for (let k = 1; k < r.length; k++) if (r[k].confidence > best.confidence) best = r[k];
      handleHeard(best.transcript, best.confidence);
    }
  }
  function handleHeard(text, conf) {
    const cmd = conf >= 0.5 ? matchCmd(text) : null;
    const speaking = busy();
    // 自分の声を拾う事故の防止：台詞再生中は発火しない。ただし「ストップ」だけは回転中のみ有効
    if (speaking && !(cmd === 'stop' && S.phase === 'SPINNING')) { rt.recog.last = { text, conf, result: '台詞再生中のため無視' }; notify(); return; }
    if (cmd) { rt.recog.last = { text, conf, result: '発火：' + (CMD_LABEL[cmd] || cmd) }; log('heard', { text, conf, cmd }); dispatch(cmd, {}, 'voice', { text, conf }); return; }
    rt.recog.last = { text, conf, result: '聞き取り失敗' }; log('heard', { text, conf, cmd: null });
    setNotice(`聞き取り失敗：「${text}」（信頼度 ${(conf * 100).toFixed(0)}%）`, 'warn');
    if (!['SETUP', 'COMMITTED', 'VERIFIED'].includes(S.phase) && Date.now() - lastMishear > 4000) { lastMishear = Date.now(); sayGroup('mishear'); } // 状態は変えない
    notify();
  }
  function setMic(on) {
    wantMic = on; rt.recog.on = on;
    if (!SR) { rt.recog.status = 'この環境は音声認識に対応していません（ボタンで進行してください）'; notify(); return; }
    if (on && !rec) {
      rec = new SR(); rec.lang = 'ja-JP'; rec.continuous = true; rec.interimResults = false; rec.maxAlternatives = 3;
      rec.onresult = onResult;
      rec.onstart = () => { rt.recog.status = '待機中'; notify(); };
      rec.onerror = e => { rt.recog.status = '認識エラー：' + e.error + (e.error === 'network' ? '（ネット接続が必要です。ボタン操作に切替えてください）' : ''); notify(); };
      rec.onend = () => { if (wantMic) setTimeout(() => { try { rec.start(); } catch { /* 二重開始は無視 */ } }, 400); else { rt.recog.status = 'OFF'; notify(); } };
    }
    if (on) { try { rec.start(); } catch { /* */ } } else if (rec) { try { rec.stop(); } catch { /* */ } rt.recog.status = 'OFF'; }
    notify();
  }

  // ---------- モデルの共通参照（マニフェスト） ----------
  async function loadModel() {
    try {
      const m = MODELS[settings.avatar] || MODELS.miru, r = await fetch(MIRU_MODEL_BASE + m.file, { method: 'HEAD', cache: 'no-store' });
      rt.model = r.ok ? { file: m.file, label: m.label, size: +r.headers.get('content-length') || 0, modified: r.headers.get('last-modified') || '', ok: true } : { file: m.file, label: m.label, ok: false };
    } catch { rt.model = { file: (MODELS[settings.avatar] || MODELS.miru).file, ok: false }; }
    notify();
  }

  // ---------- 起動・復帰 ----------
  function start() {
    // リロード・再起動からの復帰。回転中だったら、まだ消費していないので「前振り」に戻す
    const had = S.phase !== 'SETUP';
    if (S.phase === 'SPINNING') { S.phase = S.cur > 0 ? 'REVEALED' : 'INTRO'; if (S.phase === 'REVEALED') S.cur--; }
    if (S.phase === 'DECELERATING') finalizeDraw();
    restored = had; save(); countCache(); try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch { /* */ } // ブラウザに「消さないで」と要求 scanRecordings(); loadModel(); notify();
    if (had) log('restored', { phase: S.phase });
    ch && (ch.onmessage = e => {
      const d = e.data || {};
      if (d.type === 'hello') notify();
      else if (d.type === 'getAudit') audit.flush().then(async () => ch.postMessage({ type: 'audit', entries: audit.entries.slice(), chain: await verifyChain(audit.entries) }));
      else if (d.type === 'cmd') dispatch(d.name, d.payload || {}, d.source || 'button');
    });
  }
  function unlockAudio() { // 画面を一度クリックしてもらう（ブラウザの自動再生制限のため）
    rt.audioUnlocked = true;
    try { if (synth) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } } catch { /* */ }
    notify();
  }

  return {
    start, dispatch, unlockAudio, snapshot, stopSpeech, mouthLevel,
    subscribe: f => { listeners.add(f); return () => listeners.delete(f); },
    onEvent: f => { eventListeners.add(f); return () => eventListeners.delete(f); },
    getAudit: () => audit.entries.slice(), verifyAudit: () => verifyChain(audit.entries),
    lineText: id => LINES[id]
  };
}
