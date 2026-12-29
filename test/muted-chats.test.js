// 2026-12-29 · طلب محمد: جروب «Out of Office» متكتّم — صفر ردود مهما كان الكلام.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { MUTED_CHATS, isMutedChat } from '../src/mute.js';

const MUTED = '-1004289912888';
let n = 0;

test('الكتم بيشتغل لما الجروب يتحط في القايمة (والقايمة فاضية دلوقتي)', async () => {
  MUTED_CHATS.add(MUTED);
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const before = calls.length;
  for (const text of ['القايمة', 'بوت', 'الالعاب', 'السلام عليكم', 'كلمه اليوم', 'فلوسي']) {
    await handleUpdate(env, {
      update_id: ++n,
      message: { message_id: ++n, date: 1, chat: { id: Number(MUTED), type: 'supergroup', title: 'Out of Office' }, from: { id: 21, first_name: 'عضو' }, text },
    });
  }
  assert.equal(sent(calls.slice(before), 'sendMessage').length, 0, 'ردّ في جروب متكتّم');
  MUTED_CHATS.delete(MUTED); // 2026-12-29 · محمد فك الكتم — القايمة بترجع فاضية
});

test('أي جروب تاني بيرد عادي (الكتم مش عام)', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: 21, first_name: 'عضو' }, text: 'القايمة' } });
  const out = calls.slice(before).filter((c) => (c.method === 'sendMessage' || c.method === 'sendPhoto') && Number(c.body.chat_id) === Number(chat));
  assert.ok(out.length >= 1, 'جروب عادي مردش');
  assert.equal(await isMutedChat(env, chat), false);
});
