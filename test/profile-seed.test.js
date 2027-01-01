// 2027-01-01 · بذر ملف العضو خرج من مسار الرد:
// ١) ميتنادىش قبل ٣ رسايل. ٢) ميتكررش في كل رسالة لو الموديل مالقيش حقائق.
// ٣) مسار الرد ميعملش موديل زيادة قبل ما يبعت — البذر في الخلفية.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeEnv } from './fake.js';
import { run, first } from '../src/store.js';
import { seedProfileIfNeeded } from '../src/ai.js';

const USER = 5252;
const CHAT = -100888;

function scene(answer = '- بيشتغل مبرمج') {
  const { env } = makeEnv({ owner: 1 });
  env.AI = { run: async () => ({ response: answer }) };
  return env;
}

async function talk(env, n) {
  for (let i = 1; i <= n; i += 1) {
    await run(env, 'INSERT INTO ai_chat (chat_id, user_id, role, text, ts) VALUES (?, ?, ?, ?, ?)', [
      CHAT, USER, i % 2 ? 'user' : 'assistant', `رسالة رقم ${i}`, new Date().toISOString(),
    ]);
  }
}

test('أقل من ٣ رسايل: مفيش بذر ومفيش موديل', async () => {
  const env = scene();
  await talk(env, 2);
  const res = await seedProfileIfNeeded(env, CHAT, USER);
  assert.equal(res, 0, 'بذر قبل ٣ رسايل');
  const prof = await first(env, 'SELECT facts FROM ai_profile WHERE user_id = ?', [USER]);
  assert.ok(!prof, 'اتكتب ملف من غير داعي');
});

test('٣ رسايل: الملف بيتبذر مرة واحدة', async () => {
  const env = scene();
  await talk(env, 3);
  const res = await seedProfileIfNeeded(env, CHAT, USER);
  assert.equal(res, 3);
  const prof = await first(env, 'SELECT facts FROM ai_profile WHERE user_id = ?', [USER]);
  assert.match(String(prof?.facts || ''), /مبرمج/, 'الحقائق مش محفوظة');
});

test('الموديل مالقيش حقائق: مبيتحسبلوش موديل في كل رسالة (كل ١٠ بس)', async () => {
  const env = scene('مفيش');
  await talk(env, 4);
  assert.equal(await seedProfileIfNeeded(env, CHAT, USER), 4, 'أول بذر ما اشتغلش');
  // ٤ رسايل كمان: لسه أقل من ١٠ — مفيش نداء تاني
  await talk(env, 3); // بقوا ٧
  assert.equal(await seedProfileIfNeeded(env, CHAT, USER), 0, 'كرر البذر بدري');
  // نوصل ١٤ رسالة: الفرق بقى ١٠ — يبذر تاني مرة واحدة
  await talk(env, 7);
  assert.equal(await seedProfileIfNeeded(env, CHAT, USER), 14, 'ما بذرش بعد ١٠ رسايل');
});

test('مسار الرد: البذر في الخلفية مش قبل الرد', () => {
  const src = fs.readFileSync(fileURLToPath(new URL('../src/ai.js', import.meta.url)), 'utf8');
  assert.match(src, /seedProfileIfNeeded\(env, chatId, user\.id\)/, 'الاستدعاء مش موجود');
  assert.ok(!/await updateProfile\(env, user\.id, tr, ''\)/.test(src), 'لسه فيه updateProfile متستني جوه مسار الرد');
});
