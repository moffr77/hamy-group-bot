// أوامر الأعضاء: رسائلي · تفاعلي · احصائياتي · معلوماته · المجموعه · نشاط الجروب · سمعتي · الاختصارات.
// الأرقام كلها من الداتابيز عندنا — مفيش تخمين ولا أرقام مزوّرة.
import { sendMessage } from './tg.js';
import { all, first, run } from './store.js';
import { displayName, escapeHtml, mention } from './text.js';
import { ar } from './voice.js';

const q = (env, sql, p = []) => all(env, sql, p).catch(() => []);
const one = (env, sql, p = []) => first(env, sql, p).catch(() => null);

/** يوم وساعة بتوقيت القاهرة — العدّاد بيتخزن بيهم عشان «النهاردة» يبقى صح. */
export function cairoDayHour(at = new Date()) {
  const d = at instanceof Date ? at : new Date(at);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) % 24 };
}

/** بيزوّد عدّاد رسايل العضو — بيتنادى مع تسجيل كل رسالة في الجروب. */
export async function bumpDaily(env, chatId, userId, at = new Date()) {
  if (!chatId || !userId) return false;
  const { day, hour } = cairoDayHour(at);
  return run(
    env,
    `INSERT INTO msg_daily (chat_id, user_id, day, hour, n) VALUES (?, ?, ?, ?, 1)
     ON CONFLICT(chat_id, user_id, day, hour) DO UPDATE SET n = n + 1`,
    [String(chatId), String(userId), day, hour],
  ).catch(() => false);
}

const today = () => cairoDayHour().day;
const daysAgo = (n) => cairoDayHour(new Date(Date.now() - n * 86400000)).day;

async function msgsOf(env, chatId, userId) {
  const row = await one(env, 'SELECT COALESCE(SUM(n),0) AS total FROM msg_daily WHERE chat_id = ? AND user_id = ?', [String(chatId), String(userId)]);
  return Number(row?.total) || 0;
}

async function msgsToday(env, chatId, userId) {
  const row = await one(env, 'SELECT COALESCE(SUM(n),0) AS total FROM msg_daily WHERE chat_id = ? AND user_id = ? AND day = ?', [String(chatId), String(userId), today()]);
  return Number(row?.total) || 0;
}

async function msgsRank(env, chatId, userId, { day = null } = {}) {
  const sql = day
    ? 'SELECT user_id, SUM(n) AS total FROM msg_daily WHERE chat_id = ? AND day = ? GROUP BY user_id ORDER BY total DESC'
    : 'SELECT user_id, SUM(n) AS total FROM msg_daily WHERE chat_id = ? GROUP BY user_id ORDER BY total DESC';
  const rows = await q(env, sql, day ? [String(chatId), day] : [String(chatId)]);
  const idx = rows.findIndex((r) => String(r.user_id) === String(userId));
  return { rank: idx >= 0 ? idx + 1 : 0, total: rows.length, rows };
}

