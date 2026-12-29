import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleBoardGames, boardCallback, startSnakes } from '../src/board.js';

const OWNER = 1;
let n = 0;
const msg = (chat, from, text) => ({ message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: from, first_name: 'عضو' }, text });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

test('سلم وتعبان: بيبدأ بلوحة وزرار رمي', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await handleBoardGames(env, msg(chat, 11, 'سلم وتعبان'), { raw: 'سلم وتعبان' }), true);
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(String(sent.body.text), /سلم وتعبان/);
  const kb = sent.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.length, 1);
  // 2026-12-29 · محمد: اللعبة مربوطة بصاحبها — آيدي اللاعب جوه زرار الرمي.
  assert.match(kb[0].callback_data, /^bd:s:0:0:11$/);
});

test('سلم وتعبان: الرمية بتعدّل نفس الرسالة مش بتبعت جديدة', async () => {
  const { env, calls, chat } = await scene();
  await startSnakes(env, chat, { id: 11, first_name: 'عضو' });
  const before = calls.filter((c) => c.method === 'sendMessage').length;
  await boardCallback(env, { id: 'cb', data: 'bd:s:0:0:11', from: { id: 11, first_name: 'عضو' }, message: { message_id: 9, chat: { id: chat }, text: 'x' } });
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, before);
  assert.ok(calls.some((c) => c.method === 'editMessageText'));
});

test('المربعات: ٢٥ مربع في اللوحة كلهم أزرار', async () => {
  const { env, calls, chat } = await scene();
  assert.equal(await handleBoardGames(env, msg(chat, 11, 'المربعات'), { raw: 'المربعات' }), true);
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  const kb = sent.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.length, 25);
  assert.ok(kb.every((b) => b.callback_data.startsWith('bd:q:p:')));
  assert.match(String(sent.body.text), /٦٠ خط/);
});

test('المربعات: دوس مربع بيوري أضلاعه الأربعة', async () => {
  const { env, calls, db, chat } = await scene();
  const started = await handleBoardGames(env, msg(chat, 11, 'المربعات'), { raw: 'المربعات' });
  assert.equal(started, true);
  const st = JSON.parse(db.prepare('SELECT json FROM game_state WHERE chat_id = ?').get(chat).json);
  await boardCallback(env, { id: 'cb', data: 'bd:q:p:12', from: { id: 11, first_name: 'عضو' }, message: { message_id: st.msg, chat: { id: chat } } });
  const edited = calls.filter((c) => c.method === 'editMessageText').at(-1);
  const kb = edited.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.filter((b) => b.callback_data.startsWith('bd:q:l:')).length, 4);
});

test('أمر مش بتاعنا بيرجع false', async () => {
  const { env, chat } = await scene();
  assert.equal(await handleBoardGames(env, msg(chat, 11, 'ازيك'), { raw: 'ازيك' }), false);
});


// 2026-12-29 · محمد: «سلم وتعبان» كاملة — حركة اللاعبين، ضغطة واحدة للاتنين،
// اللي يوصل ١٠٠ ياخد نقط، ومحدش يلعب بدال صاحب اللعبة.
test('سلم وتعبان: ضغطة واحدة بتحرّك اللاعب والبوت', async () => {
  const { env, calls, chat } = await scene();
  await startSnakes(env, chat, { id: 11, first_name: 'عضو' });
  await boardCallback(env, { id: 'cb', data: 'bd:s:0:0:11', from: { id: 11, first_name: 'عضو' }, message: { message_id: 9, chat: { id: chat } } });
  const edited = String(calls.filter((c) => c.method === 'editMessageText').at(-1)?.body.text || '');
  const mine = Number((edited.match(/خانة <b>(\d+)<\/b>/) || [])[1] || 0);
  const bot = Number((edited.match(/البوت: خانة <b>(\d+)<\/b>/) || [])[1] || 0);
  assert.ok(mine > 0, 'اللاعب ماتحركش');
  assert.ok(bot > 0, 'البوت ماتحركش في نفس الضغطة');
});

