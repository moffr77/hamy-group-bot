// الألقاب الأسبوعية: أكتر ٣ تفاعلوا في الأسبوع بيختاروا لقب من ١٢، واللقب بيقعد
// جنب اسمهم أسبوع. اللقب بيتحط بـ setChatMemberTag (تاج تيليجرام) لو البوت عنده
// الصلاحية، وإلا بيتخزن عندنا وبيظهر في رسايل البوت.
import { sendMessage, answerCallback, call } from './tg.js';
import { all, first, run, getSettings } from './store.js';
import { displayName, escapeHtml, mention, messageCount } from './text.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';

const q = (env, sql, p = []) => all(env, sql, p).catch(() => []);
const one = (env, sql, p = []) => first(env, sql, p).catch(() => null);
const w = (env, sql, p = []) => run(env, sql, p).catch(() => null);
const iso = () => new Date().toISOString();

export const TITLES = [
  'ملك الجروب', 'ملكة الجروب', 'شيخ الكلام', 'نجم الأسبوع',
  'أسطورة', 'المفكر', 'قهوجي الجروب', 'المثقف',
  'صاحب القلم', 'شرس النقاش', 'هادي البال', 'ملك الضحك',
];

export const TITLES_PER_WEEK = 3;
const WEEK_MS = 7 * 24 * 3600 * 1000;

function cairoHourNow(now = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(now));
}

export function cairoDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** لقطة يومية من سجل الرسايل — سجل الرسايل بيتنضف بعد ٤٨ ساعة، فاللقطة دي هي الذاكرة الأسبوعية. */
export async function snapshotActivity(env) {
  const day = cairoDay();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const groups = await q(env, 'SELECT chat_id FROM groups WHERE active = 1 LIMIT 200');
  let written = 0;
  for (const row of groups) {
    const rows = await q(
      env,
      'SELECT user_id, COUNT(*) AS n FROM msg_log WHERE chat_id = ? AND at >= ? AND user_id IS NOT NULL GROUP BY user_id',
      [String(row.chat_id), since],
    );
    for (const r of rows) {
      await w(env, 'INSERT OR REPLACE INTO weekly_activity (chat_id, day, user_id, n) VALUES (?, ?, ?, ?)', [
        String(row.chat_id), day, r.user_id, Number(r.n) || 0,
      ]);
      written += 1;
    }
  }
  return written;
}

/** أكتر N تفاعلوا في آخر أسبوع. */
export async function weeklyTop(env, chatId, limit = TITLES_PER_WEEK, days = 7) {
  const since = cairoDay(new Date(Date.now() - (days - 1) * 24 * 3600 * 1000));
  const rows = await q(
    env,
    'SELECT user_id, SUM(n) AS n FROM weekly_activity WHERE chat_id = ? AND day >= ? GROUP BY user_id ORDER BY n DESC, user_id ASC LIMIT ?',
    [String(chatId), since, limit],
  );
  if (rows.length) return rows;
  // 2026-12-29 · محمد: اللقطة بتتاخد ١١ بالليل بس، فقبل كده «الألقاب» كانت بتقول «مفيش تفاعل»
  // في جروب شغال. لو مفيش لقطة، بنحسب من msg_log على طول.
  const live = await q(
    env,
    'SELECT user_id, COUNT(*) AS n FROM msg_log WHERE chat_id = ? AND at >= ? AND user_id IS NOT NULL GROUP BY user_id ORDER BY n DESC, user_id ASC LIMIT ?',
    [String(chatId), new Date(Date.now() - days * 24 * 3600 * 1000).toISOString(), limit],
  ).catch(() => []);
  return live;
}