async function pointsRank(env, chatId, userId) {
  const row = await one(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  const points = Number(row?.points) || 0;
  const ahead = await one(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ? AND points > ?', [chatId, points]);
  const all_ = await one(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ?', [chatId]);
  return { points, rank: (Number(ahead?.n) || 0) + 1, total: Number(all_?.n) || 0 };
}

const num = (n) => ar(Number(n) || 0);

function whoFrom(message) {
  const replied = message?.reply_to_message?.from;
  return replied && !replied.is_bot ? replied : null;
}

/** بيرجّع true لو الأمر اتنفّذ. */
export async function handleMemberStats(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  const raw = String(ctx.raw || '').trim();
  if (!chatId || !user) return false;

  // الاختصارات — قايمة ثابتة زي دارك.
  if (['الاختصارات', 'اختصارات'].includes(raw)) {
    return sendMessage(
      env,
      chatId,
      '<b>الاختصارات</b>\nن = نقاطي\nس = اسألني\nت = توب\nر = رتبتي\nم = معلوماتي\nك = كروتي\nغ = الغاء\n\n<i>اكتب الاختصار لوحده في رسالة.</i>',
    );
  }

  // رسائلي — إجمالي رسايلك ومركزك.
  if (['رسائلي', 'رسايلي'].includes(raw)) {
    const total = await msgsOf(env, chatId, user.id);
    const { rank, total: players } = await msgsRank(env, chatId, user.id);
    if (!total) return sendMessage(env, chatId, `لسه مسجلتش ولا رسالة هنا يا ${escapeHtml(displayName(user))}.`);
    return sendMessage(env, chatId, `📨 <b>${escapeHtml(displayName(user))}</b>\nكتبت <b>${num(total)}</b> رسالة هنا.\nمركزك: <b>${num(rank)}</b> من ${num(players)}.`);
  }

  // تفاعلي — رسايلك النهاردة وترتيبك النهاردة.
  if (['تفاعلي', 'تفاعلى'].includes(raw)) {
    const todayN = await msgsToday(env, chatId, user.id);
    const { rank, total: players } = await msgsRank(env, chatId, user.id, { day: today() });
    if (!todayN) return sendMessage(env, chatId, 'لسه مفيش رسايل منك النهاردة — ابدأ وارجع للامر ده.');
    return sendMessage(env, chatId, `💬 النهاردة كتبت <b>${num(todayN)}</b> رسالة.\nترتيبك النهاردة: <b>${num(rank)}</b> من ${num(players)}.`);
  }

  // احصائياتي / معلوماته — كارت مختصر.
  if (['احصائياتي', 'احصائياتى', 'معلوماته', 'معلوماتة'].includes(raw)) {
    const target = raw.startsWith('معلوماته') || raw.startsWith('معلوماتة') ? whoFrom(message) : user;
    if (!target) return sendMessage(env, chatId, 'اكتب «معلوماته» بالرد على رسالة الشخص.');
    const total = await msgsOf(env, chatId, target.id);
    const { points, rank, total: players } = await pointsRank(env, chatId, target.id);
    const row = await one(env, 'SELECT reputation, warnings, title, first_seen FROM members WHERE chat_id = ? AND user_id = ?', [chatId, target.id]);
    const lines = [
      `<b>${escapeHtml(displayName(target))}</b>`,
      `📨 رسايل: ${num(total)}`,
      `⭐ نقط: ${num(points)} · مركزه ${num(rank)} من ${num(players)}`,
      `👏 سمعة: ${num(row?.reputation)} · إنذارات: ${num(row?.warnings)}`,
    ];
    if (row?.title) lines.push(`🎖 لقب: ${escapeHtml(row.title)}`);
    return sendMessage(env, chatId, lines.join('\n'));
  }

  // سمعتي — السمعة اللي جمعتها من «شكرا».
  if (['سمعتي', 'سمعتى'].includes(raw)) {
    const row = await one(env, 'SELECT reputation FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    const rep = Number(row?.reputation) || 0;
    const ahead = await one(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ? AND reputation > ?', [chatId, rep]);
    return sendMessage(
      env,
      chatId,
      rep
        ? `👏 سمعتك <b>${num(rep)}</b> — رقم <b>${num((Number(ahead?.n) || 0) + 1)}</b> في الجروب.\n<i>بتزيد لما حد يرد عليك ويقول «شكرا».</i>`
        : 'سمعتك لسه صفر. لما حد يشكرك بالرد على رسالتك، سمعتك تزيد.',
    );
  }

  // المجموعه — كارت الجروب.
  if (['المجموعه', 'المجموعة'].includes(raw)) {
    const members = await one(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ?', [chatId]);
    const todayRow = await one(env, 'SELECT COALESCE(SUM(n),0) AS total FROM msg_daily WHERE chat_id = ? AND day = ?', [String(chatId), today()]);
    const top = await q(env, 'SELECT user_id, SUM(n) AS total FROM msg_daily WHERE chat_id = ? AND day = ? GROUP BY user_id ORDER BY total DESC LIMIT 1', [String(chatId), today()]);
    const topUser = top[0] ? await one(env, 'SELECT first_name FROM members WHERE chat_id = ? AND user_id = ?', [chatId, top[0].user_id]) : null;
    const lines = [
      '👥 <b>المجموعة</b>',
      `أعضاء متسجلين: ${num(members?.n)}`,
      `رسايل النهاردة: ${num(todayRow?.total)}`,
    ];
    if (top[0]) lines.push(`🔥 نجم النهاردة: <b>${escapeHtml(topUser?.first_name || 'عضو')}</b> بـ${num(top[0].total)} رسالة`);
    return sendMessage(env, chatId, lines.join('\n'));
  }

  // نشاط الجروب — آخر ٧ أيام + وقت الذروة.
  if (['نشاط الجروب', 'نشاط الجروب النهارده'].includes(raw)) {
    const rows = await q(
      env,
      'SELECT day, SUM(n) AS total FROM msg_daily WHERE chat_id = ? AND day >= ? GROUP BY day ORDER BY day DESC',
      [String(chatId), daysAgo(7)],
    );
    const total = rows.reduce((s, r) => s + (Number(r.total) || 0), 0);
    const hours = await q(
      env,
      'SELECT hour, SUM(n) AS total FROM msg_daily WHERE chat_id = ? AND day >= ? GROUP BY hour ORDER BY total DESC LIMIT 1',
      [String(chatId), daysAgo(7)],
    );
    if (!total) return sendMessage(env, chatId, 'مفيش نشاط متسجل في آخر أسبوع.');
    const peak = hours[0] ? `${num(hours[0].hour)}:00` : '—';
    const lines = [
      '📊 <b>نشاط الجروب — آخر ٧ أيام</b>',
      `إجمالي الرسايل: <b>${num(total)}</b>`,
      `وقت الذروة: <b>${peak}</b>`,
      '',
      ...rows.slice(0, 7).map((r) => `• ${r.day}: ${num(r.total)}`),
    ];
    return sendMessage(env, chatId, lines.join('\n'));
  }

  return false;
}
