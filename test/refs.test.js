import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv } from './fake.js';
import { stripRefs } from '../src/text.js';
import { sendMessage, editMessage, sendPhoto } from '../src/tg.js';
import { askAi } from '../src/ai.js';

test('stripRefs: بيشيل سطر المراجع ويسيب الكلام زي ما هو', () => {
  assert.equal(stripRefs('تمام يا معلم\n[[REF: none]]'), 'تمام يا معلم');
  assert.equal(stripRefs('السيسي رئيس مصر.\n[[REF: person | السيسي | رئيس مصر]]'), 'السيسي رئيس مصر.');
  assert.equal(stripRefs('كلام عادي'), 'كلام عادي');
  // سطر المراجع في نص الرسالة نفسها (الموديل غلط) — بيتشال برضه
  assert.equal(stripRefs('قبل [[REF: none]] بعد').replace(/\s+/g, ' ').trim(), 'قبل بعد');
});

test('مفيش [[REF]] بيوصل تليجرام من أي مسار إرسال', async () => {
  const { env, calls } = makeEnv();
  await sendMessage(env, 555, 'تمام يا معلم\n[[REF: none]]');
  assert.equal(calls.at(-1).body.text, 'تمام يا معلم');

  await editMessage(env, 555, 9, 'رد معدّل [[REF: topic | الكورة | ماتش]]');
  assert.equal(calls.at(-1).body.text, 'رد معدّل');

  await sendPhoto(env, 555, 'file-id', 'كابشن\n[[REF: none]]');
  assert.equal(calls.at(-1).body.caption, 'كابشن');
});

test('askAi: النص اللي بيرجع للمستخدم نضيف، والمراجع بتفضل في rawText', async () => {
  const { env } = makeEnv();
  env.AI = { run: async () => ({ response: 'السيسي رئيس مصر.\n[[REF: person | السيسي | رئيس مصر]]' }) };
  const res = await askAi(env, { text: 'رئيس مصر مين؟' });
  assert.equal(res.ok, true);
  assert.equal(res.text.includes('[[REF'), false);
  assert.match(res.rawText, /\[\[REF: person/);
});
