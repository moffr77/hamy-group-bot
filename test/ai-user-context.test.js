// سياق العضو في كل رد: الاسم · النقط · الترتيب — وممنوع السؤال عن الاسم.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  db.prepare('INSERT OR REPLACE INTO members (chat_id, user_id, first_name, points) VALUES (?, ?, ?, ?)').run(String(chat), MEMBER, 'محمد', 5236);
  return { env, calls, db, chat };
}

test('رد «ايه» في الخاص مبيسألش عن الاسم', async () => {
  const { env, calls } = await scene();
  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: MEMBER, type: 'private' }, from: { id: MEMBER, first_name: 'محمد' }, text: 'ايه' } });
  const texts = calls.slice(before).map((c) => String(c.body.text || '')).join(' | ');
  assert.doesNotMatch(texts, /اسمك إيه|اسمك ايه/, 'ممنوع يسأله عن اسمه');
});
