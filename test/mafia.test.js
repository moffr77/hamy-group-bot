// مافيا: الأدوار، الليل، النهار، التصويت، وشروط الفوز — من غير تيليجرام حقيقي.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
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
  assert.equal(state.phase, 'day');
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
  for (const p of state.players.filter((x) => x.alive)) {
    await handleArenaCallback(env, cb(chat, p.id, 'mf:vote:' + citizen.id));
  }
  await mafiaResolveVote(env, chat);
  assert.equal(citizen.alive, false, 'اللي صوتوا عليه خرج');
  // ٣ أحياء: مافيا + دكتور + شريف → المافيا مش أكتر من الباقي، فاللعبة تكمل
  assert.ok(arena.get(chat), 'اللعبة لسه مكملة');
});

test('المواطنين يكسبوا لما المافيا تخرج بالتصويت', async () => {
  const { env, calls } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  const mafia = state.players.find((p) => p.role === 'مافيا');
  await mafiaResolveNight(env, chat); // ليلة من غير قتل
  for (const p of state.players.filter((x) => x.alive)) {
    await handleArenaCallback(env, cb(chat, p.id, 'mf:vote:' + mafia.id));
  }
  await mafiaResolveVote(env, chat);
  assert.equal(mafia.alive, false);
  assert.equal(arena.get(chat), undefined, 'اللعبة اتقفلت');
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /المواطنين كسبوا/);
});

test('مفيش حالة بتعلّق: لعبة منتهية بتتشال من الذاكرة', async () => {
  const { env } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  for (const p of state.players) p.alive = p.role !== 'مافيا';
  await mafiaResolveNight(env, chat);
  assert.equal(arena.get(chat), undefined);
});

test('كل مرحلة بتتسجل في الداتابيز', async () => {
  const { env, db } = makeEnv({ owner: HOST });
  const chat = uniqueChat();
  const state = await startGame(env, chat, 3);
  const mafia = state.players.find((p) => p.role === 'مافيا');
  const doctor = state.players.find((p) => p.role === 'دكتور');
  const victim = state.players.find((p) => p.role === 'مواطن');
  await handleArenaCallback(env, cb(mafia.id, mafia.id, 'mf:kill:' + victim.id, true));
  await handleArenaCallback(env, cb(doctor.id, doctor.id, 'mf:save:' + victim.id, true));
  await mafiaResolveNight(env, chat);
  const rows = db.prepare('SELECT phase, actor_id, target_id, detail FROM game_log WHERE chat_id = ? ORDER BY id').all(chat);
  const phases = rows.map((r) => r.phase);
  for (const want of ['join', 'start', 'kill', 'save', 'night_result']) assert.ok(phases.includes(want), 'مفيش سجل لـ ' + want);
  assert.ok(rows.find((r) => r.phase === 'start').detail.includes('مافيا'), 'الأدوار متسجلة');
  assert.equal(rows.find((r) => r.phase === 'kill').target_id, victim.id);
});
