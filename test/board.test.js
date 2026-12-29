import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleBoardGames, boardCallback, startSnakes, startSquares } from '../src/board.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text) => ({ message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: from, first_name: 'عضو' }, text });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('سلم وتعبان: بيبدأ بلوحة وزرار رمي', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await handleBoardGames(env, msg(chat, 11, 'سلم وتعبان'), { raw: 'سلم وتعبان' }), true);
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(String(sent.body.text), /سلم وتعبان/);
  const kb = sent.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.length, 1);
  assert.match(kb[0].callback_data, /^bd:s:0:0:1$/);
});

test('سلم وتعبان: الرمية بتعدّل نفس الرسالة مش بتبعت جديدة', async () => {
  const { env, calls, chat } = await scene();
  await startSnakes(env, chat);
  const before = calls.filter((c) => c.method === 'sendMessage').length;
  await boardCallback(env, { id: 'cb', data: 'bd:s:0:0:1', from: { id: 11, first_name: 'عضو' }, message: { message_id: 9, chat: { id: chat }, text: 'x' } });
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, before);
  assert.ok(calls.some((c) => c.method === 'editMessageText'));
});

test('المربعات: ٩ خانات كلها أزرار', async () => {
  const { env, calls, chat } = await scene();
  await startSquares(env, chat);
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const kb = sent.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.length, 9);
  assert.ok(kb.every((b) => b.callback_data.startsWith('bd:q:')));
});

test('المربعات: فتح مربع بيعدّل نفس الرسالة والبوت بيلعب بعده', async () => {
  const { env, calls, chat } = await scene();
  await startSquares(env, chat);
  await boardCallback(env, { id: 'cb', data: 'bd:q:000000000:0:0:4', from: { id: 11, first_name: 'عضو' }, message: { message_id: 9, chat: { id: chat }, text: 'x' } });
  const edited = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.ok(edited, 'مفيش تعديل للرسالة');
  const kb = edited.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.filter((b) => b.text === '⬜').length, 2, 'المفروض مربعين اتفتحوا');
});

test('أمر مش بتاعنا بيرجع false', async () => {
  const { env, chat } = await scene();
  assert.equal(await handleBoardGames(env, msg(chat, 11, 'ازيك'), { raw: 'ازيك' }), false);
});
