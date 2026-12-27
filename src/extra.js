// دفعة مميزات زيادة: رتب، توب أسبوعي/شهري، تقرير أسبوعي، متجر بالنقاط،
// اقتباس، تذكير، إعلان مثبّت، كتم مؤقت، أذكار، إحصائيات.
import { sendMessage, call } from './tg.js';
import { all, first, run, topMembers, addPoints } from './store.js';
import { displayName, escapeHtml, messageText, normalise } from './text.js';
import { ar } from './voice.js';
import { mute } from './protect.js';
import { card } from './theme.js';

// ---------------- الرتب ----------------
export const RANKS = [
  { min: 0, name: 'مبتدئ', emoji: '🌱' },
  { min: 100, name: 'نشيط', emoji: '⚡' },
  { min: 300, name: 'محترف', emoji: '🎯' },
  { min: 700, name: 'خبير', emoji: '🔥' },
  { min: 1500, name: 'أسطورة', emoji: '🏆' },
  { min: 3000, name: 'قيصر', emoji: '👑' },
];

export function rankOf(points = 0) {
  let out = RANKS[0];
  for (const r of RANKS) if (points >= r.min) out = r;
  const next = RANKS.find((r) => r.min > points) || null;
  return { ...out, next, toNext: next ? next.min - points : 0 };
}

export function rankLine(points = 0) {
  const r = rankOf(points);
  return r.next ? `${r.emoji} ${r.name} · فاضل ${ar(r.toNext)} نقطة على ${r.next.emoji} ${r.next.name}` : `${r.emoji} ${r.name} · أعلى رتبة`;
}

// ---------------- الأذكار ----------------
export const AZKAR = [
  'سبحان الله وبحمده، سبحان الله العظيم.',
  'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير.',
  'اللهم صلِّ وسلم على نبينا محمد.',
  'أستغفر الله العظيم وأتوب إليه.',
  'حسبي الله ونعم الوكيل.',
  'اللهم إني أسألك العفو والعافية في الدنيا والآخرة.',
  'لا حول ولا قوة إلا بالله.',
  'اللهم أعني على ذكرك وشكرك وحسن عبادتك.',
];

export function zikrOf(date = new Date()) {
  const day = Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86400000);
  return AZKAR[day % AZKAR.length];
}

// ---------------- المتجر ----------------
export const SHOP = {
  luck: { name: '🎲 حظ', cost: 200, desc: 'يجيبلك من ٥٠ لـ ٥٠٠ نقطة، أو ولا حاجة.' },
  challenge: { name: '⚔️ تحدي', cost: 300, desc: 'تحدي سريع بينك وبين اللي ترد عليه.' },
  title: { name: '🎖 لقب', cost: 500, desc: 'لقب مخصص يظهر جنب اسمك في التوب.' },
};

export function shopCard(points = 0) {
  const body = Object.values(SHOP).map((i) => `${i.name} — ${ar(i.cost)} نقطة\n<i>${i.desc}</i>`);
  return {
    caption: card({ title: 'المتجر', status: `رصيدك ${ar(points)} نقطة`, body, foot: 'اضغط اللي عايزه' }),
    buttons: [
      [{ text: `${SHOP.luck.name} · ${ar(SHOP.luck.cost)}`, callback_data: 'shop:luck' }],
      [{ text: `${SHOP.challenge.name} · ${ar(SHOP.challenge.cost)}`, callback_data: 'shop:challenge' }],
      [{ text: `${SHOP.title.name} · ${ar(SHOP.title.cost)}`, callback_data: 'shop:title' }],
    ],
  };
}

async function spend(env, chatId, userId, cost) {
  // خصم مشروط في كتابة واحدة. قبل كده كنا بنقرا الرصيد وبعدين نخصم، فلو تليجرام
  // بعت نفس الـcallback مرتين بسرعة، الاتنين بيشوفوا نفس الرصيد وينزل تحت الصفر.
  const res = await run(
    env,
    'UPDATE members SET points = points - ? WHERE chat_id = ? AND user_id = ? AND points >= ?',
    [cost, chatId, userId, cost],
  );
  if (!res || !res.meta || !(res.meta.changes > 0)) return false;
  // سطر سالب في السجل عشان سجل النقط يطابق الرصيد. التوب بيقرا amount > 0 فمش بيتأثر.
  await run(env, 'INSERT INTO points_log (chat_id, user_id, first_name, amount, at) VALUES (?, ?, NULL, ?, ?)', [
    chatId,
    userId,
    -Math.abs(cost),
    new Date().toISOString(),
  ]).catch(() => {});
  return true;
}

