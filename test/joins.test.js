// 2026-12-30 · «مين ضافني»: بنحفظ اللي ضاف العضو وقت الدخول، والأمر بيقوله.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const OWNER = 8368500979, INVITER = 6001, JOINED = 6002;
let n = 0;
const say = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });
const join = (c, inviter, user) => ({
  update_id: ++n,
  message: {
    message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' },
    from: { id: inviter, first_name: 'اللي ضاف' },
    new_chat_members: [{ id: user, first_name: 'العضو الجديد', is_bot: false }],
  },
});

test('«مين ضافني» بيقول اسم اللي ضاف العضو', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  await handleUpdate(env, join(chat, INVITER, JOINED));
  const before = calls.length;
  await handleUpdate(env, say(chat, JOINED, 'مين ضافني'));
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map(textOf).join(' | ');
  assert.match(out, /ضمّك للجروب/, 'مفيش رد على «مين ضافني»: ' + out);
  assert.match(out, /اللي ضاف/, 'اسم اللي ضافه مش ظاهر: ' + out);
});

test('«مين ضافني» لو العضو دخل بلينك بنفسه', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  await handleUpdate(env, join(chat, JOINED, JOINED)); // from == العضو نفسه (لينك)
  const before = calls.length;
  await handleUpdate(env, say(chat, JOINED, 'مين ضافني'));
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map(textOf).join(' | ');
  assert.match(out, /محدش ضافك/, 'مفيش رد للدخول باللينك: ' + out);
});

test('«مين ضافني» من عضو قديم مش مسجل', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  const before = calls.length;
  await handleUpdate(env, say(chat, 7777, 'مين ضافني'));
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map(textOf).join(' | ');
  assert.match(out, /معرفتش/, 'مفيش رد واضح: ' + out);
});

test('«آخر الإضافات»: للأدمن بس، وبيوضّح مين ضاف مين', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'ج', OWNER);
  await handleUpdate(env, join(chat, INVITER, JOINED));
  await handleUpdate(env, join(chat, INVITER, 6003));
  // عضو عادي بيترفض
  let before = calls.length;
  await handleUpdate(env, say(chat, 6100, 'اخر الاضافات'));
  let out = calls.slice(before).filter((c) => c.method === 'sendMessage').map(textOf).join(' | ');
  assert.match(out, /للمشرفين/, 'عضو عادي شاف الإضافات: ' + out);
  // الأدمن بيشوف
  before = calls.length;
  await handleUpdate(env, say(chat, OWNER, 'اخر الاضافات'));
  out = calls.slice(before).filter((c) => c.method === 'sendMessage').map(textOf).join(' | ');
  assert.match(out, /آخر ٢ إضافة|آخر 2 إضافة/, 'مفيش قايمة إضافات: ' + out);
  assert.match(out, /اللي ضاف/, 'اسم اللي ضاف مش ظاهر: ' + out);
  assert.match(out, /أكتر اللي بيضيفوا/, 'مفيش ملخص: ' + out);
});
