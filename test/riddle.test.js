import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { startRiddle, handleRiddle, handleRiddleCommand, RIDDLES } from '../src/riddle.js';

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

test('بنك الفزازير ٩', () => {
  assert.equal(RIDDLES.length, 9);
});

test('الأربعة أشكال بتفتح فزورة', async () => {
  for (const word of ['فزورة', 'فزوره', 'الفزورة', 'الفزوره']) {
    const { env, calls, chat } = await scene();
    assert.equal(await handleRiddleCommand(env, msg(chat, 11, word), { raw: word }), true, word);
    assert.match(lastText(calls), /اسرع واحد يحل الفزوره/, word);
  }
});

test('إجابة صح: نقطة ورسالة مبروك', async () => {
  const { env, calls, db, chat } = await scene();
  await startRiddle(env, chat, { rng: () => 0 });
  assert.equal(await handleRiddle(env, msg(chat, 11, 'الشمعة')), true);
  assert.match(lastText(calls), /مبروك/);
  assert.equal(Number(db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = 11').get(String(chat))?.points), 1);
});

test('إجابة غلط: بيقول غلط + الإجابة الصح', async () => {
  const { env, calls, chat } = await scene();
  await startRiddle(env, chat, { rng: () => 0 });
  assert.equal(await handleRiddle(env, msg(chat, 11, 'الوجه')), true);
  const said = lastText(calls);
  assert.match(said, /غلط/);
  assert.match(said, /الشمعة/);
});

test('فزورة جديدة بتبدّل القديمة', async () => {
  const { env, calls, chat } = await scene();
  await startRiddle(env, chat, { rng: () => 0 });
  await startRiddle(env, chat, { rng: () => 0.99 });
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 2);
});

test('معاني: ٨ إيموجي، والإجابة الصح بتدي نقطة وتعليق', async () => {
  const { startMeaning, MEANINGS } = await import('../src/riddle.js');
  assert.equal(MEANINGS.length, 8);
  const { env, calls, db, chat } = await scene();
  await startMeaning(env, chat, { rng: () => 0 });
  assert.match(lastText(calls), /اسرع واحد يقول اسم الاموشن/);
  assert.equal(await handleRiddle(env, msg(chat, 11, 'فلفل')), true);
  assert.match(lastText(calls), /مبروك/);
  assert.match(lastText(calls), /المعاني/);
  assert.equal(Number(db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = 11').get(String(chat))?.points), 1);
});

test('معاني: أمر معاني بيفتح اللعبة', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await handleRiddleCommand(env, msg(chat, 11, 'معاني'), { raw: 'معاني' }), true);
  assert.match(lastText(calls), /الاموشن/);
});
