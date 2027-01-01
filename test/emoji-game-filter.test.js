// 2027-01-01 · لعبة «التشابه» كانت مستحيل تتكسب في الجروب: الفلتر الأول في
// handleUpdateInner بيرمي أي رسالة من غير حروف (إيموجي بس) قبل ما توصل للعبة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, run, first } from '../src/store.js';
import { startRiddle } from '../src/riddle.js';

const OWNER = 1;
let seq = 9000;

async function say(env, chat, text, from = 4242) {
  seq += 1;
  await handleUpdate(env, {
    update_id: seq,
    message: {
      message_id: seq, date: 1,
      chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: from, first_name: 'سارة' },
      text,
    },
  });
}

test('إيموجي من غير أي لعبة: لسه بيتفلتر (صفر ردود)', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await say(env, chat, '🏆');
  assert.equal(sent(calls, 'sendMessage').length, 0, 'رد على إيموجي في الهوا');
});

test('لعبة تشابه مفتوحة: الإيموجي الصح بيكسب نقطة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  // لعبة إيموجي (idx >= 300) بنفس اللي startRiddle بيعمله
  await run(env, 'INSERT OR REPLACE INTO riddle_games (chat_id, idx, q, a, at) VALUES (?, ?, ?, ?, ?)', [
    String(chat), 301, 'التشابه', '🏆', new Date().toISOString(),
  ]);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [
    `egame:${chat}`, JSON.stringify({ a: '🏆', exp: Date.now() + 600000 }), new Date().toISOString(),
  ]);
  await say(env, chat, '🏆');
  const last = String(sent(calls, 'sendMessage').at(-1)?.body?.text || '');
  assert.match(last, /مبروك|كسبت/, `الرد: ${last.slice(0, 60)}`);
});

test('startRiddle بيسجّل علم اللعبة، والإجابة الصح بتشيله', async () => {
  const { env } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  // نجبر اختيار لعبة إيموجي: rng بيرجع قيمة تخلّي idx >= 300
  await startRiddle(env, chat, { rng: () => 0.99 });
  const row = await first(env, 'SELECT idx, a FROM riddle_games WHERE chat_id = ?', [String(chat)]);
  const eg = await first(env, 'SELECT value FROM state WHERE key = ?', [`egame:${chat}`]);
  if (Number(row?.idx) >= 300) {
    assert.ok(eg?.value, 'علم اللعبة ما اتسجلش');
  }
  // لو اللعبة إيموجي: الإجابة الصح بتقفلها وتشيل العلم
  if (Number(row?.idx) >= 300) {
    await say(env, chat, String(row.a));
    const after = await first(env, 'SELECT value FROM state WHERE key = ?', [`egame:${chat}`]);
    assert.ok(!after?.value, 'العلم فضل بعد ما اللعبة خلصت');
  }
});
