// تذكير الصلاة على النبي ﷺ — مرة كل ١٧ ساعة تقريبًا في كل جروب، بوقت متغيّر.
import { sendMessage } from './tg.js';
import { all, getSettings, saveSettings } from './store.js';

export const SALAH_GAP_MS = 17 * 60 * 60 * 1000;
const JITTER_MS = 90 * 60 * 1000; // ± ساعة ونص عشان ميجيش في نفس الوقت كل يوم

export const SALAH_TEXT =
  '🌿 <b>اللهم صلّ وسلّم على نبينا محمد</b>\n'
  + 'الصلاة على النبي نور في اليوم، ومتفوّتش ثانية.';

/** هل الوقت جه؟ */
export function isSalahDue(settings, now = Date.now()) {
  // مقفول افتراضيًا: مفيش رسالة دينية في جروب من غير ما الأدمن يشغّله بأمر
  if (settings?.salahReminder?.enabled !== true) return false;
  const last = settings?.salahReminder?.lastAt ? Date.parse(settings.salahReminder.lastAt) : 0;
  if (!last) return true;
  const next = last + SALAH_GAP_MS + Number(settings?.salahReminder?.jitter || 0);
  return now >= next;
}

/** بيبعت التذكير للجروبات النشطة اللي وقتها جه. */
export async function runSalahReminder(env, now = Date.now()) {
  const groups = await all(env, 'SELECT chat_id FROM groups WHERE active = 1 LIMIT 40');
  let sent = 0;
  for (const g of groups) {
    const settings = await getSettings(env, g.chat_id);
    // أول مرة في الجروب: بنبدأ العدّ من دلوقتي، مش بنبعت على طول
    if (settings?.salahReminder?.enabled !== true) continue;
    if (!settings?.salahReminder?.lastAt) {
      settings.salahReminder = {
        ...(settings.salahReminder || {}),
        lastAt: new Date(now).toISOString(),
        jitter: Math.floor(Math.random() * JITTER_MS),
      };
      await saveSettings(env, g.chat_id, settings);
      continue;
    }
    if (!isSalahDue(settings, now)) continue;
    const res = await sendMessage(env, g.chat_id, SALAH_TEXT).catch(() => null);
    if (!res?.ok) continue;
    const jitter = Math.floor(Math.random() * JITTER_MS);
    settings.salahReminder = { ...(settings.salahReminder || {}), enabled: settings.salahReminder?.enabled !== false, lastAt: new Date(now).toISOString(), jitter };
    await saveSettings(env, g.chat_id, settings);
    sent += 1;
  }
  return sent;
}

/** بيشغّل أو يقفل التذكير في جروب. بيرجع الحالة الجديدة. */
export async function setSalahReminder(env, chatId, enabled) {
  const settings = await getSettings(env, chatId);
  settings.salahReminder = { ...(settings.salahReminder || {}), enabled: Boolean(enabled) };
  await saveSettings(env, chatId, settings);
  return Boolean(enabled);
}

/** تشغيل/قفل التذكير في جروب. بيرجع الحالة الجديدة. */
export async function toggleSalahReminder(env, chatId) {
  const settings = await getSettings(env, chatId);
  const on = settings?.salahReminder?.enabled !== false;
  return setSalahReminder(env, chatId, !on);
}
