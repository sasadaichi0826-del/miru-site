// ゲストに見せる画面（表示専用）。操作ボタンは置かない。操作は panel.html から。
import { createCore, MIRU_MODEL_BASE } from './core.js';
import { cardInfo, randomBelow, allCardIds } from './engine.js';

const $ = s => document.querySelector(s);
const core = createCore();
const stage = $('#stage');
const fit = () => { const k = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = `scale(${k})`; stage.style.left = (innerWidth - 1920 * k) / 2 + 'px'; stage.style.top = (innerHeight - 1080 * k) / 2 + 'px'; };
addEventListener('resize', fit); fit();

// みる：配信スタジオと共通のモデルを埋め込みで参照（コピーしない）。?miru=0 で外せる
const q = new URLSearchParams(location.search);
if (q.get('miru') === '0') $('#miru').style.display = 'none';
else $('#miruFrame').src = MIRU_MODEL_BASE + '?obs=1';

// ---- カード描画（絵文字ではなくテキストで判別） ----
function paintCard(el, id) {
  el.className = 'card'; el.replaceChildren();
  if (!id) { el.classList.add('back'); return; }
  const c = cardInfo(id); el.classList.add(c.color);
  if (c.joker) {
    el.classList.add('face');
    const ct = document.createElement('div'); ct.className = 'ct'; ct.innerHTML = '<small>★</small>JOKER'; el.append(ct);
    const tl = document.createElement('div'); tl.className = 'tl'; tl.innerHTML = '<b>★</b>'; el.append(tl);
    return;
  }
  const corner = cls => { const d = document.createElement('div'); d.className = cls; d.innerHTML = `<b>${c.short}</b><span>${c.sym}</span>`; return d; };
  el.append(corner('tl'), corner('br'));
  const ct = document.createElement('div'); ct.className = 'ct';
  if (['J', 'Q', 'K'].includes(c.short)) { el.classList.add('face'); ct.innerHTML = `${c.short}<small>${c.sym}</small>`; } else ct.textContent = c.sym;
  el.append(ct);
}
const miniCard = id => { const c = cardInfo(id); const s = document.createElement('span'); s.className = 'mc ' + c.color; s.textContent = c.joker ? '★JOKER' : c.sym + c.short; return s; };

// ---- ルーレット（演出。停止位置は必ず「次に消費されるカード」に合わせる） ----
const card = $('#card'), nameEl = $('#cardName');
const ids = allCardIds();
let raf = 0, lastShown = null;
const randomCardId = () => { let x; do { x = ids[randomBelow(ids.length)]; } while (x === lastShown); return lastShown = x; };
function stopAnim() { cancelAnimationFrame(raf); raf = 0; }
function startSpin() {
  stopAnim(); nameEl.classList.remove('on'); card.classList.add('spin');
  let t0 = 0;
  const loop = t => { if (!t0) t0 = t; if (t - t0 >= 55) { t0 = t; paintCard(card, randomCardId()); card.classList.add('spin'); } raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
}
function startDecel(target, ms) {
  stopAnim(); card.classList.add('spin');
  const N = 18, w = Array.from({ length: N }, (_, k) => Math.pow(1 + k * 0.35, 1.6)), sum = w.reduce((a, b) => a + b, 0);
  const times = []; let acc = 0; for (const x of w) { acc += x / sum * ms; times.push(acc); } // だんだん間隔が開く
  const seq = Array.from({ length: N }, (_, k) => (k === N - 1 ? target : randomCardId()));
  const t0 = performance.now(); let k = 0;
  const loop = t => {
    const e = t - t0;
    while (k < N && e >= times[k] - 1) { lastShown = seq[k]; paintCard(card, seq[k]); card.classList.add('spin'); k++; }
    if (k < N) raf = requestAnimationFrame(loop); else { card.classList.remove('spin'); }
  };
  paintCard(card, seq[0]); card.classList.add('spin'); raf = requestAnimationFrame(loop);
}
function showResult(id) {
  stopAnim(); paintCard(card, id); void card.offsetWidth; card.classList.add('win');
  nameEl.textContent = cardInfo(id).name; nameEl.classList.add('on'); confetti();
}

// ---- ファンファーレ（紙吹雪・星の粒子） ----
const fx = $('#fx'), g = fx.getContext('2d'); let parts = [], fxRaf = 0;
function confetti() {
  const cols = ['#F6E8C4', '#C9BEEA', '#ff9cc2', '#ffe066', '#9fd4ff', '#fff'];
  for (let i = 0; i < 160; i++) parts.push({ x: 960 + (randomBelow(600) - 300), y: 520, vx: (randomBelow(2000) - 1000) / 60, vy: -(8 + randomBelow(1600) / 100), r: 6 + randomBelow(10), c: cols[randomBelow(cols.length)], a: randomBelow(628) / 100, star: randomBelow(3) === 0, life: 0 });
  if (!fxRaf) fxRaf = requestAnimationFrame(stepFx);
}
function stepFx() {
  g.clearRect(0, 0, 1920, 1080);
  parts = parts.filter(p => p.y < 1120 && p.life < 260);
  for (const p of parts) {
    p.life++; p.vy += 0.32; p.x += p.vx; p.y += p.vy; p.a += 0.15; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.globalAlpha = Math.max(0, 1 - p.life / 260);
    if (p.star) { g.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? p.r * .5 : p.r * 1.2, aa = k * Math.PI / 5; g.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr); } g.closePath(); g.fill(); } else g.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
    g.restore();
  }
  fxRaf = parts.length ? requestAnimationFrame(stepFx) : 0;
}

