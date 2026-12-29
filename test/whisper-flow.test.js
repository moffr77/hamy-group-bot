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

// 2026-12-29 · محمد (تصميم ويندا): «همس» لوحدها = سطر واحد + خانة كتابة، وبعد الكتابة
// الخانة ورسالة العضو بيتشالوا فورًا، والنص بيبان لصاحبه بس.
test('همس لوحدها: خانة كتابة، وبعد النص الخانة والرسالة بيتشالوا والكارت بينزل', async () => {
  const { env, calls, db, chat } = await scene();
  let before = calls.length;
  await send(env, chat, SENDER, 'همسه', replyTo(TARGET));
  const prompt = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.equal(prompt.length, 1, 'لازم سطر واحد بس في الجروب');
  assert.equal(prompt[0].body.reply_markup?.force_reply, true, 'مفيش خانة كتابة');
  const promptId = Number(db.prepare("SELECT value FROM state WHERE key LIKE 'wprompt:%'").get()?.value || 0);
  assert.ok(promptId > 0, 'الخانة مش مربوطة برسالة برومبت');
  // العضو كتب الهمسة كرد على الخانة
  before = calls.length;
  await handleUpdate(env, {
    update_id: ++n,
    message: {
      message_id: 888, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' },
      from: { id: SENDER, first_name: 'عضو' + SENDER }, text: 'الكلام السري',
      reply_to_message: { message_id: promptId, from: { id: 1, is_bot: true }, text: 'همسة' },
    },
  });
  const del = sent(calls.slice(before), 'deleteMessage').map((c) => String(c.body.message_id));
  assert.ok(del.includes('888'), 'رسالة العضو ماتشالتش');
  const card = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.ok(card.length >= 1, 'كارت الهمسة مانزلش');
  assert.doesNotMatch(String(card.at(-1).body.text), /الكلام السري/, 'النص ظاهر في الجروب!');
  assert.match(JSON.stringify(card.at(-1).body.reply_markup || {}), /رؤية الهمسة/);
  const row = db.prepare('SELECT body FROM whispers ORDER BY created_at DESC LIMIT 1').get();
  assert.equal(row.body, 'الكلام السري');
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
