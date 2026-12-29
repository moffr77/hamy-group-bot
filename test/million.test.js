// «المليون»: ١٥ سؤال · سلم · لايف لاينز · بر أمان · مؤقت.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { BANK, LADDER, millionCard, startMillion, millionCallback, millionTimeout } from '../src/million.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const stateOf = (db, chat) => JSON.parse(db.prepare('SELECT json FROM million_games WHERE chat_id = ?').get(String(chat)).json);
const cbOf = (chat, data, uid = MEMBER) => ({ id: 'cb', data, from: { id: uid, first_name: 'محمد' }, message: { message_id: 900, chat: { id: chat } } });

test('البنك ١٦ سؤال والسلم ١٥ درجة لحد المليون', () => {
  assert.equal(BANK.length, 16);
  assert.equal(LADDER.length, 15);
  assert.equal(LADDER[0], 100);
  assert.equal(LADDER[4], 1000);
  assert.equal(LADDER[9], 32000);
  assert.equal(LADDER[14], 1000000);
  for (const [q, answer, wrong] of BANK) {
    assert.equal(wrong.length, 3, q);
    assert.ok(!wrong.includes(answer), `الاختيار الغلط فيه الصح: ${q}`);
  }
});

test('كارت السؤال الأول فيه القواعد المرقّمة والمؤقت والمضمون', () => {
  const st = { i: 0, won: 0, safe: 0, questions: BANK.slice(0, 15), removed: [], used: [], audience: null };
  const card = millionCard(st);
  assert.match(card, /السؤال 1 من 15 · على 100 جنيه/);
  assert.match(card, /1\. ١٥ سؤال ورا بعض/);
  assert.match(card, /عندك 30 ثانيه/);
  assert.match(card, /مضمون 0 ·  معاك 0/);
});

test('الإجابة الصح بتزود المبلغ وبتظهر في الكارت اللي بعده', async () => {
  const { env, calls, db, chat } = await scene();
  await startMillion(env, chat, { id: MEMBER, first_name: 'محمد' });
  const st = stateOf(db, chat);
  const correctK = st.questions[0][2].indexOf(st.questions[0][1]);
  await millionCallback(env, cbOf(chat, `ml:a:${correctK}`));
  const edited = String(sent(calls, 'editMessageText').at(-1).body.text);
  assert.match(edited, /صح!/);
  assert.match(edited, /معاك 100 جنيه/);
  assert.equal(stateOf(db, chat).i, 1);
});

test('الغلط بيقفل اللعبة ويكشف الصح', async () => {
  const { env, calls, db, chat } = await scene();
  await startMillion(env, chat, { id: MEMBER, first_name: 'محمد' });
  const st = stateOf(db, chat);
  const wrongK = [0, 1, 2, 3].find((k) => st.questions[0][2][k] !== st.questions[0][1]);
  await millionCallback(env, cbOf(chat, `ml:a:${wrongK}`));
  const text = String(sent(calls, 'editMessageText').at(-1).body.text);
  assert.match(text, /خلصت اللعبه/);
  assert.match(text, /الصح كان/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM million_games WHERE chat_id = ?').get(String(chat)).n, 0);
});

test('الجمهور بيطلع نسب والزر بيختفي، والضغطة الأولى بترد على طول', async () => {
  const { env, calls, db, chat } = await scene();
  await startMillion(env, chat, { id: MEMBER, first_name: 'محمد' });
  await millionCallback(env, cbOf(chat, 'ml:audience'));
  const edited = sent(calls, 'editMessageText').at(-1);
  assert.match(String(edited.body.text), /راي الجمهور/);
  assert.match(String(edited.body.text), /٪/);
  const kb = edited.body.reply_markup.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(!kb.includes('ml:audience'), 'الزر اختفى بعد الاستخدام');
  assert.ok(sent(calls, 'answerCallbackQuery').length >= 1, 'رد على الضغطة');
  assert.equal(stateOf(db, chat).used.includes('audience'), true);
});

test('غيّر السؤال: نفس الرقم ونفس المبلغ وسؤال جديد', async () => {
  const { env, calls, db, chat } = await scene();
  await startMillion(env, chat, { id: MEMBER, first_name: 'محمد' });
  const before = stateOf(db, chat).questions[0][0];
  await millionCallback(env, cbOf(chat, 'ml:swap'));
  const st = stateOf(db, chat);
  assert.equal(st.i, 0);
  assert.notEqual(st.questions[0][0], before);
  assert.match(String(sent(calls, 'editMessageText').at(-1).body.text), /سؤال جديد من نفس المستوى/);
});

test('حذف اتنين بيشيل اختيارين غلط', async () => {
  const { env, calls, db, chat } = await scene();
  await startMillion(env, chat, { id: MEMBER, first_name: 'محمد' });
  await millionCallback(env, cbOf(chat, 'ml:remove'));
  const st = stateOf(db, chat);
  assert.equal(st.removed.length, 2);
  assert.ok(!st.removed.includes(st.questions[0][2].indexOf(st.questions[0][1])));
  assert.match(String(sent(calls, 'editMessageText').at(-1).body.text), /اتشالت اجابتين غلط/);
});

test('المؤقت: الوقت خلص بيقفل اللعبة بالمضمون', async () => {
  const { env, calls, db, chat } = await scene();
  await startMillion(env, chat, { id: MEMBER, first_name: 'محمد' });
  const st = stateOf(db, chat);
  await millionTimeout(env, chat, st);
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /الوقت خلص/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM million_games WHERE chat_id = ?').get(String(chat)).n, 0);
});

test('أمر «المليون» بينزل أول سؤال في الجروب', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: MEMBER, first_name: 'u' }, text: 'المليون' } });
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /السؤال 1 من 15/);
});
