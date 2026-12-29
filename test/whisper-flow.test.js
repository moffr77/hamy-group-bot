// مسار الهمسة كامل في الجروب (تصميم ويندا): رسالة في الجروب **من غير النص** + زرار «رؤية».
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { handleCallback } from '../src/features.js';

const OWNER = 1, SENDER = 21, TARGET = 22, OTHER = 23;
let n = 0;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const send = (env, chat, uid, text, extra = {}) =>
  handleUpdate(env, {
    update_id: ++n,
    message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'عضو' + uid }, text, ...extra },
  });

const replyTo = (targetId, mid = 500) => ({ reply_to_message: { message_id: mid, from: { id: targetId, first_name: 'عضو' + targetId }, text: 'اهلا', chat: { id: 0, type: 'supergroup' } } });

const press = async (env, chat, uid, data) => {
  const before = [];
  await handleCallback(env, { id: 'cb' + (++n), data, from: { id: uid, first_name: 'u' }, message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } });
  return before;
};

test('همسة بالنص: رسالة في الجروب من غير النص + زرار رؤية', async () => {
  const { env, calls, chat } = await scene();
  const before = calls.length;
  await send(env, chat, SENDER, 'همسه كلام سري', replyTo(TARGET));
  const out = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.ok(out.length >= 1, 'مفيش رسالة همسة في الجروب');
  const last = out.at(-1);
  assert.match(String(last.body.text), /همسة لـ/);
  assert.doesNotMatch(String(last.body.text), /كلام سري/, 'النص ظاهر في الجروب!');
  assert.match(JSON.stringify(last.body.reply_markup || {}), /رؤية الهمسة/);
});

test('همسة من غير نص: خانة كتابة في الجروب', async () => {
  const { env, calls, chat } = await scene();
  const before = calls.length;
  await send(env, chat, SENDER, 'همسه', replyTo(TARGET));
  const out = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  const prompt = out.at(-1);
  assert.match(String(prompt.body.text), /اكتب همستك/);
  assert.equal(prompt.body.reply_markup?.force_reply, true);
});

test('المستقبِل يفتح الهمسة، وغير المستقبِل يترفض، وصاحب البوت يفتح أي همسة', async () => {
  const { env, calls, db, chat } = await scene();
  await send(env, chat, SENDER, 'همسه كلام سري', replyTo(TARGET));
  const id = db.prepare('SELECT id FROM whispers ORDER BY created_at DESC LIMIT 1').get().id;
  let before = calls.length;
  await handleCallback(env, { id: 'x1', data: `wh:${id}`, from: { id: TARGET, first_name: 't' }, message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } });
  let answer = sent(calls.slice(before), 'answerCallbackQuery').at(-1);
  assert.match(String(answer.body.text), /كلام سري/, 'المستقبِل مقدرش يفتحها');
  before = calls.length;
  await handleCallback(env, { id: 'x2', data: `wh:${id}`, from: { id: OTHER, first_name: 'o' }, message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } });
  answer = sent(calls.slice(before), 'answerCallbackQuery').at(-1);
  assert.match(String(answer.body.text), /مش ليك/, 'حد تاني فتحها');
  before = calls.length;
  await handleCallback(env, { id: 'x3', data: `wh:${id}`, from: { id: OWNER, first_name: 'owner' }, message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } });
  answer = sent(calls.slice(before), 'answerCallbackQuery').at(-1);
  assert.match(String(answer.body.text), /كلام سري/, 'صاحب البوت مقدرش يفتحها');
});
