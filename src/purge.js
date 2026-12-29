// «مسح <رقم>» — مسح جماعي لآخر رسائل الجروب من سجل البوت نفسه.
// تيليجرام بيمسح ١٠٠ رسالة في النداء الواحد، وبيرفض أي رسالة أقدم من ٤٨ ساعة —
// فالسجل بيحتفظ بالآي دي والوقت بس (مش نص الرسالة) وبيتنضف بعد ٤٨ ساعة.
import { all, first, run } from './store.js';
import { deleteMessages } from './tg.js';
import { cairoDayHour } from './memberstats.js';

export const WINDOW_MS = 48 * 60 * 60 * 1000;
export const MAX_PURGE = 5000;
export const CHUNK = 100; // حد تيليجرام في النداء الواحد
export const CONFIRM_FROM = 500; // من الرقم ده وطالع بنسأل «متأكد؟» الأول

/** نص الرسالة بيتحفظ ٧ أيام بس — للتشخيص (كان مستحيل نعرف البوت بيهلوس ليه من غير نص). */
export const TEXT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** بيسجل رسالة شافها البوت في جروب — آي دي ووقت، ونص لمدة ٧ أيام. */
export async function logMessage(env, chatId, messageId, userId, at = new Date().toISOString(), text = '') {
  if (!messageId) return false;
  const body = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  // ٢٠٢٦-١٢-٢٩ · محمد: الكتابات التلاتة (نص · سجل · عدّاد) في batch واحد = رحلة واحدة
  // بدل رحلتين لكل رسالة.
  const { day, hour } = cairoDayHour(at);
  const stmts = [];
  if (body) {
    stmts.push(env.DB.prepare('INSERT OR REPLACE INTO msg_text (chat_id, message_id, user_id, text, at) VALUES (?, ?, ?, ?, ?)').bind(String(chatId), Number(messageId), userId ?? null, body, at));
  }
  const logStmt = env.DB.prepare('INSERT OR REPLACE INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)').bind(String(chatId), Number(messageId), userId ?? null, at);
  stmts.push(logStmt);
  const dayStmt = userId
    ? env.DB.prepare('INSERT INTO msg_daily (chat_id, user_id, day, hour, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT(chat_id, user_id, day, hour) DO UPDATE SET n = n + 1').bind(String(chatId), String(userId), day, hour)
    : null;
  if (dayStmt) stmts.push(dayStmt);
  if (stmts.length > 1 && typeof env.DB.batch === 'function') {
    const batched = await env.DB.batch(stmts).then(() => true).catch(() => false);
    if (batched) return true;
    // لو الـbatch وقع (جدول العدّاد لسه مش موجود مثلًا): كل كتابة لازم تتكتب برضه.
  }
  if (body) {
    await run(
      env,
      'INSERT OR REPLACE INTO msg_text (chat_id, message_id, user_id, text, at) VALUES (?, ?, ?, ?, ?)',
      [String(chatId), Number(messageId), userId ?? null, body, at],
    ).catch(() => false);
  }
  if (dayStmt) await dayStmt.run().catch(() => false);
  return logStmt.run().then(() => true).catch(() => false);
}

/** بينضف السجل من اللي عدّى ٤٨ ساعة — مش ممكن مسحه عند تيليجرام أصلًا. */
export async function pruneLog(env, now = new Date()) {
  const cutoff = new Date(now.getTime() - WINDOW_MS).toISOString();
  const textCutoff = new Date(now.getTime() - TEXT_TTL_MS).toISOString();
  await run(env, 'DELETE FROM msg_text WHERE at < ?', [textCutoff]).catch(() => false);
  return run(env, 'DELETE FROM msg_log WHERE at < ?', [cutoff]).catch(() => false);
}

/** آخر n رسالة في الجروب من السجل (الأحدث الأول). */
export async function recentIds(env, chatId, n, now = new Date()) {
  const cutoff = new Date(now.getTime() - WINDOW_MS).toISOString();
  const rows = await all(
    env,
    'SELECT message_id FROM msg_log WHERE chat_id = ? AND at >= ? ORDER BY message_id DESC LIMIT ?',
    [String(chatId), cutoff, Math.max(1, Math.min(Number(n) || 0, MAX_PURGE))],
  );
  return (rows || []).map((r) => Number(r.message_id)).filter((id) => Number.isFinite(id) && id > 0);
}

/**
 * بيمسح آخر n رسالة. بيرجع: المطلوب، اللي لقيته في السجل، اللي اتمسح فعلًا،
 * اللي فشل، عدد الرسايل الأقدم من ٤٨ ساعة، والوقت بالثواني.
 */
export async function purgeMessages(env, chatId, n, now = new Date()) {
  const started = Date.now();
  const ids = await recentIds(env, chatId, n, now);
  const cutoff = new Date(now.getTime() - WINDOW_MS).toISOString();
  const oldRow = await first(env, 'SELECT COUNT(*) AS c FROM msg_log WHERE chat_id = ? AND at < ?', [String(chatId), cutoff]).catch(() => null);
  let deleted = 0;
  let failed = 0;
  const gone = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const res = await deleteMessages(env, chatId, chunk);
    if (res?.ok) {
      deleted += chunk.length;
      gone.push(...chunk);
    } else {
      failed += chunk.length;
    }
  }
  // اللي اتمسح بيتشال من السجل على دفعات (D1 ليه حد على عدد الباراميترز).
  for (let i = 0; i < gone.length; i += 90) {
    const chunk = gone.slice(i, i + 90);
    await run(env, `DELETE FROM msg_log WHERE chat_id = ? AND message_id IN (${chunk.map(() => '?').join(',')})`, [String(chatId), ...chunk]).catch(() => false);
  }
  const ms = Date.now() - started;
  return {
    requested: Number(n) || 0,
    found: ids.length,
    deleted,
    failed,
    older: Number(oldRow?.c || 0),
    ms,
    seconds: Math.round(ms / 100) / 10,
    calls: Math.ceil(ids.length / CHUNK),
  };
}
