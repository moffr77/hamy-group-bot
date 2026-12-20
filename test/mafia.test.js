// مافيا: الأدوار، الليل، النهار، التصويت، وشروط الفوز — من غير تيليجرام حقيقي.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { arena, startMafia, handleArenaCallback, mafiaResolveNight, mafiaResolveVote } from '../src/arena.js';

const HOST = 1;
const P2 = 11, P3 = 12, P4 = 13;
const ON = { games: { enabled: true } };

const msg = (chat, uid, text) => ({
  message_id: 1,
  chat: { id: chat, type: 'supergroup', title: 'ج' },
  from: { id: uid, first_name: 'u' + uid },
  text,
});
const cb = (chat, uid, data, priv = false) => ({
  id: 'cb' + Math.random().toString(36).slice(2),
  from: { id: uid, first_name: 'u' + uid },
  data,
  message: { message_id: 9, chat: { id: priv ? uid : chat, type: priv ? 'private' : 'supergroup' } },
});

test.beforeEach(() => arena.clear());

async function startGame(env, chat, extra = 0) {
  await startMafia(env, msg(chat, HOST, 'مافيا'), ON);
  await handleArenaCallback(env, cb(chat, HOST, 'mf:join'));
  for (const p of [P2, P3, P4].slice(0, extra)) await handleArenaCallback(env, cb(chat, p, 'mf:join'));
  await handleArenaCallback(env, cb(chat, HOST, 'mf:go'));
  return arena.get(chat);
}

test('توزيع الأدوار: ٤ لاعبين = مافيا واحدة + دكتور + شريف + مواطن', async () => {
  const { env } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  assert.equal(state.players.length, 4);
  const roles = state.players.map((p) => p.role).sort();
  assert.deepEqual(roles, ['دكتور', 'شريف', 'مافيا', 'مواطن'].sort());
  assert.equal(state.phase, 'night');
});

test('الليل: المافيا تختار والضحية تموت لو الدكتور محماهوش', async () => {
  const { env, calls } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  const mafia = state.players.find((p) => p.role === 'مافيا');
  const victim = state.players.find((p) => p.role !== 'مافيا');
  await handleArenaCallback(env, cb(mafia.id, mafia.id, 'mf:kill:' + victim.id, true));
  assert.equal(arena.get(chat).kill, victim.id, 'الضحية اتسجلت');
  await mafiaResolveNight(env, chat);
  assert.equal(arena.get(chat).players.find((p) => p.id === victim.id).alive, false, 'الضحية ماتت');
  assert.equal(arena.get(chat).phase, 'day');
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /صوّتوا/);
});

test('الليل: الدكتور ينقذ نفس الضحية = مفيش وفيات', async () => {
  const { env } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  const mafia = state.players.find((p) => p.role === 'مافيا');
  const doctor = state.players.find((p) => p.role === 'دكتور');
  const victim = state.players.find((p) => p.role === 'مواطن');
  await handleArenaCallback(env, cb(mafia.id, mafia.id, 'mf:kill:' + victim.id, true));
  await handleArenaCallback(env, cb(doctor.id, doctor.id, 'mf:save:' + victim.id, true));
  await mafiaResolveNight(env, chat);
  assert.equal(arena.get(chat).players.find((p) => p.id === victim.id).alive, true, 'الدكتور لحّق');
});

test('الشريف يعرف حقيقة اللي يفحصه', async () => {
  const { env, calls } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  const sheriff = state.players.find((p) => p.role === 'شريف');
  const mafia = state.players.find((p) => p.role === 'مافيا');
  await handleArenaCallback(env, cb(sheriff.id, sheriff.id, 'mf:check:' + mafia.id, true));
  const answer = sent(calls, 'answerCallbackQuery').at(-1);
  assert.match(textOf(answer), /مافيا/, 'الرد بيقول دوره');
});

