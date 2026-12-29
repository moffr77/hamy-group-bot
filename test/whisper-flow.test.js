// مسار الهمسة كامل في الجروب: رد → همسه → كتابة النص → الوصول في الجروب، والأدمن يشوف الكل.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const OWNER = 1, SENDER = 21, TARGET = 22;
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

// 2026-12-29 · محمد: الهمسة خاصة فعليًا — في الخاص بس، وصفر حاجة في الجروب.
test('همسة بالنص في نفس الرسالة: بتوصل في الخاص ومفيش أي حاجة في الجروب', async () => {
  const { env, calls, chat } = await scene();
  const before = calls.length;
  await send(env, chat, SENDER, 'همسه كلام سري', replyTo(TARGET));
  const out = calls.slice(before);
  const groups = sent(out, 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.equal(groups.length, 0, 'فيه رسالة ظهرت في الجروب');
  const dm = sent(out, 'sendMessage').filter((c) => Number(c.body.chat_id) === TARGET);
  assert.ok(dm.some((c) => /كلام سري/.test(String(c.body.text))), 'نص الهمسة موصلش في الخاص');
});

test('همسة بخانة كتابة: البرومبت بيطلع في الجروب والنص اللي بعده بيتسلم', async () => {
  const { env, calls, chat } = await scene();
  let before = calls.length;
  await send(env, chat, SENDER, 'همسه', replyTo(TARGET));
  const prompt = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).at(-1);
  assert.match(String(prompt.body.text), /اكتب همستك/);
  assert.equal(prompt.body.reply_markup?.force_reply, true, 'خانة الكتابة في الجروب');

  before = calls.length;
  await send(env, chat, SENDER, 'ده نص الهمسة', replyTo(TARGET));
  const after = calls.slice(before);
  assert.equal(sent(after, 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).length, 0, 'ظهرت رسالة في الجروب');
  assert.ok(sent(after, 'sendMessage').some((c) => Number(c.body.chat_id) === TARGET && /ده نص الهمسة/.test(String(c.body.text))), 'موصلتش في الخاص');
});

test('الأدمن بيشوف كل الهمسات بأمر «الهمسات»', async () => {
  const { env, calls, chat } = await scene();
  await send(env, chat, SENDER, 'همسه سر تاني', replyTo(TARGET));
  const before = calls.length;
  await send(env, chat, OWNER, 'الهمسات');
  const out = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  const text = out.map((c) => String(c.body.text)).join(' | ');
  assert.match(text, /همسة|همسات/, 'الأدمن شاف قايمة الهمسات');
  assert.match(text, /سر تاني/, 'نص الهمسة باين للأدمن');
});

test('عضو عادي ميشوفش قايمة الهمسات', async () => {
  const { env, calls, chat } = await scene();
  await send(env, chat, SENDER, 'همسه سر', replyTo(TARGET));
  const before = calls.length;
  await send(env, chat, SENDER, 'الهمسات');
  const text = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).map((c) => String(c.body.text)).join(' | ');
  assert.doesNotMatch(text, /آخر \d+ همسة|همسة لـ/, 'مفيش قايمة همسات للعضو العادي');
});
