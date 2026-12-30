// ملوك الكلام: أكتر اتنين اتكلموا بعد ٨ بالليل — بشرط إن الجروب كان فيه حركة
// حقيقية (١٥٠ رسالة من ٨ أعضاء على الأقل)، وكارت بطل في الخاص لكل واحد فيهم.
import { sendMessage } from './tg.js';
import { all, first, run, getSettings } from './store.js';
import { escapeHtml, memberCount, mention, messageCount } from './text.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';

const q = (env, sql, p = []) => all(env, sql, p).catch(() => []);
const one = (env, sql, p = []) => first(env, sql, p).catch(() => null);
const w = (env, sql, p = []) => run(env, sql, p).catch(() => null);
const iso = () => new Date().toISOString();

export const KINGS_FROM_HOUR = 20; // بعد ٨ بالليل
export const KINGS_HOUR = 23; // بنحسب وننشر الساعة ١١
export const MIN_MESSAGES = 150;
export const MIN_MEMBERS = 8;

/** فرق التوقيت الحقيقي لتوقيت القاهرة (بيتعامل مع التوقيت الصيفي من نفسه). */
export function tzOffsetMinutes(date, timeZone = 'Africa/Cairo') {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const parts = Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]));
  const asUTC = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return (asUTC - date.getTime()) / 60000;
}

/** النهاردة الساعة كام بتوقيت القاهرة، كـDate في UTC. */
export function cairoAtHour(hour, now = new Date()) {
  const offset = tzOffsetMinutes(now);
  const local = new Date(now.getTime() + offset * 60000);
  const utcMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour, 0, 0);
  return new Date(utcMidnight - offset * 60000);
}

/**
 * بداية نافذة «بعد ٨ بالليل» الصح: آخر ٨ بالليل عدّت.
 * بعد نص الليل لحد ٨ بالليل، الليلة اللي بتتحسب هي ليلة أمس مش ليلة جاية.
 */
export function kingsSince(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(now));
  const base = hour < KINGS_FROM_HOUR ? new Date(now.getTime() - 24 * 3600 * 1000) : now;
  return cairoAtHour(KINGS_FROM_HOUR, base);
}

export function cairoDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** مين اتكلم من الساعة ٨: العدد الكلي، عدد الأعضاء، وأول اتنين. */
export async function kingsFor(env, chatId, since) {
  // 2026-12-30 · الاستعلامين مستقلين — نداء batch واحد بدل رحلتين (~٤٠ms على أتقل أمر).
  const [rows, total] = await (async () => {
    const out = await env.DB.batch([
      env.DB.prepare('SELECT user_id, COUNT(*) AS n FROM msg_log WHERE chat_id = ? AND at >= ? AND user_id IS NOT NULL GROUP BY user_id ORDER BY n DESC, user_id ASC LIMIT 5').bind(String(chatId), since),
      env.DB.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT user_id) AS m FROM msg_log WHERE chat_id = ? AND at >= ? AND user_id IS NOT NULL').bind(String(chatId), since),
    ]).catch(() => null);
    if (!out) return [await q(env, 'SELECT user_id, COUNT(*) AS n FROM msg_log WHERE chat_id = ? AND at >= ? AND user_id IS NOT NULL GROUP BY user_id ORDER BY n DESC, user_id ASC LIMIT 5', [String(chatId), since]), await one(env, 'SELECT COUNT(*) AS n, COUNT(DISTINCT user_id) AS m FROM msg_log WHERE chat_id = ? AND at >= ? AND user_id IS NOT NULL', [String(chatId), since])];
    return [out[0]?.results || [], out[1]?.results?.[0] ?? null];
  })();
  return {
    top: rows.map((r) => ({ userId: Number(r.user_id), count: Number(r.n) || 0 })),
    messages: Number(total?.n) || 0,
    members: Number(total?.m) || 0,
  };
}

function nameOf(env, chatId, userId) {
  return one(env, 'SELECT first_name FROM members WHERE chat_id = ? AND user_id = ?', [chatId, userId]).then(
    (row) => row?.first_name || `عضو ${userId}`,
  );
}

/**
 * بينشر نتيجة الليلة. بيرجّع { ok, kings } — ok=false لو الجروب ماستحقش
 * (مفيش حركة كفاية)، وساعتها مفيش أي رسالة بتتبعت.
 */
export async function runKings(env, chatId, { since = kingsSince().toISOString(), minMessages = MIN_MESSAGES, minMembers = MIN_MEMBERS } = {}) {
  const data = await kingsFor(env, chatId, since);
  if (data.messages < minMessages || data.members < minMembers) {
    return { ok: false, reason: 'quiet', messages: data.messages, members: data.members };
  }
  const kings = data.top.slice(0, 2);
  if (!kings.length) return { ok: false, reason: 'empty' };

  // 2026-12-29 · استعلام واحد لأسماء الملوك بدل ٤ (اسم للكارت + اسم للتأكيد لكل ملك).
  const nameRows = await q(
    env,
    `SELECT user_id, first_name FROM members WHERE chat_id = ? AND user_id IN (${kings.map(() => '?').join(',')})`,
    [String(chatId), ...kings.map((k) => k.userId)],
  ).catch(() => []);
  const nameMap = new Map(nameRows.map((r) => [Number(r.user_id), r.first_name]));
  const nameFor = (id) => nameMap.get(Number(id)) || `عضو ${id}`;

  const lines = [
    '👑 <b>ملوك الكلام النهاردة</b>',
    `<i>اكتر اتنين اتفاعلوا من ٨ بالليل · ${messageCount(data.messages)} من ${memberCount(data.members)}</i>`,
    RULE,
  ];
  for (let i = 0; i < kings.length; i += 1) {
    lines.push(`${i === 0 ? '🥇' : '🥈'} ${mention(kings[i].userId, nameFor(kings[i].userId))} — ${messageCount(kings[i].count)}`);
  }
  lines.push(RULE, 'بكرة التاج ممكن يكون لحد تاني 👀');
  await sendMessage(env, chatId, lines.join('\n')).catch(() => {});

  for (let i = 0; i < kings.length; i += 1) {
    const name = nameFor(kings[i].userId);
    await sendMessage(
      env,
      kings[i].userId,
      [
        `👑 <b>مبروك يا ${escapeHtml(String(name).split(' ')[0])}!</b>`,
        RULE,
        `إنت ${i === 0 ? 'ملك الكلام' : 'وصيف ملك الكلام'} النهاردة — ${messageCount(kings[i].count)} بعد ٨ بالليل.`,
        'كارت البطل ده ليك 🏅',
      ].join('\n'),
    ).catch(() => {});
  }
  return { ok: true, kings, messages: data.messages, members: data.members };
}

