// 抽選エンジン（仕様 第4章）。ブラウザでも Node でも動く純粋なモジュール。
// ・乱数は crypto.getRandomValues のみ（Math.random は使わない）
// ・シャッフルは Fisher–Yates ＋ 棄却サンプリング（剰余バイアスなし）
// ・コミットメント = SHA-256( ソルト(16進文字列) + JSON(全抽選順序) )
// ・監査ログは直前エントリのハッシュを含むハッシュチェーン
const C = globalThis.crypto;

export const SUITS = [['s', 'スペード', '♠', 'black'], ['h', 'ハート', '♥', 'red'], ['d', 'ダイヤ', '♦', 'red'], ['c', 'クラブ', '♣', 'black']];
export const RANK_NAMES = ['エース', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'ジャック', 'クイーン', 'キング'];
export const RANK_SHORT = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/** 53枚のカードID：s01〜s13, h01〜h13, d01〜d13, c01〜c13, joker */
export function allCardIds() {
  const ids = [];
  for (const [s] of SUITS) for (let r = 1; r <= 13; r++) ids.push(s + String(r).padStart(2, '0'));
  ids.push('joker');
  return ids;
}

export function cardInfo(id) {
  if (id === 'joker') return { id, joker: true, suit: '', sym: '★', rank: 'JOKER', short: 'JOKER', name: 'ジョーカー', color: 'joker' };
  const suit = SUITS.find(s => s[0] === id[0]);
  const r = parseInt(id.slice(1), 10);
  if (!suit || !(r >= 1 && r <= 13)) throw new Error('不正なカードID: ' + id);
  return { id, joker: false, suit: suit[1], sym: suit[2], rank: RANK_NAMES[r - 1], short: RANK_SHORT[r - 1], name: suit[1] + 'の' + RANK_NAMES[r - 1], color: suit[3] };
}

export function randomBytes(n) { const b = new Uint8Array(n); C.getRandomValues(b); return b; }
export function toHex(bytes) { return [...bytes].map(x => x.toString(16).padStart(2, '0')).join(''); }

/** 0 以上 n 未満の一様な整数（棄却サンプリング） */
export function randomBelow(n) {
  if (!Number.isInteger(n) || n <= 0 || n > 2 ** 32) throw new RangeError('randomBelow: 不正な範囲 ' + n);
  const limit = Math.floor(2 ** 32 / n) * n; // これ以上の値は偏りの原因なので捨てる
  const buf = new Uint32Array(1);
  for (;;) { C.getRandomValues(buf); if (buf[0] < limit) return buf[0] % n; }
}

/** Fisher–Yates。元の配列は変更しない */
export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = randomBelow(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export async function sha256Hex(text) {
  const d = await C.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toHex(new Uint8Array(d));
}

export function commitInput(saltHex, order) { return saltHex + JSON.stringify(order); }

/** コミット：全抽選順序・ソルト・ハッシュを一括生成 */
export async function makeCommitment() {
  const order = shuffle(allCardIds());
  const salt = toHex(randomBytes(32));
  const hash = await sha256Hex(commitInput(salt, order));
  return { order, salt, hash };
}

export async function verifyCommitment(salt, order, hash) {
  return (await sha256Hex(commitInput(salt, order))) === String(hash).toLowerCase();
}

const GENESIS = '0'.repeat(64);

/** 追記専用の監査ログ（ハッシュチェーン） */
export class AuditLog {
  constructor(entries = []) { this.entries = entries; this._q = Promise.resolve(); }
  append(type, data = {}) {
    // 非同期のハッシュ計算でも順序が入れ替わらないよう直列化する
    this._q = this._q.then(async () => {
      const prev = this.entries.length ? this.entries[this.entries.length - 1].hash : GENESIS;
      const body = { i: this.entries.length, t: new Date().toISOString(), type, data };
      const hash = await sha256Hex(prev + JSON.stringify(body));
      const e = { ...body, prev, hash };
      this.entries.push(e);
      return e;
    });
    return this._q;
  }
  flush() { return this._q; }
}

/** チェーンの検証。改ざんがあれば {ok:false, at:壊れた位置} */
export async function verifyChain(entries) {
  let prev = GENESIS;
  for (let k = 0; k < entries.length; k++) {
    const { i, t, type, data, prev: p, hash } = entries[k];
    if (p !== prev || i !== k) return { ok: false, at: k };
    if ((await sha256Hex(prev + JSON.stringify({ i, t, type, data }))) !== hash) return { ok: false, at: k };
    prev = hash;
  }
  return { ok: true, at: -1 };
}
