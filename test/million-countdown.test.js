// الوقت المتبقي الحقيقي على الكارت بعد أي حركة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BANK, millionCard } from '../src/million.js';

test('الكارت الجديد بيكتب «عندك 30 ثانيه»', () => {
  const st = { i: 0, won: 0, safe: 0, questions: BANK.slice(0, 15), removed: [], used: [], audience: null, deadline: Date.now() + 30000 };
  assert.match(millionCard(st), /عندك 30 ثانيه/);
});

test('بعد ما الوقت يعدّي، الكارت بيكتب الوقت المتبقي', () => {
  const st = { i: 0, won: 0, safe: 0, questions: BANK.slice(0, 15), removed: [], used: [], audience: null, deadline: Date.now() + 12000 };
  assert.match(millionCard(st), /فاضلك 12 ثانيه/);
  assert.doesNotMatch(millionCard(st), /عندك 30 ثانيه/);
});
