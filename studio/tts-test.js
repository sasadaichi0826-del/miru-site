// スタジオ画面の左下に「🔊 読み上げテスト」を出す。入力した文を、そのまま Gemini TTS で読み上げるだけの確認用。
// APIキー・声・モデルは、スタジオ本体と同じ保存場所（localStorage）を読む。配信ビュー（?obs=1）のときは出さない。
(() => {
  const K = { key: 'miru_gemini_tts_api_key', voice: 'miru_gemini_tts_voice', model: 'miru_gemini_tts_model' };
  const ls = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} } };
  const VOICES = [['voice_tw8nzk6afkkb', '🌟 星麦みる専用ボイス'], ['voice_dy7mwynqcp2i', '🌙 つきみ専用ボイス'], ['voice_ta682k2foxzk', '💖 りなちゃん専用ボイス'], ['Leda', 'Leda（若々しく可愛い）'], ['Aoede', 'Aoede（軽やかで明るい）'], ['Zephyr', 'Zephyr（透明感のある声）'], ['Autonoe', 'Autonoe（やわらかく明るい）'], ['Callirrhoe', 'Callirrhoe（ふんわり優しい）'], ['Kore', 'Kore（はっきり元気）']];
  const MODELS = [['gemini-3.8-flash-lite-tts', 'flash-lite-tts（軽い）'], ['gemini-3.8-flash-tts', 'flash-tts']];

  const css = document.createElement('style');
  css.textContent = `
  #mtts-btn{position:fixed;left:16px;bottom:16px;z-index:70;padding:10px 16px;border-radius:99px;border:2px solid #b9a7e6;background:#faf6ffee;color:#4b2f7a;font:800 14px "M PLUS Rounded 1c",system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 18px #0004}
  #mtts-btn:hover{background:#fff}
  #mtts{position:fixed;left:16px;bottom:64px;z-index:71;width:min(380px,calc(100vw - 32px));max-height:calc(100dvh - 100px);overflow:auto;padding:14px 16px 16px;border-radius:20px;border:2px solid #b9a7e6;background:#faf6fff7;color:#3a2c55;box-shadow:0 18px 50px #0007;font:500 13px/1.6 "M PLUS Rounded 1c",system-ui,sans-serif;display:none}
  #mtts.open{display:block}
  #mtts h3{margin:0 0 6px;font-size:14px;font-weight:900;color:#4b2f7a}
  #mtts label{display:block;margin:8px 0 3px;font-weight:700;font-size:12px;color:#6b5a8a}
  #mtts textarea,#mtts input,#mtts select{width:100%;box-sizing:border-box;border:2px solid #e4dbf7;border-radius:10px;padding:7px 9px;font:500 13px inherit;font-family:inherit;color:#3a2c55;background:#fff}
  #mtts textarea{min-height:76px;resize:vertical}
  #mtts .r{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}
  #mtts .b{padding:7px 14px;border-radius:99px;border:2px solid #b9a7e6;background:#fff;color:#4b2f7a;font:800 13px inherit;font-family:inherit;cursor:pointer}
  #mtts .b.p{background:#4b2f7a;color:#fff;border-color:#4b2f7a}
  #mtts .m{font-size:12px;font-weight:700;color:#6b5a8a}#mtts .m.e{color:#b4233a}#mtts .m.k{color:#1d7a43}
  #mtts small{display:block;color:#8a7ca5;font-size:11px;margin-top:6px}
  body:has(.miru-grid.is-broadcast) #mtts-btn,body:has(.miru-grid.is-broadcast) #mtts{display:none!important}`;
  document.head.appendChild(css);

  const el = (t, props = {}, kids = []) => { const e = document.createElement(t); Object.assign(e, props); kids.forEach(k => e.append(k)); return e; };
  const sel = (id, opts) => el('select', { id }, opts.map(([v, l]) => el('option', { value: v, textContent: l })));
  const voice = sel('mtts-voice', VOICES), model = sel('mtts-model', MODELS);
  const sv = ls.get(K.voice) || VOICES[0][0];
  if (!VOICES.some(v => v[0] === sv)) voice.append(el('option', { value: sv, textContent: 'カスタム: ' + sv }));
  voice.value = sv;
  model.value = ls.get(K.model) === 'gemini-3.8-flash-tts' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
  const text = el('textarea', { id: 'mtts-text', placeholder: '例：こんにちは、星麦みるです。マイクテスト中です。' });
  const style = el('input', { id: 'mtts-style', type: 'text', placeholder: '例：やさしく、ゆっくり（なしでもOK）' });
  const msg = el('span', { className: 'm' });
  const play = el('button', { type: 'button', className: 'b p', textContent: '🔊 読み上げる' });
  const stopB = el('button', { type: 'button', className: 'b', textContent: '■ 止める' });
  const keyIn = el('input', { type: 'password', autocomplete: 'off', placeholder: 'Gemini APIキー（保存済みなら空でOK）' });
  const keySave = el('button', { type: 'button', className: 'b', textContent: '保存' });
  const keyState = el('small');
  const closeB = el('button', { type: 'button', className: 'b', textContent: '閉じる' });
  const panel = el('div', { id: 'mtts', role: 'dialog', 'aria-label': '読み上げテスト' }, [
    el('h3', { textContent: '🔊 読み上げテスト（入力した文をそのまま読みます）' }),
    el('label', { textContent: '読み上げる文' }), text,
    el('label', { textContent: '声' }), voice,
    el('label', { textContent: 'モデル' }), model,
    el('label', { textContent: '話し方の指示' }), style,
    el('div', { className: 'r' }, [play, stopB, closeB, msg]),
    el('label', { textContent: 'APIキー' }),
    el('div', { className: 'r', style: 'margin-top:0' }, [keyIn, keySave]), keyState,
    el('small', { textContent: '確認用です。みるの口パクや配信の音声とは連動しません。' })
  ]);
  keyIn.style.flex = '1'; keyIn.style.width = 'auto';
  const btn = el('button', { id: 'mtts-btn', type: 'button', textContent: '🔊 読み上げテスト' });
  btn.addEventListener('click', () => panel.classList.toggle('open'));
  closeB.addEventListener('click', () => panel.classList.remove('open'));
  document.body.append(btn, panel);

  const say = (t, c) => { msg.textContent = t; msg.className = 'm ' + (c || ''); };
  const paintKey = () => { keyState.textContent = ls.get(K.key) ? '✔ キーは保存済みです（スタジオと共通）' : '⚠ キーが未設定です。入力して「保存」を押してください。'; };
  paintKey();
  keySave.addEventListener('click', () => { const v = keyIn.value.trim(); if (v) { ls.set(K.key, v); keyIn.value = ''; } paintKey(); });

  let ctx = null, src = null, ctl = null;
  const stop = () => { try { ctl && ctl.abort(); } catch {} try { src && src.stop(); } catch {} src = null; ctl = null; };
  stopB.addEventListener('click', () => { stop(); say('止めました'); });

  async function request(m, t, st, v, key, signal) {
    const voiceConfig = v.startsWith('voice_') ? { voice: v } : { prebuiltVoiceConfig: { voiceName: v } };
    const run = async withStyle => {
      const part = withStyle && st ? { text: t, speechMetadata: { style: st } } : { text: t };
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [part] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig } } })
      });
      return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
    };
    let r = await run(true);
    if (!r.ok && r.status === 400 && /speechMetadata|Unknown name/i.test(String(r.data?.error?.message || ''))) r = await run(false);
    return r;
  }

  play.addEventListener('click', async () => {
    const t = text.value.trim(), key = ls.get(K.key);
    if (!t) return say('読み上げる文を入力してください', 'e');
    if (!key) return say('APIキーが未設定です', 'e');
    stop(); ctl = new AbortController();
    const v = voice.value, pref = model.value, st = style.value.trim();
    const order = pref === 'gemini-3.8-flash-lite-tts' ? ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] : ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
    say('生成中…');
    try {
      let last = '生成に失敗しました', inline = null;
      for (const m of order) {
        const r = await request(m, t, st, v, key, ctl.signal);
        if (!r.ok) { last = r.data?.error?.message || `HTTP ${r.status}`; if (r.status === 401 || r.status === 403) break; continue; }
        inline = r.data?.candidates?.[0]?.content?.parts?.find(p => p?.inlineData?.data)?.inlineData;
        if (inline) break; last = '音声データが返されませんでした';
      }
      if (!inline) return say(last, 'e');
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') await ctx.resume();
      const bin = atob(inline.data), bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
      let buf;
      if (/audio\/(wav|x-wav|mpeg|mp3|ogg|webm|mp4|aac|flac)/i.test(inline.mimeType || '') || bin.slice(0, 4) === 'RIFF') buf = await ctx.decodeAudioData(bytes.buffer.slice(0));
      else {
        const rate = +((inline.mimeType || '').match(/rate=(\d+)/i)?.[1]) || 24000, n = bytes.length >> 1, dv = new DataView(bytes.buffer, bytes.byteOffset, n * 2), f = new Float32Array(n);
        for (let i = 0; i < n; i++) f[i] = dv.getInt16(i * 2, true) / 32768;
        buf = ctx.createBuffer(1, n, rate); buf.copyToChannel(f, 0);
      }
      src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      src.onended = () => say('読み上げ完了', 'k');
      src.start(); say(`再生中（${buf.duration.toFixed(1)}秒）`, 'k');
    } catch (e) { if (e.name !== 'AbortError') say(String(e.message || e), 'e'); }
  });
  text.addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') play.click(); });
})();
