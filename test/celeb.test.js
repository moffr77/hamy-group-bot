import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { startCeleb, handleCeleb, celebCallback, WINDOW_MS } from '../src/celeb.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text) => ({ message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: from, first_name: 'عضو' + from }, text });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}
const lastText = (calls) => String(calls.filter((c) => c.method === 'sendMessage').at(-1)?.body?.text || '');

test('مشاهير: بينزل بكارت التلميح مش صورة', async () => {
  const { env, calls, chat } = await scene();
  const res = await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(res.started, true);
  const text = lastText(calls);
  assert.match(text, /مشاهير · 1 من 10/);
  assert.match(text, /الملك المصري/, 'التلميح نفسه');
  assert.match(text, /1\. اقرأ التلميح/);
  assert.equal(calls.filter((c) => c.method === 'sendPhoto').length, 0, 'مفيش صور');
});

test('مشاهير: الاسم الصح بيدي نقطة', async () => {
  const { env, calls, db, chat } = await scene();
  const res = await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(await handleCeleb(env, msg(chat, 11, res.name)), true);
  const all = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text)).join(' | ');
  assert.match(all, /اجابه صح/);
  // والجولة بتكمّل لوحدها بتلميح جديد
  assert.match(all, /مشاهير · 2 من 10/);
  assert.equal(Number(db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = 11').get(String(chat))?.points), 1);
});

test('مشاهير: الاسم الغلط بياخد «غلط» + الاسم الصح', async () => {
  const { env, calls, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(await handleCeleb(env, msg(chat, 11, 'حاجة غلط خالص')), true);
  assert.match(lastText(calls), /غلط/);
  assert.match(lastText(calls), /محمد صلاح/);
});

test('مشاهير: بيقبل الاسم بأشكاله (همزات)', async () => {
  const { env, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0.2 });
  assert.equal(await handleCeleb(env, msg(chat, 11, 'عادل امام')), true);
});

test('مشاهير: الوقت خلص بيكشف الاسم', async () => {
  const { env, calls, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(await handleCeleb(env, msg(chat, 11, 'اي حاجة'), { now: Date.now() + WINDOW_MS + 1000 }), true);
  assert.match(lastText(calls), /الوقت خلص/);
});

test('مشاهير: زرار الايقاف بيقفل', async () => {
  const { env, calls, chat } = await scene();
  await startCeleb(env, chat, { rng: () => 0 });
  assert.equal(await celebCallback(env, { data: `cb:stop:${chat}`, message: { chat: { id: chat } } }), true);
  assert.match(lastText(calls), /اتوقفت اللعبه/);
});
