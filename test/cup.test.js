import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { CUP_QUESTIONS, cupAnswer, dayKey, handleCupCommand, questionsOf, standings, startCup } from '../src/cup.js';

const OWNER = 1;
const MEMBER = 77;
let n = 0;

const msg = (chat, from, text) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
  },
});

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const press = (chat, userId, data, messageId = 11) => ({
  update_id: ++n,
  callback_query: { id: 'cb' + n, from: { id: userId, first_name: 'لاعب' + userId }, data, message: { message_id: messageId, chat: { id: chat, type: 'supergroup' } } },
});

test('أسئلة الكاس: ٥ أسئلة، نفسها في نفس اليوم، ومختلفة بكرة', () => {
  const a = questionsOf('2026-12-29');
  const b = questionsOf('2026-12-29');
  const c = questionsOf('2026-12-30');
  assert.equal(a.length, CUP_QUESTIONS);
  assert.deepEqual(a.map((x) => x.q), b.map((x) => x.q));
  assert.notDeepEqual(a.map((x) => x.q), c.map((x) => x.q));
  for (const question of a) {
    assert.equal(question.options.length, 4);
    assert.ok(Number.isInteger(question.answer));
  }
});

test('بدء الكاس: مقدمة + أول سؤال بأربع أزرار', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await startCup(env, chat), true);
  const sends = calls.filter((c) => c.method === 'sendMessage');
  assert.match(String(sends[0].body.text), /كاس الجروبات الليلي بدأ/);
  const question = sends.at(-1);
  assert.match(String(question.body.text), /سؤال 1 من 5/);
  assert.equal(question.body.reply_markup.inline_keyboard.length, 4);
  // مفيش بدء تاني في نفس اليوم
  assert.equal(await startCup(env, chat), false);
});

test('إجابة صح بتحسب نقطة للجروب، والغلط لأ، ونفس العضو مبيجاوبش مرتين', async () => {
  const { env, db, chat } = await scene();
  await startCup(env, chat);
  const day = dayKey();
  const question = questionsOf(day)[0];
  const right = Number(question.answer);
  const wrong = (right + 1) % 4;

  await cupAnswer(env, press(chat, MEMBER, `cup:0:${wrong}`).callback_query);
  let row = db.prepare('SELECT score, players FROM cup_scores WHERE day = ? AND chat_id = ?').get(day, String(chat));
  assert.equal(Number(row.score), 0);
  assert.equal(Number(row.players), 1);

  // نفس العضو على نفس السؤال بعد ما غلط: مرفوض (والسؤال لسه مفتوح لباقي الجروب)
  await cupAnswer(env, press(chat, MEMBER, `cup:0:${right}`).callback_query);
  row = db.prepare('SELECT score FROM cup_scores WHERE day = ? AND chat_id = ?').get(day, String(chat));
  assert.equal(Number(row.score), 0);

  await cupAnswer(env, press(chat, 88, `cup:0:${right}`).callback_query);
  row = db.prepare('SELECT score FROM cup_scores WHERE day = ? AND chat_id = ?').get(day, String(chat));
  assert.equal(Number(row.score), 1);
});

test('الكاس بيمشي لآخر سؤال وبعدها بيقفل ويعرض الترتيب', async () => {
  const { env, calls, db, chat } = await scene();
  await startCup(env, chat);
  const day = dayKey();
  const questions = questionsOf(day);
  for (let step = 0; step < questions.length; step += 1) {
    await cupAnswer(env, press(chat, 100 + step, `cup:${step}:${questions[step].answer}`).callback_query);
  }
  const round = db.prepare('SELECT step FROM cup_rounds WHERE day = ? AND chat_id = ?').get(day, String(chat));
  assert.equal(round, undefined, 'الدورة بتتقفل بعد آخر سؤال');
  const score = db.prepare('SELECT score FROM cup_scores WHERE day = ? AND chat_id = ?').get(day, String(chat));
  assert.equal(Number(score.score), questions.length);
  assert.ok(calls.some((c) => /خلص كاس الليلة/.test(String(c.body.text))));
});

test('ترتيب الجروبات: الأعلى نقطة الأول', async () => {
  const { env, db } = await scene();
  const day = dayKey();
  const a = uniqueChat();
  const b = uniqueChat();
  db.prepare('INSERT INTO cup_scores (day, chat_id, score, players, at) VALUES (?, ?, ?, ?, ?)').run(day, String(a), 3, 2, new Date().toISOString());
  db.prepare('INSERT INTO cup_scores (day, chat_id, score, players, at) VALUES (?, ?, ?, ?, ?)').run(day, String(b), 5, 4, new Date().toISOString());
  const table = await standings(env, day, 10);
  assert.equal(String(table[0].chatId), String(b));
  assert.equal(table[0].score, 5);
});

test('أمر «كاس الجروبات» بيعرض الترتيب، و«كاس» للمشرف بس', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, MEMBER, 'كاس'));
  assert.match(String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text), /للمشرفين/);

  await handleUpdate(env, msg(chat, MEMBER, 'كاس الجروبات'));
  assert.match(String(calls.filter((c) => c.method === 'sendMessage').at(-1).body.text), /كاس الجروبات الليلي/);
});

test('بداية الكاس كارت واحد: الترحيب فوق أول سؤال (مش رسالتين)', async () => {
  const { env, calls, chat } = await scene();
  await startCup(env, chat);
  const sends = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(sends.length, 1, 'بداية الكاس لازم تبقى رسالة واحدة');
  const text = String(sends[0].body.text);
  assert.match(text, /كاس الجروبات الليلي بدأ/);
  assert.match(text, /سؤال 1 من 5/);
  assert.ok(sends[0].body.reply_markup, 'لازم أزرار الإجابة');
});

test('«دخّل جروبنا»: للمشرف، وبيطمّن من غير ما يبقى شرط للبداية', async () => {
  const { env, calls, chat } = await scene();
  await handleCupCommand(env, msg(chat, 11, 'دخل جروبنا').message, { raw: 'دخل جروبنا', admin: false });
  assert.match(String(calls.at(-1).body.text), /للمشرفين/);

  await handleCupCommand(env, msg(chat, 1, 'دخل جروبنا').message, { raw: 'دخل جروبنا', admin: true });
  assert.match(String(calls.at(-1).body.text), /جروبك داخل الكاس/);
  // البداية التلقائية فضلت زي ما هي
  assert.equal(await startCup(env, chat), true);
});
