import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import {
  CHALLENGE_GAMES,
  dayKey,
  finalizeDay,
  gameOfDay,
  levelOf,
  recordPlay,
  streakMultiplier,
  topOf,
} from '../src/challenge.js';

const OWNER = 1;
const MEMBER = 77;
let n = 0;
const msg = (chat, from, text) => ({
  update_id: ++n,
  message: {
    message_id: ++n,
    date: 1,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: from, first_name: 'عضو' + from },
    text,
  },
});

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, db, chat };
}

const lastText = (calls) => {
  const sends = calls.filter((c) => c.method === 'sendMessage');
  return sends.length ? String(sends[sends.length - 1].body.text || '') : '';
};

test('لعبة اليوم: ثابتة في نفس اليوم ومفيش تكرار خلال أسبوع', () => {
  const base = new Date('2026-12-29T10:00:00Z');
  const types = [];
  for (let i = 0; i < 7; i += 1) {
    const key = dayKey(new Date(base.getTime() + i * 86400000));
    types.push(gameOfDay(key).type);
  }
  assert.equal(new Set(types).size, 7, '٧ أيام = ٧ ألعاب مختلفة');
  assert.equal(gameOfDay(dayKey(base)).type, gameOfDay(dayKey(base)).type);
  assert.ok(CHALLENGE_GAMES.length >= 7);
});

test('streak: المكافأة بتكبر لسقف ×3', () => {
  assert.equal(streakMultiplier(1), 1);
  assert.equal(streakMultiplier(3), 2);
  assert.equal(streakMultiplier(7), 3);
  assert.equal(streakMultiplier(30), 3);
});

test('المستويات: برونز ← فضي ← دهبي ← اسطوري', () => {
  assert.equal(levelOf(0).name, 'برونز');
  assert.equal(levelOf(600).name, 'فضي');
  assert.equal(levelOf(2500).name, 'دهبي');
  assert.equal(levelOf(9000).name, 'اسطوري');
  assert.equal(levelOf(600).next.name, 'دهبي');
});

test('تسجيل اللعب: بيتحسب للعبة النهاردة بس', async () => {
  const { env, chat } = await scene();
  const today = gameOfDay(dayKey()).type;
  const other = CHALLENGE_GAMES.find((g) => g.type !== today).type;

  assert.equal(await recordPlay(env, chat, MEMBER, other, 10), false);
  assert.equal(await recordPlay(env, chat, MEMBER, today, 10), true);
  assert.equal(await recordPlay(env, chat, MEMBER, today, 5), true);

  const rows = await topOf(env, chat, dayKey());
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].score), 15);
  assert.equal(Number(rows[0].plays), 2);
});

test('نهاية اليوم: أول ٣ بياخدوا نقط مضروبة في الـstreak وبيوصلهم مبروك', async () => {
  const { env, calls, db, chat } = await scene();
  const day = dayKey();
  const at = new Date().toISOString();
  const insert = (userId, score, plays) =>
    db.prepare('INSERT INTO challenge_scores (chat_id, day, user_id, game, score, plays, at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      String(chat), day, userId, gameOfDay(day).type, score, plays, at,
    );
  insert(11, 100, 5);
  insert(22, 60, 4);
  insert(33, 30, 4);
  insert(44, 10, 1);

  const winners = await finalizeDay(env, chat, day);
  assert.equal(winners, 3);

  const points = (id) => Number(db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(chat, id)?.points || 0);
  // streak = 1 لكل واحد، فالمكافأة زي ما هي: 500 · 250 · 100
  assert.equal(points(11), 500);
  assert.equal(points(22), 250);
  assert.equal(points(33), 100);
  assert.equal(points(44), 0);

  const dms = calls.filter((c) => c.method === 'sendMessage' && Number(c.body.chat_id) === 11);
  assert.ok(dms.some((c) => /مبروك/.test(String(c.body.text))), 'لازم رسالة مبروك في الخاص');

  const streak = db.prepare('SELECT streak FROM challenge_streak WHERE chat_id = ? AND user_id = ?').get(String(chat), 11);
  assert.equal(Number(streak.streak), 1);
});

test('المركز التالت محتاج ٣ لعب على الأقل', async () => {
  const { env, db, chat } = await scene();
  const day = dayKey();
  const at = new Date().toISOString();
  const insert = (userId, score, plays) =>
    db.prepare('INSERT INTO challenge_scores (chat_id, day, user_id, game, score, plays, at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      String(chat), day, userId, gameOfDay(day).type, score, plays, at,
    );
  insert(11, 100, 5);
  insert(22, 60, 4);
  insert(33, 30, 1); // لعب مرة واحدة بس

  const winners = await finalizeDay(env, chat, day);
  assert.equal(winners, 2);
  const third = Number(db.prepare('SELECT points FROM members WHERE chat_id = ? AND user_id = ?').get(chat, 33)?.points || 0);
  assert.equal(third, 0);
});

test('أوامر التحدي: كارت اليوم وترتيبي والتوب', async () => {
  const { env, calls, db, chat } = await scene();
  await handleUpdate(env, msg(chat, MEMBER, 'تحدي اليوم'));
  assert.match(lastText(calls), /تحدي اليوم/);

  db.prepare('INSERT INTO challenge_scores (chat_id, day, user_id, game, score, plays, at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    String(chat), dayKey(), MEMBER, gameOfDay(dayKey()).type, 40, 3, new Date().toISOString(),
  );
  await handleUpdate(env, msg(chat, MEMBER, 'ترتيبي'));
  assert.match(lastText(calls), /ترتيبك/);

  await handleUpdate(env, msg(chat, MEMBER, 'توب التحدي'));
  assert.match(lastText(calls), /توب تحدي النهاردة/);
});

test('«تحدي» لوحدها لسه بتاعة إكس أو مش التحدي اليومي', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, MEMBER, 'تحدي'));
  assert.equal(/تحدي اليوم/.test(lastText(calls)), false);
});
