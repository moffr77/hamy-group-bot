// «تحدي اليوم» — لعبة واحدة بتتغير كل يوم، ترتيب لايف، streak، مستويات، وتوب أسبوعي.
//
// الأساس من بوت «دارك» (لعبة يومية + ترتيب + جوايز لأول ٣)، وزيادة عليه:
// streak بيكبر المكافأة، مستويات برونز ← اسطوري، وتوب أسبوعي.
// كل حاجة بتقرا من النقاط والمتجر الموجودين — مفيش أي نظام فلوس جديد.
import { sendMessage, editMessage, answerCallback, call } from './tg.js';
import { all, first, run, getSettings } from './store.js';
import { displayName, escapeHtml, mention } from './text.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';

const q = (env, sql, p = []) => all(env, sql, p).catch(() => []);
const one = (env, sql, p = []) => first(env, sql, p).catch(() => null);
const w = (env, sql, p = []) => run(env, sql, p).catch(() => null);
const iso = () => new Date().toISOString();

// يوم القاهرة مش UTC: التحدي بيتجدد مع نص الليل عند محمد، مش الساعة ٢.
const DAY_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const dayKey = (date = new Date()) => DAY_FMT.format(date);

function dayNumber(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86400000);
}

/** الألعاب اللي بتنفع تحدي فردي (كل واحدة بتدي نقط لصاحبها). */
export const CHALLENGE_GAMES = [
  { type: 'quiz', name: 'سؤال', command: 'سؤال', emoji: '❓' },
  { type: 'tf', name: 'صح ولا غلط', command: 'صح ولا غلط', emoji: '⚖️' },
  { type: 'fast', name: 'أسرع واحد', command: 'اسرع', emoji: '⚡' },
  { type: 'hangman', name: 'المشنقة', command: 'المشنقه', emoji: '🪢' },
  { type: 'flag', name: 'الأعلام', command: 'اعلام', emoji: '🚩' },
  { type: 'capital', name: 'العواصم', command: 'عواصم', emoji: '🌍' },
  { type: 'proverb', name: 'أكمل المثل', command: 'اكمل المثل', emoji: '📜' },
  { type: 'ahkam', name: 'أحكام', command: 'احكام', emoji: '⚖️' },
];

/** لعبة اليوم: ثابتة لكل الجروبات في نفس اليوم، ومفيش لعبة تتكرر خلال الأسبوع. */
export function gameOfDay(key) {
  const index = ((dayNumber(key) % CHALLENGE_GAMES.length) + CHALLENGE_GAMES.length) % CHALLENGE_GAMES.length;
  return CHALLENGE_GAMES[index];
}

/** وقت باقي في اليوم (بتوقيت القاهرة) — للنص على الكارت. */
export function timeLeft(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(now);
  const [h, m] = parts.split(':').map(Number);
  const leftMin = 24 * 60 - (h * 60 + m);
  const hours = Math.floor(leftMin / 60);
  const mins = leftMin % 60;
  if (hours <= 0) return `${ar(mins)} دقيقة`;
  return `${ar(hours)} ساعة${mins ? ` و${ar(mins)} دقيقة` : ''}`;
}

const LEVELS = [
  { name: 'برونز', emoji: '🥉', from: 0 },
  { name: 'فضي', emoji: '🥈', from: 500 },
  { name: 'دهبي', emoji: '🥇', from: 2000 },
  { name: 'اسطوري', emoji: '🏆', from: 5000 },
];

export function levelOf(total) {
  let out = LEVELS[0];
  for (const level of LEVELS) if (Number(total) >= level.from) out = level;
  const next = LEVELS.find((l) => l.from > Number(total));
  return { ...out, next, total: Number(total) || 0 };
}

/** المكافأة بتكبر مع الـstreak: ×1 · ×1.5 · ×2 · ×2.5 · ×3 (سقف). */
export function streakMultiplier(streak) {
  const n = Math.max(1, Number(streak) || 1);
  return Math.min(3, 1 + (n - 1) * 0.5);
}

// ---------------- التسجيل ----------------

