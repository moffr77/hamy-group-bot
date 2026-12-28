// «لو خيروك» — سؤال باختيارين، نسب اختيارات الجروب، وسؤال تاني.
import { KHYARAK } from './khyarak-data.js';
import { answerCallback, sendMessage } from './tg.js';
import { first, run, getSettings } from './store.js';
import { ar } from './voice.js';

const FLAT = Object.entries(KHYARAK).flatMap(([cat, list]) => list.map((q, i) => ({ id: `${cat}#${i}`, cat, ...q })));

function pick(chatId) {
  return FLAT[Math.floor(Math.random() * FLAT.length)];
}

export async function startKhyarak(env, chatId, q = null) {
  const item = q || pick(chatId);
  const text = `🤔 <b>لو خيروك</b>\n\nأ) ${item.a}\nب) ${item.b}`;
  return sendMessage(env, chatId, text, {
    reply_markup: {
      inline_keyboard: [
        [{ text: `أ) ${item.a}`, callback_data: `khy:${item.id}:a` }],
        [{ text: `ب) ${item.b}`, callback_data: `khy:${item.id}:b` }],
      ],
    },
  });
}

export async function khyarakCallback(env, cb, qid, choice) {
  const chatId = cb.message?.chat?.id;
  const item = FLAT.find((q) => q.id === qid);
  if (!chatId || !item) return answerCallback(env, cb.id, 'السؤال ده مش موجود.');
  const key = `khyv:${chatId}:${qid}`;
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
  let votes = { a: [], b: [] };
  try { if (row?.value) votes = JSON.parse(row.value); } catch { votes = { a: [], b: [] }; }
  if (!Array.isArray(votes.a)) votes.a = [];
  if (!Array.isArray(votes.b)) votes.b = [];
  const other = choice === 'a' ? 'b' : 'a';
  votes[other] = votes[other].filter((id) => id !== cb.from.id);
  if (!votes[choice].includes(cb.from.id)) votes[choice].push(cb.from.id);
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
    key, JSON.stringify(votes), new Date().toISOString(),
  ]).catch(() => {});
  const total = votes.a.length + votes.b.length;
  const pa = total ? Math.round((votes.a.length / total) * 100) : 0;
  const pb = total ? 100 - pa : 0;
  const picked = choice === 'a' ? item.a : item.b;
  const comment = choice === 'a'
    ? 'اختيار واضح، عندك شخصية تحب اللي مضمون 🙂'
    : 'اختيار جسور شوية، بتحب تجرب اللي مختلف 🔥';
  await answerCallback(env, cb.id, `اخترت: ${picked}`);
  return sendMessage(
    env,
    chatId,
    `🤔 <b>لو خيروك</b>\n\nأ) ${item.a}\nب) ${item.b}\n\n✅ إنت اخترت: <b>${picked}</b>\n${comment}\n\n📊 <b>${ar(pa)}٪</b> اختاروا أ · <b>${ar(pb)}٪</b> اختاروا ب <i>(${ar(total)} صوت)</i>`,
    { reply_markup: { inline_keyboard: [[{ text: '🔁 سؤال تاني', callback_data: 'khy:next:next' }]] } },
  );
}

export async function khyarakNext(env, cb) {
  const chatId = cb.message?.chat?.id;
  await answerCallback(env, cb.id, 'يلا 🤔');
  return startKhyarak(env, chatId);
}
