// لعبة «مشاهير»: صورة حقيقية لمشهور + «مين المشهور ده؟» + ٥ دقايق + أول اسم صح ياخد نقطة.
// صفر صورة = صفر سؤال: لو مفيش صورة للاسم، بنجرّب غيره ومابنزلش سؤال بصور فاضية.
import { sendMessage, sendPhoto } from './tg.js';
import { first, run, addPoints } from './store.js';
import { displayName, escapeHtml, messageText } from './text.js';
import { STAR_CARDS, sameName, wikiPhoto } from './stars.js';

export const WINDOW_MS = 5 * 60 * 1000;

const active = (env, chatId) => first(env, 'SELECT * FROM celeb_games WHERE chat_id = ?', [String(chatId)]).catch(() => null);
const clear = (env, chatId) => run(env, 'DELETE FROM celeb_games WHERE chat_id = ?', [String(chatId)]).catch(() => false);

export async function startCeleb(env, chatId, { rng = Math.random } = {}) {
  const open = await active(env, chatId);
  if (open) {
    await sendMessage(env, chatId, 'فيه لعبه «مشاهير» شغاله دلوقتي');
    return { started: false };
  }
  let card = null;
  let photo = null;
  for (let i = 0; i < 5; i += 1) {
    card = STAR_CARDS[Math.floor(rng() * STAR_CARDS.length) % STAR_CARDS.length];
    photo = await wikiPhoto(env, card.name).catch(() => null);
    if (photo) break;
  }
  if (!photo) return { started: false, reason: 'no_photo' };
  await run(
    env,
    'INSERT OR REPLACE INTO celeb_games (chat_id, name, at) VALUES (?, ?, ?)',
    [String(chatId), card.name, new Date().toISOString()],
  ).catch(() => false);
  await sendPhoto(
    env,
    chatId,
    photo,
    `لعبه مشاهير\n\nمين المشهور ده؟ اكتبوا اسمه\n\n٥ دقايق · اول اجابه صح ليها نقطه`,
    { inline_keyboard: [[{ text: 'ايقاف اللعبه', callback_data: `cb:stop:${chatId}` }]] },
  ).catch(() => null);
  return { started: true, name: card.name };
}

/** بيتنادى مع كل رسالة: إجابة صح / إعلان انتهاء الوقت. */
export async function handleCeleb(env, message, { now = Date.now() } = {}) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  const text = String(messageText(message) || '').trim();
  if (!chatId || !user || user.is_bot || !text) return false;
  const row = await active(env, chatId);
  if (!row) return false;
  if (now - Date.parse(row.at) > WINDOW_MS) {
    await clear(env, chatId);
    await sendMessage(env, chatId, `الوقت خلص ومحدش عرفه\n\nالمشهور كان: ${escapeHtml(row.name)}\nعشان تلعب تاني ابعت » مشاهير`);
    return true;
  }
  if (!sameName(text, row.name)) return false;
  await clear(env, chatId);
  await addPoints(env, chatId, user.id, 1, user.first_name || null).catch(() => null);
  await sendMessage(
    env,
    chatId,
    `اجابه صح\n\nالمشهور: ${escapeHtml(row.name)}\nالفايز: ${escapeHtml(displayName(user))}\nاللعبه: مشاهير\nاتزودت نقطه في رصيدك`,
  );
  return true;
}

export async function handleCelebCommand(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['مشاهير', 'المشاهير', 'مشهور'].includes(raw)) {
    const res = await startCeleb(env, chatId);
    if (!res.started && res.reason === 'no_photo') {
      await sendMessage(env, chatId, 'مش لاقي صورة لمشهور دلوقتي — جرّب تاني بعد شوية.');
    }
    return true;
  }
  return false;
}

export async function celebCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('cb:stop')) return false;
  const chatId = Number(data.split(':')[2]) || cq.message?.chat?.id;
  if (!chatId) return false;
  const row = await active(env, chatId);
  if (!row) return false;
  await clear(env, chatId);
  await sendMessage(env, chatId, `اتوقفت اللعبه.\n\nالمشهور كان: ${escapeHtml(row.name)}`);
  return true;
}
