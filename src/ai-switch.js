// 2026-12-29 · محمد: «وقف الذكاء الصناعي في الجروبات خالص، خليه شغال في الخاص،
// البوت ميتكلمش خالص، بس الأوامر كلها تشتغل».
// المفتاح ده بيقفل الكلام في الجروبات (ذكاء صناعي · هزار · صوت · رد السلام)،
// والأوامر مابتتأثرش — بتتنفذ قبل المكان اللي بنقفل فيه.
import { first, run } from './store.js';

const KEY = 'ai:groups:on';

/** الذكاء الصناعي في الجروبات شغال؟ الافتراضي: مقفول. */
export async function aiGroupsOn(env) {
  const row = await first(env, 'SELECT value FROM config WHERE key = ?', [KEY]).catch(() => null);
  return String(row?.value ?? '') === '1';
}

/** تشغيل/قفل كلام البوت في الجروبات. */
export async function setAiGroups(env, on) {
  await run(env, 'INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [KEY, on ? '1' : '0']);
  return Boolean(on);
}
