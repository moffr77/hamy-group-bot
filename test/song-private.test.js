// 2026-12-30 · «يوت» في الخاص: لازم يروح لمسار الأغاني مش للموديل.
// كان بيروح للـAI ويرد كلام عادي بدل ما يجيب الأغنية.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, sent } from './fake.js';
import { handlePrivate } from '../src/features.js';
import { AUDIO_LINES, pick } from '../src/voice.js';
import { escapeHtml } from '../src/text.js';

const OWNER = 1;
let n = 0;
const dm = (text) => ({ message_id: ++n, date: 1, chat: { id: OWNER, type: 'private' }, from: { id: OWNER, first_name: 'محمد' }, text });

const songLines = new Set([
  // 2026-12-31 · السطر بقى بيطلع فورًا قبل البحث، ولو مفيش نتيجة بيستبدله بـnotFound.
  ...AUDIO_LINES.fast.map((f) => f('اختبار')),
  ...AUDIO_LINES.notFound.map((f) => f('اختبار')),
  ...AUDIO_LINES.queued.map((f) => f('اختبار')),
  ...AUDIO_LINES.broken.map((f) => f()),
]);

test('يوت في الخاص: بيروح لمسار الأغاني، والموديل مبيتسألش', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  let aiCalls = 0;
  env.AI = { run: async () => { aiCalls += 1; return { response: 'رد من الموديل' }; } };
  await handlePrivate(env, dm('يوت اختبار'));
  const replies = sent(calls, 'sendMessage').map((c) => String(c.body.text || ''));
  assert.equal(aiCalls, 0, 'الموديل اتسأل — «يوت» في الخاص مش راح لمسار الأغاني');
  assert.equal(replies.includes('رد من الموديل'), false, 'رد الموديل طلع للأغنية');
  assert.ok(replies.some((t) => songLines.has(t)), `مفيش رد أغاني: ${JSON.stringify(replies)}`);
});

test('يوت من غير اسم: بيطلب الاسم، مش رد موديل', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  let aiCalls = 0;
  env.AI = { run: async () => { aiCalls += 1; return { response: 'رد من الموديل' }; } };
  await handlePrivate(env, dm('يوت'));
  assert.equal(aiCalls, 0);
  const replies = sent(calls, 'sendMessage').map((c) => String(c.body.text || ''));
  // «يوت» لوحدها مش أمر أغنية (مفيش مسافة واسم) — المهم إنها مش رد موديل.
  assert.equal(replies.includes('رد من الموديل'), false);
});