/** بيتنادى من arena.award — كل نقطة في لعبة النهاردة بتتحسب في التحدي. */
export async function recordPlay(env, chatId, userId, type, points) {
  if (!userId || !type) return false;
  const day = dayKey();
  const game = gameOfDay(day);
  if (type !== game.type) return false;
  const settings = await getSettings(env, chatId);
  if (!settings.games?.enabled) return false;
  const gain = Math.max(0, Number(points) || 0);
  await w(
    env,
    `INSERT INTO challenge_scores (chat_id, day, user_id, game, score, plays, at)
     VALUES (?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT(chat_id, day, user_id) DO UPDATE SET
       score = challenge_scores.score + excluded.score,
       plays = challenge_scores.plays + 1,
       at = excluded.at`,
    [String(chatId), day, userId, game.type, gain, iso()],
  );
  await refreshCard(env, chatId).catch(() => {});
  return true;
}

export async function topOf(env, chatId, day, limit = 10) {
  return q(
    env,
    'SELECT user_id, score, plays FROM challenge_scores WHERE chat_id = ? AND day = ? ORDER BY score DESC, plays DESC LIMIT ?',
    [String(chatId), day, limit],
  );
}

async function nameOf(env, chatId, userId) {
  const row = await one(env, 'SELECT first_name FROM members WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  return row?.first_name || `عضو ${userId}`;
}

async function streakOf(env, chatId, userId) {
  const row = await one(env, 'SELECT streak FROM challenge_streak WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  return Number(row?.streak) || 0;
}

export async function totalOf(env, chatId, userId) {
  const row = await one(env, 'SELECT SUM(score) AS n FROM challenge_scores WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  return Number(row?.n) || 0;
}

// ---------------- الكارت ----------------

const MEDALS = ['🥇', '🥈', '🥉'];

export async function cardText(env, chatId, day = dayKey(), viewer = null) {
  const game = gameOfDay(day);
  const rows = await topOf(env, chatId, day, 5);
  const lines = [
    '🏆 <b>تحدي اليوم</b>',
    `<i>لعبة النهاردة: ${game.emoji} ${escapeHtml(game.name)}</i>`,
    RULE,
  ];
  if (!rows.length) {
    lines.push('مفيش حد لعب لسه — كن أول واحد 💪');
  } else {
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const name = await nameOf(env, chatId, row.user_id);
      const label = i < 3 ? MEDALS[i] : `${ar(i + 1)}.`;
      lines.push(`${label} ${mention(row.user_id, name)} — ${ar(row.score)} نقطة · ${ar(row.plays)} لعب`);
    }
  }
  lines.push(RULE);
  lines.push(`⏳ باقي ${timeLeft()}`);
  if (viewer) {
    const mine = await one(env, 'SELECT score, plays FROM challenge_scores WHERE chat_id = ? AND day = ? AND user_id = ?', [String(chatId), day, viewer]);
    const rank = (await q(
      env,
      'SELECT COUNT(*) AS n FROM challenge_scores WHERE chat_id = ? AND day = ? AND score > ?',
      [String(chatId), day, Number(mine?.score) || 0],
    ))[0];
    const streak = await streakOf(env, chatId, viewer);
    const level = levelOf(await totalOf(env, chatId, viewer));
    lines.push(
      `↳ ترتيبك: ${ar(Number(rank?.n || 0) + 1)} · ${ar(Number(mine?.score) || 0)} نقطة · ${ar(Number(mine?.plays) || 0)} لعب`,
    );
    lines.push(`🔥 streak: ${ar(streak)} يوم · ${level.emoji} ${level.name}`);
  }
  lines.push(`اكتب «${game.command}» عشان تلعب وتنزل في الترتيب.`);
  return lines.join('\n');
}

export function cardButtons(chatId) {
  return {
    inline_keyboard: [[
      { text: '▶️ ابدأ', callback_data: `ch:start:${chatId}` },
      { text: '📍 ترتيبي', callback_data: `ch:mine:${chatId}` },
      { text: '🏅 التوب', callback_data: `ch:top:${chatId}` },
    ]],
  };
}

/** بينشر كارت النهاردة مرة واحدة، وبعدها بيعدّل نفس الرسالة بالترتيب الجديد. */
export async function postCard(env, chatId, { force = false } = {}) {
  const day = dayKey();
  const existing = await one(env, 'SELECT message_id FROM challenge_cards WHERE chat_id = ? AND day = ?', [String(chatId), day]);
  if (existing?.message_id && !force) return existing.message_id;
  const text = await cardText(env, chatId, day);
  if (existing?.message_id) {
    const edited = await editMessage(env, chatId, existing.message_id, text, { reply_markup: cardButtons(chatId) }).catch(() => null);
    if (edited?.ok) return existing.message_id;
  }
  const sent = await sendMessage(env, chatId, text, { reply_markup: cardButtons(chatId) });
  if (!sent?.ok) return null;
  await w(env, 'INSERT OR REPLACE INTO challenge_cards (chat_id, day, message_id, at) VALUES (?, ?, ?, ?)', [
    String(chatId), day, sent.result.message_id, iso(),
  ]);
  return sent.result.message_id;
}

// كل نقطة بتحدّث الكارت — بس مش أكتر من مرة كل ٢٠ ثانية للجروب عشان مانحرقش حصة تيليجرام.
const lastRefresh = new Map();

export async function refreshCard(env, chatId) {
  const key = String(chatId);
  if (Date.now() - (lastRefresh.get(key) || 0) < 20_000) return false;
  lastRefresh.set(key, Date.now());
  if (lastRefresh.size > 1000) lastRefresh.clear();
  const day = dayKey();
  const existing = await one(env, 'SELECT message_id FROM challenge_cards WHERE chat_id = ? AND day = ?', [key, day]);
  if (!existing?.message_id) return false;
  const text = await cardText(env, chatId, day);
  await editMessage(env, chatId, existing.message_id, text, { reply_markup: cardButtons(chatId) }).catch(() => null);
  return true;
}

// ---------------- نهاية اليوم: الجوايز + الـstreak ----------------

const PRIZES = [500, 250, 100];
const MIN_PLAYS = 3; // المركز التالت لازم يكون لعب ٣ مرات على الأقل

export async function finalizeDay(env, chatId, day) {
  const rows = await topOf(env, chatId, day, 3);
  if (!rows.length) return 0;
  const game = gameOfDay(day);
  const winners = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (i === 2 && Number(row.plays) < MIN_PLAYS) break;
    const streak = await streakOf(env, chatId, row.user_id);
    const nextStreak = streak + 1;
    await w(
      env,
      `INSERT INTO challenge_streak (chat_id, user_id, streak, best, last_day) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(chat_id, user_id) DO UPDATE SET streak = excluded.streak,
         best = MAX(challenge_streak.best, excluded.streak), last_day = excluded.last_day`,
      [String(chatId), row.user_id, nextStreak, nextStreak, day],
    );
    const prize = Math.round(PRIZES[i] * streakMultiplier(nextStreak));
    const { addPoints } = await import('./store.js');
    await addPoints(env, chatId, row.user_id, prize).catch(() => {});
    winners.push({ user: row.user_id, prize, streak: nextStreak });
  }
  if (!winners.length) return 0;
  await w(env, 'INSERT OR REPLACE INTO challenge_cards (chat_id, day, message_id, at) VALUES (?, ?, ?, ?)', [
    String(chatId), day, null, iso(),
  ]);
  const lines = [`🏆 <b>خلص تحدي ${escapeHtml(game.name)}</b>`, RULE];
  for (let i = 0; i < winners.length; i += 1) {
    const name = await nameOf(env, chatId, winners[i].user);
    lines.push(`${MEDALS[i]} ${mention(winners[i].user, name)} — ${ar(winners[i].prize)} نقطة · 🔥 ${ar(winners[i].streak)} يوم`);
  }
  lines.push(RULE);
  lines.push('تحدي جديد بيبدأ من نص الليل 🌙');
  await sendMessage(env, chatId, lines.join('\n')).catch(() => {});
  // رسالة مبروك في الخاص
  for (const win of winners) {
    const name = await nameOf(env, chatId, win.user);
    await sendMessage(
      env,
      win.user,
      `🎉 مبروك يا ${escapeHtml(String(name).split(' ')[0])}!\nكسبت ${ar(win.prize)} نقطة في تحدي اليوم (${escapeHtml(game.name)}).\n🔥 streak بقى ${ar(win.streak)} يوم — كمّل بكرة وهتاخد أكتر.`,
    ).catch(() => {});
  }
  return winners.length;
}

// ---------------- الكرون ----------------

export async function challengeTick(env) {
  const day = dayKey();
  const yesterday = dayKey(new Date(Date.now() - 24 * 3600 * 1000));
  const groups = await q(env, 'SELECT chat_id FROM groups WHERE active = 1 LIMIT 200');
  for (const row of groups) {
    const chatId = row.chat_id;
    const settings = await getSettings(env, chatId).catch(() => null);
    if (!settings?.games?.enabled) continue;
    // الجروبات السايبة مابنزعجهاش بكارت كل يوم: لازم يكون فيه كلام في آخر أسبوع.
    const alive = await one(env, 'SELECT 1 AS n FROM msg_log WHERE chat_id = ? AND at >= ? LIMIT 1', [
      String(chatId), new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(),
    ]);
    if (!alive) continue;
    // قفل اليوم اللي فات مرة واحدة بس (بعلامة في config عشان الكرون بيلف كل ١٠ دقايق)
    const key = `ch:done:${chatId}:${yesterday}`;
    const done = await one(env, 'SELECT value FROM config WHERE key = ?', [key]);
    if (!done) {
      await finalizeDay(env, chatId, yesterday).catch(() => {});
      await w(env, 'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)', [key, iso()]);
    }
    const posted = await one(env, 'SELECT message_id FROM challenge_cards WHERE chat_id = ? AND day = ?', [String(chatId), day]);
    if (!posted?.message_id) await postCard(env, chatId).catch(() => {});
  }
  return true;
}

// ---------------- الأوامر والأزرار ----------------

export async function handleChallengeCommand(env, message, ctx) {
  const raw = String(ctx?.raw || '').trim();
  const chatId = message.chat.id;
  const user = message.from || {};
  // «تحدي» لوحدها مش بتاعتنا: بالرد على عضو بتبدأ إكس أو بينهم (ميزة موجودة قبل كده).
  if (!['تحدي اليوم', 'تحدى اليوم', 'ترتيبي', 'توب التحدي', 'توب التحدي الاسبوعي', 'تحدي الاسبوع'].includes(raw)) return false;
  const settings = await getSettings(env, chatId);
  if (!settings.games?.enabled) return false;

  if (raw === 'ترتيبي') {
    const day = dayKey();
    const mine = await one(env, 'SELECT score, plays FROM challenge_scores WHERE chat_id = ? AND day = ? AND user_id = ?', [String(chatId), day, user.id]);
    if (!mine) {
      const game = gameOfDay(day);
      return sendMessage(env, chatId, `لسه مالعبتش تحدي النهاردة. اللعبة: ${game.emoji} ${game.name} — اكتب «${game.command}».`);
    }
    const rank = (await q(env, 'SELECT COUNT(*) AS n FROM challenge_scores WHERE chat_id = ? AND day = ? AND score > ?', [String(chatId), day, mine.score]))[0];
    const streak = await streakOf(env, chatId, user.id);
    const level = levelOf(await totalOf(env, chatId, user.id));
    return sendMessage(
      env,
      chatId,
      `📍 <b>ترتيبك في تحدي النهاردة</b>\n#${ar(Number(rank?.n || 0) + 1)} · ${ar(mine.score)} نقطة · ${ar(mine.plays)} لعب\n🔥 streak: ${ar(streak)} يوم\n${level.emoji} المستوى: ${level.name} (${ar(level.total)} نقطة تحدي)`,
    );
  }

  if (raw === 'توب التحدي الاسبوعي' || raw === 'تحدي الاسبوع') {
    const rows = await q(
      env,
      'SELECT user_id, SUM(score) AS n FROM challenge_scores WHERE chat_id = ? AND day >= ? GROUP BY user_id ORDER BY n DESC LIMIT 10',
      [String(chatId), dayKey(new Date(Date.now() - 6 * 24 * 3600 * 1000))],
    );
    if (!rows.length) return sendMessage(env, chatId, 'مفيش لعب في آخر أسبوع.');
    const lines = [];
    for (let i = 0; i < rows.length; i += 1) {
      const name = await nameOf(env, chatId, rows[i].user_id);
      lines.push(`${i < 3 ? MEDALS[i] : `${ar(i + 1)}.`} ${mention(rows[i].user_id, name)} — ${ar(rows[i].n)}`);
    }
    return sendMessage(env, chatId, `🏆 <b>توب التحدي الأسبوعي</b>\n${lines.join('\n')}`);
  }

  if (raw === 'توب التحدي') {
    const rows = await topOf(env, chatId, dayKey(), 10);
    if (!rows.length) return sendMessage(env, chatId, 'مفيش حد لعب النهاردة لسه.');
    const lines = [];
    for (let i = 0; i < rows.length; i += 1) {
      const name = await nameOf(env, chatId, rows[i].user_id);
      lines.push(`${i < 3 ? MEDALS[i] : `${ar(i + 1)}.`} ${mention(rows[i].user_id, name)} — ${ar(rows[i].score)} نقطة`);
    }
    return sendMessage(env, chatId, `🏅 <b>توب تحدي النهاردة</b>\n${lines.join('\n')}`);
  }

  await postCard(env, chatId, { force: true }).catch(() => {});
  return true;
}

export async function challengeCallback(env, cq) {
  const data = String(cq.data || '');
  const m = data.match(/^ch:(start|mine|top):(-?\d+)$/);
  if (!m) return false;
  const chatId = Number(m[2]);
  const day = dayKey();
  const game = gameOfDay(day);

  if (m[1] === 'mine') {
    const mine = await one(env, 'SELECT score, plays FROM challenge_scores WHERE chat_id = ? AND day = ? AND user_id = ?', [String(chatId), day, cq.from.id]);
    if (!mine) {
      await answerCallback(env, cq.id, `لسه مالعبتش — اكتب «${game.command}»`);
      return true;
    }
    const rank = (await q(env, 'SELECT COUNT(*) AS n FROM challenge_scores WHERE chat_id = ? AND day = ? AND score > ?', [String(chatId), day, mine.score]))[0];
    await answerCallback(env, cq.id, `#${Number(rank?.n || 0) + 1} · ${mine.score} نقطة · ${mine.plays} لعب`);
    return true;
  }
  if (m[1] === 'top') {
    await answerCallback(env, cq.id, '');
    const rows = await topOf(env, chatId, day, 10);
    if (!rows.length) {
      await sendMessage(env, chatId, 'مفيش حد لعب النهاردة لسه.');
      return true;
    }
    const lines = [];
    for (let i = 0; i < rows.length; i += 1) {
      const name = await nameOf(env, chatId, rows[i].user_id);
      lines.push(`${i < 3 ? MEDALS[i] : `${ar(i + 1)}.`} ${mention(rows[i].user_id, name)} — ${ar(rows[i].score)}`);
    }
    await sendMessage(env, chatId, `🏅 <b>توب تحدي النهاردة</b>\n${lines.join('\n')}`);
    return true;
  }

  // ابدأ: بنشغّل لعبة النهاردة بنفس مسار اللعبة العادي
  await answerCallback(env, cq.id, `يلا بينا: ${game.name}`);
  const fake = {
    message_id: cq.message?.message_id || 0,
    date: Math.floor(Date.now() / 1000),
    chat: { id: chatId, type: 'supergroup' },
    from: cq.from,
    text: game.command,
  };
  const settings = await getSettings(env, chatId);
  const arena = await import('./arena.js');
  const starters = {
    quiz: arena.startQuiz,
    tf: arena.startTrueFalse,
    fast: arena.startFast,
    hangman: arena.startHangman,
    flag: arena.startFlag,
    capital: arena.startCapital,
    proverb: arena.startProverb,
    ahkam: arena.startAhkam,
  };
  const start = starters[game.type];
  if (!start) return true;
  try {
    await start(env, fake, settings);
  } catch {
    await sendMessage(env, chatId, `مش قادر أبدأ اللعبة من الزرار — اكتب «${game.command}» وأنا أبدأ.`);
  }
  return true;
}
