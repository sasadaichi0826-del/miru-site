// 星麦みる 公式サイト：「やわらか」レイヤー（2026-12-03）
// 既存の構造・本文はそのまま。小さなステッカー／ぺーたん／手描きアクセントを「貼って」、軽く動かすだけ。
// - 装飾はすべて aria-hidden（読み上げ・Tab 移動の対象外）
// - 動くのは画面内にあるものだけ（IntersectionObserver）。prefers-reduced-motion では静止。
// - 追加・移動は下の DECOR を書き換えるだけ（pos は CSS の位置指定、w は幅px、r は傾き°）
(() => {
  const P = 'assets/img/soft/';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = matchMedia('(max-width: 860px)');

  // k: pen=ぺーたん / stk=ステッカー / ic=手描きアクセント / memo=メモ紙 / pola=ポラロイド
  // a: bob=ふわふわ / sway=ゆらゆら / spin=ゆっくり回る / twinkle=ちかちか / none
  // m: 1 ならスマホでも表示   n: 1 なら夜モードだけ表示
  const DECOR = [
    // ---- ヒーロー ----
    { at: '.hero-cta', k: 'pen', i: 'pen-0', blink: 'pen-0-blink', pos: 'left:min(250px,62%);bottom:-8px', w: 78, r: -4, a: 'bob', m: 1 },
    { at: '.hero-art', k: 'stk', i: 'face-happy', pos: 'right:1%;top:2%', w: 104, r: 8, a: 'sway', m: 1 },
    { at: '.hero-art', k: 'ic', i: 'ic-question', pos: 'left:-2%;top:46%', w: 38, r: -14, a: 'sway' },
    { at: '.hero-copy', k: 'ic', i: 'ic-spark-pink', pos: 'right:4%;top:-14px', w: 30, r: 0, a: 'twinkle', m: 1 },
    // ---- 01 キャラクター ----
    { at: '#profile', k: 'stk', i: 'face-notice', pos: 'right:3%;top:26px', w: 112, r: 7, a: 'sway', m: 1 },
    { at: '#profile', k: 'ic', i: 'ic-star', pos: 'left:-14px;bottom:30px', w: 36, r: -10, a: 'spin' },
    // ---- 関係 ----
    { at: '#relation', k: 'pen', i: 'pen-1', pos: 'right:2%;top:28px', w: 88, r: 5, a: 'bob', m: 1 },
    { at: '#relation', k: 'ic', i: 'ic-toast', pos: 'left:42%;top:34px', w: 44, r: -12, a: 'sway' },
    // ---- 02 お知らせ ----
    { at: '#news', k: 'stk', i: 'face-laugh', pos: 'right:2%;top:24px', w: 108, r: -6, a: 'sway', m: 1 },
    { at: '#news', k: 'memo', t: 'メモ：おたよりが<br>とどくと、うれしい。', pos: 'left:34%;top:10px', w: 160, r: 3 },
    { at: '#news', k: 'ic', i: 'ic-spark-purple', pos: 'right:26%;top:-10px', w: 24, r: 8, a: 'twinkle', m: 1 },
    { at: '#news', k: 'pen', i: 'pen-3', pos: 'left:-34px;bottom:-6px', w: 80, r: -6, a: 'bob' },
    // ---- 03 動画 ----
    { at: '#videos', k: 'pen', i: 'pen-2', pos: 'right:3%;top:30px', w: 84, r: 6, a: 'bob', m: 1 },
    { at: '#videos', k: 'ic', i: 'ic-question', pos: 'left:40%;top:34px', w: 34, r: 10, a: 'sway' },
    { at: '#videos', k: 'ic', i: 'ic-star', pos: 'right:-12px;bottom:22px', w: 34, r: 12, a: 'spin' },
    // ---- 04 音楽室 ----
    { at: '#music', k: 'pen', i: 'pen-4', pos: 'right:4%;top:26px', w: 92, r: -4, a: 'bob', m: 1 },
    { at: '#music', k: 'ic', i: 'ic-spark-pink', pos: 'left:46%;top:24px', w: 30, r: 0, a: 'twinkle', m: 1 },
    { at: '#music', k: 'memo', t: 'メモ：音にも、<br>いろがあるらしい。', pos: 'right:-10px;bottom:-14px', w: 150, r: 4 },
    // ---- 05 物語 ----
    { at: '#story', k: 'stk', i: 'face-think', pos: 'right:3%;top:22px', w: 112, r: 6, a: 'sway', m: 1 },
    { at: '#story', k: 'ic', i: 'ic-toast', pos: 'left:-18px;top:62%', w: 46, r: -16, a: 'sway' },
    { at: '#story', k: 'ic', i: 'ic-spark-purple', pos: 'left:48%;top:10px', w: 26, r: 0, a: 'twinkle', m: 1 },
    // ---- 06 ギャラリー ----
    { at: '#gallery', k: 'stk', i: 'face-surprise', pos: 'right:12%;top:20px', w: 104, r: -7, a: 'sway', m: 1 },
    { at: '#gallery', k: 'tel', i: 'miru-telescope', pos: 'right:-4px;top:8px', w: 96, r: 0, a: 'none', m: 0 },
    { at: '#gallery', k: 'memo', t: '観察メモ：<br>おなじ空は、ふたつない。', pos: 'left:40%;top:4px', w: 176, r: -3 },
    // ---- FAQ ----
    { at: '#faq', k: 'stk', i: 'face-think', pos: 'right:3%;top:24px', w: 98, r: -5, a: 'sway', m: 1 },
    { at: '#faq', k: 'ic', i: 'ic-question', pos: 'left:40%;top:30px', w: 36, r: 12, a: 'sway', m: 1 },
    { at: '#faq', k: 'ic', i: 'ic-question', pos: 'left:48%;top:66px', w: 22, r: -10, a: 'sway' },
    // ---- 07 リンク ----
    { at: '#links', k: 'pen', i: 'pen-5', blink: 'pen-5-blink', pos: 'right:3%;top:22px', w: 90, r: 5, a: 'bob', m: 1 },
    { at: '#links', k: 'stk', i: 'face-toast', pos: 'left:44%;top:6px', w: 88, r: -8, a: 'sway' },
    { at: '#links', k: 'ic', i: 'ic-star', pos: 'right:24%;bottom:-6px', w: 30, r: 14, a: 'spin', m: 1 },
    // ---- 08 ガイドライン ----
    { at: '#guideline', k: 'stk', i: 'stk-bag', pos: 'right:2%;top:2px', w: 82, r: 5, a: 'sway' },
    { at: '#guideline', k: 'ic', i: 'ic-spark-pink', pos: 'left:42%;top:30px', w: 28, r: 0, a: 'twinkle', m: 1 },
    // ---- フッター：夕暮れの観察ノート ----
    { at: '.sleep', k: 'pola', i: 'miru-dusk', t: '夕暮れの観察ノート', pos: 'right:8%;top:84px', w: 190, r: 4, a: 'sway' },
    { at: '.sleep', k: 'stk', i: 'stk-chibi', pos: 'left:9%;top:70px', w: 96, r: -6, a: 'sway' },
    // ---- 夜モード：星が増える ----
    { at: '#profile', k: 'ic', i: 'ic-star', n: 1, pos: 'left:30%;top:96px', w: 24, r: 10, a: 'twinkle' },
    { at: '#news', k: 'ic', i: 'ic-spark-pink', n: 1, pos: 'right:20%;bottom:30px', w: 30, r: 0, a: 'twinkle' },
    { at: '#videos', k: 'ic', i: 'ic-spark-purple', n: 1, pos: 'left:12%;top:40px', w: 26, r: 0, a: 'twinkle' },
    { at: '#music', k: 'ic', i: 'ic-star', n: 1, pos: 'left:6%;top:70px', w: 26, r: -12, a: 'twinkle' },
    { at: '#music', k: 'ic', i: 'ic-spark-pink', n: 1, pos: 'right:30%;bottom:60px', w: 34, r: 0, a: 'twinkle' },
    { at: '#story', k: 'ic', i: 'ic-spark-pink', n: 1, pos: 'right:22%;top:80px', w: 28, r: 0, a: 'twinkle' },
    { at: '#gallery', k: 'ic', i: 'ic-star', n: 1, pos: 'left:8%;top:30px', w: 24, r: 8, a: 'twinkle' },
    { at: '#gallery', k: 'ic', i: 'ic-spark-purple', n: 1, pos: 'right:34%;top:60px', w: 24, r: 0, a: 'twinkle' },
    { at: '#links', k: 'ic', i: 'ic-spark-pink', n: 1, pos: 'left:20%;bottom:20px', w: 32, r: 0, a: 'twinkle' },
    { at: '#guideline', k: 'ic', i: 'ic-star', n: 1, pos: 'right:30%;bottom:20px', w: 26, r: -8, a: 'twinkle' },
    { at: '.sleep', k: 'ic', i: 'ic-star', n: 1, pos: 'left:34%;top:50px', w: 28, r: 8, a: 'twinkle', m: 1 },
    { at: '.sleep', k: 'ic', i: 'ic-spark-pink', n: 1, pos: 'right:34%;top:60px', w: 30, r: 0, a: 'twinkle', m: 1 },
  ];

  const mk = (d, idx) => {
    const host = document.querySelector(d.at);
    if (!host) return null;
    const el = document.createElement('span');
    el.className = `sd sd-${d.k}${d.n ? ' sd-night' : ''}${d.m ? ' sd-m' : ''}${d.a && d.a !== 'none' ? ' a-' + d.a : ''}`;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `${d.pos};--w:${d.w}px;--r:${d.r || 0}deg;--dur:${(d.a === 'spin' ? 18 : d.a === 'twinkle' ? 2.6 : 3.4) + (idx % 5) * .55}s;--dl:${-((idx * 0.83) % 4).toFixed(2)}s`;
    if (d.k === 'memo') {
      el.innerHTML = `<span class="memo-tx">${d.t}</span>`;
    } else if (d.k === 'pola') {
      el.innerHTML = `<img src="${P}${d.i}.webp" alt="" width="1100" height="619" loading="lazy" decoding="async"><b>${d.t}</b>`;
    } else {
      const dim = d.k === 'ic' ? '' : '';
      el.innerHTML = `<img class="base" src="${P}${d.i}.webp" alt="" loading="lazy" decoding="async"${dim}>` +
        (d.blink ? `<img class="lid" src="${P}${d.blink}.webp" alt="" loading="lazy" decoding="async">` : '');
    }
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.appendChild(el);
    return el;
  };

  const els = DECOR.map(mk).filter(Boolean);

  // ふわっと出現（初回）＋ 画面内にあるときだけ動かす
  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      e.target.classList.toggle('on', e.isIntersecting);
      if (e.isIntersecting) e.target.classList.add('in');
    }), { rootMargin: '0px 0px -8% 0px' });
    els.forEach(el => io.observe(el));
  } else {
    els.forEach(el => el.classList.add('in'));
  }

  // さわると ぴょん（タップ／クリック）。装飾なのでキーボード操作の対象にはしない。
  const burst = el => {
    for (let i = 0; i < 3; i++) {
      const b = document.createElement('span');
      b.className = 'burst';
      b.textContent = i === 1 ? '✦' : '✧';
      b.style.left = (20 + Math.random() * 60) + '%';
      b.style.top = '8%';
      b.style.setProperty('--dx', (Math.random() * 44 - 22) + 'px');
      b.style.setProperty('--dy', (-24 - Math.random() * 18) + 'px');
      el.appendChild(b);
      setTimeout(() => b.remove(), 650);
    }
  };
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest && e.target.closest('.sd-pen, .sd-stk, .sd-ic');
    if (!el || reduced) return;
    el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop');
    burst(el);
    setTimeout(() => el.classList.remove('hop'), 700);
  });

  // 昼夜切り替え時に、夜の星をふわっと（CSS 側のクラスで制御。ここでは何もしない）
})();
