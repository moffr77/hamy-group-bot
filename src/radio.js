// «إذاعة القرآن» — بتبعت الآيات من everyayah.com بالترتيب (سورة ورا سورة)، من غير أي استضافة عندنا.
// المصدر: everyayah.com (مفتوح ومجاني للاستخدام غير التجاري) — تيليجرام نفسها بتنزّل الملف من عندهم.
// حقوق: لو أي شكوى حقوق وصلت على التسجيلات، بنشيل الأمر/المصدر في نفس اليوم — مش بنستضيف أي صوت عندنا.
import { sendMessage, sendAudio } from './tg.js';
import { all, first, run } from './store.js';
import { ar } from './voice.js';

const RECITER = 'Abdul_Basit_Murattal_64kbps';
const BATCH = 5; // آيات في كل دورة كرون (حوالي ٣٠–٦٠ ثانية صوت)

// عدد آيات كل سورة (١١٤ سورة) — ترتيب المصحف.
export const AYAH_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
  14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

const pad3 = (n) => String(n).padStart(3, '0');
export const ayahUrl = (surah, ayah) => `https://everyayah.com/data/${RECITER}/${pad3(surah)}${pad3(ayah)}.mp3`;

const active = (env, chatId) => first(env, 'SELECT * FROM radio WHERE chat_id = ?', [String(chatId)]).catch(() => null);

export async function startRadio(env, chatId, surah = 1, ayah = 1) {
  const open = await active(env, chatId);
  if (open) {
    await sendMessage(env, chatId, `📻 الإذاعة شغالة — سورة ${ar(Number(open.surah))} آية ${ar(Number(open.ayah))}. اكتب «وقف الإذاعة» لو عايز توقفها.`);
    return true;
  }
  await run(env, 'INSERT OR REPLACE INTO radio (chat_id, surah, ayah, at) VALUES (?, ?, ?, ?)', [
    String(chatId), surah, ayah, new Date().toISOString(),
  ]).catch(() => false);
  await sendMessage(
    env,
    chatId,
    `📻 <b>إذاعة القرآن</b>\n\nهبدأ من سورة ${ar(surah)} آية ${ar(ayah)}، وببعت ${ar(BATCH)} آيات كل دقيقة بالترتيب لحد آخر المصحف.\nاكتب <b>«وقف الإذاعة»</b> في أي وقت توقف.`,
  );
  return true;
}

export async function stopRadio(env, chatId) {
  const open = await active(env, chatId);
  if (!open) return false;
  await run(env, 'DELETE FROM radio WHERE chat_id = ?', [String(chatId)]).catch(() => false);
  await sendMessage(env, chatId, `⏹ وقفت الإذاعة عند سورة ${ar(Number(open.surah))} آية ${ar(Number(open.ayah))}. اكتب «إذاعة القرآن» لو عايز ترجع تكمل.`);
  return true;
}

/** الكرون: بيبعت الدفعة اللي بعدها لكل جروب شغال. */
export async function radioTick(env) {
  const rows = await all(env, 'SELECT * FROM radio', []).catch(() => []);
  let sentCount = 0;
  for (const row of rows || []) {
    let surah = Number(row.surah) || 1;
    let ayah = Number(row.ayah) || 1;
    let batch = 0;
    while (batch < BATCH && surah <= 114) {
      await sendAudio(env, row.chat_id, ayahUrl(surah, ayah), `سورة ${ar(surah)} · آية ${ar(ayah)}`).catch(() => null);
      sentCount += 1;
      batch += 1;
      ayah += 1;
      if (ayah > AYAH_COUNTS[surah - 1]) { surah += 1; ayah = 1; }
    }
    if (surah > 114) {
      await run(env, 'DELETE FROM radio WHERE chat_id = ?', [String(row.chat_id)]).catch(() => false);
      await sendMessage(env, row.chat_id, '📻 خلصنا المصحف كله — ربنا يتقبل 🤲').catch(() => null);
    } else {
      await run(env, 'UPDATE radio SET surah = ?, ayah = ?, at = ? WHERE chat_id = ?', [surah, ayah, new Date().toISOString(), String(row.chat_id)]).catch(() => false);
    }
  }
  return sentCount;
}

export async function handleRadio(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['اذاعه القران', 'إذاعة القرآن', 'اذاعة القران', 'الاذاعه'].includes(raw)) {
    return startRadio(env, chatId);
  }
  if (['وقف الاذاعه', 'وقف الإذاعة', 'اقفل الاذاعه'].includes(raw)) {
    const stopped = await stopRadio(env, chatId);
    if (!stopped) {
      await sendMessage(env, chatId, 'مفيش إذاعة شغالة دلوقتي.');
    }
    return true;
  }
  return false;
}
