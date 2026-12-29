// «ذاكر» — جلسة مذاكرة مع الجروب: البوت ينادي عليكم لما الوقت يخلص.
// «ذاكر 50» = ٥٠ دقيقة (افتراضي لو مفيش رقم). «مذاكرتي» = سجلك، و«توب المذاكرة» للجروب.
import { sendMessage, answerCallback } from './tg.js';
import { all, first, run, addPoints } from './store.js';
import { displayName, escapeHtml } from './text.js';
import { ar } from './voice.js';

const DEFAULT_MIN = 50;
const MAX_MIN = 180;
const MIN_MIN = 5;

const sessionOf = (env, chatId) => first(env, 'SELECT * FROM study_sessions WHERE chat_id = ?', [String(chatId)]).catch(() => null);

/** «ذاكر 50» / «ذاكر» / «ذاكر نص ساعة». */
export function parseMinutes(raw) {
  const text = String(raw || '');
  if (!text.startsWith('ذاكر')) return null;
  const rest = text.replace(/^ذاكر\s*/, '').trim();
  if (!rest) return DEFAULT_MIN;
  const latin = rest.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const num = Number((latin.match(/\d+/) || [])[0]);
  if (Number.isFinite(num) && num > 0) return Math.min(MAX_MIN, Math.max(MIN_MIN, num));
  if (/نص\s*ساعه|نص ساعه/.test(rest)) return 30;
  if (/ساعه|ساعة/.test(rest)) return 60;
  return DEFAULT_MIN;
}

export async function startStudy(env, chatId, user, raw) {
  // 2026-12-29 · مفتاح «فيه لعبة مفتوحة» عشان منسألش كل لعبة في كل رسالة.
  await import('./game-flag.js').then((m) => m.markGameOpen(env, chatId)).catch(() => null);
  const minutes = parseMinutes(raw);
  if (minutes == null) return false;
  const open = await sessionOf(env, chatId);
  if (open) {
    const left = Math.max(0, Math.round((Date.parse(open.ends_at) - Date.now()) / 60000));
    await sendMessage(env, chatId, `فيه جلسة مذاكرة شغالة — فاضل ${ar(left)} دقيقه. اكتب «معايا» عشان تدخل.`);
    return true;
  }
  const endsAt = new Date(Date.now() + minutes * 60000).toISOString();
  await run(env, 'INSERT OR REPLACE INTO study_sessions (chat_id, started_by, minutes, ends_at, at) VALUES (?, ?, ?, ?, ?)', [
    String(chatId), Number(user?.id || 0), minutes, endsAt, new Date().toISOString(),
  ]).catch(() => false);
  await run(env, 'DELETE FROM study_people WHERE chat_id = ?', [String(chatId)]).catch(() => false);
  await sendMessage(
    env,
    chatId,
    `📚 <b>جلسة مذاكرة — ${ar(minutes)} دقيقه</b>\n\n`
    + `1. اكتب «معايا» عشان أناديك لما الوقت يخلص\n`
    + `2. ذاكر في الوقت اللي اتفقنا عليه\n`
    + `3. اللي يخلص بياخد نقط مذاكرة\n`
    + `4. اكتب «مذاكرتي» تشوف رصيدك، و«توب المذاكرة» تشوف ترتيب الجروب`,
    { reply_markup: { inline_keyboard: [[{ text: '✅ معايا', callback_data: 'st:join' }, { text: '❌ مش فاضي', callback_data: 'st:skip' }]] } },
  );
  return true;
}

export async function joinStudy(env, chatId, user) {
  const open = await sessionOf(env, chatId);
  if (!open) return false;
  await run(env, 'INSERT OR REPLACE INTO study_people (chat_id, user_id, name, at) VALUES (?, ?, ?, ?)', [
    String(chatId), Number(user?.id || 0), displayName(user || {}), new Date().toISOString(),
  ]).catch(() => false);
  return true;
}

