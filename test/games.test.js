import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, run } from '../src/store.js';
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

test('توب الأسبوع بيدّي بادج لأول ٣ بس', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [1] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const at = new Date().toISOString();
  for (const [id, name, pts] of [[11, 'أول', 50], [12, 'تاني', 30], [13, 'تالت', 20], [14, 'رابع', 5]]) {
    await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, ?, ?, ?)', [chat, id, name, pts, at]);
  }
  const before = calls.length;
  await handleUpdate(env, { update_id: 1, message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 1, first_name: 'محمد' }, text: 'التوب' } });
  const msgs = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '');
  const out = msgs.at(-1) || '';
  assert.match(out, /🥇/);
  assert.match(out, /🥈/);
  assert.match(out, /🥉/);
  assert.equal((out.match(/🥇|🥈|🥉/gu) || []).length, 3, 'تلات بادجات بس');
});

test('تحدي عضوين: «تحدي» بالرد على عضو بتبدأ إكس أو بينهم على طول', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [1] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 1,
    message: {
      message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: 21, first_name: 'محمد' },
      reply_to_message: { message_id: 2, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: 22, first_name: 'سارة' }, text: 'أنا' },
      text: 'تحدي',
    },
  });
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');
  assert.match(out, /تحدي/);
  const st = arena.get(chat);
  assert.equal(st.type, 'xo');
  assert.equal(st.started, true, 'اللعبة بدأت على طول');
  assert.equal(st.players.length, 2, 'لاعبين اتنين');
  assert.deepEqual(st.players.map((p) => p.id).sort(), [21, 22]);
});

test('«التوب» شغال والكويز مفتوح (أوامر القراءة مش بتتبلع)', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [1] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  await handleUpdate(env, { update_id: 1, message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 1, first_name: 'محمد' }, text: 'كويز' } });
  assert.ok(arena.has(chat), 'الكويز مفتوح');
  const before = calls.length;
  await handleUpdate(env, { update_id: 2, message: { message_id: 2, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 5, first_name: 'سارة' }, text: 'التوب' } });
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');
  assert.ok(!/بالأزرار اللي فوق/.test(out), 'مش بيقول اللعبة بالأزرار');
  assert.match(out, /توب|مفيش حد سجّل/, 'التوب رد');
});

test('«تحدي» بالرد على رسالة البوت بيقول إن الرد على البوت مش تحدي', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [1] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const before = calls.length;
  await handleUpdate(env, {
    update_id: 1,
    message: {
      message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: 21, first_name: 'محمد' },
      reply_to_message: { message_id: 2, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: 9108489251, first_name: 'Cyborg', is_bot: true }, text: 'توب الأسبوع' },
      text: 'تحدي',
    },
  });
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').join('\n');
  assert.match(out, /رد على رسالة عضو/, 'بيشرح إن الرد على البوت مش تحدي');
});
