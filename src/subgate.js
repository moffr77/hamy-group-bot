// الاشتراك الإجباري: قنوات (أكتر من واحدة) لازم العضو يكون مشترك في كلها.
// القنوات بتتقرا من جدول config (مش متثبتة في الكود)، والكاش لكل (عضو × قناة) لمدة ساعة.
import { call, sendMessage } from './tg.js';
import { all, first, run, seenRecently, markSeen } from './store.js';
import { displayName } from './text.js';

const CACHE_MS = 60 * 60 * 1000; // ساعة
const ERROR_CACHE_MS = 5 * 60 * 1000; // لو تيليجرام رخم، منقفلش الناس بره
const OK_STATUS = ['creator', 'administrator', 'member'];
const asked = new Map(); // cooldown لرسالة الاشتراك

function parseChannels(value) {
  try {
    const list = JSON.parse(value || '[]');
    return Array.isArray(list) ? list.filter((c) => c && c.id).map((c) => ({ id: String(c.id), title: String(c.title || c.id), url: String(c.url || '') })) : [];
  } catch {
    return [];
  }
}

export async function getGate(env) {
  const row = await first(env, "SELECT value FROM config WHERE key = 'sub_channels'", []);
  return { channels: parseChannels(row?.value) };
}

async function saveChannels(env, channels) {
  const value = JSON.stringify(channels);
  await run(env, "INSERT INTO config (key, value) VALUES ('sub_channels', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [value]);
  return channels;
}

/** بيضيف قناة للستة (أو بيحدّث اسمها). */
export async function addGateChannel(env, id, title, url = '') {
  const { channels } = await getGate(env);
  const clean = String(id).trim();
  const existing = channels.find((c) => c.id === clean);
  const next = channels.filter((c) => c.id !== clean);
  next.push({ id: clean, title: title || existing?.title || clean, url: url || existing?.url || channelUrl(clean) });
  return saveChannels(env, next);
}

/** بيضيف قناة بعد ما يسأل تيليجرام عن اسمها ويوزرنيمها. */
export async function addGateChannelSmart(env, id) {
  const clean = String(id).trim();
  const { channels } = await getGate(env);
  if (channels.some((c) => c.id === clean)) return { added: false, channels };
  const info = await call(env, 'getChat', { chat_id: clean }).catch(() => null);
  const title = info?.ok ? info.result?.title || clean : clean;
  const next = await addGateChannel(env, clean, title, bestUrl(info, clean));
  return { added: true, title, channels: next };
}

/** إشعار «البوت بقى في قناة» مرة واحدة لكل قناة. */
export async function markChannelSeen(env, id) {
  const clean = String(id).trim();
  const row = await first(env, "SELECT value FROM config WHERE key = 'seen_channels'", []);
  let list = [];
  try {
    list = JSON.parse(row?.value || '[]');
  } catch {
    list = [];
  }
  if (list.includes(clean)) return false;
  list.push(clean);
  await run(env, "INSERT INTO config (key, value) VALUES ('seen_channels', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [JSON.stringify(list)]);
  return true;
}

export async function removeGateChannel(env, id) {
  const { channels } = await getGate(env);
  return saveChannels(env, channels.filter((c) => c.id !== String(id).trim()));
}

export async function clearGate(env) {
  return saveChannels(env, []);
}

export function channelUrl(channel) {
  const value = String(channel).trim();
  if (/^-?\d+$/.test(value)) return `https://t.me/c/${value.replace(/^-100/, '')}`;
  return `https://t.me/${value.replace(/^@/, '')}`;
}

/** لينك مضمون للقناة: يوزرنيم لو موجود، وإلا اللينك المخزّن، وإلا آخر حل. */
function bestUrl(info, id, provided, existing) {
  const username = info?.ok ? info.result?.username : '';
  if (username) return `https://t.me/${username}`;
  if (provided) return provided;
  if (existing) return existing;
  return channelUrl(id);
}

async function askTelegram(env, channel, userId) {
  const res = await call(env, 'getChatMember', { chat_id: channel, user_id: userId });
  if (res.ok) return { ok: OK_STATUS.includes(String(res.result?.status || '').toLowerCase().trim()), known: true };
  const err = String(res.error || '');
  if (/user not found|participant_id_invalid|user_not_participant/i.test(err)) return { ok: false, known: true };
  return { ok: true, known: false, error: err }; // مشكلة مؤقتة → مانقفلش الباب
}

/** بيرجع { gate, ok, missing:[{id,title,url}] } — الكاش لكل قناة، وforce بيتجاهله. */
export async function isSubscribed(env, userId, { force = false } = {}) {
  // المالك بيعدّي دايمًا، قبل أي فحص أو كاش.
  if (Number(userId) === Number(env.OWNER_ID || 0)) return { gate: false, ok: true, missing: [], owner: true };
  const { channels } = await getGate(env);
  if (!channels.length) return { gate: false, ok: true, missing: [] };
  const cached = await all(env, 'SELECT channel, ok, at FROM sub_checks WHERE user_id = ?', [userId]);
  const byChannel = new Map(cached.map((r) => [String(r.channel), r]));
  // الحالة معروفة من الكاش لكل قناة؛ اللي محتاج سؤال بيتسأل مرة واحدة، وكل القنوات بالتوازي.
  const state = new Map();
  const toCheck = [];
  for (const ch of channels) {
    const row = byChannel.get(ch.id);
    const age = row ? Date.now() - Date.parse(row.at) : Infinity;
    if (!force && row && age < (row.ok ? CACHE_MS : ERROR_CACHE_MS)) {
      state.set(ch.id, Boolean(row.ok));
      continue;
    }
    toCheck.push(ch);
  }
  if (toCheck.length) {
    const results = await Promise.all(
      toCheck.map((ch) => askTelegram(env, ch.id, userId).then((res) => ({ ch, res })).catch((e) => ({ ch, res: { ok: true, error: String(e?.message || e || 'error') } }))),
    );
    await Promise.all(
      results.map(({ ch, res }) =>
        run(
          env,
          'INSERT INTO sub_checks (user_id, channel, ok, at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, channel) DO UPDATE SET ok = excluded.ok, at = excluded.at',
          [userId, ch.id, res.ok ? 1 : 0, new Date().toISOString()],
        ).catch(() => {}),
      ),
    );
    await Promise.all(
      results
        .filter(({ res }) => res.error)
        .map(({ ch, res }) =>
          run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
            0, 0, 'gate_error', `${ch.id}: ${res.error}`.slice(0, 180), new Date().toISOString(),
          ]).catch(() => {}),
        ),
    );
    for (const { ch, res } of results) state.set(ch.id, Boolean(res.ok));
  }
  const missing = channels.filter((ch) => state.get(ch.id) === false);
  return { gate: true, ok: missing.length === 0, missing, channels };
}

