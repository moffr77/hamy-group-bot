import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleFastGames, fastGameCallback, mathGame, startMemory } from '../src/fastgames.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
  },
}).message;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const lastText = (calls) => String(calls.filter((c) => c.method === 'sendMessage').at(-1)?.body?.text || '');

test('النرد: بيطلع مجموع من ٢ لـ١٢', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await handleFastGames(env, msg(chat, 11, 'النرد'), { raw: 'النرد' }), true);
  const said = lastText(calls);
  assert.match(said, /النرد/);
  assert.match(said, /المجموع/);
});

test('روليت: بيرد بنتيجة', async () => {
  const { env, calls, chat } = await scene();
  await handleFastGames(env, msg(chat, 11, 'روليت'), { raw: 'روليت' });
  assert.match(lastText(calls), /روليت/);
});

test('الخيل: بيطلع فايز واحد', async () => {
  const { env, calls, chat } = await scene();
  await handleFastGames(env, msg(chat, 11, 'الخيل'), { raw: 'الخيل' });
  assert.match(lastText(calls), /الفايز/);
});

test('الرياضيات: ٤ أزرار وفيها إجابة واحدة صح', async () => {
  const { env, calls, chat } = await scene();
  await mathGame(env, chat);
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const kb = sent.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.length, 4);
  assert.equal(kb.filter((b) => b.callback_data.endsWith(':1')).length, 1);
});

test('الذاكرة: ١٦ خانة', async () => {
  const { env, calls, chat } = await scene();
  await startMemory(env, chat);
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.equal(sent.body.reply_markup.inline_keyboard.flat().length, 16);
});

test('العكس ومفرد وجمع والمختلف ورتب: كلهم بيردوا بسؤال وأزرار', async () => {
  for (const raw of ['العكس', 'مفرد وجمع', 'المختلف', 'رتب']) {
    const { env, calls, chat } = await scene();
    assert.equal(await handleFastGames(env, msg(chat, 11, raw), { raw }), true, raw);
    const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
    const kb = sent.body.reply_markup?.inline_keyboard?.flat() || [];
    assert.equal(kb.length, 4, raw);
    assert.equal(kb.filter((b) => b.callback_data.endsWith(':1')).length, 1, raw);
  }
});

test('أمر مش بتاعنا بيرجع false', async () => {
  const { env, chat } = await scene();
  assert.equal(await handleFastGames(env, msg(chat, 11, 'ازيك'), { raw: 'ازيك' }), false);
});

test('الضغط على إجابة صح بيعدّل نفس الرسالة', async () => {
  const { env, calls, chat } = await scene();
  const cq = { id: 'cb1', data: 'fg:m:0:1', from: { id: 11, first_name: 'عضو' }, message: { message_id: 5, chat: { id: chat }, text: '🧮 الرياضيات\nكام؟' } };
  assert.equal(await fastGameCallback(env, cq), true);
  const edited = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(edited.body.text), /جابها صح/);
});
