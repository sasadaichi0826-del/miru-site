// 操作パネル（遠隔）。ゲスト画面（index.html）へ BroadcastChannel で命令を送り、状態を受け取る。
const $ = s => document.querySelector(s);
const ch = new BroadcastChannel('lottery');
let S = null, lastMsg = 0;
const PH = { SETUP: '準備中（コミット前）', COMMITTED: 'コミット済み・開会待ち', OPENING: '開会（挨拶）', INTRO: '賞の前振り', SPINNING: 'ルーレット回転中', DECELERATING: '減速中', REVEALED: '当選発表', FINISHED: '全6回終了', VERIFIED: '開示済み' };
const CARD = id => { if (id === 'joker') return 'ジョーカー'; const s = { s: '♠', h: '♥', d: '♦', c: '♣' }[id[0]], r = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][+id.slice(1) - 1]; return s + r; };
const send = (name, payload = {}) => ch.postMessage({ type: 'cmd', name, payload, source: 'button' });
const R = { absent: '不在', decline: '辞退', won: '当選済み' };

// どのボタンがいま有効か（見た目だけ。実際の可否は画面側の状態機械が判断する）
const can = (name, s) => ({
  commit: s.phase === 'SETUP', recommit: s.phase === 'COMMITTED', open: s.phase === 'COMMITTED',
  rules: ['OPENING', 'INTRO'].includes(s.phase), spin: s.phase === 'INTRO' || (s.phase === 'REVEALED' && s.cur < s.draws.length - 1),
  stop: s.phase === 'SPINNING', next: ['OPENING', 'REVEALED'].includes(s.phase), close: s.phase === 'FINISHED', reveal: s.phase === 'FINISHED'
}[name]);

function render(s) {
  S = s;
  $('#phase').textContent = PH[s.phase] || s.phase;
  const d = s.draw; $('#drawNow').textContent = ['SETUP', 'COMMITTED', 'OPENING'].includes(s.phase) ? '—' : `${d.label} ${d.nth}人目（全${s.draws.length}回中 ${s.cur + 1}回目）：${d.item}`;
  $('#remain').textContent = s.remaining.map(r => `${r.label} あと${r.left}`).join(' ／ ');
  $('#auditN').textContent = s.auditCount + ' 件';
  $('#model').textContent = s.model ? (s.model.ok ? `${s.model.file}（${(s.model.size / 1024 / 1024).toFixed(2)}MB${s.model.modified ? '・' + s.model.modified : ''}）` : `${s.model.file} が見つかりません`) : '確認中…';
  $('#recN').textContent = s.recordings.ready ? `収録音声 ${s.recordings.have}/${s.recordings.total}（残りは代用TTS）` : '確認中…';
  $('#voice').textContent = s.ttsVoice;
  $('#hash').textContent = s.commit ? s.commit.hash : '未コミット';
  $('#recommits').textContent = s.recommits.length ? `再コミット ${s.recommits.length} 回：` + s.recommits.map(r => `${r.at.slice(11, 19)} 「${r.reason}」`).join(' / ') : '';
  $('#restored').classList.toggle('on', !!s.restored); if (s.restored) $('#restored').textContent = '前回の状態から復帰しました。（' + (PH[s.phase] || s.phase) + '）';
  $('#audioP').className = 'pill ' + (s.audioUnlocked ? 'ok' : 'warn'); $('#audioP').textContent = s.audioUnlocked ? '音声：有効' : '音声：画面を1回クリックしてください';
  // 通知
  const n = $('#notice'); if (s.notice && Date.now() - s.notice.at < 8000) { n.style.display = 'block'; n.className = 'notice ' + s.notice.kind; n.textContent = s.notice.text; } else n.style.display = 'none';
  // ボタンの有効/無効
  $('#bCommit').disabled = !can('commit', s); $('#bRecommit').disabled = !can('recommit', s);
  document.querySelectorAll('[data-cmd]').forEach(b => b.disabled = !can(b.dataset.cmd, s));
  $('#bRedraw').disabled = !(s.phase === 'REVEALED' && $('#reason').value);
  // 音声認識
  $('#bMic').textContent = s.recog.on ? '音声認識 OFF にする' : '音声認識 ON にする'; $('#bMic').className = s.recog.on ? 'go' : '';
  $('#recStatus').textContent = s.recog.supported ? (s.recog.status || (s.recog.on ? '待機中' : 'OFF')) : 'この環境は非対応（ボタンで進行）';
  const l = s.recog.last; $('#recText').textContent = l ? l.text : '—'; $('#recConf').textContent = l ? (l.conf * 100).toFixed(0) + '%' : '—'; $('#recRes').textContent = l ? l.result : '—';
  $('#micTip').textContent = s.micTip;
  // 設定
  for (const [id, key, f] of [['#rate', 'rate', v => v.toFixed(2)], ['#pitch', 'pitch', v => v.toFixed(2)], ['#vol', 'volume', v => v.toFixed(2)]]) { if (document.activeElement !== $(id)) $(id).value = s.settings[key]; $(id + 'V').textContent = f(+$(id).value); }
  $('#bPurge').textContent = `保管データだけ削除（${s.archiveCount || 0}件）`; $('#bPurge').disabled = !s.archiveCount;
  if (document.activeElement !== $('#gap')) $('#gap').value = (s.settings.gapMs ?? 3000) / 1000; $('#gapV').textContent = (+$('#gap').value).toFixed(1) + '秒';
  // 声・みるサイズ
  if (document.activeElement !== $('#avatar')) $('#avatar').value = s.settings.avatar || 'miru';
  document.querySelectorAll('[name=eng]').forEach(r => r.checked = r.value === s.settings.tts);
  const gs = $('#gStatus'); gs.textContent = (s.hasKey ? 'キー保存済み' : 'キー未設定') + '／' + s.gem.status + `／保存済み音声 ${s.gem.cached}本（この声の分）／全${s.gem.total || 0}本`; gs.className = 'pill ' + (s.hasKey ? 'ok' : 'warn');
  if (document.activeElement !== $('#gModel')) $('#gModel').value = s.settings.gModel;
  if (document.activeElement !== $('#gVoice')) $('#gVoice').value = s.settings.gVoice;
  if (document.activeElement !== $('#gStyle')) $('#gStyle').value = s.settings.gStyle;
  const pf = s.gem.prefetch; $('#gProg').textContent = pf ? `${pf.running ? '生成中' : '完了'} ${pf.done}/${pf.total}　失敗 ${pf.errors}${pf.last ? '　最後のエラー：' + pf.last : ''}` : '';
  for (const [id, key] of [['#mScale', 'miruScale'], ['#mX', 'miruX'], ['#mY', 'miruY']]) { if (document.activeElement !== $(id)) $(id).value = s.settings[key]; $(id + 'V').textContent = key === 'miruScale' ? (+$(id).value).toFixed(2) + '倍' : $(id).value + 'px'; }
  // 履歴
  const h = $('#hist'); h.replaceChildren();
  if (!s.history.length) h.textContent = 'まだありません';
  s.history.forEach(e => { const div = document.createElement('div'); if (e.status === 'redrawn') div.className = 're'; div.textContent = `#${e.no} ${e.label} ${e.nth}人目　${CARD(e.card)}　（${e.item}）` + (e.status === 'redrawn' ? `　→ 再抽選（${R[e.reason]}）：${CARD(e.replacedBy)} に差し替え` : e.redrawOf ? `　※再抽選による差し替え分（#${e.redrawOf}の代わり）` : ''); h.append(div); });
}

