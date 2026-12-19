import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import * as A from '../src/arena.js';

const ON = { games: { enabled: true } };
const P1 = { id: 11, first_name: 'محمد' };
const P2 = { id: 22, first_name: 'سارة' };
const msg = (chat, from, text) => ({ message_id: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from, text });
const cb = (chat, from, data) => ({ id: 'cb1', from, data, message: { message_id: 500, chat: { id: chat } } });
async function points(env, chat, user) {
  const row = await env.DB.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').bind(chat, user).first();
  return row?.points || 0;
}

test('المشنقة: دورة كاملة من الحروف للنقط', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startHangman(env, msg(chat, P1, 'المشنقة'), ON);
  const st = A.arena.get(chat);
  for (const ch of [...st.word]) await A.handleArenaCallback(env, cb(chat, P1, `hm:${ch}`));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P1.id), 3);
});

test('حجر ورقة مقص: مباراة كاملة', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startRps(env, msg(chat, P1, 'حجر ورقة مقص'), ON);
  for (let i = 0; i < 8 && A.arena.has(chat); i += 1) await A.handleArenaCallback(env, cb(chat, P1, 'rps:rock'));
  assert.equal(A.arena.has(chat), false);
});

test('خمن الرقم: التخمين الصح بيقفل ويدّي نقط', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startNumGuess(env, msg(chat, P1, 'خمن الرقم'), ON);
  await A.handleArenaMessage(env, msg(chat, P1, String(A.arena.get(chat).answer)));
  assert.equal(A.arena.has(chat), false);
  assert.ok((await points(env, chat, P1.id)) >= 1);
});

test('تحدي سريع: أول واحد يكتب ياخد ٣', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startFast(env, msg(chat, P1, 'تحدي سريع'), ON);
  await A.handleArenaMessage(env, msg(chat, P2, A.arena.get(chat).answer));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P2.id), 3);
});

test('أسئلة: الإجابة الصح ٢ نقط', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startQuiz(env, msg(chat, P1, 'سؤال'), ON);
  const st = A.arena.get(chat);
  await A.handleArenaCallback(env, cb(chat, P2, `qa:${st.id}:${st.q.answer}`));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P2.id), 2);
});

test('لودو: تسجيل وبداية ولعب لحد الفوز', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startLudo(env, msg(chat, P1, 'لودو'), ON);
  await A.handleArenaCallback(env, cb(chat, P1, 'ld:join'));
  await A.handleArenaCallback(env, cb(chat, P2, 'ld:join'));
  await A.handleArenaCallback(env, cb(chat, P1, 'ld:go'));
  for (let i = 0; i < 300 && A.arena.has(chat); i += 1) {
    const st = A.arena.get(chat);
    await A.handleArenaCallback(env, cb(chat, st.players[st.turn], 'ld:roll'));
  }
  assert.equal(A.arena.has(chat), false);
});

test('دومينو: تسجيل وبداية ولعب لحد ما حد يخلص', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startDomino(env, msg(chat, P1, 'دومينو'), ON);
  await A.handleArenaCallback(env, cb(chat, P1, 'dm:join'));
  await A.handleArenaCallback(env, cb(chat, P2, 'dm:join'));
  await A.handleArenaCallback(env, cb(chat, P1, 'dm:go'));
  for (let i = 0; i < 120 && A.arena.has(chat); i += 1) {
    const st = A.arena.get(chat);
    const who = st.players[st.turn];
    const idx = who.hand.findIndex((t) => t[0] === st.left || t[1] === st.left || t[0] === st.right || t[1] === st.right);
    if (idx < 0) break;
    await A.handleArenaCallback(env, cb(chat, who, `dm:p:${idx}`));
  }
  assert.equal(A.arena.has(chat), false);
});

test('مافيا: ٤ لاعبين، أدوار، ليل ونهار', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const players = [P1, P2, { id: 33, first_name: 'علي' }, { id: 44, first_name: 'نور' }];
  await A.startMafia(env, msg(chat, P1, 'مافيا'), ON);
  for (const p of players) await A.handleArenaCallback(env, cb(chat, p, 'mf:join'));
  await A.handleArenaCallback(env, cb(chat, P1, 'mf:go'));
  const st = A.arena.get(chat);
  assert.equal(st.players.length, 4);
  assert.ok(st.players.every((p) => p.role));
  assert.ok(sent(calls, 'sendMessage').filter((c) => c.body.chat_id !== chat).length >= 4);
  const mafia = st.players.find((p) => p.role === 'مافيا');
  const target = st.players.find((p) => p.role !== 'مافيا');
  await A.handleArenaCallback(env, cb(chat, mafia, `mf:kill:${target.id}`));
  await A.mafiaResolveNight(env, chat);
  assert.equal(A.arena.get(chat).phase, 'day');
});

test('كلمة السر: الواصف ما يقفلش، واللي يعرفها ياخد ٣', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startPassword(env, msg(chat, P1, 'كلمة السر'), ON);
  const word = A.arena.get(chat).answer;
  await A.handleArenaMessage(env, msg(chat, P1, word));
  assert.equal(A.arena.has(chat), true);
  await A.handleArenaMessage(env, msg(chat, P2, word));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P2.id), 3);
});

test('اوصف وخمن: اللي يعرفها ياخد ٣', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await A.startDescribe(env, msg(chat, P1, 'اوصف وخمن'), ON);
  await A.handleArenaMessage(env, msg(chat, P2, A.arena.get(chat).answer));
  assert.equal(A.arena.has(chat), false);
  assert.equal(await points(env, chat, P2.id), 3);
});

test('دومينو: البداية ما بتسيبش الدور على واحد مش عنده قطعة تمشي (٢٠٠ توزيعة)', async () => {
  const { env } = makeEnv();
  for (let round = 0; round < 200; round += 1) {
    const chat = uniqueChat();
    await A.startDomino(env, msg(chat, P1, 'دومينو'), ON);
    await A.handleArenaCallback(env, cb(chat, P1, 'dm:join'));
    await A.handleArenaCallback(env, cb(chat, P2, 'dm:join'));
    await A.handleArenaCallback(env, cb(chat, P1, 'dm:go'));
    const st = A.arena.get(chat);
    const who = st.players[st.turn];
    const playable = who.hand.some((t) => t[0] === st.left || t[1] === st.left || t[0] === st.right || t[1] === st.right);
    assert.ok(playable, `round ${round}: الدور على لاعب مش عنده قطعة`);
    A.arena.delete(chat);
  }
});
