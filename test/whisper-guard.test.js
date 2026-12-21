// الهمسة (تختفي وتنتهي) + الرتب في التوب + سبب الحماية واضح.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { openWhisper, handleCommand } from '../src/features.js';
import { registerGroup, getSettings, saveSettings, run } from '../src/store.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21, OTHER = 22;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  return { ...box, chat };
}

async function makeWhisper(env, chat, { body = 'كلام سري', age = 0, opened = null } = {}) {
  const id = 'w' + Math.random().toString(36).slice(2, 10);
  const createdAt = new Date(Date.now() - age).toISOString();
  await run(
    env,
    'INSERT INTO whispers (id, chat_id, from_id, to_id, body, to_name, created_at, opened_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [id, chat, MEMBER, OTHER, body, 'u' + OTHER, createdAt, opened],
  );
  return id;
}

const cbOf = (userId, id, messageId = 777) => ({ id: 'cb' + id, from: { id: userId }, message: { message_id: messageId }, data: `wh:${id}` });

test('الهمسة الجديدة بتوصل في الخاص ومعاها زرار مسح', async () => {
  const { env, chat, calls } = await setup();
  const id = await makeWhisper(env, chat);
  await openWhisper(env, cbOf(OTHER, id), id);
  const dms = sent(calls, 'sendMessage').filter((c) => c.body.chat_id === OTHER);
  assert.equal(dms.length, 1, 'رسالة واحدة في الخاص');
  assert.match(dms[0].body.text, /كلام سري/);
  const buttons = dms[0].body.reply_markup?.inline_keyboard?.flat() || [];
  assert.ok(buttons.some((b) => b.callback_data === `whdel:${id}`), 'زرار المسح موجود');
});

test('الهمسة بعد ٢٤ ساعة بتنتهي ومبتتوصلش', async () => {
  const { env, chat, calls } = await setup();
  const id = await makeWhisper(env, chat, { age: 25 * 60 * 60 * 1000 });
  const res = await openWhisper(env, cbOf(OTHER, id), id);
  assert.equal(res.ok, true);
  assert.equal(sent(calls, 'sendMessage').filter((c) => c.body.chat_id === OTHER).length, 0, 'مفيش رسالة اتبعتت');
  const alert = sent(calls, 'answerCallbackQuery').pop();
  assert.match(alert.body.text, /انتهت/);
});

test('الهمسة متتفتحش لغير صاحبها ولا مرتين', async () => {
  const { env, chat, calls } = await setup();
  const id = await makeWhisper(env, chat);
  await openWhisper(env, cbOf(MEMBER, id), id); // المرسل نفسه
  assert.equal(sent(calls, 'sendMessage').filter((c) => c.body.chat_id === MEMBER).length, 0, 'المرسل مش بيفتحها');
  await openWhisper(env, cbOf(OTHER, id), id); // المرة الأولى
  await openWhisper(env, cbOf(OTHER, id), id); // المرة التانية
  const dms = sent(calls, 'sendMessage').filter((c) => c.body.chat_id === OTHER);
  assert.equal(dms.length, 1, 'مرة واحدة بس');
});

test('زرار مسح الهمسة بيمسح رسالة الخاص، ومش بيشتغل لغيره', async () => {
  const { env, chat, calls } = await setup();
  const id = await makeWhisper(env, chat);
  await openWhisper(env, cbOf(OTHER, id), id);
  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, callback_query: { id: 'cbd', from: { id: MEMBER }, message: { message_id: 777 }, data: `whdel:${id}` } });
  assert.equal(sent(calls.slice(before), 'deleteMessage').length, 0, 'المرسل مش بيمسحها');
  const before2 = calls.length;
  await handleUpdate(env, { update_id: ++n, callback_query: { id: 'cbd2', from: { id: OTHER }, message: { message_id: 777 }, data: `whdel:${id}` } });
  const dels = sent(calls.slice(before2), 'deleteMessage');
  assert.equal(dels.length, 1);
  assert.equal(dels[0].body.chat_id, OTHER);
  assert.equal(dels[0].body.message_id, 777);
});

test('توب النقط بيبان فيه رتبة كل عضو', async () => {
  const { env, chat, calls } = await setup();
  const at = new Date().toISOString();
  await run(env, 'INSERT INTO members (chat_id, user_id, first_name, points, last_seen) VALUES (?, ?, ?, ?, ?)', [chat, MEMBER, 'متفوق', 500, 1]);
  await run(env, 'INSERT INTO members (chat_id, user_id, first_name, points, last_seen) VALUES (?, ?, ?, ?, ?)', [chat, OTHER, 'جديد', 5, 1]);
  await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)', [chat, MEMBER, 'متفوق', 400, at]);
  await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)', [chat, OTHER, 'جديد', 5, at]);
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'توب'));
  const out = sent(calls.slice(before), 'sendMessage').map((c) => c.body.text).join('\n');
  assert.match(out, /متفوق/);
  assert.match(out, /جديد/);
  assert.match(out, /🌱|⚡|🎯|🔥|🏆|👑/, 'فيه رتبة جنب النقط');
});

test('الحماية: لينك بيتشال وبيتقال السبب', async () => {
  const { env, chat, calls } = await setup();
  const settings = await getSettings(env, chat);
  settings.locks = { ...(settings.locks || {}), links: true };
  await saveSettings(env, chat, settings);
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'خدوا الملزمة من هنا https://example.com/file.pdf'));
  const dels = sent(calls.slice(before), 'deleteMessage');
  assert.equal(dels.length, 1, 'الرسالة اتمسحت');
  const notes = sent(calls.slice(before), 'sendMessage').map((c) => c.body.text).join('\n');
  assert.match(notes, /لينك|رابط/, 'السبب واضح');
});

test('الحماية مقفولة: اللينك بيعدي', async () => {
  const { env, chat, calls } = await setup();
  const settings = await getSettings(env, chat);
  settings.locks = { ...(settings.locks || {}), links: false };
  await saveSettings(env, chat, settings);
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'خدوا الملزمة من هنا https://example.com/file.pdf'));
  assert.equal(sent(calls.slice(before), 'deleteMessage').length, 0, 'مفيش مسح');
});