ch.onmessage = e => {
  const d = e.data || {};
  if (d.type === 'state') { lastMsg = Date.now(); render(d.s); }
  else if (d.type === 'voiceArchive') {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([d.json], { type: 'application/json' })); a.download = `lottery-voices-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); $('#gProg').textContent = `保存した音声 ${d.count} 本を書き出しました`;
  } else if (d.type === 'audit') {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), chainOk: d.chain.ok, entries: d.entries }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `lottery-audit-${new Date().toISOString().replace(/[:.]/g, '-')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    $('#auditChain').textContent = `監査ログ ${d.entries.length} 件をダウンロードしました（ハッシュチェーン：${d.chain.ok ? '✔ 整合' : '✖ ' + d.chain.at + '件目で不整合'}）`;
  }
};
const hello = () => ch.postMessage({ type: 'hello' });
hello(); setInterval(() => { hello(); const ok = Date.now() - lastMsg < 6000 && lastMsg > 0; $('#conn').className = 'pill ' + (ok ? 'ok' : 'ng'); $('#conn').textContent = ok ? '画面とつながっています' : '画面が見つかりません（index.html を開いてください）'; }, 2000);

// ボタン
document.querySelectorAll('[data-cmd]').forEach(b => b.onclick = () => send(b.dataset.cmd));
$('#bCommit').onclick = () => { if (confirm('抽選をコミットします（53枚の全抽選順序とハッシュを生成）。\n開会前に1回だけ行います。よろしいですか？')) send('commit'); };
$('#bRecommit').onclick = () => { const r = prompt('再コミットの理由を入力してください（必須・ログに残ります）。\n旧ハッシュは無効になり、新しいハッシュが表示されます。'); if (r && r.trim()) send('commit', { reason: r.trim() }); };
$('#bModel').onclick = () => send('modelReload');
$('#reason').onchange = () => S && render(S);
$('#bRedraw').onclick = () => { const reason = $('#reason').value; if (reason && confirm(`理由「${R[reason]}」で再抽選します。順序の次のカードに差し替わります。`)) { send('redraw', { reason }); $('#reason').value = ''; } };
$('#bFiller').onclick = () => send('filler'); $('#bHype').onclick = () => send('hype'); $('#bSelf').onclick = () => send('selfintro'); $('#bClap').onclick = () => send('clap'); $('#bStopSp').onclick = () => send('stopSpeech');
$('#bMic').onclick = () => send('mic', { on: !(S && S.recog.on) });
for (const [id, key] of [['#rate', 'rate'], ['#pitch', 'pitch'], ['#vol', 'volume']]) $(id).oninput = () => { $(id + 'V').textContent = (+$(id).value).toFixed(2); send('settings', { [key]: +$(id).value }); };
$('#bAudit').onclick = () => ch.postMessage({ type: 'getAudit' });
$('#bResetAll').onclick = () => { if (confirm('進行をリセットし、当選者・監査ログ・旧データをこのPCから完全に削除します（元に戻せません）。\n※先に「監査ログJSONをダウンロード」してください。') && confirm('もう一度確認：すべて削除します。実行しますか？')) send('reset', { purge: true }); };
$('#bPurge').onclick = () => { if (confirm('リセット時に保管された旧データ（過去の当選者を含む）を削除します。進行中の抽選には影響しません。実行しますか？')) send('purgeArchive'); };
$('#bReset').onclick = () => { if (confirm('進行をリセットします。\n※先に「監査ログJSONをダウンロード」してください。旧状態は保管され、新しいセッションとして始まります。\n本当にリセットしますか？') && confirm('もう一度確認：当選履歴・コミットがすべて初期化されます。実行しますか？')) send('reset'); };

