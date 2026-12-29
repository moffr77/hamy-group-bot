// محمد: البوت بعت في جروب من غير ما حد يوجهله كلام.
// 2026-12-29 · القاعدة النهائية: في الجروبات مفيش كلام خالص — لا رد على منشن،
// ولا رد على الرد عليه، ولا نداء بالاسم. الأوامر بس هي اللي بتتنفذ.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

async function scene() {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, chat };
}

const say = (env, chat, text, extra = {}) =>
  handleUpdate(env, {
    update_id: ++n,
    message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'عضو' }, text, ...extra },
  });

const chatReplies = (calls, chat) =>
  sent(calls, 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));

test('رسالة عادية في جروب من غير منشن ⇒ مفيش رد', async () => {
  for (const text of ['يا عم ده كله بيخاف منها', 'حتي بعت لوحدو بدون ما حد وجه له كلام', 'شكرا', 'تمام']) {
    const { env, calls, chat } = await scene();
    const before = calls.length;
    await say(env, chat, text);
    assert.equal(chatReplies(calls.slice(before), chat).length, 0, `ردّ على «${text}» من غير منشن`);
  }
});

test('إيموجي لوحدها في جروب ⇒ مفيش رد (السبب اللي محمد شافه)', async () => {
  for (const text of ['😂', '😆', '👍', '؟', '...']) {
    const { env, calls, chat } = await scene();
    const before = calls.length;
    await say(env, chat, text);
    assert.equal(chatReplies(calls.slice(before), chat).length, 0, `ردّ على «${text}» من غير منشن`);
  }
});

test('السلام عليكم في جروب ⇒ رد ثابت (لوحدها وبالمنشن)', async () => {
  for (const line of ['السلام عليكم', 'السلام عليكم @HamyGroupBot']) {
    const { env, calls, chat } = await scene();
    const before = calls.length;
    await say(env, chat, line);
    assert.equal(chatReplies(calls.slice(before), chat).length, 1, `«${line}»: رد واحد بالظبط`);
  }
});

test('نداء البوت بالاسم لوحده في الجروب ⇒ صفر (المنشن أو الرد بس)', async () => {
  const { env, calls, chat } = await scene();
  const before = calls.length;
  await say(env, chat, 'بوت');
  assert.equal(chatReplies(calls.slice(before), chat).length, 0, 'ردّ على الاسم من غير منشن');
});

test('رد على رسالة البوت في الجروب ⇒ مفيش رد', async () => {
  const { env, calls, chat } = await scene();
  const before = calls.length;
  await handleUpdate(env, {
    update_id: ++n,
    message: {
      message_id: ++n, date: 1,
      chat: { id: chat, type: 'supergroup', title: 'x' },
      from: { id: MEMBER, first_name: 'عضو' },
      text: '😂',
      reply_to_message: { message_id: 5, from: { id: 42, is_bot: true, first_name: 'Cyborg' }, text: 'حاجة' },
    },
  });
  assert.equal(chatReplies(calls.slice(before), chat).length, 0, 'ردّ على الرد المباشر على رسالته');
});

test('الخاص زي ما هو: إيموجي لوحدها بترد', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const before = calls.length;
  await handleUpdate(env, {
    update_id: ++n,
    message: { message_id: ++n, date: 1, chat: { id: OWNER, type: 'private' }, from: { id: OWNER, first_name: 'محمد' }, text: '😂' },
  });
  assert.ok(sent(calls.slice(before), 'sendMessage').length >= 1, 'الخاص بقى ساكت على الإيموجي');
});

// 2026-12-29 · «بس الأوامر كلها تشتغل» — الأمر بينفّذ حتى لو مكتوب مع منشن.
test('الأوامر لسه بتشتغل في الجروب — بالمنشن ومن غيره', async () => {
  for (const line of ['نقاطي', '@HamyGroupBot نقاطي', 'نقاطي @HamyGroupBot']) {
    const { env, calls, chat } = await scene();
    const before = calls.length;
    await say(env, chat, line);
    assert.ok(chatReplies(calls.slice(before), chat).length >= 1, `«${line}» مردش — الأمر لازم يشتغل`);
  }
});
