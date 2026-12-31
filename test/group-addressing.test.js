// 2026-12-29 · تفريق محمد: الأوامر المعروفة تشتغل من غير منشن، والكلام العادي بمنشن بس.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { setAiGroups } from '../src/ai-switch.js';

const OWNER = 1, MEMBER = 21;
let n = 0;
async function scene() {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, chat };
}
const say = (env, chat, text) => handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'عضو' }, text } });
const replies = (calls, chat) => calls.filter((c) => (c.method === 'sendMessage' || c.method === 'sendPhoto') && Number(c.body.chat_id) === Number(chat));

test('الأوامر المعروفة بتشتغل من غير منشن', async () => {
  for (const cmd of ['كلمه اليوم', 'فلوسي', 'توب', 'ذاكر 50', 'الختمة', 'تسبيح', 'ممتلكاتي', 'توب الفلوس', 'توب الجروبات', 'مينفعش']) {
    const { env, calls, chat } = await scene();
    const before = calls.length;
    await say(env, chat, cmd);
    assert.ok(replies(calls.slice(before), chat).length >= 1, `الأمر «${cmd}» مردش من غير منشن`);
  }
});

test('«ازيك يا بوت» من غير منشن ⇒ صفر', async () => {
  const { env, calls, chat } = await scene();
  const before = calls.length;
  await say(env, chat, 'ازيك يا بوت');
  assert.equal(replies(calls.slice(before), chat).length, 0, 'ردّ على الاسم من غير منشن');
});

test('«@HamyGroupBot ازيك» ⇒ رد لو كلام الجروبات مفتوح', async () => {
  const { env, calls, chat } = await scene();
  await setAiGroups(env, true);
  const before = calls.length;
  await say(env, chat, '@HamyGroupBot ازيك');
  assert.ok(replies(calls.slice(before), chat).length >= 1, 'مردش على المنشن');
});

test('كلام الجروبات مقفول ⇒ ولا رد على المنشن', async () => {
  const { env, calls, chat } = await scene();
  const before = calls.length;
  await say(env, chat, '@HamyGroupBot ازيك');
  assert.equal(replies(calls.slice(before), chat).length, 0, 'رد والكلام مقفول');
});

test('الجروب المكتوم ⇒ صفر في الحالتين', async () => {
  const { MUTED_CHATS } = await import('../src/mute.js');
  MUTED_CHATS.add('-1004289912888');
  try {
    const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
    const before = calls.length;
    for (const text of ['كلمه اليوم', '@HamyGroupBot ازيك', 'فلوسي', 'مينفعش']) {
      await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: -1004289912888, type: 'supergroup', title: 'Out of Office' }, from: { id: MEMBER, first_name: 'عضو' }, text } });
    }
    assert.equal(calls.slice(before).filter((c) => c.method === 'sendMessage' || c.method === 'sendPhoto').length, 0, 'ردّ في جروب مكتوم');
  } finally {
    MUTED_CHATS.delete('-1004289912888');
  }
});

test('أمر إداري بدون منشن: أدمن ينفّذ، عضو عادي يترفض', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [2] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  // عضو عادي
  let before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'عضو' }, text: 'كتم', reply_to_message: { message_id: 77, from: { id: 55, first_name: 'حد' } } } });
  const memberOut = replies(calls.slice(before), chat).map((c) => String(c.body.text || ''));
  assert.ok(!calls.slice(before).some((c) => c.method === 'restrictChatMember'), 'عضو عادي نفّذ كتم!');
  assert.ok(memberOut.length >= 1, 'مردش على العضو العادي برفض');
  // أدمن
  before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: 2, first_name: 'مشرف' }, text: 'كتم', reply_to_message: { message_id: 78, from: { id: 56, first_name: 'حد' } } } });
  assert.ok(calls.slice(before).some((c) => c.method === 'restrictChatMember'), 'الأدمن مكتمش من غير منشن');
});
