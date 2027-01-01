// 2027-01-01 · أوامر البنك («كنز» · «عقارات» · «شرطة» · «اسرق» · «البنك») كانت ناقصة
// من سجل الأوامر، فأي لعبة مفتوحة (زي «التشابه») كانت بتاكلها كإجابة غلط.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, run } from '../src/store.js';
import { commandAtStart, COMMAND_ROWS } from '../src/commands-registry.js';

const OWNER = 1;
let seq = 8000;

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

/** يفتح لعبة «التشابه» (إيموجي) مباشرة — idx >= 300 في جدول الألعاب. */
async function openEmojiGame(env, chat) {
  await run(env, 'INSERT OR REPLACE INTO riddle_games (chat_id, idx, q, a, at) VALUES (?, ?, ?, ?, ?)', [
    String(chat), 301, 'التشابه', '🎹', new Date().toISOString(),
  ]);
}

test('أوامر البنك كلها مسجلة في السجل', () => {
  for (const name of ['البنك', 'كنز', 'عقارات', 'اسرق', 'شرطة', 'فلوسي', 'راتب']) {
    assert.ok(COMMAND_ROWS.some(([t]) => t === name), `«${name}» مش في السجل`);
  }
  assert.equal(commandAtStart(['كنز'])?.text, 'كنز');
  assert.equal(commandAtStart(['عقارات'])?.text, 'عقارات');
});

test('لعبة التشابه مفتوحة + «كنز»: بتشتغل أمر مش إجابة غلط', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await openEmojiGame(env, chat);
  await say(env, chat, 'كنز');
  const last = String(sent(calls, 'sendMessage').at(-1)?.body?.text || '');
  assert.ok(!/مش نفسه/.test(last), `اتاكلت كإجابة: ${last.slice(0, 60)}`);
  assert.match(last, /كنز/, `الرد: ${last.slice(0, 60)}`);
});

test('لعبة التشابه مفتوحة + «عقارات»: بتشتغل أمر', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await openEmojiGame(env, chat);
  await say(env, chat, 'عقارات');
  const last = String(sent(calls, 'sendMessage').at(-1)?.body?.text || '');
  assert.ok(!/مش نفسه/.test(last), `اتاكلت كإجابة: ${last.slice(0, 60)}`);
});

test('إيموجي صح في لعبة التشابه لسه بيكسب نقطة', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await openEmojiGame(env, chat);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [
    `egame:${chat}`, JSON.stringify({ a: '🎹', exp: Date.now() + 600000 }), new Date().toISOString(),
  ]);
  await say(env, chat, '🎹');
  const last = String(sent(calls, 'sendMessage').at(-1)?.body?.text || '');
  assert.match(last, /مبروك|كسبت/, `الرد: ${last.slice(0, 60)}`);
});
