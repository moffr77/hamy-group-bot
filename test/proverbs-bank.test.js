// بنك «أكمل المثل»: مفيش مثل مكرر، وكل صف فيه الجزء الأول + الناقص + تلميح.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROVERBS } from '../src/extra-games-data.js';

test('مفيش مثل مكرر', () => {
  const seen = new Set();
  const dups = [];
  for (const [first, missing] of PROVERBS) {
    const key = `${first} ${missing}`;
    if (seen.has(key)) dups.push(key);
    seen.add(key);
  }
  assert.deepEqual(dups, []);
});

test('كل صف ٣ نصوص ومفيش جزء فاضي', () => {
  for (const row of PROVERBS) {
    assert.equal(row.length, 3, `صف ناقص: ${JSON.stringify(row)}`);
    for (const cell of row) {
      assert.equal(typeof cell, 'string');
      assert.ok(cell.trim().length > 0);
    }
    assert.ok(row[2].length >= 3, `تلميح قصير أوي للمثل: ${row[0]}`);
  }
});

test('البنك كبير كفاية إن اللعبة ماتتكررش', () => {
  assert.ok(PROVERBS.length >= 60, `البنك ${PROVERBS.length} بس`);
});
