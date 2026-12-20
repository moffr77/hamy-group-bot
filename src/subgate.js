// الاشتراك الإجباري في قناة «سورس Cyborg»: مفيش استخدام للبوت غير للمشتركين.
// القناة بتتقرا من جدول config (مش متثبتة في الكود) وبتتقفل لوحدها لو مش متظبطة.
import { call, sendMessage } from './tg.js';
import { first, run } from './store.js';
import { displayName } from './text.js';

const CACHE_MS = 60 * 60 * 1000; // ساعة
const ERROR_CACHE_MS = 5 * 60 * 1000; // لو تيليجرام رخم، منقفلش الناس بره
const OK_STATUS = ['creator', 'administrator', 'member'];
const asked = new Map(); // gate message cooldown

export async function getGate(env) {
  const channel = await first(env, "SELECT value FROM config WHERE key = 'sub_channel'", []);
  const title = await first(env, "SELECT value FROM config WHERE key = 'sub_title'", []);
  return {
    channel: channel?.value || '',
    title: title?.value || 'سورس Cyborg',
  };
}

export async function setGate(env, channel, title = 'سورس Cyborg') {
  await run(env, "INSERT INTO config (key, value) VALUES ('sub_channel', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [channel || '']);
  if (title) {
    await run(env, "INSERT INTO config (key, value) VALUES ('sub_title', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [title]);
  }
}

async function askTelegram(env, channel, userId) {
  const res = await call(env, 'getChatMember', { chat_id: channel, user_id: userId });
  if (res.ok) return { ok: OK_STATUS.includes(res.result?.status), known: true };
  const err = String(res.error || '');
  // العضو مش موجود في القناة خالص = مش مشترك
  if (/user not found|participant_id_invalid|user_not_participant/i.test(err)) return { ok: false, known: true };
  return { ok: true, known: false }; // مشكلة مؤقتة → مانقفلش الباب
}

/** هل العضو مشترك؟ بيستخدم الكاش، وforce بيتجاهله (بعد ما يدوس «تحققت»). */
export async function isSubscribed(env, userId, { force = false } = {}) {
  const gate = await getGate(env);
  if (!gate.channel) return { gate: false, ok: true };
  if (!force) {
    const cached = await first(env, 'SELECT ok, at FROM sub_checks WHERE user_id = ?', [userId]);
    const age = cached ? Date.now() - Date.parse(cached.at) : Infinity;
    if (cached && age < (cached.ok ? CACHE_MS : ERROR_CACHE_MS)) return { gate: true, ok: !!cached.ok, channel: gate.channel, title: gate.title };
  }
  const res = await askTelegram(env, gate.channel, userId);
  await run(
    env,
    'INSERT INTO sub_checks (user_id, ok, at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET ok = excluded.ok, at = excluded.at',
    [userId, res.ok ? 1 : 0, new Date().toISOString()],
  );
  return { gate: true, ok: res.ok, channel: gate.channel, title: gate.title, unknown: !res.known };
}

export function gateText(title) {
  return `🚪 عشان تستخدم البوت، اشترك في قناة «${title}» الأول.`;
}

function gateKeyboard(channel, title) {
  const url = /^-?\d+$/.test(channel) ? `https://t.me/c/${String(channel).replace(/^-100/, '')}` : `https://t.me/${channel.replace(/^@/, '')}`;
  return {
    inline_keyboard: [
      [{ text: `اشترك في ${title}`, url }],
      [{ text: 'تحققت ✅', callback_data: 'sub:check' }],
    ],
  };
}

/** بيبعت رسالة الاشتراك مرة كل ١٠ دقايق لنفس العضو في نفس الشات. */
export async function sendGate(env, chatId, userId, sub) {
  const key = `${chatId}:${userId}`;
  const now = Date.now();
  const last = asked.get(key);
  if (last && now - last < 10 * 60 * 1000) return { ok: true, skipped: true };
  asked.set(key, now);
  if (asked.size > 500) for (const [k, at] of asked) if (now - at > 10 * 60 * 1000) asked.delete(k);
  return sendMessage(env, chatId, gateText(sub.title), { reply_markup: gateKeyboard(sub.channel, sub.title) });
}

/** بعد ما يدوس «تحققت». */
export async function recheckGate(env, cb) {
  const sub = await isSubscribed(env, cb.from.id, { force: true });
  if (!sub.gate) return { ok: true };
  if (sub.ok) {
    const name = displayName(cb.from);
    await answerCallbackSafe(env, cb.id, 'تمام ✅');
    if (cb.message?.message_id) {
      await call(env, 'editMessageText', {
        chat_id: cb.message.chat.id,
        message_id: cb.message.message_id,
        text: `✅ ${name}، اشتراكك ظاهر — البوت تحت أمرك.`,
      });
    }
    return { ok: true };
  }
  await answerCallbackSafe(env, cb.id, 'لسه مش شايف اشتراكك… اشترك وبعدين اضغط «تحققت».', true);
  return { ok: true };
}

async function answerCallbackSafe(env, id, text, alert = false) {
  await call(env, 'answerCallbackQuery', { callback_query_id: id, text, show_alert: alert });
}

/** كلمات بتعني إن العضو بيحاول يستخدم البوت (في الجروبات). */
const USE_WORDS = [
  'همسه', 'همسة', 'اهمس', 'صارحني', 'صاحرني', 'نقاطي', 'توب', 'ترتيب', 'الترتيب',
  'العب', 'العاب', 'ألعاب', 'لعبه', 'لعبة', 'كويز', 'سؤال', 'اسئله', 'أسئلة',
  'مافيا', 'اكس او', 'xo', 'حجره', 'حجرة', 'دومينو', 'لودو', 'تخمين', 'كلمه السر',
  'كلمة السر', 'حروف', 'رسم', 'وصف', 'سلسله', 'سلسلة', 'مثل', 'صح وغلط', 'اعلام',
  'أعلام', 'عواصم', 'ايه الفكره', 'آية اليوم', 'ايه اليوم', 'اية اليوم', 'ابحث', 'بحث',
  'زخرف', 'زخرفه', 'زخرفة', 'الهمسه', 'الصارحني',
];

export function looksLikeBotUse(message) {
  const text = String(message.text || '').trim();
  if (!text) return false;
  if (text.startsWith('/')) return true;
  if (message.reply_to_message?.from?.is_bot) return true;
  const norm = text.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  if (norm === 'ه' || norm === 'ص') return true;
  return USE_WORDS.some((w) => norm.includes(w.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')));
}
