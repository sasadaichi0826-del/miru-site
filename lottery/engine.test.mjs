// node lottery/engine.test.mjs で実行
import assert from 'node:assert/strict';
import { allCardIds, cardInfo, randomBelow, shuffle, makeCommitment, verifyCommitment, sha256Hex, AuditLog, verifyChain, commitInput } from './engine.js';
import { readFileSync } from 'node:fs';

const ids = allCardIds();
assert.equal(ids.length, 53); assert.equal(new Set(ids).size, 53); assert.ok(ids.includes('joker'));
assert.equal(cardInfo('s01').name, 'スペードのエース'); assert.equal(cardInfo('h12').name, 'ハートのクイーン'); assert.equal(cardInfo('joker').name, 'ジョーカー');

// 乱数の範囲と偏りの目安（n=6 を 60000 回）
const n = 6, cnt = Array(n).fill(0);
for (let i = 0; i < 60000; i++) { const v = randomBelow(n); assert.ok(v >= 0 && v < n); cnt[v]++; }
for (const c of cnt) assert.ok(c > 9000 && c < 11000, '偏りが大きい: ' + cnt);

// シャッフルは順列になる
const sh = shuffle(ids); assert.equal(sh.length, 53); assert.deepEqual([...sh].sort(), [...ids].sort());
assert.deepEqual(ids, allCardIds(), '元配列を壊さない');

// コミットと検証
const cm = await makeCommitment();
assert.equal(cm.order.length, 53); assert.equal(cm.salt.length, 64); assert.equal(cm.hash.length, 64);
assert.ok(await verifyCommitment(cm.salt, cm.order, cm.hash));
assert.equal(await sha256Hex(commitInput(cm.salt, cm.order)), cm.hash, '第三者が同じ式で再計算できる');
const bad = cm.order.slice(); [bad[0], bad[1]] = [bad[1], bad[0]];
assert.ok(!(await verifyCommitment(cm.salt, bad, cm.hash)), '順序が1か所違えば不一致');

// 監査ログ（ハッシュチェーン）
const log = new AuditLog();
await Promise.all([log.append('a', { x: 1 }), log.append('b', { y: 2 }), log.append('c', {})]);
assert.deepEqual(log.entries.map(e => e.type), ['a', 'b', 'c'], '追記順が保たれる');
assert.ok((await verifyChain(log.entries)).ok);
const tampered = JSON.parse(JSON.stringify(log.entries)); tampered[1].data.y = 3;
assert.deepEqual(await verifyChain(tampered), { ok: false, at: 1 });
const cut = log.entries.slice(); cut.splice(1, 1);
assert.equal((await verifyChain(cut)).ok, false, '途中の削除も検出');

// 抽選系コードに Math.random が無い
for (const f of ['engine.js', 'core.js']) { try { assert.ok(!/Math\.random/.test(readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')), f + ' に Math.random'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; } }
console.log('engine tests: all passed');
