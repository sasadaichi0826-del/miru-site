// 配信ビュー（全画面）のときだけ、右下に「設定」ボタンを出す。押すと背景・コメント欄・サイズなどのパネルが開く。
// スタジオ本体（ビルド済み）には触らず、見た目の出し入れだけをする。
(() => {
  const root = document.documentElement;
  const btn = document.createElement('button');
  btn.id = 'miru-widget-btn'; btn.type = 'button'; btn.textContent = '⚙';
  btn.setAttribute('aria-label', '配信の設定を開く（背景・コメント欄・サイズなど）'); btn.title = '設定（背景・コメント欄・サイズ）';
  const toggle = open => {
    const next = open ?? !root.classList.contains('miru-widget-open');
    if (root.classList.contains('miru-widget-open') === next) return; // 変化がないときは何もしない（無限ループ防止）
    root.classList.toggle('miru-widget-open', next);
    btn.textContent = next ? '✕' : '⚙';
  };
  btn.addEventListener('click', () => toggle());
  addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); });
  document.body.appendChild(btn);
  // 配信ビューかどうかは React が描画したあとに決まる／切り替わるので、DOM を見張る
  let was = null;
  const sync = () => {
    const on = !!document.querySelector('.miru-grid.is-broadcast');
    if (on === was) return; // 状態が変わったときだけ処理する
    was = on;
    root.classList.toggle('miru-has-broadcast', on);
    if (!on) toggle(false);
  };
  new MutationObserver(sync).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  sync();
})();
