import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { startDeen, handleDeen, deenCallback, normAnswer, DEEN_BANK, WINDOW_MS } from '../src/deen.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text) => ({ message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: from, first_name: 'عضو' + from }, text });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const lastText = (calls) => String(calls.filter((c) => c.method === 'sendMessage').at(-1)?.body?.text || '');

test('البنك فيه ٢٠ سؤال ومفيش تكرار', () => {
  assert.equal(DEEN_BANK.length, 20);
  assert.equal(new Set(DEEN_BANK.map(([q]) => q)).size, 20);
});

test('تطبيع الإجابة: سورة القيامة = القيامة، والأرقام العربي والإنجليزي سواء', () => {
  assert.equal(normAnswer('سورة القيامة'), normAnswer('القيامة'));
  assert.equal(normAnswer('١٢'), normAnswer('12'));
});

test('بداية اللعبة: رسالة سؤال + زرار ايقاف + ٥ دقايق', async () => {
  const { env, calls, chat } = await scene();
  await startDeen(env, chat, { rng: () => 0 });
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(String(sent.body.text), /لعبه سؤال ديني/);
  assert.match(String(sent.body.text), /٥ دقايق/);
  assert.equal(sent.body.reply_markup.inline_keyboard.flat()[0].text, 'ايقاف اللعبه');
});

test('لعبة واحدة بس: التانية بترد شغاله دلوقتي', async () => {
  const { env, calls, chat } = await scene();
  await startDeen(env, chat, { rng: () => 0 });
  const res = await startDeen(env, chat, { rng: () => 0 });
  assert.equal(res.started, false);
  assert.match(lastText(calls), /شغاله دلوقتي/);
});

test('أول إجابة صح: نقطة + رسالة اجابه صح', async () => {
  const { env, calls, db, chat } = await scene();
  await startDeen(env, chat, { rng: () => 0 });
  const first = DEEN_BANK[0];
  assert.equal(await handleDeen(env, msg(chat, 11, first[1])), true);
  const said = lastText(calls);
  assert.match(said, /اجابه صح/);
  assert.match(said, /اللعبه: سؤال ديني/);
  assert.match(said, /اتزودت نقطه/);
  const row = db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = 11').get(String(chat));
  assert.equal(Number(row?.points), 1);
});

test('إجابة غلط: مفيش رد واللعبة شغالة', async () => {
  const { env, calls, chat } = await scene();
  await startDeen(env, chat, { rng: () => 0 });
  const before = calls.filter((c) => c.method === 'sendMessage').length;
  assert.equal(await handleDeen(env, msg(chat, 11, 'كلام غلط')), false);
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, before);
});

test('الوقت خلص: بتقفل وتعلن الإجابة', async () => {
  const { env, calls, chat } = await scene();
  await startDeen(env, chat, { rng: () => 0 });
  assert.equal(await handleDeen(env, msg(chat, 11, 'اي حاجة'), { now: Date.now() + WINDOW_MS + 1000 }), true);
  assert.match(lastText(calls), /الوقت خلص/);
});

test('زرار الايقاف بيقفل اللعبة', async () => {
  const { env, calls, chat } = await scene();
  await startDeen(env, chat, { rng: () => 0 });
  assert.equal(await deenCallback(env, { data: `dn:stop:${chat}`, message: { chat: { id: chat } } }), true);
  assert.match(lastText(calls), /اتوقفت اللعبه/);
});
