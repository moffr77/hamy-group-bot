// المربعات: ٦×٦ نقط = ٢٥ مربع و٦٠ خط، أحمر ضد أزرق، والتايمر من الكرون.
import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup } from '../src/store.js';
import {
  sidesOf, squaresOfLine, renderBoard, pickBotLine, drawLine, dotsView, dotsButtons,
  startDots, dotsCallback, dotsTimeout,
} from '../src/dots.js';

const OWNER = 1, PLAYER = 11, OTHER = 12;

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}
const stateOf = (db, chat) => JSON.parse(db.prepare('SELECT json FROM game_state WHERE chat_id = ?').get(chat).json);

test('الهندسة: ٦٠ خط و٢٥ مربع وكل مربع ليه ٤ أضلاع', () => {
  const all = new Set();
  for (let sq = 0; sq < 25; sq += 1) {
    const sides = sidesOf(sq);
    assert.equal(sides.length, 4);
    for (const s of sides) { assert.ok(s >= 0 && s < 60); all.add(s); }
  }
  for (let li = 0; li < 60; li += 1) {
    const sqs = squaresOfLine(li);
    assert.ok(sqs.length >= 1 && sqs.length <= 2, `الخط ${li} ملامس ${sqs.length}`);
  }
  assert.equal(all.size, 60);
});

test('اللوحة نصها ٢١ حرف في كل سطر وبتكبر لما الخطوط ترسم', () => {
  const empty = renderBoard('0'.repeat(60), '0'.repeat(25));
  for (const line of empty.split('\n')) assert.equal(line.length, 21, line);
  assert.equal(empty.split('\n').length, 11);
  const lines = '0'.repeat(60).split('');
  lines[0] = '1';
  lines[35] = '1';
  const drawn = renderBoard(lines.join(''), '0'.repeat(25));
  assert.match(drawn, /---/);
  assert.match(drawn, /\|/);
});

test('قفل الضلع الرابع بياخد المربع، والبوت بيقفل لو عنده فرصة', () => {
  const state = { lines: '0'.repeat(60), owners: '0'.repeat(25) };
  const s0 = sidesOf(0);
  const l1 = [...state.lines];
  for (const li of [s0[0], s0[1], s0[2]]) l1[li] = '1';
  state.lines = l1.join('');
  assert.equal(drawLine(state, s0[3], '1'), 1);
  assert.equal(state.owners[0], '1');
  const s1 = sidesOf(1);
  const l2 = [...state.lines];
  for (const li of [s1[0], s1[1], s1[2]]) l2[li] = '1';
  state.lines = l2.join('');
  assert.equal(pickBotLine(state.lines), s1[3], 'البوت المفروض يقفل المربع');
});

test('بداية اللعبة: رسالة واحدة فيها اللوحة و٢٥ زرار وحالة في D1', async () => {
  const { env, calls, db, chat } = await scene();
  await startDots(env, chat, { id: PLAYER, first_name: 'محمد' });
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(String(sent.body.text), /٢٥ مربع/);
  const kb = sent.body.reply_markup.inline_keyboard.flat();
  assert.equal(kb.length, 25);
  const st = stateOf(db, chat);
  assert.equal(st.type, 'dots');
  assert.equal(st.lines.length, 60);
  assert.equal(st.owners.length, 25);
  assert.ok(st.deadline > Date.now());
});

test('رسم خط بيعدّل نفس الرسالة، واللي مش صاحب الدور ياخد «استنى دورك»', async () => {
  const { env, calls, db, chat } = await scene();
  await startDots(env, chat, { id: PLAYER, first_name: 'محمد' });
  const st0 = stateOf(db, chat);
  const cb = (uid, data) => ({ id: 'cb', data, from: { id: uid, first_name: 'u' + uid }, message: { message_id: st0.msg, chat: { id: chat } } });
  await dotsCallback(env, cb(OTHER, 'bd:q:p:0'));
  const toast = calls.filter((c) => c.method === 'answerCallbackQuery').at(-1);
  assert.match(String(toast.body.text), /استنى دورك/);
  await dotsCallback(env, cb(PLAYER, 'bd:q:p:0'));
  await dotsCallback(env, cb(PLAYER, 'bd:q:l:0:0'));
  assert.ok(calls.some((c) => c.method === 'editMessageText'));
  const st = stateOf(db, chat);
  assert.equal(st.lines[0], '1');
  assert.equal(st.sel, -1);
});

test('التايمر: الوقت خلص بيقفل اللعبة ومعاها «العب تاني»', async () => {
  const { env, calls, db, chat } = await scene();
  await startDots(env, chat, { id: PLAYER, first_name: 'محمد' });
  const before = stateOf(db, chat);
  assert.equal(await dotsTimeout(env, chat, before), true);
  const after = stateOf(db, chat);
  assert.equal(after.over, true);
  assert.equal(after.closed, 'timeout');
  const edited = calls.filter((c) => c.method === 'editMessageText').at(-1);
  assert.match(String(edited.body.text), /الوقت خلص/);
  assert.ok(edited.body.reply_markup.inline_keyboard.flat().some((b) => b.text === '🔁 العب تاني'));
});

test('نهاية اللعبة: رسالة الفوز و٣ أزرار (العب تاني · العب مع حد تاني · قفل)', async () => {
  const { env, calls, db, chat } = await scene();
  await startDots(env, chat, { id: PLAYER, first_name: 'محمد' });
  const st = stateOf(db, chat);
  st.lines = '1'.repeat(60);
  st.owners = '1'.repeat(25);
  st.over = true;
  const kb = dotsButtons(st).inline_keyboard.flat();
  assert.deepEqual(kb.map((b) => b.text), ['🔁 العب تاني', '🎲 العب مع حد تاني', 'قفل']);
  assert.match(dotsView(st), /٢٥ مربع/);
  await dotsCallback(env, { id: 'cb', data: 'bd:q:new', from: { id: PLAYER, first_name: 'محمد' }, message: { message_id: st.msg, chat: { id: chat } } });
  const fresh = stateOf(db, chat);
  assert.equal(fresh.lines, '0'.repeat(60));
});

test('الكرون بيلقط المربعات اللي وقتها خلص', async () => {
  const { gameTimeout } = await import('../src/gamestate.js');
  const { env, calls, db, chat } = await scene();
  await startDots(env, chat, { id: PLAYER, first_name: 'محمد' });
  const st = stateOf(db, chat);
  st.deadline = Date.now() - 1000;
  await db.prepare('UPDATE game_state SET json = ? WHERE chat_id = ?').run(JSON.stringify(st), chat);
  const closed = await gameTimeout(env, Date.now());
  assert.ok(closed >= 1, 'المفروض الكرون يلعب مكان اللاعب');
  assert.ok(calls.some((c) => c.method === 'editMessageText'));
});
