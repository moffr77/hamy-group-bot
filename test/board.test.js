import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleBoardGames, boardCallback, startSnakes } from '../src/board.js';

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

test('المربعات: ٢٥ مربع في اللوحة كلهم أزرار', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await handleBoardGames(env, msg(chat, 11, 'المربعات'), { raw: 'المربعات' }), true);
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const kb = sent.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.length, 25);
  assert.ok(kb.every((b) => b.callback_data.startsWith('bd:q:p:')));
  assert.match(String(sent.body.text), /٦٠ خط/);
});

test('المربعات: دوس مربع بيوري أضلاعه الأربعة', async () => {
  const { env, calls, db, chat } = await scene();
  const started = await handleBoardGames(env, msg(chat, 11, 'المربعات'), { raw: 'المربعات' });
  assert.equal(started, true);
  const st = JSON.parse(db.prepare('SELECT json FROM game_state WHERE chat_id = ?').get(chat).json);
  await boardCallback(env, { id: 'cb', data: 'bd:q:p:12', from: { id: 11, first_name: 'عضو' }, message: { message_id: st.msg, chat: { id: chat } } });
  const edited = calls.filter((c) => c.method === 'editMessageText').at(-1);
  const kb = edited.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.filter((b) => b.callback_data.startsWith('bd:q:l:')).length, 4);
});

test('أمر مش بتاعنا بيرجع false', async () => {
  const { env, chat } = await scene();
  assert.equal(await handleBoardGames(env, msg(chat, 11, 'ازيك'), { raw: 'ازيك' }), false);
});
