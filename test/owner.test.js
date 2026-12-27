import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, run } from '../src/store.js';
import { isOwner } from '../src/owner.js';

const OWNER = 8368500979;

test('صاحب البوت معروف من الرقم حتى لو مفيش OWNER_ID', () => {
  const { env } = makeEnv({ owner: 1 });
  assert.equal(isOwner(env, OWNER), true);
  assert.equal(isOwner(env, 999), false);
});

test('رسالة من صاحب البوت بتتعامل كأدمن حتى لو مش أدمن في الجروب', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 1,
    message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: OWNER, first_name: 'محمد' }, text: 'الاعدادات' },
  });
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');
  assert.ok(!/مشرف|أدمن بس|مالك/.test(out) || /الاعدادات|الحماية/.test(out), 'الأمر الإداري عدّى');
  assert.ok(out.length > 0, 'فيه رد');
});

test('دخول صاحب البوت بيترقّى أدمن بكل الصلاحيات', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 2,
    chat_member: {
      chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: OWNER, first_name: 'محمد' },
      old_chat_member: { status: 'left', user: { id: OWNER, first_name: 'محمد' } },
      new_chat_member: { status: 'member', user: { id: OWNER, first_name: 'محمد' } },
    },
  });
  const promo = calls.slice(before).find((c) => c.method === 'promoteChatMember');
  assert.ok(promo, 'نداء الترقية اتبعت');
  assert.equal(promo.body.user_id, OWNER);
  assert.equal(promo.body.can_promote_members, true);
  assert.equal(promo.body.can_manage_chat, true);
  const msg = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');
  assert.match(msg, /أدمن/, 'فيه رسالة في الجروب');
});

test('أوامر السلاش الإنجليزية بتشتغل زي العربي (صاحب البوت)', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 3,
    message: {
      message_id: 3, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: OWNER, first_name: 'محمد' },
      reply_to_message: { message_id: 4, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: 777, first_name: 'سبامر' }, text: 'سبام' },
      text: '/warn',
    },
  });
  const out = calls.slice(before).map((c) => c.body.text || c.body.caption || '').join('\n');
  assert.match(out, /إنذار|انذار/, '/warn بيعمل إنذار زي «انذار»');
});

test('تحديد العضو بالآيدي الرقمي بيشتغل (كان بيتقري كمدة كتم)', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 5,
    message: { message_id: 5, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: OWNER, first_name: 'محمد' }, text: 'كتم 5550001' },
  });
  const mute = calls.slice(before).find((c) => c.method === 'restrictChatMember');
  assert.ok(mute, 'الكتم اتنفذ على الآيدي');
  assert.equal(mute.body.user_id, 5550001);
});

test('تحديد العضو باليوزر من جروب تاني (كاش عام)', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const other = uniqueChat();
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  await run(env, 'INSERT INTO members (chat_id, user_id, first_name, username, last_seen) VALUES (?, ?, ?, ?, ?)', [other, 7770001, 'سارة', 'Jgjcvjva', new Date().toISOString()]);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 6,
    message: { message_id: 6, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: OWNER, first_name: 'محمد' }, text: 'كتم @Jgjcvjva' },
  });
  const mute = calls.slice(before).find((c) => c.method === 'restrictChatMember');
  assert.ok(mute, 'لاقاه من الكاش العام');
  assert.equal(mute.body.user_id, 7770001);
});

test('صاحب البوت محمي: البوت مبيحظروش ومبيكتموش', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 7,
    message: {
      message_id: 7, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: 42, first_name: 'مشرف' },
      reply_to_message: { message_id: 8, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: OWNER, first_name: 'محمد' }, text: 'أنا' },
      text: 'حظر',
    },
  });
  const banned = calls.slice(before).find((c) => ['banChatMember', 'restrictChatMember', 'kickChatMember'].includes(c.method));
  assert.equal(banned, undefined, 'مفيش حظر ولا كتم على صاحب البوت');
});

test('لو صاحب البوت اتحظر: البوت بيفك الحظر ويبعتله لينك', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 8,
    chat_member: {
      chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: 555, first_name: 'مشرف' },
      old_chat_member: { status: 'member', user: { id: OWNER, first_name: 'محمد' } },
      new_chat_member: { status: 'kicked', user: { id: OWNER, first_name: 'محمد' } },
    },
  });
  const unban = calls.slice(before).find((c) => c.method === 'unbanChatMember');
  assert.ok(unban, 'فك الحظر');
  assert.equal(unban.body.only_if_banned, true);
  const dm = calls.slice(before).find((c) => c.method === 'sendMessage' && String(c.body.chat_id) === String(OWNER));
  assert.ok(dm, 'بعتله في الخاص');
  assert.match(String(dm.body.text), /فكيت الحظر|لينك/);
});