export function gateText(missing) {
  const names = missing.map((c) => `«${c.title}»`).join(' و');
  const head = missing.length === 1 ? `عشان أقدر أساعدك، اشترك في ${names} الأول 🙏` : `عشان أقدر أساعدك، اشترك في ${names} الأول 🙏`;
  // اللينك كنص كمان، لو الزرار مفتحش عند حد.
  const links = missing.map((c) => c.url || channelUrl(c.id)).join('\n');
  return `${head}\n${links}`;
}

function gateKeyboard(missing) {
  const rows = missing.map((c) => [{ text: `اشترك في ${c.title}`, url: c.url || channelUrl(c.id) }]);
  rows.push([{ text: 'تحققت ✅', callback_data: 'sub:check' }]);
  return { inline_keyboard: rows };
}

/** رسالة الاشتراك مرة كل ١٠ دقايق لنفس العضو في نفس الشات. */
export async function sendGate(env, chatId, userId, sub) {
  const key = `${chatId}:${userId}`;
  const now = Date.now();
  const ASK_TTL_MS = 10 * 60 * 1000;
  const last = asked.get(key);
  if (last && now - last < ASK_TTL_MS) return { ok: true, skipped: true };
  // الأصل في D1 عشان رسالة الاشتراك ما تتكررش بعد إعادة تشغيل.
  if (await seenRecently(env, `gate:${key}`, ASK_TTL_MS)) {
    asked.set(key, now);
    return { ok: true, skipped: true };
  }
  asked.set(key, now);
  if (asked.size > 500) for (const [k, at] of asked) if (now - at > ASK_TTL_MS) asked.delete(k);
  await markSeen(env, `gate:${key}`).catch(() => {});
  const missing = sub.missing?.length ? sub.missing : [];
  if (!sub?.gate || !missing.length) return { ok: true, skipped: true };
  // القاعدة: البوابة ما بتتكلمش في الجروب أبدًا — الرسالة بتروح للخاص بس.
  // ولو الشخص عمره ما فتح البوت، تيليجرام بيرفض: بنسكت في الجروب وما بنخدمش الطلب.
  const sent = await sendMessage(env, userId, gateText(missing), { reply_markup: gateKeyboard(missing) });
  if (!sent || sent.ok === false) return { ok: true, delivered: false, silent: true };
  return { ok: true, delivered: true };
}

/** بعد ما يدوس «تحققت». */
export async function recheckGate(env, cb) {
  const sub = await isSubscribed(env, cb.from.id, { force: true });
  if (!sub.gate) return { ok: true };
  if (sub.ok) {
    await call(env, 'answerCallbackQuery', { callback_query_id: cb.id, text: 'تمام ✅' });
    if (cb.message?.message_id) {
      await call(env, 'editMessageText', {
        chat_id: cb.message.chat.id,
        message_id: cb.message.message_id,
        text: '✅ اشتراكك ظاهر',
        reply_markup: { inline_keyboard: [] },
      });
    }
    return { ok: true, opened: true };
  }
  const names = sub.missing.map((c) => `«${c.title}»`).join(' و');
  await call(env, 'answerCallbackQuery', {
    callback_query_id: cb.id,
    text: `لسه مش شايف اشتراكك في ${names}… اشترك وبعدين اضغط «تحققت».`,
    show_alert: true,
  });
  return { ok: true };
}

/** كلمات بتعني إن العضو بيحاول يستخدم البوت (في الجروبات). */
const USE_WORDS = [
  'همسه', 'همسة', 'اهمس', 'صارحني', 'صاحرني', 'نقاطي', 'توب', 'ترتيب', 'الترتيب',
  'العب', 'العاب', 'ألعاب', 'لعبه', 'لعبة', 'كويز', 'سؤال', 'اسئله', 'أسئلة',
  'مافيا', 'اكس او', 'xo', 'حجره', 'حجرة', 'دومينو', 'لودو', 'تخمين', 'كلمه السر',
  'كلمة السر', 'حروف', 'رسم', 'وصف', 'سلسله', 'سلسلة', 'مثل', 'صح وغلط', 'اعلام',
  'أعلام', 'عواصم', 'ايه الفكره', 'آية اليوم', 'ايه اليوم', 'اية اليوم', 'ابحث', 'بحث',
  'زخرف', 'زخرفه', 'زخرفة', 'الهمسه',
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
