// بنك «فزورة»: كان ٩ بس، وبقى ضمّ بنك الهزار (٥٥) — من غير تكرار.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RIDDLES } from '../src/riddle.js';
import { RIDDLES as HUMOR } from '../src/humor-bank.js';

test('البنك كبير كفاية ومفيهوش فزورة مكررة', () => {
  assert.ok(RIDDLES.length >= 50, `البنك ${RIDDLES.length} بس`);
  const seen = new Set();
  const dups = [];
  for (const [q] of RIDDLES) {
    if (seen.has(q)) dups.push(q);
    seen.add(q);
  }
  assert.deepEqual(dups, []);
});

test('كل فزورة ليها سؤال وإجابة نصّيين', () => {
  for (const row of RIDDLES) {
    assert.equal(row.length, 2);
    assert.ok(String(row[0]).trim().length > 8, `سؤال قصير: ${row[0]}`);
    assert.ok(String(row[1]).trim().length > 0, `إجابة فاضية: ${row[0]}`);
  }
});

test('أول ٩ فزازير مكانهم زي ما هو (بيهم مؤشرات شرح الفيديو)', () => {
  assert.match(String(RIDDLES[0][0]), /كل ما تطول تقصر/);
  assert.equal(RIDDLES[0][1], 'الشمعة');
  assert.equal(RIDDLES[3][1], 'الجزمة');
  assert.equal(RIDDLES[5][1], '22');
});

test('بنك الهزار كله موجود جوه بنك اللعبة', () => {
  const all = new Set(RIDDLES.map(([q]) => q));
  for (const [q] of HUMOR) assert.ok(all.has(q), `ناقصة: ${q}`);
});
