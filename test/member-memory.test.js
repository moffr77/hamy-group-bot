// 2026-12-29 · طلب محمد: عضو معروف يكتب «اسمي ايه» ⇒ يرد باسمه من غير سؤال.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

test('«اسمي ايه» في الجروب بالمنشن ⇒ الاسم من غير سؤال', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'أحمد' }, text: '@HamyGroupBot اسمي ايه' } });
  const out = sent(calls.slice(before), 'sendMessage').map((c) => String(c.body.text || '')).join(' | ');
  assert.match(out, /أحمد/, `مردش بالاسم: ${out}`);
  assert.doesNotMatch(out, /اسمك ايه|اسمك إيه|مين انت/, 'سأله عن اسمه');
});

test('«اسمي ايه» في الخاص ⇒ الاسم برضه', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: MEMBER, type: 'private' }, from: { id: MEMBER, first_name: 'سارة' }, text: 'اسمي ايه' } });
  const out = sent(calls.slice(before), 'sendMessage').map((c) => String(c.body.text || '')).join(' | ');
  assert.match(out, /سارة/);
});
