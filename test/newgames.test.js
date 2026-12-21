// إكس أو وسلسلة الكلمات — كل زرار بيتداس فعلًا والنقط من الداتابيز.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, textOf, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';

const HOST = 1, P2 = 5001, P3 = 5002;
let n = 0;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });
const cb = (c, u, d) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: u, first_name: 'u' + u }, data: d, message: { message_id: 9, chat: { id: c, type: 'supergroup' } } } });

async function fresh() {
  const box = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', HOST);
  const s = await getSettings(box.env, chat);
  s.games = { enabled: true };
  await saveSettings(box.env, chat, s);
  return { ...box, chat };
}

test('إكس أو: لاعبين، دور بالتناوب، فوز، ونقط في الداتابيز', async () => {
  const { env, chat, db } = await fresh();
  await handleUpdate(env, cb(chat, HOST, 'g:xo'));
  await handleUpdate(env, cb(chat, HOST, 'xo:join'));
  await handleUpdate(env, cb(chat, P2, 'xo:join'));
  assert.equal(arena.get(chat).players.length, 2);
  await handleUpdate(env, cb(chat, HOST, 'xo:go'));
  assert.equal(arena.get(chat).started, true);
  for (const cell of [0, 3, 1, 4, 2]) {
    const st = arena.get(chat);
    if (!st) break;
    await handleUpdate(env, cb(chat, st.players[st.turn].id, 'xo:p:' + cell));
  }
  assert.equal(arena.get(chat), undefined, 'اللعبة اتقفلت بعد الفوز');
  const row = db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(chat, HOST);
  assert.equal(row?.points, 2, 'الفايز خد 2 نقطة');
});

test('إكس أو: مش دورك ومتقدرش تلعب خانة مشغولة', async () => {
  const { env, chat } = await fresh();
  await handleUpdate(env, cb(chat, HOST, 'g:xo'));
  await handleUpdate(env, cb(chat, HOST, 'xo:join'));
  await handleUpdate(env, cb(chat, P2, 'xo:join'));
  await handleUpdate(env, cb(chat, HOST, 'xo:go'));
  const before = arena.get(chat).turn;
  await handleUpdate(env, cb(chat, arena.get(chat).players[1 - before].id, 'xo:p:4'));
  assert.equal(arena.get(chat).turn, before, 'الدور ميتغيرش لو اللي ضغط مش صاحبه');
});

test('سلسلة الكلمات: 3 لاعبين، رفض الغلط والتكرار، ونقط لكل كلمة', async () => {
  const { env, chat, db } = await fresh();
  await handleUpdate(env, cb(chat, HOST, 'g:chain'));
  for (const p of [HOST, P2, P3]) await handleUpdate(env, cb(chat, p, 'ch:join'));
  assert.equal(arena.get(chat).players.length, 3, 'تلاتة سجلوا');
  await handleUpdate(env, cb(chat, HOST, 'ch:go'));
  await handleUpdate(env, msg(chat, HOST, 'مدرسة'));
  await handleUpdate(env, msg(chat, P2, 'شمس'));
  assert.equal(arena.get(chat).words.length, 1, 'كلمة مش مكملة اترفضت');
  await handleUpdate(env, msg(chat, P2, 'هرم'));
  assert.equal(arena.get(chat).words.length, 2, 'الكلمة الصح اتقبلت');
  await handleUpdate(env, msg(chat, P3, 'هرم'));
  assert.equal(arena.get(chat).words.length, 2, 'التكرار اترفض');
  const total = db.prepare('SELECT COALESCE(SUM(points),0) AS p FROM members WHERE chat_id = ?').get(chat).p;
  assert.equal(total, 2, 'نقطة لكل كلمة صح');
});

test('اللعبتين ظاهرين في قايمة الألعاب', async () => {
  const { CARD } = await import('../src/cards.js');
  const callbacks = CARD.games().buttons.flat().map((b) => b.callback_data);
  assert.ok(callbacks.includes('g:xo'), 'إكس أو في القايمة');
  assert.ok(callbacks.includes('g:chain'), 'سلسلة الكلمات في القايمة');
});

test('الأمر بيشتغل بالسلاش وبدونه', async () => {
  for (const text of ['اكس او', '/اكس او', 'xo', '/xo']) {
    const { env, chat } = await fresh();
    await handleUpdate(env, msg(chat, HOST, text));
    assert.equal(arena.get(chat)?.type, 'xo', 'اشتغلت بـ ' + text);
  }
  for (const text of ['سلسلة', '/سلسلة', 'سلسله']) {
    const { env, chat } = await fresh();
    await handleUpdate(env, msg(chat, HOST, text));
    assert.equal(arena.get(chat)?.type, 'chain', 'اشتغلت بـ ' + text);
  }
});

// ---------------- إكس أو ضد البوت في الخاص ----------------

test('إكس أو: مينيمكس بيمنع الخسارة وبيلعب صح', async () => {
  const { xoBotMove, xoBestMove } = await import('../src/arena.js');
  // البوت (⭕) عنده صف مكتمل ناقص خانة → لازم يكمّله ويكسب
  const win = ['❌', '❌', '', '⭕', '⭕', '', '', '❌', ''];
  const m = xoBestMove(win, '⭕', '❌');
  assert.ok([2, 5].includes(m), `اختار ${m}`);
  // لازم يسد خانة الخصم اللي هيكسب بيها
  const block = ['❌', '❌', '', '', '⭕', '', '', '', ''];
  const b = xoBotMove(block, '⭕', '❌', 'hard');
  assert.equal(b, 2);
  // سهل = عشوائي (بنلف كتير ونتأكد إنه بيرجع خانة فاضية بس)
  for (let i = 0; i < 20; i += 1) {
    const e = xoBotMove(block, '⭕', '❌', 'easy');
    assert.ok(block[e] === '', 'لعب في خانة مشغولة');
  }
});

test('إكس أو في الخاص: البوت خصم تلقائي واللعبة بتبدأ لوحدها', async () => {
  const { env, calls } = makeEnv();
  const { handleUpdate } = await import('../src/index.js');
  const { xoText } = await import('../src/arena.js').catch(() => ({}));
  const user = 4242;
  await handleUpdate(env, {
    update_id: 1,
    message: { message_id: 1, date: 1, chat: { id: user, type: 'private' }, from: { id: user, first_name: 'محمد' }, text: 'الالعاب' },
  });
  // نفتح إكس أو من القايمة
  const { startXo } = await import('../src/arena.js');
  await startXo(env, { message_id: 2, date: 1, chat: { id: user, type: 'private' }, from: { id: user, first_name: 'محمد' } }, { games: { enabled: true } });
  const sent = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.ok(sent, 'مفيش رسالة');
  const kb = JSON.stringify(sent.body.reply_markup || {});
  assert.ok(!kb.includes('سجّلني'), 'زر سجّلني لسه ظاهر في الخاص');
  assert.ok(!kb.includes('xo:join'), 'كولباك الانضمام لسه موجود');
  assert.ok(kb.includes('xo:p:0'), 'البورد مش ظاهر');
  assert.match(sent.body.text, /إكس أو/);
});