/** الكرون: الجلسات اللي وقتها خلص. */
export async function studyTick(env, now = Date.now()) {
  const rows = await all(env, 'SELECT * FROM study_sessions', []).catch(() => []);
  let closed = 0;
  for (const row of rows || []) {
    if (now < Date.parse(row.ends_at)) continue;
    const people = await all(env, 'SELECT user_id, name FROM study_people WHERE chat_id = ?', [String(row.chat_id)]).catch(() => []);
    const minutes = Number(row.minutes) || DEFAULT_MIN;
    for (const p of people || []) {
      await run(env, 'INSERT INTO study_log (chat_id, user_id, name, minutes, at) VALUES (?, ?, ?, ?, ?)', [
        String(row.chat_id), Number(p.user_id), p.name || '', minutes, new Date().toISOString(),
      ]).catch(() => false);
      await addPoints(env, row.chat_id, Number(p.user_id), 2, p.name || null).catch(() => null);
    }
    const names = (people || []).map((p) => escapeHtml(p.name || 'عضو')).join(' · ');
    const line = people?.length
      ? `🎉 <b>خلصت الـ${ar(minutes)} دقيقه!</b>\n\nشاطرين: ${names}\n+٢ نقطه لكل واحد في رصيده.`
      : `⏰ خلصت الـ${ar(minutes)} دقيقه — محدش كتب «معايا» المره الجايه اكتبها عشان أناديك 😄`;
    await sendMessage(env, row.chat_id, line).catch(() => null);
    await run(env, 'DELETE FROM study_sessions WHERE chat_id = ?', [String(row.chat_id)]).catch(() => false);
    await run(env, 'DELETE FROM study_people WHERE chat_id = ?', [String(row.chat_id)]).catch(() => false);
    closed += 1;
  }
  return closed;
}

/** «مذاكرتي» — سجلك، و«توب المذاكرة» — ترتيب الجروب. */
export async function myStudy(env, message) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  if (!chatId || !user) return false;
  const mine = await first(env, 'SELECT COUNT(*) AS n, COALESCE(SUM(minutes),0) AS m FROM study_log WHERE chat_id = ? AND user_id = ?', [String(chatId), Number(user.id)]).catch(() => null);
  const sessions = Number(mine?.n || 0);
  const minutes = Number(mine?.m || 0);
  await sendMessage(
    env,
    chatId,
    `📚 <b>مذاكرتك هنا</b>\n\nجلسات: <b>${ar(sessions)}</b>\nمجموع الوقت: <b>${ar(minutes)}</b> دقيقه (${ar(Math.round(minutes / 60 * 10) / 10)} ساعه)`,
  );
  return true;
}

export async function studyTop(env, message) {
  const chatId = message?.chat?.id;
  if (!chatId) return false;
  const rows = await all(env, 'SELECT name, COUNT(*) AS n, COALESCE(SUM(minutes),0) AS m FROM study_log WHERE chat_id = ? GROUP BY user_id ORDER BY m DESC LIMIT 10', [String(chatId)]).catch(() => []);
  if (!rows?.length) {
    await sendMessage(env, chatId, 'مفيش جلسات مذاكرة متسجلة لسه — اكتب «ذاكر 50» وابدأ.');
    return true;
  }
  const body = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.name || 'عضو')} — ${ar(Number(r.m))} دقيقه (${ar(Number(r.n))} جلسه)`).join('\n');
  await sendMessage(env, chatId, `🏆 <b>توب المذاكرة</b>\n\n${body}`);
  return true;
}

export async function studyCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('st:')) return false;
  const chatId = cq.message?.chat?.id;
  if (!chatId) return false;
  if (data === 'st:join') {
    const ok = await joinStudy(env, chatId, cq.from);
    await answerCallback(env, cq.id, ok ? 'تمام، هأنادي عليك ✅' : 'مفيش جلسة شغالة دلوقتي');
    return true;
  }
  if (data === 'st:skip') {
    await answerCallback(env, cq.id, 'خيرها في غيرها 👋');
    return true;
  }
  return true;
}

/** بيتنادى على كل رسالة: «ذاكر 50» · «معايا» · «مذاكرتي» · «توب المذاكرة». */
export async function handleStudy(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (/^ذاكر(\s|$)/.test(raw)) return startStudy(env, chatId, message.from, raw);
  if (raw === 'معايا') {
    const open = await sessionOf(env, chatId);
    if (!open) return false;
    await joinStudy(env, chatId, message.from);
    await sendMessage(env, chatId, `✅ ${escapeHtml(displayName(message.from || {}))} دخل الجلسه — ${ar(Number(open.minutes))} دقيقه.`);
    return true;
  }
  if (raw === 'مذاكرتي') return myStudy(env, message);
  if (['توب المذاكرة', 'توب المذاكره'].includes(raw)) return studyTop(env, message);
  return false;
}