test('تصويت النهار: الأغلبية تخرج، والمافيا تكسب لما تبقى أكتر من الباقي', async () => {
  const { env } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  const mafia = state.players.find((p) => p.role === 'مافيا');
  const citizen = state.players.find((p) => p.role === 'مواطن');
  await handleArenaCallback(env, cb(mafia.id, mafia.id, 'mf:kill:' + citizen.id, true));
  await mafiaResolveNight(env, chat);
  for (const p of arena.get(chat).players.filter((x) => x.alive)) {
    await handleArenaCallback(env, cb(chat, p.id, 'mf:vote:' + citizen.id));
  }
  await mafiaResolveVote(env, chat);
  assert.equal(arena.get(chat).players.find((p) => p.id === citizen.id).alive, false, 'اللي صوتوا عليه خرج');
  // ٣ أحياء: مافيا + دكتور + شريف → المافيا مش أكتر من الباقي، فاللعبة تكمل
  assert.ok(arena.get(chat), 'اللعبة لسه مكملة');
});

test('المواطنين يكسبوا لما المافيا تخرج بالتصويت', async () => {
  const { env, calls } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  const mafia = state.players.find((p) => p.role === 'مافيا');
  await mafiaResolveNight(env, chat); // ليلة من غير قتل
  for (const p of arena.get(chat).players.filter((x) => x.alive)) {
    await handleArenaCallback(env, cb(chat, p.id, 'mf:vote:' + mafia.id));
  }
  await mafiaResolveVote(env, chat);
  assert.equal(arena.get(chat), undefined, 'اللعبة اتشالت بعد الفوز');
  assert.equal(arena.get(chat), undefined, 'اللعبة اتقفلت');
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /المواطنين كسبوا/);
});

test('اللعبة المسيبة ٦ ساعات بتتشال لوحدها (مفيش زومبي)', async () => {
  const { env, db } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await startGame(env, chat, 3);
  assert.ok(db.prepare('SELECT 1 FROM game_state WHERE chat_id = ?').get(chat), 'الحالة متخزنة في الداتابيز');
  const old = new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString();
  db.prepare('UPDATE game_state SET updated_at = ? WHERE chat_id = ?').run(old, chat);
  const { loadGame } = await import('../src/gamestate.js');
  assert.equal(await loadGame(env, chat), null, 'الحالة القديمة اتشالت');
  assert.equal(db.prepare('SELECT 1 FROM game_state WHERE chat_id = ?').get(chat), undefined, 'والصف اتمسح من الداتابيز');
});

test('اللعبة بتكمّل بعد إعادة تشغيل الوركر (الذاكرة بتتمسح والحالة بتفضل)', async () => {
  const { env } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  const mafia = state.players.find((p) => p.role === 'مافيا');
  arena.clear(); // زي deploy أو isolate جديد
  const before = arena.get(chat);
  assert.equal(before, undefined, 'الذاكرة اتمسحت');
  await handleArenaCallback(env, cb(mafia.id, mafia.id, 'mf:kill:' + state.players.find((p) => p.id !== mafia.id).id, true));
  assert.ok(arena.get(chat), 'اللعبة رجعت من الداتابيز');
  assert.equal(arena.get(chat).phase, 'night', 'ونفس المرحلة');
  assert.ok(arena.get(chat).kill, 'والاختيار اللي اتعمل بعد إعادة التشغيل اتسجل');
});

test('ضغطتين «سجّلني» في نفس اللحظة: الاتنين بيتسجلوا', async () => {
  const { env } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await startMafia(env, msg(chat, HOST, 'مافيا'), ON);
  await Promise.all([
    handleArenaCallback(env, cb(chat, HOST, 'mf:join')),
    handleArenaCallback(env, cb(chat, P2, 'mf:join')),
    handleArenaCallback(env, cb(chat, P3, 'mf:join')),
  ]);
  const state = arena.get(chat);
  const ids = state.players.map((p) => p.id).sort();
  assert.deepEqual(ids, [HOST, P2, P3].sort(), 'كل اللي ضغطوا اتسجلوا');
});

