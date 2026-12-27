import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { arena } from '../src/arena.js';

test('إجابة الكويز بالكتابة بتتحسب زي الزرار', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [1] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  await handleUpdate(env, { update_id: 1, message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 1, first_name: 'محمد' }, text: 'كويز' } });
  const st = arena.get(chat);
  assert.ok(st && st.q, 'اللعبة بدأت');
  const right = st.q.options[st.q.answer];
  const before = calls.length;
  await handleUpdate(env, { update_id: 2, message: { message_id: 2, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 77, first_name: 'سارة' }, text: right } });
  const out = sent(calls.slice(before), 'sendMessage').map((c) => c.body.text).join('\n');
  assert.match(out, /إجابتك صح/, 'الكتابة بتتحسب إجابة');
});
