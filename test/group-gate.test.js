// ٢ يناير: إجابة أطول من ٣ كلمات في لعبة مفتوحة كانت بتضيع في السكات.
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupMessageMatters, looksLikeGuess } from '../src/group-gate.js';

test('لعبة مفتوحة: أي رسالة بتعدي، مهما كان طولها', () => {
  const long = 'الحاجة اللي بتطير في السما من غير جناح';
  assert.equal(looksLikeGuess(long), false, 'الفحص القديم كان بيرفضها');
  assert.equal(groupMessageMatters({ said: long, gameOpen: true }), true, 'مع لعبة مفتوحة بتعدي');
});

test('من غير لعبة: رسالة عادية بتتجاهل', () => {
  assert.equal(groupMessageMatters({ said: 'انا رايح الشغل دلوقتي باي' }), false);
});

test('المنادى للبوت والأوامر والأسئلة بتعدي دايمًا', () => {
  assert.equal(groupMessageMatters({ said: 'بوت ايه رأيك', addressed: true }), true);
  assert.equal(groupMessageMatters({ said: 'مشاهير', isKnownCommand: true }), true);
  assert.equal(groupMessageMatters({ said: 'اشرح لي كذا وكذا وكذا وكذا', asks: true }), true);
});

test('إجابة قصيرة بتعدي حتى من غير لعبة (زي الأول)', () => {
  assert.equal(groupMessageMatters({ said: 'محمد علي كلاي', guess: true }), true);
});