async function nameOf(env, chatId, userId) {
  const row = await one(env, 'SELECT first_name FROM members WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  return row?.first_name || `عضو ${userId}`;
}

/**
 * 2026-12-29 · اسم ولقب كل الفايزين باستعلامين بس (بدل استعلامين لكل واحد).
 * بيرجّع Map: userId → { name, title }. مفيش صف في members ⇒ «عضو <id>».
 */
async function namesAndTitles(env, chatId, ids) {
  const list = ids.filter((x) => x !== null && x !== undefined);
  const out = new Map();
  if (!list.length) return out;
  const marks = list.map(() => '?').join(',');
  const [memberRows, titleRows] = await Promise.all([
    q(env, `SELECT user_id, first_name FROM members WHERE chat_id = ? AND user_id IN (${marks})`, [chatId, ...list]).catch(() => []),
    q(env, `SELECT user_id, title, expires_at FROM member_titles WHERE chat_id = ? AND user_id IN (${marks})`, [String(chatId), ...list]).catch(() => []),
  ]);
  for (const row of memberRows) out.set(Number(row.user_id), { name: row.first_name || `عضو ${row.user_id}`, title: null });
  for (const row of titleRows) {
    const live = row.title && (!row.expires_at || Date.parse(row.expires_at) > Date.now());
    const cur = out.get(Number(row.user_id)) || { name: `عضو ${row.user_id}`, title: null };
    out.set(Number(row.user_id), { ...cur, title: live ? row.title : null });
  }
  return out;
}

const TAG_CACHE = new Map(); // chatId → { ok, at } — getMe + getChatMember نداءين لكل أمر

/** هل البوت عنده صلاحية التاجات؟ (بكاش ١٠ دقايق — الصلاحية مش بتتغير كل ثانية) */
export async function canTag(env, chatId) {
  const hit = TAG_CACHE.get(String(chatId));
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.ok;
  const me = await call(env, 'getMe', {}).catch(() => null);
  const botId = me?.result?.id;
  if (!botId) return false;
  const member = await call(env, 'getChatMember', { chat_id: chatId, user_id: botId }).catch(() => null);
  const res = member?.result;
  if (!res) return false;
  const ok = res.status === 'creator' ? true : Boolean(res.can_manage_tags ?? res.can_change_info);
  TAG_CACHE.set(String(chatId), { ok, at: Date.now() });
  if (TAG_CACHE.size > 500) TAG_CACHE.clear();
  return ok;
}

export function titleKeyboard(chatId, userId) {
  const rows = [];
  for (let i = 0; i < TITLES.length; i += 3) {
    rows.push(TITLES.slice(i, i + 3).map((title, j) => ({ text: title, callback_data: `tt:${chatId}:${userId}:${i + j}` })));
  }
  return { inline_keyboard: rows };
}

/** بينادي الفايزين التلاتة في الخاص ويخليهم يختاروا. */
export async function awardTitles(env, chatId) {
  const top = await weeklyTop(env, chatId);
  if (!top.length) return 0;
  let sent = 0;
  const info = await namesAndTitles(env, chatId, top.map((t) => t.user_id));
  for (let i = 0; i < top.length; i += 1) {
    const userId = top[i].user_id;
    const name = (info.get(Number(userId)) || {}).name || `عضو ${userId}`;
    const ok = await sendMessage(
      env,
      userId,
      [
        `🏅 <b>إنت من أكتر ٣ تفاعلوا في الجروب الأسبوع ده</b>`,
        `المركز ${ar(i + 1)} بـ ${messageCount(Number(top[i].n) || 0)}.`,
        RULE,
        'اختار لقبك وهيظهر جنب اسمك أسبوع كامل:',
      ].join('\n'),
      { reply_markup: titleKeyboard(chatId, userId) },
    ).catch(() => null);
    if (ok?.ok) sent += 1;
  }
  return sent;
}

/** تثبيت اللقب: تاج تيليجرام لو الصلاحية موجودة، وإلا بيظهر في رسايل البوت. */
export async function setTitle(env, chatId, userId, title) {
  const expires = new Date(Date.now() + WEEK_MS).toISOString();
  await w(env, 'INSERT OR REPLACE INTO member_titles (chat_id, user_id, title, chosen_at, expires_at) VALUES (?, ?, ?, ?, ?)', [
    String(chatId), userId, title, iso(), expires,
  ]);
  await w(env, 'UPDATE members SET title = ? WHERE chat_id = ? AND user_id = ?', [title, chatId, userId]).catch(() => {});
  const tagged = await call(env, 'setChatMemberTag', { chat_id: chatId, user_id: userId, tag: title }).catch(() => null);
  return { title, expires, tagged: Boolean(tagged?.ok), tagError: tagged?.ok ? null : tagged?.error || 'unsupported' };
}

export async function titleOf(env, chatId, userId) {
  const row = await one(env, 'SELECT title, expires_at FROM member_titles WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  if (!row) return null;
  if (row.expires_at && Date.parse(row.expires_at) < Date.now()) return null;
  return row.title;
}

/** تنظيف الألقاب اللي عدّى أسبوعها. */
export async function expireTitles(env) {
  const now = iso();
  const rows = await q(env, 'SELECT chat_id, user_id, title FROM member_titles WHERE expires_at < ?', [now]);
  for (const row of rows) {
    await call(env, 'setChatMemberTag', { chat_id: Number(row.chat_id), user_id: row.user_id, tag: '' }).catch(() => {});
    await w(env, 'DELETE FROM member_titles WHERE chat_id = ? AND user_id = ?', [row.chat_id, row.user_id]);
    await w(env, 'UPDATE members SET title = NULL WHERE chat_id = ? AND user_id = ?', [Number(row.chat_id), row.user_id]);
  }
  return rows.length;
}

export async function titlesCallback(env, cq) {
  const m = String(cq.data || '').match(/^tt:(-?\d+):(\d+):(\d+)$/);
  if (!m) return false;
  const chatId = Number(m[1]);
  const userId = Number(m[2]);
  const title = TITLES[Number(m[3])];
  if (!title) {
    await answerCallback(env, cq.id, 'اللقب ده مش موجود');
    return true;
  }
  if (cq.from?.id !== userId) {
    await answerCallback(env, cq.id, 'الاختيار لصاحب اللقب بس');
    return true;
  }
  const res = await setTitle(env, chatId, userId, title);
  await answerCallback(env, cq.id, res.tagged ? `✅ لقبك: ${title}` : '✅ اتسجل — هيظهر في رسايلي');
  await sendMessage(
    env,
    chatId,
    `🏅 <b>لقب الأسبوع</b>\n${mention(userId, displayName(cq.from))} بقى «${escapeHtml(title)}» لمدة أسبوع${res.tagged ? '' : '\n<i>(هيظهر في رسايلي — لتفعيل التاج الرسمي، الأدمن يفعّل صلاحية «إدارة التاجات» للبوت)</i>'}`,
  ).catch(() => {});
  return true;
}

// ---------------- الكرون ----------------

export async function titlesTick(env) {
  const hour = cairoHourNow();
  const day = cairoDay();
  // لقطة النشاط كل يوم الساعة ١١ بالليل
  if (hour === 23) {
    const key = `activity:done:${day}`;
    const done = await one(env, 'SELECT value FROM config WHERE key = ?', [key]);
    if (!done) {
      await snapshotActivity(env).catch(() => {});
      await w(env, 'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)', [key, iso()]);
    }
  }
  // الألقاب: يوم السبت الساعة ٩ بالليل
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(new Date());
  if (weekday === 'Sat' && hour === 21) {
    const key = `titles:done:${day}`;
    const done = await one(env, 'SELECT value FROM config WHERE key = ?', [key]);
    if (!done) {
      const groups = await q(env, 'SELECT chat_id FROM groups WHERE active = 1 LIMIT 200');
      for (const row of groups) {
        const settings = await getSettings(env, row.chat_id).catch(() => null);
        if (!settings?.games?.enabled) continue;
        await awardTitles(env, row.chat_id).catch(() => {});
      }
      await w(env, 'INSERT OR REPLACE INTO config (key, value) VALUES (?, ?)', [key, iso()]);
    }
  }
  // تنظيف اللي عدّى أسبوعه
  await expireTitles(env).catch(() => {});
  return true;
}

// ---------------- الأوامر ----------------

export async function handleTitlesCommand(env, message) {
  const raw = String(message.text || '').trim();
  const chatId = message.chat.id;
  const user = message.from || {};

  if (raw === 'لقبي') {
    const title = await titleOf(env, chatId, user.id);
    if (!title) return sendMessage(env, chatId, 'معندكش لقب دلوقتي — الألقاب بتتوزع كل أسبوع على أكتر ٣ تفاعلوا.');
    return sendMessage(env, chatId, `🏅 لقبك: «${escapeHtml(title)}» — باقي منه لحد أسبوع من يوم ما اخترته.`);
  }

  if (!['الالقاب', 'الألقاب', 'توب الالقاب'].includes(raw)) return false;
  const settings = await getSettings(env, chatId);
  if (!settings.games?.enabled) return false;
  const top = await weeklyTop(env, chatId, 5);
  if (!top.length) return sendMessage(env, chatId, 'لسه مفيش تفاعل مسجل الأسبوع ده.');
  const lines = ['🏅 <b>أكتر الناس تفاعلًا الأسبوع ده</b>', RULE];
  const info = await namesAndTitles(env, chatId, top.map((t) => t.user_id));
  for (let i = 0; i < top.length; i += 1) {
    const row = info.get(Number(top[i].user_id)) || { name: `عضو ${top[i].user_id}`, title: null };
    lines.push(`${ar(i + 1)}. ${mention(top[i].user_id, row.name)} — ${messageCount(Number(top[i].n) || 0)}${row.title ? ` · «${escapeHtml(row.title)}»` : ''}`);
  }
  if (!(await canTag(env, chatId))) {
    lines.push(RULE, '<i>التاج الرسمي جنب الاسم محتاج صلاحية «إدارة التاجات» للبوت — من غيرها اللقب بيظهر في رسايلي.</i>');
  }
  return sendMessage(env, chatId, lines.join('\n'));
}
