// «كت» — سؤال خفيف بأربع اختيارات، من بنك ١٠٠٠٠ سؤال (kat-data.js).
// 2026-12-30 · طلب محمد: «اقول كت يجيب اسئلة زي دي». مفيش أي نداء موديل هنا:
// السؤال بيتجاب من البنك بالذاكرة، فالأمر ده من أسرع أوامر البوت.
import { KAT } from './kat-data.js';
import { answerCallback, editMessage, sendMessage } from './tg.js';
import { all, run } from './store.js';
import { ar } from './voice.js';

const LETTERS = ['أ', 'ب', 'ج', 'د'];

// 2026-12-30 · كلمت main: الجروب بتاع بكالوريا ٢٠٢٧، فسؤال عن «البكالوريوس» أو «المحاضرة»
// بيحسّس الطالب إن البوت مش بتاعه. الأسئلة دي متعلّمة `outOfScope` وبتفضل في البنك
// (مش بتتمسح) — بس مش بتتدخل اللعب. عشان ترجّعها: شيل الفلاج من السطر في kat-data.js.
const outOfScope = (item) => item?.[2]?.outOfScope === true;

/** فهارس الأسئلة اللي بتلعب فعلاً — العداد اللي بنقوله بيتحسب من هنا. */
export const PLAYABLE = KAT.map((_, i) => i).filter((i) => !outOfScope(KAT[i]));

function pickIndex() {
  return PLAYABLE[Math.floor(Math.random() * PLAYABLE.length)];
}

const itemAt = (id) => (Number.isInteger(id) && id >= 0 && id < KAT.length ? KAT[id] : null);

/** السؤال + أربع اختيارات كأزرار. */
export async function startKat(env, chatId, id = null) {
  const idx = id === null ? pickIndex() : id;
  const item = itemAt(idx);
  if (!item) return sendMessage(env, chatId, 'مفيش سؤال دلوقتي — جرّب «كت» تاني.');
  const [q, options] = item;
  const text = `💬 <b>كت</b>\n\n${q}`;
  return sendMessage(env, chatId, text, {
    reply_markup: {
      inline_keyboard: options.map((opt, i) => [{ text: `${LETTERS[i]}) ${opt}`, callback_data: `kat:${idx}:${i}` }]),
    },
  });
}

/** اختيار عضو: بيتحفظ في state وبيظهر النسب زي «لو خيروك». */
export async function katCallback(env, cb, id, choice) {
  const chatId = cb.message?.chat?.id;
  const item = itemAt(Number(id));
  const idx = Number(choice);
  if (!chatId || !item || !Number.isInteger(idx) || idx < 0 || idx > 3) {
    return answerCallback(env, cb.id, 'السؤال ده مش موجود.');
  }
  const [q, options] = item;
  const key = `katv:${chatId}:${id}`;
  const midKey = `katm:${chatId}:${id}`;
  // سطرين في استعلام واحد: الأصوات + آيدي رسالة النتيجة اللي بنعدّلها.
  const rows = await all(env, 'SELECT key, value FROM state WHERE key IN (?, ?)', [key, midKey]).catch(() => []);
  const row = (rows || []).find((r) => r.key === key) || null;
  const mid = Number((rows || []).find((r) => r.key === midKey)?.value) || null;
  let votes = { 0: [], 1: [], 2: [], 3: [] };
  try { if (row?.value) votes = { ...votes, ...JSON.parse(row.value) }; } catch { votes = { 0: [], 1: [], 2: [], 3: [] }; }
  for (const k of [0, 1, 2, 3]) if (!Array.isArray(votes[k])) votes[k] = [];
  // صوت واحد للعضو: لو اختار حاجة تانية بنشيل اختياره القديم.
  for (const k of [0, 1, 2, 3]) votes[k] = votes[k].filter((u) => u !== cb.from.id);
  votes[idx].push(cb.from.id);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
    key, JSON.stringify(votes), new Date().toISOString(),
  ]).catch(() => {});
  const total = [0, 1, 2, 3].reduce((n, k) => n + votes[k].length, 0);
  const pct = (k) => (total ? Math.round((votes[k].length / total) * 100) : 0);
  const lines = options.map((opt, i) => `${i === idx ? '✅' : '▫️'} ${LETTERS[i]}) ${opt} — <b>${ar(pct(i))}٪</b>`);
  await answerCallback(env, cb.id, `اخترت: ${options[idx]}`);
  const text = `💬 <b>كت</b>\n\n${q}\n\n${lines.join('\n')}\n<i>${ar(total)} صوت</i>`;
  const markup = { reply_markup: { inline_keyboard: [[{ text: '🔁 سؤال تاني', callback_data: 'kat:next:0' }]] } };
  // 2026-12-30 · كان كل صوت بيبعت رسالة جديدة، فسؤال واحد عليه ١٠ مصوّتين = ١٠ رسايل
  // في الجروب. بقى فيه رسالة نتيجة واحدة بتتعدّل مع كل صوت جديد (وبنسقط لبعت
  // جديد لو التعديل فشل — الرسايل القديمة أوي أو اللي اتمسحت).
  if (mid) {
    const edited = await editMessage(env, chatId, mid, text, markup).catch(() => null);
    if (edited?.ok) return edited;
  }
  const sentMsg = await sendMessage(env, chatId, text, markup);
  const newMid = sentMsg?.result?.message_id;
  if (newMid) {
    await run(
      env,
      'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      [midKey, String(newMid), new Date().toISOString()],
    ).catch(() => {});
  }
  return sentMsg;
}

export async function katNext(env, cb) {
  const chatId = cb.message?.chat?.id;
  if (!chatId) return answerCallback(env, cb.id, 'مش عارف أبعت هنا.');
  await answerCallback(env, cb.id, 'يلا 💬');
  return startKat(env, chatId);
}

/** في الخاص: نفس السؤال، الاختيارات نص عادي (مفيش جروب تتصوّت فيه). */
export async function katPrivate(env, chatId) {
  const [q, options] = KAT[pickIndex()];
  const lines = options.map((opt, i) => `${LETTERS[i]}) ${opt}`);
  return sendMessage(env, chatId, `💬 <b>كت</b>\n\n${q}\n\n${lines.join('\n')}\n\n<i>اكتب «كت» تاني لسؤال جديد.</i>`);
}
