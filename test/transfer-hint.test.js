// 2027-01-01 · «تحويل 10 لـ 123» كانت بتسكت خالص: المطابقة بتطلب «تحويل <رقم>»
// بالحرف، وأي صيغة تانية كانت بترجع false من غير أي رد للعضو.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';

const OWNER = 1;
let seq = 7000;

async function say(env, chat, text, from = 4242) {
  seq += 1;
  await handleUpdate(env, {
    update_id: seq,
    message: {
      message_id: seq, date: 1,
      chat: { id: chat, type: 'supergroup', title: 'احا' },
      from: { id: from, first_name: 'سارة' },
      text,
    },
  });
}

test('«تحويل 10 لـ 123» بترد بالشكل الصح بدل السكوت', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const before = sent(calls, 'sendMessage').length;
  await say(env, chat, 'تحويل 10 لـ 123');
  const after = sent(calls, 'sendMessage');
  assert.ok(after.length > before, 'مفيش أي رد — العضو اتصد');
  assert.match(String(after.at(-1).body.text || ''), /تحويل 500/, 'الرد مش بيوري الشكل الصح');
});

test('كلام عادي بيبدأ بـ«تحويل» من غير رقم: البوت بيسكت', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const before = sent(calls, 'sendMessage').length;
  await say(env, chat, 'تحويل الفلوس محتاج وقت');
  assert.equal(sent(calls, 'sendMessage').length, before, 'رد على كلام عادي');
});

test('«تحويل 100» من غير رد: رسالة بتشرح إن لازم رد', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await say(env, chat, 'تحويل 100');
  const last = sent(calls, 'sendMessage').at(-1);
  assert.match(String(last?.body?.text || ''), /رد على/, `الرد: ${String(last?.body?.text || '').slice(0, 60)}`);
});
