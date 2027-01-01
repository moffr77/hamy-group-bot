// 2027-01-01 · «صح ولا غلط» وهي فزورة مفتوحة كانت بتتحسب إجابة غلط:
// فحص الأمر قبل الألعاب كان بياخد أول كلمتين بس، وأوامر الـ٣ كلمات مكانتش بتتعرف.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';

const OWNER = 1;
let seq = 5000;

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

test('فزورة مفتوحة + «صح ولا غلط»: بتبدأ اللعبة مش بتتحسب إجابة غلط', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await say(env, chat, 'فزوره');
  const afterRiddle = sent(calls, 'sendMessage').length;
  assert.ok(afterRiddle > 0, 'الفزورة ما نزلتش');
  await say(env, chat, 'صح ولا غلط');
  const last = sent(calls, 'sendMessage').at(-1);
  const text = String(last?.body?.text || '');
  assert.ok(!/^غلط/.test(text), `اتحسبت إجابة غلط: ${text.slice(0, 80)}`);
  assert.match(text, /صح ولا غلط/, `مش لعبة صح/غلط: ${text.slice(0, 80)}`);
});

test('فزورة مفتوحة + «كلمه اليوم»: بتعدّي كأمر برضه', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await say(env, chat, 'فزوره');
  await say(env, chat, 'كلمه اليوم');
  const last = sent(calls, 'sendMessage').at(-1);
  const text = String(last?.body?.text || '');
  assert.ok(!/^غلط/.test(text), `اتحسبت إجابة غلط: ${text.slice(0, 80)}`);
});
