// آية اليوم: مرة واحدة في اليوم لكل جروب فاتح القرآن. السجل في D1 عشان لو الكرون اشتغل كذا مرة
// في نفس اليوم ما يتبعتش غير مرة.
import { all, first, getSettings, run } from './store.js';
import { sendAyahOfDay } from './features.js';
import { weeklyReport } from './extra.js';
import { sendCard } from './cards.js';

export function todayKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export async function runDaily(env, now = new Date()) {
  const day = todayKey(now);
  const groups = await all(env, 'SELECT chat_id FROM groups WHERE active = 1', []);
  const sent = [];
  for (const row of groups) {
    const settings = await getSettings(env, row.chat_id);
    if (!settings.quran?.enabled) continue;
    const done = await first(env, 'SELECT day FROM daily WHERE chat_id = ? AND kind = ? AND day = ?', [row.chat_id, 'ayah', day]);
    if (done) continue;
    const wrote = await run(env, 'INSERT OR IGNORE INTO daily (chat_id, kind, day) VALUES (?, ?, ?)', [row.chat_id, 'ayah', day]);
    if (!wrote) continue;
    await sendAyahOfDay(env, row.chat_id, now);
    sent.push(row.chat_id);
  }
  // التقرير الأسبوعي: كل يوم حد (الأحد) لكل الجروبات الشغالة.
  if (now.getUTCDay() === 0) {
    for (const row of groups) {
      const done = await first(env, 'SELECT day FROM daily WHERE chat_id = ? AND kind = ? AND day = ?', [row.chat_id, 'report', day]);
      if (done) continue;
      const wrote = await run(env, 'INSERT OR IGNORE INTO daily (chat_id, kind, day) VALUES (?, ?, ?)', [row.chat_id, 'report', day]);
      if (!wrote) continue;
      await sendCard(env, row.chat_id, await weeklyReport(env, row.chat_id));
    }
  }
  return sent;
}
