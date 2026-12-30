// «كت» — سؤال خفيف بأربع اختيارات، من بنك ١٠٠٠٠ سؤال (kat-data.js).
// 2026-12-30 · طلب محمد: «اقول كت يجيب اسئلة زي دي». مفيش أي نداء موديل هنا:
// السؤال بيتجاب من البنك بالذاكرة، فالأمر ده من أسرع أوامر البوت.
import { KAT } from './kat-data.js';
import { answerCallback, sendMessage } from './tg.js';
import { first, run } from './store.js';
import { ar } from './voice.js';

const LETTERS = ['أ', 'ب', 'ج', 'د'];

function pickItem() {
  return KAT[Math.floor(Math.random() * KAT.length)];
}

const itemAt = (id) => (Number.isInteger(id) && id >= 0 && id < KAT.length ? KAT[id] : null);

/** السؤال + أربع اختيارات كأزرار. */
export async function startKat(env, chatId, id = null) {
  const idx = id === null ? KAT.indexOf(pickItem()) : id;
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
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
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
  return sendMessage(
    env,
    chatId,
    `💬 <b>كت</b>\n\n${q}\n\n${lines.join('\n')}\n<i>${ar(total)} صوت</i>`,
    { reply_markup: { inline_keyboard: [[{ text: '🔁 سؤال تاني', callback_data: 'kat:next:0' }]] } },
  );
}

export async function katNext(env, cb) {
  const chatId = cb.message?.chat?.id;
  if (!chatId) return answerCallback(env, cb.id, 'مش عارف أبعت هنا.');
  await answerCallback(env, cb.id, 'يلا 💬');
  return startKat(env, chatId);
}

/** في الخاص: نفس السؤال، الاختيارات نص عادي (مفيش جروب تتصوّت فيه). */
export async function katPrivate(env, chatId) {
  const [q, options] = pickItem();
  const lines = options.map((opt, i) => `${LETTERS[i]}) ${opt}`);
  return sendMessage(env, chatId, `💬 <b>كت</b>\n\n${q}\n\n${lines.join('\n')}\n\n<i>اكتب «كت» تاني لسؤال جديد.</i>`);
}
