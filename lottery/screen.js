// ゲストに見せる画面（表示専用）。操作ボタンは置かない。操作は panel.html から。
import { createCore, MIRU_MODEL_BASE } from './core.js?v=20261211d';
import { cardInfo, randomBelow, allCardIds } from './engine.js?v=20261211d';

const $ = s => document.querySelector(s);
const core = createCore();
const stage = $('#stage');
const fit = () => { const k = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = `scale(${k})`; stage.style.left = (innerWidth - 1920 * k) / 2 + 'px'; stage.style.top = (innerHeight - 1080 * k) / 2 + 'px'; };
addEventListener('resize', fit); fit();

// みる：配信スタジオと共通のモデルを埋め込みで参照（コピーしない）。?miru=0 で外せる
const q = new URLSearchParams(location.search);
if (q.get('miru') === '0') $('#miru').style.display = 'none';
else window.__loadAvatar = a => { $('#miruFrame').src = MIRU_MODEL_BASE + '?obs=1&bare=1&avatar=' + encodeURIComponent(a); };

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
let raf = 0, spinTimer = 0, lastShown = null;
const randomCardId = () => { let x; do { x = ids[randomBelow(ids.length)]; } while (x === lastShown); return lastShown = x; };
function stopAnim() { cancelAnimationFrame(raf); raf = 0; clearTimeout(spinTimer); spinTimer = 0; }
function startSpin() {
  stopAnim(); nameEl.classList.remove('on'); card.classList.add('spin');
  let t0 = 0;
  const loop = t => { if (!t0) t0 = t; if (t - t0 >= 55) { t0 = t; paintCard(card, randomCardId()); card.classList.add('spin'); } raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
}
function startDecel(target, ms) {
  // 減速して「ゆっくりめくり続ける」。読み上げが終わって結果が確定するまで止まらない（確定は reveal イベントで showResult が呼ばれたとき）
  stopAnim(); card.classList.add('spin');
  let k = 0;
  const step = () => {
    paintCard(card, randomCardId()); card.classList.add('spin');
    const wait = Math.min(520, 60 * Math.pow(1.22, k++)); // だんだん遅く、最後は約0.5秒ごと
    if (k > 6) card.classList.remove('spin');
    spinTimer = setTimeout(step, wait);
  };
  step();
}
function showResult(id) {
  stopAnim(); paintCard(card, id); void card.offsetWidth; card.classList.add('win');
  nameEl.textContent = cardInfo(id).name; nameEl.classList.add('on'); confetti();
}

function showBanner(tier) {
  const b = $('#banner'), T = TIER[tier]; b.className = ''; b.textContent = `${T.label} 当選！`; void b.offsetWidth; b.className = T.cls + ' on';
  if (tier === '1st') { setTimeout(confetti, 700); setTimeout(confetti, 1400); } else setTimeout(confetti, 800);
}
// ---- ファンファーレ（紙吹雪・星の粒子） ----
const fx = $('#fx'), g = fx.getContext('2d'); let parts = [], fxRaf = 0;
function confetti() {
  const cols = ['#F6E8C4', '#C9BEEA', '#ff9cc2', '#ffe066', '#9fd4ff', '#fff'];
  for (let i = 0; i < 260; i++) parts.push({ x: 960 + (randomBelow(600) - 300), y: 520, vx: (randomBelow(2000) - 1000) / 60, vy: -(8 + randomBelow(1600) / 100), r: 6 + randomBelow(10), c: cols[randomBelow(cols.length)], a: randomBelow(628) / 100, star: randomBelow(3) === 0, life: 0 });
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

// ふわふわ漂う光の粒（背景の演出）
const bk = $('#bokeh');
for (let i = 0; i < 22; i++) { const e = document.createElement('i'), sz = 18 + randomBelow(60); e.style.cssText = `left:${randomBelow(1920)}px;width:${sz}px;height:${sz}px;--dx:${randomBelow(240) - 120}px;animation-duration:${14 + randomBelow(16)}s;animation-delay:-${randomBelow(24)}s`; bk.append(e); }
// ---- 状態 → 表示 ----
let lastPhase = null, lastRendered = false;
const TIER = { '1st': { cls: 't1', n: '1', label: '1等' }, '2nd': { cls: 't2', n: '2', label: '2等' }, '3rd': { cls: 't3', n: '3', label: '3等' } };
const REASON = { absent: '不在', decline: '辞退', won: '当選済み' };
let lastPrizeKey = '';
const seenSlots = new Set();
function render(s) {
  const d = s.draw;
  const pre = ['SETUP', 'COMMITTED'].includes(s.phase);
  const inDraw = ['INTRO', 'SPINNING', 'DECELERATING', 'REVEALED'].includes(s.phase);
  const pz = $('#prize');
  $('#prizeTier').textContent = pre ? 'もうすぐ抽選会' : s.phase === 'OPENING' ? 'ようこそ！' : ['FINISHED', 'VERIFIED'].includes(s.phase) ? 'ご参加ありがとう' : `${d.label} ― ${d.nth}人目`;
  $('#prizeItem').textContent = inDraw ? d.item : '';
  const key = inDraw ? d.tier + d.nth : s.phase;
  pz.classList.remove('t1', 't2', 't3'); if (inDraw) pz.classList.add(TIER[d.tier].cls);
  if (key !== lastPrizeKey) { lastPrizeKey = key; pz.classList.remove('pop'); void pz.offsetWidth; pz.classList.add('pop'); }
  // 当選履歴：1等→2等→3等の順に、金・銀・銅でくくる。まだの枠は「？」で表示
  const box = $('#tiers'); box.replaceChildren();
  for (const t of ['1st', '2nd', '3rd']) {
    const T = TIER[t], draws = s.draws.map((x, i) => ({ ...x, i })).filter(x => x.tier === t);
    const won = s.history.filter(h => h.status === 'won' && h.tier === t);
    const wrap = document.createElement('div'); wrap.className = 'tier ' + T.cls;
    const head = document.createElement('div'); head.className = 'th';
    head.innerHTML = `<div class="medal">${T.n}</div><div><b>${T.label}</b><small>${won.length} / ${draws.length} 決定</small></div>`;
    wrap.append(head);
    draws.forEach((dr, k) => {
      const w = won.find(x => x.nth === dr.nth), row = document.createElement('div');
      if (w) {
        row.className = 'slot'; row.append(miniCard(w.card));
        const it = document.createElement('div'); it.className = 'it'; it.textContent = w.item; row.append(it);
        const sk = 'w' + w.no; if (!seenSlots.has(sk)) { seenSlots.add(sk); if (lastRendered) row.classList.add('new'); }
      } else { row.className = 'slot empty'; const ph = document.createElement('span'); ph.className = 'mc ph'; ph.textContent = '—'; const it = document.createElement('div'); it.className = 'it'; it.innerHTML = '<small></small>'; it.firstChild.textContent = '抽選待ち'; it.prepend(dr.item); row.append(ph, it); }
      wrap.append(row);
    });
    s.history.filter(h => h.status === 'redrawn' && h.tier === t).forEach(h => { const r = document.createElement('div'); r.className = 'redraw'; r.textContent = `再抽選で差し替え：${cardInfo(h.card).name}（${REASON[h.reason] || ''}）`; wrap.append(r); });
    box.append(wrap);
  }
  lastRendered = true;
  $('#commit').innerHTML = s.commit ? `COMMIT <b>${s.commit.hash.slice(0, 16)}</b>…${s.recommits.length ? `（再コミット ${s.recommits.length} 回）` : ''}` : '';
  $('#sub').textContent = s.subtitle; $('#sub').classList.toggle('on', !!s.subtitle);
  $('#miru').classList.toggle('speaking', s.speaking);
  { const st = s.settings; $('#miruFrame').style.transform = `translate(${st.miruX}px,${st.miruY}px) scale(${st.miruScale})`; $('#miruFrame').style.transformOrigin = '50% 100%'; }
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
  $('#roulette').dataset.s = s.phase === 'SPINNING' ? 'spin' : s.phase === 'DECELERATING' ? 'decel' : s.phase === 'REVEALED' ? 'win' : 'idle';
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
  else if (name === 'reveal') { showResult(data.card); showBanner(data.tier); }
  else if (name === 'reset') { seenSlots.clear(); lastPrizeKey = ''; stopAnim(); paintCard(card, null); nameEl.classList.remove('on'); }
  else if (name === 'modelReload') { const f = $('#miruFrame'); f.src = f.src; }
});
// ---- 吹き出しマーク：抽選中は「？」、当選は「！」 ----
const markEl = $('#mark'); let markKind = '';
function setMark(k) { if (k === markKind) return; markKind = k; markEl.className = k ? 'on ' + k : ''; markEl.textContent = k === 'q' ? '？' : k === 'e' ? '！' : ''; }
// ---- みるの表情・口パク（スタジオのアバターへ直接送る） ----
let lastExpr = '';
function driveAvatar() {
  const s = core.snapshot();
  setMark(['SPINNING', 'DECELERATING'].includes(s.phase) ? 'q' : s.phase === 'REVEALED' ? 'e' : '');
  const w = $('#miruFrame').contentWindow; let av = null;
  try { av = w && w.__miruAvatar; if (w) w.__miruExt = { on: !!s.speaking, level: s.speaking ? core.mouthLevel() : 0 }; } catch { /* まだ読み込み中 */ }
  if (av) {
    const ex = ['SPINNING', 'DECELERATING'].includes(s.phase) && !s.speaking ? 'surprise' : s.phase === 'REVEALED' && !s.speaking ? 'sparkle' : (s.expr || 'smile');
    if (ex !== lastExpr) { lastExpr = ex; try { av.setEmotion(ex); } catch { /* */ } }
  }
  requestAnimationFrame(driveAvatar);
}
core.subscribe(render);
$('#unlock').addEventListener('click', () => core.unlockAudio());
core.start();
let curAvatar = '';
core.subscribe(s => { if (window.__loadAvatar && s.settings.avatar !== curAvatar) { curAvatar = s.settings.avatar; lastExpr = ''; window.__loadAvatar(curAvatar); } });
core.dispatch('settings', {});
requestAnimationFrame(driveAvatar);
window.lottery = core; // デバッグ用