test('سلم وتعبان: حد تاني ميحركش لعبة غيره', async () => {
  const { env, calls, chat } = await scene();
  await startSnakes(env, chat, { id: 11, first_name: 'عضو' });
  const before = calls.length;
  await boardCallback(env, { id: 'cb', data: 'bd:s:0:0:11', from: { id: 22, first_name: 'حد تاني' }, message: { message_id: 9, chat: { id: chat } } });
  assert.equal(calls.slice(before).filter((c) => c.method === 'editMessageText').length, 0, 'اللعبة اتحركت من غير صاحبها');
  const toast = String(calls.slice(before).filter((c) => c.method === 'answerCallbackQuery').at(-1)?.body.text || '');
  assert.match(toast, /مش بتاعتك/);
});

test('سلم وتعبان: حركة اللوحة — سلم · تعبان · رقم مظبوط للـ١٠٠', async () => {
  const { snakeStep } = await import('../src/board.js');
  assert.equal(snakeStep(1, 2).pos, 22, 'السلم مش بيطلع');
  assert.equal(snakeStep(16, 1).pos, 4, 'التعبان مش بينزل');
  assert.equal(snakeStep(98, 5).pos, 98, 'قبل رقم زيادة عن ١٠٠');
  assert.equal(snakeStep(95, 5).pos, 100, 'الوصول المظبوط لـ١٠٠');
});

test('سلم وتعبان: اللعبة بتخلص بفوز أو خسارة', async () => {
  const { env, calls, chat } = await scene();
  await startSnakes(env, chat, { id: 11, first_name: 'عضو' });
  // 2026-12-29 · التست كان بيقع عشوائيًا في CI: النرد عشوائي واللاعب على 95 ممكن
  // يعدّي 100 مرات. بنثبّت النرد على ٥ (95 + 5 = 100 بالظبط) فاللعبة تخلص من أول حركة.
  const realRandom = Math.random;
  Math.random = () => 0.7;
  let p1 = 95;
  for (let i = 0; i < 60; i += 1) {
    await boardCallback(env, { id: 'cb' + i, data: `bd:s:${p1}:0:11`, from: { id: 11, first_name: 'عضو' }, message: { message_id: 9, chat: { id: chat } } });
    const text = String(calls.filter((c) => c.method === 'editMessageText').at(-1)?.body.text || '');
    if (/كسب|البوت وصل/.test(text)) break;
    const kb = calls.filter((c) => c.method === 'editMessageText').at(-1)?.body.reply_markup?.inline_keyboard?.flat() || [];
    const next = String(kb[0]?.callback_data || '');
    if (!next.startsWith('bd:s:')) break;
    p1 = Number(next.split(':')[2]);
  }
  Math.random = realRandom;
  const final = String(calls.filter((c) => c.method === 'editMessageText').at(-1)?.body.text || '');
  assert.match(final, /كسب|البوت وصل/, 'اللعبة مخلصتش');
});


// 2026-12-29 · محمد: الفايز في «المربعات» بياخد نقط زي سلم وتعبان.
test('المربعات: قفل آخر مربع بيكسب اللاعب وياخد ١٠ نقط', async () => {
  const { sidesOf } = await import('../src/dots.js');
  const { env, calls, db, chat } = await scene();
  await handleBoardGames(env, msg(chat, 11, 'المربعات'), { raw: 'المربعات' });
  const row = db.prepare('SELECT json FROM game_state WHERE chat_id = ?').get(chat);
  const st = JSON.parse(row.json);
  // كل الخطوط مرسومة، وكل المربعات للاعب ما عدا الأخير
  const L = '1'.repeat(st.lines.length).split('');
  const O = '1'.repeat(st.owners.length).split('');
  O[24] = '0';
  const side = sidesOf(24)[0];
  L[side] = '0';
  st.lines = L.join('');
  st.owners = O.join('');
  st.turn = 1;
  st.over = false;
  db.prepare('UPDATE game_state SET json = ? WHERE chat_id = ?').run(JSON.stringify(st), chat);
  const before = calls.length;
  await boardCallback(env, { id: 'cb', data: `bd:q:l:24:0`, from: { id: 11, first_name: 'عضو' }, message: { message_id: st.msg, chat: { id: chat } } });
  const edited = String(calls.slice(before).filter((c) => c.method === 'editMessageText').at(-1)?.body.text || '');
  assert.match(edited, /نقط للفايز/, 'مفيش نقط للفايز');
});