/** الكرون: الساعة ١١ بالليل بتوقيت القاهرة، مرة واحدة في اليوم لكل جروب. */
export async function kingsTick(env) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(new Date()));
  if (hour !== KINGS_HOUR) return false;
  const day = cairoDay();
  const groups = await q(env, 'SELECT chat_id FROM groups WHERE active = 1 LIMIT 200');
  for (const row of groups) {
    const chatId = row.chat_id;
    const settings = await getSettings(env, chatId).catch(() => null);
    if (!settings?.games?.enabled) continue;
    const off = await one(env, 'SELECT key FROM config WHERE key IN (?, ?, ?)', [`kings:off:${chatId}:all`, `kings:off:${chatId}:${day}`, '']);
    if (off) continue;
    const done = await one(env, 'SELECT value FROM config WHERE key = ?', [`kings:done:${chatId}:${day}`]);
    if (done) continue;
    await w(env, 'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)', [`kings:done:${chatId}:${day}`, iso()]);
    await runKings(env, chatId).catch(() => {});
  }
  return true;
}

const ADMIN_WORDS = ['تعطيل ابطال اليوم', 'تعطيل أبطال اليوم', 'تعطيل ملوك الكلام', 'تفعيل ملوك الكلام'];

export async function handleKingsCommand(env, message, ctx = {}) {
  const raw = String(message.text || '').trim();
  const chatId = message.chat.id;

  // أوامر المشرف — زي دارك بالحرف.
  if (ADMIN_WORDS.includes(raw)) {
    if (!ctx?.admin) return sendMessage(env, chatId, 'ده للمشرفين بس.');
    const day = cairoDay();
    if (raw.startsWith('تعطيل')) {
      const permanent = raw.includes('ملوك');
      await w(env, 'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)', [`kings:off:${chatId}:${permanent ? 'all' : day}`, iso()]);
      return sendMessage(env, chatId, permanent ? 'قفلت ملوك الكلام في الجروب ده — «تفعيل ملوك الكلام» ترجّعه.' : 'مفيش إعلان لأبطال النهاردة — «تفعيل ملوك الكلام» ترجّعه.');
    }
    await w(env, 'DELETE FROM config WHERE key IN (?, ?)', [`kings:off:${chatId}:all`, `kings:off:${chatId}:${day}`]);
    return sendMessage(env, chatId, '✅ ملوك الكلام رجع شغال — النهاردة من ١١ بالليل.');
  }

  if (!['ملوك الكلام', 'ملك الكلام'].includes(raw)) return false;
  const settings = await getSettings(env, chatId);
  if (!settings.games?.enabled) return false;
  const data = await kingsFor(env, chatId, kingsSince().toISOString());
  if (!data.top.length) return sendMessage(env, chatId, 'لسه محدش اتكلم بعد ٨ بالليل.');
  // 2026-12-29 · الكارت بيعرض ٣، فالعنوان بيقول ٣ — مش «اتنين» ووراها ٣ أسماء.
  const lines = ['👑 <b>مين بيتكلم دلوقتي</b>', `<i>اكتر ٣ بيتكلموا من ٨ بالليل · ${messageCount(data.messages)} من ${memberCount(data.members)}</i>`, RULE];
  // 2026-12-29 · استعلام واحد لأسماء التوب بدل استعلام لكل واحد.
  const top = data.top.slice(0, 3);
  const nameRows = await q(
    env,
    `SELECT user_id, first_name FROM members WHERE chat_id = ? AND user_id IN (${top.map(() => '?').join(',')})`,
    [String(chatId), ...top.map((t) => t.userId)],
  ).catch(() => []);
  const names = new Map(nameRows.map((r) => [Number(r.user_id), r.first_name]));
  for (let i = 0; i < top.length; i += 1) {
    const name = names.get(Number(top[i].userId)) || `عضو ${top[i].userId}`;
    lines.push(`${ar(i + 1)}. ${mention(top[i].userId, name)} — ${ar(top[i].count)}`);
  }
  if (data.messages < MIN_MESSAGES || data.members < MIN_MEMBERS) {
    // 2026-12-29 · المشرف لازم يعرف فاضل كام بالظبط، مش «مش كفاية» وخلاص.
    const need = [];
    // 2026-12-29 · كان بيكتب «فاضل 149 رسالة رسالة و7 أعضاء عضو» — الوحدة مرتين.
    if (data.messages < MIN_MESSAGES) need.push(messageCount(MIN_MESSAGES - data.messages));
    if (data.members < MIN_MEMBERS) need.push(memberCount(MIN_MEMBERS - data.members));
    lines.push(RULE, `لسه الحركة مش كفاية لتاج النهاردة — فاضل ${need.join(' و')}.`);
  }
  return sendMessage(env, chatId, lines.join('\n'));
}
