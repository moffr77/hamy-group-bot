// كلمه اليوم في الجروب: الكلمة المكتوبة بتتحسب مش تروح لرد اللعبة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { DICTIONARY, wordOfDay } from '../src/wordle.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

async function scene() {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, chat };
}
const say = (env, chat, text, uid = MEMBER) =>
  handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'u' + uid }, text } });

test('كلمه اليوم في الجروب: الكلمة الغلط من القاموس بتتحسب محاولة', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, 'كلمه اليوم');
  const answer = wordOfDay();
  const guess = [...DICTIONARY].find((w) => w !== answer);
  const before = calls.length;
  await say(env, chat, guess);
  const texts = sent(calls.slice(before), 'sendMessage').map((c) => String(c.body.text)).join(' | ');
  assert.match(texts, /فاضلك 5 محاولات/, 'المحاولة اتحسبت والكارت اتحدث');
  assert.doesNotMatch(texts, /مش فاهم/, 'رد اللعبة مكلش الكلمة');
});

test('كلمه اليوم في الجروب: كلمة مش في القاموس بترجع رسالة القاموس', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, 'كلمه اليوم');
  const before = calls.length;
  await say(env, chat, 'ززززز');
  const texts = sent(calls.slice(before), 'sendMessage').map((c) => String(c.body.text)).join(' | ');
  assert.match(texts, /مش في القاموس/);
});
