// كل كلمة دخول في الخاص لازم ترد بشاشة فيها أزرار — مفيش شاشة بتعلّق.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { handlePrivate } from '../src/features.js';

const WORDS = [
  'ابدا', 'الرئيسيه', 'القائمه', 'جروباتي', 'الادارة', 'الاعدادات', 'ضيفني', 'الالعاب', 'همسه',
  'صارحني', 'الحمايه', 'نقاطي', 'اسال', 'الذكاء الاصطناعي', 'كل المميزات', 'مساعده', 'help',
  'ازاي اشغله', 'عن البوت', 'القرآن', 'قران', 'زخرفه', 'التوب', 'توب', 'التوب؟', 'القرآن!',
];

test('كل كلمة دخول في الخاص بترد بشاشة فيها أزرار', async () => {
  for (const word of WORDS) {
    const { env, calls } = makeEnv({ owner: 8368500979 });
    const U = { id: 8368500979, first_name: 'محمد' };
    await handlePrivate(env, { chat: { id: U.id, type: 'private' }, from: U, text: word });
    const got = calls.filter((c) => ['sendMessage', 'sendPhoto', 'editMessageText'].includes(c.method));
    assert.ok(got.length > 0, `«${word}» لازم يرد`);
    const buttons = got.flatMap((c) => {
      const kb = c.body?.reply_markup;
      if (!kb) return [];
      const k = typeof kb === 'string' ? JSON.parse(kb) : kb;
      return (k.inline_keyboard || []).flat();
    });
    assert.ok(buttons.length > 0, `«${word}» لازم يكون فيه أزرار مش شاشة فاضية`);
  }
});

test('كلام مش معروف في الخاص بيرجع للكارت الرئيسي بأزراره (مش شاشة من غير أزرار)', async () => {
  const { env, calls } = makeEnv({ owner: 8368500979 });
  const U = { id: 8368500979, first_name: 'محمد' };
  await handlePrivate(env, { chat: { id: U.id, type: 'private' }, from: U, text: 'اقتبس' });
  const got = calls.filter((c) => ['sendMessage', 'sendPhoto', 'editMessageText'].includes(c.method));
  assert.ok(got.length > 0);
  const buttons = got.flatMap((c) => {
    const kb = c.body?.reply_markup;
    if (!kb) return [];
    const k = typeof kb === 'string' ? JSON.parse(kb) : kb;
    return (k.inline_keyboard || []).flat();
  });
  assert.ok(buttons.length >= 6, 'الكارت الرئيسي بأزراره');
});

test('«القرآن» في الخاص بيفتح قايمة السور و«التوب» بيوري التوب', async () => {
  const { env, calls } = makeEnv({ owner: 8368500979 });
  const U = { id: 8368500979, first_name: 'محمد' };
  await handlePrivate(env, { chat: { id: U.id, type: 'private' }, from: U, text: 'القرآن' });
  const q = calls.filter((c) => ['sendMessage', 'sendPhoto'].includes(c.method)).at(-1);
  assert.match(String(q.body.caption || q.body.text), /القرآن/);
  const { calls: c2, env: e2 } = makeEnv({ owner: 8368500979 });
  await handlePrivate(e2, { chat: { id: U.id, type: 'private' }, from: U, text: 'التوب' });
  const t = c2.filter((c) => ['sendMessage', 'sendPhoto'].includes(c.method)).at(-1);
  assert.ok(/توب|نقاط/.test(String(t.body.text || t.body.caption)));
});
