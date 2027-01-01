// 2027-01-01 · السؤال التلقائي كان بينزل مرتين في نفس الثانية في الجروب:
// بلوك الكرون كان متكرر حرفيًا، والحارس (قراية ثم كتابة) مكانش ذرّي.
// الاختبارات دي بتقفل البابين.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { runAutoQuiz } from '../src/autoquiz.js';

const OWNER = 1;

async function makeActive(env, chat) {
  const { run } = await import('../src/store.js');
  await run(env, 'INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)', [String(chat), 1, 4242, new Date().toISOString()]);
}


test('استدعاءين في نفس اللحظة: سؤال واحد بس لكل جروب', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await makeActive(env, chat);
  const before = sent(calls, 'sendMessage').length;
  const [a, b] = await Promise.all([runAutoQuiz(env), runAutoQuiz(env)]);
  const after = sent(calls, 'sendMessage').length;
  assert.equal(after - before, 1, `نزل ${after - before} رسالة بدل واحدة`);
  assert.equal(a + b, 1, `الاتنين نفذوا: ${a} + ${b}`);
});

test('الحارس: مفيش سؤال تاني قبل ٩ دقايق', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await makeActive(env, chat);
  assert.equal(await runAutoQuiz(env), 1, 'أول سؤال');
  const after = sent(calls, 'sendMessage').length;
  assert.equal(await runAutoQuiz(env), 0, 'التاني المفروض يتوقف');
  assert.equal(sent(calls, 'sendMessage').length, after, 'نزل سؤال زيادة');
});

test('الكرون: كل مهمة مجدولة مرة واحدة في الفرع بتاع الـ١٠ دقايق', () => {
  const src = fs.readFileSync(fileURLToPath(new URL('../src/index.js', import.meta.url)), 'utf8');
  for (const name of ['autoquiz', 'cup', 'kings', 'titles', 'challenge']) {
    const hits = src.match(new RegExp(`cronTask\\(env, '${name}'`, 'g')) || [];
    assert.equal(hits.length, 1, `«${name}» متجدول ${hits.length} مرة`);
  }
});
