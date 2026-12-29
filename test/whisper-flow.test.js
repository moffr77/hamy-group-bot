// مسار الهمسة كامل في الجروب (تصميم ويندا): رسالة في الجروب **من غير النص** + زرار «رؤية».
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { handleCallback, handleWhisperDm } from '../src/features.js';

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

// 2026-12-29 · محمد: «همس» لوحدها = سطر واحد + زرار URL للخاص. صفر كتابة في الجروب،
// والنص بيتكتب في الخاص وبس، وبعدها كارت الهمسة بينزل في الجروب من غير النص.
test('همس لوحدها: زرار للخاص، والنص في الخاص، والكارت في الجروب', async () => {
  const { env, calls, db, chat } = await scene();
  let before = calls.length;
  await send(env, chat, SENDER, 'همسه', replyTo(TARGET));
  const prompt = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.equal(prompt.length, 1, 'لازم سطر واحد بس في الجروب');
  assert.equal(prompt[0].body.reply_markup?.force_reply, undefined, 'لسه فيه خانة كتابة في الجروب');
  const url = JSON.stringify(prompt[0].body.reply_markup || {});
  assert.match(url, /start=whisper_/, 'مفيش زرار يفتح الخاص');
  const token = (url.match(/start=whisper_([A-Za-z0-9]+)/) || [])[1];
  assert.ok(token, 'التوكن مش موجود في الزرار');
  before = calls.length;
  await handleWhisperDm(env, { message_id: 900, chat: { id: SENDER, type: 'private' }, from: { id: SENDER, first_name: 'عضو' + SENDER }, text: `/start whisper_${token}` });
  const dm = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(SENDER));
  assert.equal(dm.length, 1, 'لازم رسالة واحدة في الخاص');
  assert.match(String(dm[0].body.text), /اكتب همستك لـ/);
  before = calls.length;
  await handleWhisperDm(env, { message_id: 901, chat: { id: SENDER, type: 'private' }, from: { id: SENDER, first_name: 'عضو' + SENDER }, text: 'الكلام السري' });
  const group = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.ok(group.length >= 1, 'كارت الهمسة مانزلش في الجروب');
  assert.doesNotMatch(String(group.at(-1).body.text), /الكلام السري/, 'النص ظاهر في الجروب!');
  assert.match(JSON.stringify(group.at(-1).body.reply_markup || {}), /رؤية الهمسة/);
  const done = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(SENDER));
  assert.match(String(done.at(-1)?.body.text || ''), /تم/, 'مفيش تأكيد في الخاص');
  const row = db.prepare('SELECT body FROM whispers ORDER BY created_at DESC LIMIT 1').get();
  assert.equal(row.body, 'الكلام السري');
  before = calls.length;
  await handleWhisperDm(env, { message_id: 902, chat: { id: SENDER, type: 'private' }, from: { id: SENDER }, text: 'تاني' });
  assert.equal(sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).length, 0, 'التوكن اشتغل مرتين');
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
