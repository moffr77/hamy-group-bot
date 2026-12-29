// 2026-12-29 · طلب محمد: البوت يمسح رسايله هو في جروب معيّن (آخر ٤٨ ساعة).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { logBotMessage, botMessages } from '../src/botlog.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21;
let n = 0;

test('كل رسالة بوت في الجروب بتتسجل، والخاص لأ', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'عضو' }, text: 'توب' } });
  const list = await botMessages(env, chat, 48);
  assert.ok(list.length >= 1, 'مفيش رسايل مسجلة');
  // الخاص مش بيتسجل
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: OWNER, type: 'private' }, from: { id: OWNER, first_name: 'محمد' }, text: 'توب' } });
  assert.equal((await botMessages(env, OWNER, 48)).length, 0, 'الخاص اتسجل');
});

test('«مسح رسايلي»: المشرف بيمسح، والعضو بيترفض', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'عضو' }, text: 'توب' } });
  // عضو عادي
  let before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'عضو' }, text: 'مسح رسايلي' } });
  assert.equal(sent(calls.slice(before), 'deleteMessage').length, 0, 'عضو عادي مسح رسايل البوت');
  // مشرف
  before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: ADMIN, first_name: 'مشرف' }, text: 'مسح رسايلي' } });
  assert.ok(sent(calls.slice(before), 'deleteMessage').length >= 1, 'المشرف ممسحش');
  const left = await botMessages(env, chat, 48);
  assert.ok(left.length <= 1, `السجل ماتنضفش: ${left.length}`);
});