// キーボードショートカット（パネルにフォーカスがあるとき）
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.tagName === 'BUTTON' && (e.code === 'Space' || e.key === 'Enter')) return; // ボタン自身のキー操作と二重発火させない
  if (!S) return;
  if (e.code === 'Space') { e.preventDefault(); send(S.phase === 'SPINNING' ? 'stop' : 'spin'); }
  else if (e.key === 'Enter') { e.preventDefault(); send('next'); }
  else if (e.key === 'o' || e.key === 'O') send('open');
  else if (e.key === 'r' || e.key === 'R') send('rules');
  else if (e.key === 'f' || e.key === 'F') send('filler');
  else if (e.key === 'c' || e.key === 'C') send('clap');
  else if (e.key === 'Escape') send('stopSpeech');
});

// ボタンを押したあとフォーカスを外す（直後の Space/Enter がボタンに効いて二重に発火するのを防ぐ）
addEventListener('click', e => { const b = e.target.closest('button'); if (b) b.blur(); });

// ---- 声（Gemini）・みるサイズ ----
// 声は「星麦みる専用ボイス」のみ（既定ボイスは一覧に出さない）
$('#gVoice').innerHTML = '<option value="voice_tw8nzk6afkkb">星麦みる専用ボイス</option>';
document.querySelectorAll('[name=eng]').forEach(r => r.onchange = () => send('settings', { tts: r.value }));
$('#gSave').onclick = () => { send('gemKey', { key: $('#gKey').value }); $('#gKey').value = ''; };
$('#gImport').onclick = () => send('gemKeyFromStudio');
$('#gModel').onchange = () => send('settings', { gModel: $('#gModel').value });
$('#gVoice').onchange = () => send('settings', { gVoice: $('#gVoice').value });
$('#gStyle').onchange = () => send('settings', { gStyle: $('#gStyle').value });
$('#tPlay').onclick = () => send('ttsTest', { text: $('#tText').value });
$('#gExp').onclick = () => send('voiceExport');
$('#gImp').onchange = async e => { const f = e.target.files[0]; if (f) { send('voiceImport', { json: await f.text() }); e.target.value = ''; } };
$('#gPre').onclick = () => { if (confirm('全台詞（最大108本）をGeminiで生成して保存します。API利用料がかかる場合があります。実行しますか？')) send('gemPrefetch'); };
$('#gPreStop').onclick = () => send('gemPrefetchStop');
for (const [id, key] of [['#mScale', 'miruScale'], ['#mX', 'miruX'], ['#mY', 'miruY']]) $(id).oninput = () => send('settings', { [key]: +$(id).value });
$('#avatar').onchange = () => send('settings', { avatar: $('#avatar').value });
$('#gap').oninput = () => { $('#gapV').textContent = (+$('#gap').value).toFixed(1) + '秒'; send('settings', { gapMs: Math.round(+$('#gap').value * 1000) }); };
$('#mReset').onclick = () => send('settings', { miruScale: 1, miruX: 0, miruY: 0 });