/** شراء من المتجر. بيرجع { ok, text }. */
export async function buyItem(env, chatId, userId, item) {
  const goods = SHOP[item];
  if (!goods) return { ok: false, text: 'الحاجة دي مش في المتجر.' };
  if (!(await spend(env, chatId, userId, goods.cost))) return { ok: false, text: `محتاج ${ar(goods.cost)} نقطة الأول. العب واجمع.` };
  if (item === 'luck') {
    const gain = [0, 50, 100, 200, 500][Math.floor(Math.random() * 5)];
    if (gain) await addPoints(env, chatId, userId, gain);
    return { ok: true, text: gain ? `🎲 حظك حلو: كسبت ${ar(gain)} نقطة.` : '🎲 حظك وحش المرة دي. جرّب تاني.' };
  }
  if (item === 'title') {
    return { ok: true, text: 'اكتب لقبك كده: «لقبي نجم الجروب» — وأنا أحفظه.' };
  }
  return { ok: true, text: '⚔️ التحدي جاهز: ردّ على رسالة اللي عايز تحديه واكتب «تحدي».' };
}

// ---------------- الاقتباس ----------------
export function quoteCard(user, text) {
  return `💬 <b>${escapeHtml(displayName(user))}</b>\n${escapeHtml(text)}`;
}

// ---------------- التذكير ----------------
const UNIT = { ثانيه: 1000, ثواني: 1000, دقيقه: 60000, دقايق: 60000, دقيقتين: 120000, ساعه: 3600000, ساعات: 3600000, يوم: 86400000, يومين: 172800000 };

export function parseReminder(raw) {
  const text = String(raw || '').trim();
  const m = text.match(/^فكرني\s+(?:بعد\s+)?(\d+)\s*(ثانيه|ثواني|دقيقه|دقايق|دقيقتين|ساعه|ساعات|يوم|يومين)?\s*(?:بـ?|على|عن)?\s*(.+)$/);
  if (!m) return null;
  const amount = Number(m[1]);
  // 2026-12-27 · رقم كبير من غير وحدة = آيدي عضو مش مدة. «كتم 5550001» كان
  // بيتقري كـ5550001 دقيقة بدل ما يكتم العضو صاحب الآيدي.
  if (!m[2] && amount > 1440) return null;
  const unit = UNIT[m[2] || 'دقيقه'] || 60000;
  const body = (m[3] || '').trim();
  if (!body) return null;
  const ms = Math.min(amount * unit, 7 * 86400000);
  return { body, dueAt: new Date(Date.now() + ms).toISOString(), label: `${ar(amount)} ${m[2] || 'دقيقه'}` };
}

export async function addReminder(env, chatId, userId, rem) {
  await run(env, 'INSERT INTO reminders (chat_id, user_id, text, due_at, sent) VALUES (?, ?, ?, ?, 0)', [chatId, userId, rem.body, rem.dueAt]);
}

/** بيبعت التذكيرات اللي وقتها جه (بيتنادى من الـcron). */
export async function drainReminders(env) {
  const rows = await all(env, 'SELECT * FROM reminders WHERE sent = 0 AND due_at <= ? ORDER BY due_at LIMIT 20', [new Date().toISOString()]);
  for (const row of rows) {
    await sendMessage(env, row.chat_id, `⏰ تذكير: ${escapeHtml(row.text)}`);
    await run(env, 'UPDATE reminders SET sent = 1 WHERE id = ?', [row.id]);
  }
  return rows.length;
}

