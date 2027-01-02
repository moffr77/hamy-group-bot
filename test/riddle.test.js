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

test('بنك الفزازير اتوسّع (ضمّ بنك الهزار) وأوله ٩ زي ما هو', () => {
  // ٢ يناير: كان ٩ بس — اللعبة كانت بتكرر نفس الفزازير. بقى ٦٤.
  assert.ok(RIDDLES.length >= 50, `البنك ${RIDDLES.length} بس`);
  assert.equal(RIDDLES[0][1], 'الشمعة');
  assert.equal(RIDDLES[8][1], 'حرف الصاد');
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

test('لغز: مفيش قبول لإجابة مش رد على رسالة اللغز', async () => {
  const { startLegz, LEGZ } = await import('../src/riddle.js');
  const { env, calls, chat } = await scene();
  await startLegz(env, chat, { rng: () => 0 });
  const before = calls.filter((c) => c.method === 'sendMessage').length;
  assert.equal(await handleRiddle(env, msg(chat, 11, LEGZ[0][1])), false, 'إجابة مش بالرد المفروض تترفض');
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, before);
});

test('لغز: غلط بالرد = لا مش دي، وصح بالرد = نقطة', async () => {
  const { startLegz, LEGZ } = await import('../src/riddle.js');
  const { env, calls, db, chat } = await scene();
  const started = await startLegz(env, chat, { rng: () => 0 });
  const reply = (text) => ({ message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: 11, first_name: 'عضو' }, text, reply_to_message: { message_id: started.messageId } });
  assert.equal(await handleRiddle(env, reply('حاجة غلط')), true);
  assert.match(lastText(calls), /لا، مش دي/);
  assert.equal(await handleRiddle(env, reply(LEGZ[0][1])), true);
  assert.match(lastText(calls), /مبروك/);
  assert.equal(Number(db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = 11').get(String(chat))?.points), 1);
});
