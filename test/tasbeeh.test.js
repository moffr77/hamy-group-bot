// «تسبيح»: العدّاد.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { openTasbeeh, tasbeehCallback, tasbeehCard } from '../src/tasbeeh.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}
const say = (env, chat, text, uid = MEMBER) =>
  handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'عضو' + uid }, text } });

test('تسبيح بيفتح عدّاد فيه الأذكار الأربعة', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, 'تسبيح');
  const msg = sent(calls, 'sendMessage').at(-1);
  assert.match(String(msg.body.text), /تسبيح/);
  assert.match(String(msg.body.text), /المجموع/);
  const kb = msg.body.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
  assert.equal(kb.length, 4);
});

test('كل دوسة بتزود واحد والرقم بيزيد في الرسالة', async () => {
  const { env, calls, db, chat } = await scene();
  await openTasbeeh(env, chat, { id: MEMBER, first_name: 'محمد' });
  const cb = { id: 'cb', data: 'ts:subhan', from: { id: MEMBER, first_name: 'محمد' }, message: { message_id: 700, chat: { id: chat } } };
  await tasbeehCallback(env, cb);
  await tasbeehCallback(env, cb);
  const row = db.prepare('SELECT n FROM tasbeeh WHERE chat_id = ? AND user_id = ? AND kind = ?').get(String(chat), MEMBER, 'subhan');
  assert.equal(Number(row.n), 2);
  const edited = String(sent(calls, 'editMessageText').at(-1).body.text);
  assert.match(edited, /المجموع: <b>2<\/b>/);
});

test('العدّاد لكل عضو لوحده', async () => {
  const { env, db, chat } = await scene();
  const cb = (uid) => ({ id: 'cb', data: 'ts:hamd', from: { id: uid, first_name: 'u' + uid }, message: { message_id: 701, chat: { id: chat } } });
  await tasbeehCallback(env, cb(MEMBER));
  await tasbeehCallback(env, cb(22));
  await tasbeehCallback(env, cb(22));
  const a = db.prepare('SELECT n FROM tasbeeh WHERE chat_id = ? AND user_id = ? AND kind = ?').get(String(chat), MEMBER, 'hamd');
  const b = db.prepare('SELECT n FROM tasbeeh WHERE chat_id = ? AND user_id = ? AND kind = ?').get(String(chat), 22, 'hamd');
  assert.equal(Number(a.n), 1);
  assert.equal(Number(b.n), 2);
});

test('توب التسبيح بيرتب', async () => {
  const { env, calls, chat } = await scene();
  await tasbeehCallback(env, { id: 'cb', data: 'ts:akbar', from: { id: MEMBER, first_name: 'محمد' }, message: { message_id: 702, chat: { id: chat } } });
  await say(env, chat, 'توب التسبيح');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /توب التسبيح/);
});

test('كارت التسبيح بيرجع نص وزراير', async () => {
  const { env, chat } = await scene();
  const card = await tasbeehCard(env, chat, { id: MEMBER, first_name: 'محمد' });
  assert.match(card.text, /المجموع: <b>0<\/b>/);
  assert.ok(card.kb.inline_keyboard.length >= 2);
});