// ---------------- الإحصائيات ----------------
export async function groupStats(env, chatId) {
  const members = await first(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ?', [chatId]);
  const games = await first(env, 'SELECT COUNT(*) AS n FROM game_log WHERE chat_id = ?', [chatId]);
  const whispers = await first(env, 'SELECT COUNT(*) AS n FROM whispers WHERE chat_id = ?', [chatId]);
  const top = await topMembers(env, chatId, 1);
  return { members: members?.n || 0, games: games?.n || 0, whispers: whispers?.n || 0, top: top[0] || null };
}

export function statsCard(stats) {
  return { banner: 'main', caption: card({
    title: 'إحصائيات الجروب',
    status: `${ar(stats.members)} عضو`,
    body: [
      `🎮 ألعاب اتلعبت: ${ar(stats.games)}`,
      `🤫 همسات: ${ar(stats.whispers)}`,
      stats.top ? `🏆 أعلى نقطة: ${escapeHtml(stats.top.first_name || 'لاعب')} (${ar(stats.top.points)})` : '🏆 مفيش نقاط لسه',
    ],
    foot: 'الأرقام من الداتابيز على طول',
  }) };
}

// ---------------- التقرير الأسبوعي ----------------
export async function weeklyReport(env, chatId) {
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  // صافي الأسبوع: بنجمع بالسالب كمان، عشان اللي اشترى من المتجر ما يبانش بنقطه قبل الخصم.
  const rows = await all(
    env,
    'SELECT user_id, first_name, SUM(amount) AS total FROM points_log WHERE chat_id = ? AND at >= ? GROUP BY user_id HAVING total > 0 ORDER BY total DESC LIMIT 10',
    [chatId, since],
  );
  const games = await first(env, 'SELECT COUNT(*) AS n FROM game_log WHERE chat_id = ? AND at >= ?', [chatId, since]);
  const whispers = await first(env, 'SELECT COUNT(*) AS n FROM whispers WHERE chat_id = ? AND created_at >= ?', [chatId, since]);
  const actions = await first(env, 'SELECT COUNT(*) AS n FROM admin_log WHERE chat_id = ? AND at >= ?', [chatId, since]);
  const confessions = await first(env, 'SELECT COUNT(*) AS n FROM confessions WHERE chat_id = ? AND created_at >= ? AND body != ?', [chatId, since, '']);
  const fresh = await first(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ? AND first_seen >= ?', [chatId, since]);
  const topGame = await first(env, 'SELECT game, COUNT(*) AS n FROM game_log WHERE chat_id = ? AND at >= ? GROUP BY game ORDER BY n DESC LIMIT 1', [chatId, since]);
  const violations = await all(env, 'SELECT action, COUNT(*) AS n FROM admin_log WHERE chat_id = ? AND at >= ? GROUP BY action ORDER BY n DESC LIMIT 4', [chatId, since]);
  const top = rows.length
    ? rows.map((r, i) => {
      const rank = rankOf(Number(r.total));
      return `${ar(i + 1)}. ${escapeHtml(r.first_name || 'لاعب')} — ${ar(r.total)} · ${rank.emoji} ${rank.name}`;
    })
    : ['مفيش نقاط صافية الأسبوع ده.'];
  const activity = [
    `🎮 ${ar(games?.n || 0)} لعبة`,
    `🤫 ${ar(whispers?.n || 0)} همسة`,
    `💬 ${ar(confessions?.n || 0)} صراحة`,
    `🛡 ${ar(actions?.n || 0)} إجراء إداري`,
  ].join(' · ');
  const GAME_NAMES = { quiz: 'سؤال وجواب', guess: 'خمّن الرقم', fast: 'أسرع واحد', emoji: 'إيموجي', rps: 'حجر ورقة مقص', mafia: 'مافيا', arena: 'ساحة' };
  const lines = [activity];
  lines.push(`👥 أعضاء جدد: ${ar(fresh?.n || 0)}`);
  if (topGame?.game) lines.push(`🔥 أكتر لعبة: ${GAME_NAMES[topGame.game] || escapeHtml(String(topGame.game))} (${ar(topGame.n)})`);
  if (violations.length) {
    const V_NAMES = { mute: 'كتم', unmute: 'فك كتم', kick: 'طرد', ban: 'حظر', unban: 'فك حظر', promote: 'ترقية', demote: 'تنزيل', warn: 'إنذار', confession: 'صراحة', lock: 'قفل', unlock: 'فتح' };
    lines.push(`⚠️ مخالفات: ${violations.map((v) => `${V_NAMES[v.action] || escapeHtml(String(v.action))} ${ar(v.n)}`).join(' · ')}`);
  }
  return { banner: 'main', caption: card({
    title: 'تقرير الأسبوع',
    status: 'آخر ٧ أيام',
    body: [...lines, '', '🏆 <b>أنشط ١٠ (صافي النقط بعد الخصم)</b>', ...top],
    foot: 'بيتنزل كل أسبوع لوحده، وتقدر تطلبه بأمر «تقرير»',
  }) };
}

// ---------------- كتم مؤقت ----------------
export function parseMuteDuration(raw) {
  const m = normalise(String(raw || '')).match(/(?:اكتم|كتم)\s+(\d+)\s*(ثانيه|ثواني|دقيقه|دقايق|ساعه|ساعات|يوم)?/);
  if (!m) return null;
  const amount = Number(m[1]);
  // 2026-12-27 · رقم كبير من غير وحدة = آيدي عضو مش مدة. «كتم 5550001» كان
  // بيتقري كـ5550001 دقيقة بدل ما يكتم العضو صاحب الآيدي.
  if (!m[2] && amount > 1440) return null;
  const unit = UNIT[m[2] || 'دقيقه'] || 60000;
  return { until: new Date(Date.now() + Math.min(amount * unit, 30 * 86400000)).toISOString(), label: `${ar(amount)} ${m[2] || 'دقيقه'}` };
}

export async function temporaryMute(env, chatId, userId, until) {
  return mute(env, chatId, userId, 'delete', until);
}

/**
 * بداية الأسبوع بتوقيت القاهرة (السبت ٠٠:٠٠) — الترتيب الأسبوعي بيمشي عليها.
 * 2026-12-27 · أسبوع القاهرة مش UTC: الفرق ساعتين (أو ٣ في التوقيت الصيفي)،
 * ولو حسبناها UTC الأسبوع بيتقسم غلط على اللي بيلعبوا بعد نص الليل.
 */
export function weekStartIso(now = new Date()) {
  const offset = Date.parse(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' })) - Date.parse(now.toLocaleString('en-US', { timeZone: 'UTC' }));
  const cairo = new Date(now.getTime() + offset);
  const daysSinceSaturday = (cairo.getUTCDay() + 1) % 7;
  const startLocal = Date.UTC(cairo.getUTCFullYear(), cairo.getUTCMonth(), cairo.getUTCDate()) - daysSinceSaturday * 86400000;
  return new Date(startLocal - offset).toISOString();
}

/** توب الأسبوع: صافي اللي اتكسب من بداية الأسبوع — الشراء من المتجر بيتخصم زي ما بيحصل في الرصيد. */
export async function topMembersWeek(env, chatId, limit = 10, now = new Date()) {
  const since = weekStartIso(now);
  return all(
    env,
    `SELECT user_id, MAX(first_name) AS first_name, SUM(amount) AS points
       FROM points_log
      WHERE chat_id = ? AND at >= ?
      GROUP BY user_id
      ORDER BY points DESC
      LIMIT ?`,
    [chatId, since, limit],
  );
}

/**
 * نقط من الرسايل العادية — بسقف يومي وكولداون.
 * 2026-12-27: الكولداون في ذاكرة الـisolate (زي maybeTouch) عشان المسار العادي
 * مايلمسش D1 لكل رسالة؛ والكتابة بتحصل مرة كل cooldown على الأكثر للعضو.
 */
const xpGate = new Map();

export async function awardMessageXp(env, chatId, user, settings) {
  if (!user || user.is_bot) return null;
  const cfg = settings?.xp || {};
  const per = Number(cfg.per_message ?? 1);
  const cap = Number(cfg.daily_cap ?? 10);
  const cooldown = Number(cfg.cooldown_sec ?? 60) * 1000;
  if (per <= 0 || cap <= 0) return null;
  const key = `${chatId}:${user.id}`;
  const now = Date.now();
  if (now - (xpGate.get(key) || 0) < cooldown) return null;
  xpGate.set(key, now);
  if (xpGate.size > 5000) xpGate.clear();

  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
  const stateKey = `xp:${chatId}:${user.id}:${day}`;
  const before = await first(env, 'SELECT value FROM state WHERE key = ?', [stateKey]).catch(() => null);
  const used = Number(before?.value || 0);
  if (used >= cap) return null;

  await run(
    env,
    'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    [stateKey, String(used + 1), new Date().toISOString()],
  ).catch(() => {});

  const prevPoints = Number((await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]).catch(() => null))?.points || 0);
  await addPoints(env, chatId, user.id, per, user.first_name || '').catch(() => {});
  const newPoints = prevPoints + per;
  const beforeRank = rankOf(prevPoints);
  const afterRank = rankOf(newPoints);
  return { points: newPoints, leveled: afterRank.name !== beforeRank.name, rank: afterRank, before: beforeRank };
}
