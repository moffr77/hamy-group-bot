// 2026-12-29 · محمد: «احلي حاجه فيكي ذاكرتك حلوه» مش أمر — البوت كان بيرد بذاكرته.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

let n = 0;
const say = (env, chat, uid, text, extra = {}) => handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'عضو' }, text, ...extra } });

test('«ذاكرتك» لوحدها ⇒ رد · جوه جملة ⇒ صفر', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  let before = calls.length;
  await say(env, chat, 21, 'ذاكرتك');
  assert.ok(sent(calls.slice(before), 'sendMessage').some((c) => /اللي فاكره/.test(String(c.body.text))), 'مردش على الأمر');
  before = calls.length;
  await say(env, chat, 21, 'احلي حاجه فيكي ذاكرتك حلوه');
  assert.equal(sent(calls.slice(before), 'sendMessage').filter((c) => /اللي فاكره/.test(String(c.body.text))).length, 0, 'رد على جملة عادية');
});