// ---- 状態 → 表示 ----
let lastPhase = null;
function render(s) {
  const d = s.draw;
  const pre = ['SETUP', 'COMMITTED'].includes(s.phase);
  $('#prizeTier').textContent = pre ? '抽選会 準備中' : s.phase === 'OPENING' ? 'ようこそ！' : ['FINISHED', 'VERIFIED'].includes(s.phase) ? '抽選会 おしまい' : `${d.label} ― ${d.nth}人目`;
  $('#prizeItem').textContent = ['INTRO', 'SPINNING', 'DECELERATING', 'REVEALED'].includes(s.phase) ? d.item : '';
  const rm = $('#remain'); rm.replaceChildren(...s.remaining.map(r => { const e = document.createElement('div'); e.className = 'rem'; e.innerHTML = `${r.label}<b>あと ${r.left}</b>`; return e; }));
  const hist = $('#hist'); hist.replaceChildren();
  if (!s.history.length) { const e = document.createElement('div'); e.className = 'empty'; e.textContent = 'まだ当選者はいません'; hist.append(e); }
  [...s.history].reverse().forEach(h => {
    const e = document.createElement('div'); e.className = 'h' + (h.status === 'redrawn' ? ' redrawn' : '');
    const t = document.createElement('div'); t.innerHTML = `${h.label} ${h.nth}人目<small></small>`;
    t.querySelector('small').textContent = h.status === 'redrawn' ? `再抽選により差し替え（${{ absent: '不在', decline: '辞退', won: '当選済み' }[h.reason] || ''}）` : h.item;
    e.append(miniCard(h.card), t); hist.append(e);
  });
  $('#commit').innerHTML = s.commit ? `COMMIT <b>${s.commit.hash.slice(0, 16)}</b>…${s.recommits.length ? `（再コミット ${s.recommits.length} 回）` : ''}` : '';
  $('#sub').textContent = s.subtitle; $('#sub').classList.toggle('on', !!s.subtitle);
  $('#miru').classList.toggle('speaking', s.speaking);
  $('#unlock').style.display = s.audioUnlocked ? 'none' : 'flex';
  // 開示
  const v = $('#verify'); v.classList.toggle('on', s.phase === 'VERIFIED');
  if (s.phase === 'VERIFIED' && s.reveal) {
    v.replaceChildren();
    const h = document.createElement('h2'); h.textContent = `抽選の検証（SHA-256 一致：${s.reveal.verified ? '✔ 一致しました' : '✖ 不一致'}）`;
    const p1 = document.createElement('div'); p1.className = 'mono'; p1.textContent = `コミットメント：${s.commit.hash}`;
    const p2 = document.createElement('div'); p2.className = 'mono'; p2.textContent = `ソルト：${s.reveal.salt}`;
    const p3 = document.createElement('div'); p3.className = 'mono'; p3.style.marginTop = '8px'; p3.textContent = '計算式：SHA-256( ソルト + 全抽選順序のJSON ) ＝ コミットメント　／　全抽選順序（左上から順に消費）：';
    const grid = document.createElement('div'); grid.id = 'vgrid';
    s.reveal.order.forEach(id => { const c = cardInfo(id), sp = document.createElement('span'); sp.className = c.color === 'red' ? 'red' : ''; sp.textContent = c.joker ? '★JK' : c.sym + c.short; grid.append(sp); });
    v.append(h, p1, p2, p3, grid);
  }
  // 停止中の状態に表示を合わせる（演出中は触らない）
  if (s.phase !== lastPhase) {
    if (['SETUP', 'COMMITTED', 'OPENING', 'INTRO'].includes(s.phase)) { stopAnim(); paintCard(card, null); nameEl.classList.remove('on'); }
    if (s.phase === 'REVEALED' && !card.classList.contains('win') && s.pending) { stopAnim(); paintCard(card, s.pending.card); card.classList.add('win'); nameEl.textContent = cardInfo(s.pending.card).name; nameEl.classList.add('on'); }
    lastPhase = s.phase;
  }
}

core.onEvent((name, data) => {
  if (name === 'spin') startSpin();
  else if (name === 'decel') startDecel(data.card, data.ms);
  else if (name === 'reveal') showResult(data.card);
  else if (name === 'reset') { stopAnim(); paintCard(card, null); nameEl.classList.remove('on'); }
  else if (name === 'modelReload') { const f = $('#miruFrame'); f.src = f.src; }
});
core.subscribe(render);
$('#unlock').addEventListener('click', () => core.unlockAudio());
core.start();
window.lottery = core; // デバッグ用
