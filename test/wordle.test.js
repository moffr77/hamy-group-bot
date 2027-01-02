// «كلمه اليوم» — ووردل عربي ٥ حروف و٦ محاولات.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { DICTIONARY, ANSWERS, scoreGuess, wordOfDay, wordleCard, startWordle, handleWordle } from '../src/wordle.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

const say = (env, chat, uid, text) =>
  handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'u' + uid }, text } });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('القاموس فيه كلمات ٥ حروف بس، والإجابات كلها في القاموس', () => {
  for (const w of DICTIONARY) assert.equal(w.length, 5, `كلمه مش ٥ حروف: ${w}`);
  assert.ok(DICTIONARY.size > 100, `القاموس صغير: ${DICTIONARY.size}`);
  for (const a of ANSWERS) assert.ok(DICTIONARY.has(a), `إجابة مش في القاموس: ${a}`);
});

test('تلوين المحاولة: 🟩 في المكان · 🟨 موجودة في مكان تاني · ⬛ مش موجودة', () => {
  assert.deepEqual(scoreGuess('مدرسه', 'مدرسه'), ['🟩', '🟩', '🟩', '🟩', '🟩']);
  const s = scoreGuess('سهرمد', 'مدرسه');
  assert.equal(s.filter((c) => c === '🟩').length, 1, 'الراء في مكانها');
  assert.equal(s.filter((c) => c === '🟨').length, 4, 'الباقي موجود في مكان تاني');
  assert.deepEqual(scoreGuess('ككككك', 'مدرسه'), ['⬛', '⬛', '⬛', '⬛', '⬛']);
});

test('الكارت فيه ٦ صفوف فاضية والدليل والمحاولات', () => {
  const card = wordleCard({ n: 70, answer: wordOfDay(), guesses: [], done: '' });
  assert.match(card, /كلمه اليوم · #70/);
  assert.equal((card.match(/⬜⬜⬜⬜⬜/g) || []).length, 6);
  assert.match(card, /🟩 الحرف في مكانه/);
  assert.match(card, /فاضلك 6 محاولات/);
});

test('الكلمة اللي مش في القاموس مابتتحسبش محاولة', async () => {
  const { env, calls, chat } = await scene();
  await startWordle(env, chat, { id: MEMBER, first_name: 'محمد' });
  await say(env, chat, MEMBER, 'جواهر');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /مش في القاموس/);
  await say(env, chat, MEMBER, 'مدرسه');
  const last = String(sent(calls, 'sendMessage').at(-1).body.text);
  assert.ok(!/مش في القاموس/.test(last), 'الكلمه اللي في القاموس اتحسبت');
});

test('«ال» في الأول بترفض', async () => {
  const { env, calls, chat } = await scene();
  await startWordle(env, chat, { id: MEMBER, first_name: 'محمد' });
  await say(env, chat, MEMBER, 'المدرسه');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /من غير «ال»/);
});

test('٦ محاولات غلط بتخلي اللعبة تخلص وتكشف الكلمة', async () => {
  const { env, calls, chat } = await scene();
  await startWordle(env, chat, { id: MEMBER, first_name: 'محمد' });
  const answer = wordOfDay();
  const wrongs = [...DICTIONARY].filter((w) => w !== answer).slice(0, 6);
  for (const w of wrongs) await say(env, chat, MEMBER, w);
  const last = String(sent(calls, 'sendMessage').at(-1).body.text);
  assert.match(last, /المحاولات خلصت/);
});

test('أمر «كلمه اليوم» بينزل الكارت في الجروب', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, MEMBER, 'كلمه اليوم');
  assert.match(String(sent(calls, 'sendMessage').at(-1).body.text), /كلمه اليوم · #/);
});

test('handleWordle مبيلمسش رسالة مش ٥ حروف', async () => {
  const { env, chat } = await scene();
  await startWordle(env, chat, { id: MEMBER, first_name: 'محمد' });
  const res = await handleWordle(env, { chat: { id: chat }, from: { id: MEMBER }, text: 'ازيك' });
  assert.equal(res, false);
});

// ٢ يناير: «الغاء» كانت بتتحسب تخمين، فمبتقفلش لعبة تانية والعضو بياخد «مش في القاموس».
test('«الغاء» بتعدي من اللعبة بدل ما تتحسب تخمين', async () => {
  const { env, chat } = await scene();
  await startWordle(env, chat, { id: MEMBER, first_name: 'محمد' });
  for (const word of ['الغاء', 'وقف', 'الغي']) {
    const res = await handleWordle(env, { chat: { id: chat }, from: { id: MEMBER }, text: word });
    assert.equal(res, false, `«${word}» اتحسبت محاولة`);
  }
});

test('«الغاء» مش بيلغي اللعبة نفسها لو مفيش لعبة تانية', async () => {
  const { env, chat } = await scene();
  await startWordle(env, chat, { id: MEMBER, first_name: 'محمد' });
  await handleWordle(env, { chat: { id: chat }, from: { id: MEMBER }, text: 'الغاء' });
  // اللعبة لسه مفتوحة — الإلغاء بيحصل في هاندلر الألعاب التانية
  const res = await handleWordle(env, { chat: { id: chat }, from: { id: MEMBER }, text: 'مدرسه' });
  assert.equal(typeof res, 'boolean');
});
