// 配信画面（stage.html）と操作パネル（panel.html）で共有する「状態」と「連動」。
// 連動は BroadcastChannel（同じブラウザ内）＋ localStorage の storage イベント（予備）。
// どちらも同じオリジン（このサイト）のウィンドウ同士で動く。
(() => {
  const KEY = 'miru-broadcast-state-v1';
  const CH = 'miru-broadcast';

  const DEFAULT = {
    mode: 'A',                 // A=通常（ニューススタジオ） / B=調査（深掘り）
    guides: false,             // ショート切り抜きの安全圏ガイド（点線）
    onair: '20:00',
    badgeA: '中継',
    badgeB: '調査中',
    tarekomi: [
      { q: 'なんで空は青いの？', who: '特派員・そらいろさん' },
      { q: 'なんで猫は箱に入りたがるの？', who: '特派員・はこねこさん' },
      { q: 'なんで月はついてくるの？', who: '特派員・よるさんぽさん' }
    ],
    memo: {
      text: 'テーマは「なんで空は青いの？」。光の散らばり方を、みんなで深掘り中。',
      tags: ['仮説を立てる', '調べる', '実験・検証', '報告'],
      active: 0
    },
    ticker: [
      '特派員のみなさん、タレコミありがとう！',
      '次回予告：なんで海はしょっぱいの？',
      'タレコミはコメントで受付中',
      '本日20時配信'
    ],
    research: {
      kicker: '調査資料 ― 特派員のタレコミより',
      title: 'なんで空は青いの？',
      lead: '太陽の光は、空気の中で「青」だけが散らばりやすい。',
      bars: [
        { label: '青（よく散らばる）', v: 100, c: '#7ea6ff' },
        { label: '緑', v: 40, c: '#8fe0b0' },
        { label: '黄', v: 24, c: '#ffe066' },
        { label: '赤（まっすぐ届く）', v: 12, c: '#ff9c7a' }
      ],
      note: 'だから昼の空は青く見えて、夕方は散らばり切った残りの赤が見える。……なるほど、地球、よくできてる。',
      comments: [
        { n: 'そらいろ', t: '夕焼けの仕組みまでつながった！' },
        { n: 'はこねこ', t: '次は箱の謎をお願いします' },
        { n: 'よるさんぽ', t: '月のタレコミ採用されたい…！' },
        { n: 'ぺんぎん好き', t: 'みるちゃんの「なるほど」が好き' }
      ],
      ticker: ['いま調べているのは「なんで空は青いの？」', 'あなたの「なんで？」もコメントでタレコミ受付中']
    }
  };

  const clone = o => JSON.parse(JSON.stringify(o));
  const load = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return clone(DEFAULT);
      const s = JSON.parse(raw);
      return { ...clone(DEFAULT), ...s, memo: { ...DEFAULT.memo, ...(s.memo || {}) }, research: { ...clone(DEFAULT.research), ...(s.research || {}) } };
    } catch { return clone(DEFAULT); }
  };

  const bc = 'BroadcastChannel' in window ? new BroadcastChannel(CH) : null;
  const listeners = new Set();
  const emit = (state, from) => listeners.forEach(fn => fn(state, from));

  const api = {
    DEFAULT, clone,
    state: load(),
    // 状態を更新して全ウィンドウへ配る（操作パネルから呼ぶ）
    set(next) {
      api.state = next;
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
      bc && bc.postMessage({ type: 'state', state: next });
      emit(next, 'local');
    },
    onChange(fn) { listeners.add(fn); },
    // ステージの接続数（操作パネルの「つながってる？」表示用）
    ping(cb) {
      if (!bc) return cb(0);
      const id = Math.random().toString(36).slice(2);
      let n = 0;
      const h = e => { if (e.data?.type === 'pong' && e.data.id === id) n++; };
      bc.addEventListener('message', h);
      bc.postMessage({ type: 'ping', id });
      setTimeout(() => { bc.removeEventListener('message', h); cb(n); }, 500);
    },
    role: null,
    // 自分の役割（'stage' のときだけ ping に返事する）
    setRole(r) { api.role = r; }
  };

  if (bc) bc.onmessage = e => {
    const d = e.data || {};
    if (d.type === 'state') { api.state = d.state; emit(d.state, 'remote'); }
    else if (d.type === 'ping' && api.role === 'stage') bc.postMessage({ type: 'pong', id: d.id });
  };
  window.addEventListener('storage', e => {
    if (e.key === KEY && e.newValue) { try { api.state = JSON.parse(e.newValue); emit(api.state, 'storage'); } catch {} }
  });

  window.MiruBroadcast = api;
})();
