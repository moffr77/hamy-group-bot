// بنك «صح ولا غلط»: مفيش تكرار، والاتنين متوازنين (مينفعش الأعضاء يغشوا بالإجابة الغالبة).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRUE_FALSE } from '../src/extra-games-data.js';

test('البنك مفيهوش عبارة مكررة', () => {
  const seen = new Set();
  const dups = [];
  for (const [text] of TRUE_FALSE) {
    if (seen.has(text)) dups.push(text);
    seen.add(text);
  }
  assert.deepEqual(dups, [], 'عبارات مكررة');
});

test('كل صف شكلها صح: نص + boolean', () => {
  for (const row of TRUE_FALSE) {
    assert.equal(row.length, 2);
    assert.equal(typeof row[0], 'string');
    assert.ok(row[0].trim().length >= 8, `عبارة قصيرة أوي: ${row[0]}`);
    assert.equal(typeof row[1], 'boolean');
  }
});

test('البنك كبير كفاية ومتوازن (مش كله صح)', () => {
  assert.ok(TRUE_FALSE.length >= 100, `البنك ${TRUE_FALSE.length} بس`);
  const t = TRUE_FALSE.filter((r) => r[1]).length;
  const f = TRUE_FALSE.length - t;
  const pct = (n) => n / TRUE_FALSE.length;
  assert.ok(pct(t) >= 0.35 && pct(f) >= 0.25, `التوزيع مش متوازن: ${t} صح · ${f} غلط`);
});