test('الرسايل العادية في الجروب مش بتجدّد وقت اللعبة (مفيش زومبي أبدي)', async () => {
  const { env, db } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await startGame(env, chat, 3);
  const before = db.prepare('SELECT version, updated_at FROM game_state WHERE chat_id = ?').get(chat);
  // رسالة عادية مش بتخص اللعبة
  await handleUpdate(env, { update_id: 999, message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: P2, first_name: 'x' }, text: 'كلام عادي خالص' } });
  const after = db.prepare('SELECT version, updated_at FROM game_state WHERE chat_id = ?').get(chat);
  assert.equal(after.version, before.version, 'النسخة متحركتش');
  assert.equal(after.updated_at, before.updated_at, 'وقت التحديث متحركش');
});

test('كتابتين متزامنتين على نفس الحالة: مفيش لاعب بيضيع', async () => {
  const { env, db } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await startGame(env, chat, 3);
  const { loadGame, saveGame } = await import('../src/gamestate.js');

  // نحاكي isolate تاني: بيقرا نفس النسخة قبل ما إحنا نكتب
  const stale = await loadGame(env, chat);
  const mine = await loadGame(env, chat);
  mine.state.players.push({ id: 999001, name: 'جديد', alive: true, role: null });
  assert.equal(await saveGame(env, chat, mine.state, mine.version), true, 'كتابتنا نجحت');

  // الكتابة القديمة بترفض (CAS) — مش بتضيع بصمت
  assert.equal(await saveGame(env, chat, stale.state, stale.version), false, 'النسخة القديمة اترفضت');

  // وبعد الدمج: اللاعب الجديد موجود + اللاعب اللي كان في النسخة القديمة موجود
  const after = await loadGame(env, chat);
  const ids = after.state.players.map((p) => p.id);
  assert.ok(ids.includes(999001), 'الجديد موجود');
  assert.equal(ids.length, 5, '٤ لاعبين أصليين + الجديد، مفيش حد ضاع');
});

test('ضغطتين في نفس الثانية على كوباكات مختلفة: الاتنين بيتنفذوا', async () => {
  const { env } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await startGame(env, chat, 3);
  const state = arena.get(chat);
  const mafia = state.players.find((p) => p.role === 'مافيا');
  const doctor = state.players.find((p) => p.role === 'دكتور');
  const victim = state.players.find((p) => p.role === 'مواطن');
  await Promise.all([
    handleArenaCallback(env, cb(mafia.id, mafia.id, 'mf:kill:' + victim.id, true)),
    handleArenaCallback(env, cb(doctor.id, doctor.id, 'mf:save:' + victim.id, true)),
  ]);
  await mafiaResolveNight(env, chat);
  assert.equal(arena.get(chat).players.find((p) => p.id === victim.id).alive, true, 'الحماية والقتل الاتنين اتسجلوا');
});

test('الكوباك بيقرا من الداتابيز: كتابة من isolate تاني بتظهر فورًا', async () => {
  const { env, db } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  await startGame(env, chat, 3);
  // رسالة عادية بتسخّن الكاش المحلي (زي isolate شغال من شوية)
  await handleUpdate(env, msg(chat, HOST, 'السلام عليكم'));
  // isolate تاني بيكتب لاعب جديد على طول في الداتابيز
  const row = db.prepare('SELECT json, version FROM game_state WHERE chat_id = ?').get(chat);
  const st = JSON.parse(row.json);
  st.players.push({ id: 777, name: 'برّه', alive: true });
  db.prepare('UPDATE game_state SET json = ?, version = version + 1 WHERE chat_id = ?').run(JSON.stringify(st), chat);
  // كوباك «سجّلني» من اللاعب الجديد: لازم يشوف نفسه مسجّل، وميتكررش
  await handleArenaCallback(env, cb(chat, 777, 'mf:join'));
  const after = JSON.parse(db.prepare('SELECT json FROM game_state WHERE chat_id = ?').get(chat).json);
  assert.equal(after.players.filter((p) => p.id === 777).length, 1, 'اللاعب اللي اتكتب برّه اتشاف ومااتكررش');
});
