// لوحة تحكم الأدمن في الخاص: كل إعداد في أي جروب بضغطة، من غير ما يكتب حاجة قدام الناس.
// كل ضغطة بتتأكد إن اللي ضغط مشرف في الجروب ده فعلًا — مش بس عنده زرار قديم.
import { editCard, sendCard } from './cards.js';
import { answerCallback, getChatMember, sendMessage } from './tg.js';
import { all, first, getSettings, groupCount, run, saveSettings } from './store.js';
import { escapeHtml } from './text.js';
import { card, btn, backRow, pairs, shortName } from './theme.js';
import { ar } from './voice.js';
import { isOwner } from './owner.js';

const LINE = '——————————';
const PAGE = 12; // كام جروب في الصفحة الواحدة

export const LOCK_LABELS = {
  links: 'الروابط',
  forwards: 'التوجيه',
  mentions: 'المنشن',
  words: 'الكلام الوسخ',
  flood: 'التكرار',
  media: 'الصور والفيديو',
  stickers: 'الملصقات',
  gifs: 'المتحركة',
  edited: 'تعديل الرسائل',
};

export const PENALTIES = ['delete', 'warn', 'mute', 'kick', 'ban'];
export const PENALTY_LABELS = { delete: 'مسح بس', warn: 'إنذار', mute: 'كتم', kick: 'طرد', ban: 'حظر' };

export const PRESETS = {
  light: { links: true, forwards: false, mentions: false, words: true, flood: true, media: false, stickers: false, gifs: false },
  medium: { links: true, forwards: true, mentions: false, words: true, flood: true, media: false, stickers: false, gifs: false },
  strong: { links: true, forwards: true, mentions: true, words: true, flood: true, media: true, stickers: true, gifs: true },
};

const SHORT = {
  links: 'روابط',
  forwards: 'توجيه',
  mentions: 'منشن',
  words: 'كلام',
  flood: 'تكرار',
  media: 'صور',
  stickers: 'ملصقات',
  gifs: 'متحركة',
  edited: 'تعديل',
};

const FEATURE_SHORT = {
  welcome: '👋 ترحيب',
  gate: '🚪 تحقق الانضمام',
  whisper: '🤫 همسة',
  games: '🎮 ألعاب',
  points: '🏆 نقط',
  quran: '📖 قرآن',
  zakhrafa: '✨ زخرفة',
};

const TAGS = ['creator', 'admin', 'all'];
const TAG_LABELS = { creator: 'المالك بس', admin: 'المشرفين', all: 'الكل' };

const FEATURES = [
  ['welcome', '👋 الترحيب'],
  ['gate', '🚪 تحقق الانضمام'],
  ['whisper', '🤫 الهمسة'],
  ['games', '🎮 الألعاب'],
  ['points', '🏆 النقاط'],
  ['quran', '📖 القرآن'],
  ['zakhrafa', '✨ الزخرفة'],
];

const TABS = ['home', 'locks', 'punish', 'features', 'stats'];

// آخر جروب فتحه كل أدمن، عشان تعديل نص الترحيب يعرف يقصد مين.
// النسخة السريعة للطلب الواحد، والأصل في D1 عشان ما يضيعش لما الـisolate يتمسح
// (قبل كده كان بيطلب من الأدمن يفتح اللوحة تاني من غير أي سبب).
const remembered = new Map();

export function clearPanelFocus() {
  remembered.clear();
}

export async function rememberGroup(env, userId, chatId) {
  const key = String(userId);
  remembered.set(key, Number(chatId));
  // كتابة صغيرة واحدة مع فتح اللوحة — مش في مسار الرسايل العادية.
  await run(
    env,
    `INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [`panel:${key}`, String(Number(chatId)), new Date().toISOString()],
  );
}

export function rememberedGroup(userId) {
  return remembered.get(String(userId)) || null;
}

/** نفس rememberedGroup، بس بيكمّل من الداتابيز لو الأيزوليت جديد. */
export async function rememberedGroupFor(env, userId) {
  const hit = rememberedGroup(userId);
  if (hit) return hit;
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [`panel:${String(userId)}`]);
  const chatId = Number(row?.value);
  if (!Number.isFinite(chatId) || chatId === 0) return null;
  remembered.set(String(userId), chatId);
  return chatId;
}

export function isPanelWord(key) {
  return ['لوحة التحكم', 'لوحه التحكم', 'لوحة', 'لوحه', 'الادارة', 'ادارة', 'تحكم'].includes(key);
}

// ---------------- صلاحية ----------------

export async function canManage(env, chatId, userId) {
  if (String(userId) === String(env.OWNER_ID || 0)) return true;
  // 2026-12-28 · صاحب البوت أدمن في اللوحة كمان.
  if (isOwner(env, userId)) return true;
  const res = await getChatMember(env, chatId, userId);
  const status = res?.result?.status;
  return status === 'creator' || status === 'administrator';
}

/** الجروبات اللي الشخص ده يقدر يديرها. صاحب البوت بيشوف الكل، وغيره بيتأكد من تيليجرام. */
export async function adminGroups(env, userId) {
  const rows = await all(env, 'SELECT chat_id, title FROM groups WHERE active = 1 ORDER BY created_at DESC LIMIT 50', []);
  const owner = String(userId) === String(env.OWNER_ID || 0);
  if (owner) return rows;
  const mine = [];
  let checked = 0;
  for (const row of rows) {
    if (checked >= 20) break; // حد لنداءات تيليجرام في الطلب الواحد
    checked += 1;
    if (await canManage(env, row.chat_id, userId)) mine.push(row);
  }
  return mine;
}

// ---------------- إحصاءات ----------------

export async function groupStats(env, chatId) {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [members, fresh, warns, mutes, whispers, actions, top] = await Promise.all([
    first(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ?', [chatId]),
    first(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ? AND last_seen >= ?', [chatId, weekAgo]),
    first(env, 'SELECT COALESCE(SUM(warnings), 0) AS n FROM members WHERE chat_id = ?', [chatId]),
    first(env, 'SELECT COUNT(*) AS n FROM mutes WHERE chat_id = ?', [chatId]),
    first(env, 'SELECT COUNT(*) AS n FROM whispers WHERE chat_id = ?', [chatId]),
    first(env, 'SELECT COUNT(*) AS n FROM admin_log WHERE chat_id = ? AND at >= ?', [chatId, weekAgo]),
    all(env, 'SELECT first_name, points FROM members WHERE chat_id = ? AND points > 0 ORDER BY points DESC LIMIT 3', [chatId]),
  ]);
  return {
    members: members?.n || 0,
    active_week: fresh?.n || 0,
    warnings: warns?.n || 0,
    mutes: mutes?.n || 0,
    whispers: whispers?.n || 0,
    actions: actions?.n || 0,
    top: top || [],
  };
}

// ---------------- نصوص الكروت ----------------

function lockCount(settings) {
  return Object.keys(LOCK_LABELS).filter((key) => settings.locks?.[key]).length;
}

function onOff(value) {
  return value ? 'شغال' : 'مقفول';
}

/** نص اللوحة العامة: عنوان وحالة، والجروبات نفسها أزرار تحت. */
export function dashboardCaption({ groups = [], statuses = {}, page = 0, cap = 70, degraded = false } = {}) {
  const start = page * PAGE;
  const slice = groups.slice(start, start + PAGE);
  const locked = slice.reduce((sum, g) => sum + (statuses[g.chat_id]?.locks || 0), 0);
  const body = [
    `جروبات البوت: <b>${ar(groups.length)}</b> من ${ar(cap)} · ${degraded ? 'الوضع مخفف' : 'الوضع طبيعي'}`,
    slice.length ? `في الصفحة دي: ${ar(slice.length)} جروب · ${ar(locked)} قفل شغال` : 'مفيش جروبات لسه',
    slice.length ? '' : 'ضيفني لجروبك وارفعني مشرف وهتلاقيه هنا',
  ].filter(Boolean);
  return card({
    title: 'لوحة التحكم',
    status: 'إعدادات كل جروب لوحده، من غير ما حد يشوف',
    body,
    foot: slice.length ? 'اضغط اسم الجروب عشان تظبطه' : 'ضيفني من الزرار في القايمة الرئيسية',
  });
}

export function dashboardKeyboard(groups = [], page = 0) {
  const start = page * PAGE;
  const slice = groups.slice(start, start + PAGE);
  const rows = pairs(
    slice.map((group) => btn('⚙️ ' + shortName(group.title || String(group.chat_id), 16), `p:${group.chat_id}:home`)),
  );
  const nav = [];
  if (page > 0) nav.push(btn('اللي قبل', `p:dash:${page - 1}`));
  if (groups.length > start + PAGE) nav.push(btn('اللي بعد', `p:dash:${page + 1}`));
  if (nav.length) rows.push(nav);
  rows.push([btn('🔄 تحديث', `p:dash:${page}`), btn('رجوع', 'c:main')]);
  return rows;
}

/** نص كارت الجروب: تبويب واحد بس في المرة، والباقي أزرار. */
export function groupCaption({ title = 'جروب', chatId = 0, settings = {}, stats = {}, tab = 'home' } = {}) {
  const name = escapeHtml(title);
  const locked = ar(lockCount(settings));
  const total = ar(Object.keys(LOCK_LABELS).length);
  if (tab === 'locks') {
    const keys = Object.keys(LOCK_LABELS);
    const line = (from, to) => keys.slice(from, to).map((key) => `${settings.locks?.[key] ? '🔒' : '🔓'} ${SHORT[key]}`).join(' · ');
    return card({
      title: name,
      status: `الحماية: ${locked} من ${total} مقفول`,
      body: [line(0, 4), line(4, 7), line(7, 10)],
      foot: '«خفيفة / متوسطة / قوية» بتظبط كله مرة واحدة',
    });
  }
  if (tab === 'punish') {
    return card({
      title: name,
      status: `العقوبة الحالية: ${PENALTY_LABELS[settings.penalty] || 'مسح بس'}`,
      body: [
        `⚠️ الإنذارات: ${ar(settings.warn_limit || 3)} وبعدها ${PENALTY_LABELS[settings.warn_action] || 'طرد'}`,
        'العقوبة بتتطبق على أول مخالفة',
        'والإنذارات بتتجمع على العضو لحد الحد',
      ],
      foot: 'اضغط على أي سطر عشان تلف بين الخيارات',
    });
  }
  if (tab === 'features') {
    const rows = FEATURES.map(([key]) => `${FEATURE_SHORT[key]} ${settings[key]?.enabled ? '✅' : '⛔'}`);
    return card({
      title: name,
      status: 'المميزات — كل واحدة بضغطة',
      body: [rows.slice(0, 3).join(' · '), rows.slice(3, 6).join(' · '), `${rows[6]} · 📣 ${TAG_LABELS[settings.tags?.min_role] || TAG_LABELS.creator}`],
      foot: 'كل مميز بيبدأ مقفول، وانت اللي بتفتحه',
    });
  }
  if (tab === 'stats') {
    const top = stats.top?.length
      ? stats.top.map((row, i) => `${ar(i + 1)}. ${escapeHtml(row.first_name || 'عضو')} ${ar(row.points)}`).join(' · ')
      : 'لسه مفيش نقط';
    return card({
      title: name,
      status: 'إحصاءات آخر أسبوع',
      body: [
        `👥 الأعضاء: ${ar(stats.members || 0)} · نشيطين: ${ar(stats.active_week || 0)}`,
        `⚠️ إنذارات: ${ar(stats.warnings || 0)} · 🔇 مكتومين: ${ar(stats.mutes || 0)} · 🤫 همسات: ${ar(stats.whispers || 0)}`,
        `🏆 التوب: ${top}`,
      ],
      foot: `معرف الجروب <code>${chatId}</code>`,
    });
  }
  return card({
    title: name,
    status: `الحماية: ${locked} من ${total} · العقوبة: ${PENALTY_LABELS[settings.penalty] || 'مسح بس'}`,
    body: [
      `👋 الترحيب: ${onOff(settings.welcome?.enabled)} · 🤫 الهمسة: ${onOff(settings.whisper?.enabled)}`,
      `📣 التاك: ${TAG_LABELS[settings.tags?.min_role] || TAG_LABELS.creator} · 👥 الأعضاء: ${ar(stats.members || 0)}`,
      `⚠️ إنذارات: ${ar(stats.warnings || 0)} · 🔇 مكتومين: ${ar(stats.mutes || 0)}`,
    ],
    foot: 'اختار قسم من تحت — وكل قسم فيه رجوع',
  });
}

export function groupKeyboard(chatId, settings = {}, tab = 'home') {
  const rows = [];
  if (tab === 'locks') {
    const keys = Object.keys(LOCK_LABELS);
    for (let i = 0; i < keys.length; i += 2) {
      rows.push(
        keys.slice(i, i + 2).map((key) => btn(`${settings.locks?.[key] ? '🔒' : '🔓'} ${LOCK_LABELS[key]}`, `p:${chatId}:lock:${key}`)),
      );
    }
    rows.push([btn('🪶 حماية خفيفة', `p:${chatId}:preset:light`), btn('⚖️ متوسطة', `p:${chatId}:preset:medium`)]);
    rows.push([btn('🛡 قوية', `p:${chatId}:preset:strong`)]);
    rows.push([btn('🔄 تحديث', `p:${chatId}:locks`), btn('رجوع', `p:${chatId}:home`)]);
    return rows;
  }
  if (tab === 'punish') {
    rows.push([btn(`⚖️ العقوبة: ${PENALTY_LABELS[settings.penalty] || 'مسح بس'}`, `p:${chatId}:pen`)]);
    rows.push([btn(`⚠️ الإنذارات: ${ar(settings.warn_limit || 3)}`, `p:${chatId}:wl`), btn(`وبعدها: ${PENALTY_LABELS[settings.warn_action] || 'طرد'}`, `p:${chatId}:wa`)]);
    rows.push([btn('🔄 تحديث', `p:${chatId}:punish`), btn('رجوع', `p:${chatId}:home`)]);
    return rows;
  }
  if (tab === 'features') {
    for (let i = 0; i < FEATURES.length; i += 2) {
      rows.push(
        FEATURES.slice(i, i + 2).map(([key, label]) => btn(`${settings[key]?.enabled ? '✅' : '⛔'} ${label}`, `p:${chatId}:f:${key}`)),
      );
    }
    rows.push([btn(`📣 التاك: ${TAG_LABELS[settings.tags?.min_role] || TAG_LABELS.creator}`, `p:${chatId}:tags`), btn('✏️ نص الترحيب', `p:${chatId}:txt`)]);
    rows.push([btn('🔄 تحديث', `p:${chatId}:features`), btn('رجوع', `p:${chatId}:home`)]);
    return rows;
  }
  if (tab === 'stats') {
    rows.push([btn('🔄 تحديث', `p:${chatId}:stats`), btn('رجوع', `p:${chatId}:home`)]);
    return rows;
  }
  rows.push([btn('🛡 الحماية', `p:${chatId}:locks`), btn('⚖️ العقوبات', `p:${chatId}:punish`)]);
  rows.push([btn('✨ المميزات', `p:${chatId}:features`), btn('📊 إحصائيات', `p:${chatId}:stats`)]);
  rows.push([btn('🔄 تحديث', `p:${chatId}:home`), btn('رجوع', 'p:dash:0')]);
  return rows;
}

// ---------------- العرض ----------------

async function render(env, userId, card, messageId, isPhoto) {
  if (messageId) return editCard(env, userId, messageId, card, isPhoto);
  return sendCard(env, userId, card);
}

export async function openDashboard(env, userId, messageId = null, isPhoto = false, page = 0) {
  const groups = await adminGroups(env, userId);
  const start = page * PAGE;
  const statuses = {};
  for (const group of groups.slice(start, start + PAGE)) {
    const settings = await getSettings(env, group.chat_id);
    statuses[group.chat_id] = {
      locks: lockCount(settings),
      penalty: settings.penalty,
      welcome: settings.welcome?.enabled,
    };
  }
  const cap = Number(env.MAX_GROUPS || 75);
  const card = {
    banner: 'settings',
    caption: dashboardCaption({ groups, statuses, page, cap }),
    buttons: dashboardKeyboard(groups, page),
  };
  return render(env, userId, card, messageId, isPhoto);
}

export async function openGroupPanel(env, userId, chatId, tab = 'home', messageId = null, isPhoto = false) {
  const settings = await getSettings(env, chatId);
  const row = await first(env, 'SELECT title FROM groups WHERE chat_id = ?', [chatId]);
  const stats = tab === 'stats' || tab === 'home' ? await groupStats(env, chatId) : {};
  await rememberGroup(env, userId, chatId);
  const card = {
    banner: 'settings',
    caption: groupCaption({ title: row?.title || String(chatId), chatId, settings, stats, tab }),
    buttons: groupKeyboard(chatId, settings, tab),
  };
  return render(env, userId, card, messageId, isPhoto);
}

// ---------------- الأزرار ----------------

function tabOf(verb) {
  if (verb === 'lock' || verb === 'preset') return 'locks';
  if (verb === 'pen' || verb === 'wl' || verb === 'wa') return 'punish';
  if (verb === 'f' || verb === 'tags' || verb === 'txt') return 'features';
  return TABS.includes(verb) ? verb : 'home';
}

/** كل ضغطة في اللوحة: تتأكد من الصلاحية، تعدّل، وترجع نفس التبويب محدّث. */
export async function handlePanelCallback(env, cb) {
  const data = cb.data || '';
  if (!data.startsWith('p:')) return null;
  const parts = data.slice(2).split(':');
  const userId = cb.from?.id;
  const dm = cb.message?.chat?.id || userId;
  const messageId = cb.message?.message_id;
  const isPhoto = Boolean(cb.message?.photo);

  if (parts[0] === 'dash') {
    const page = Math.max(0, Number(parts[1] || 0));
    await answerCallback(env, cb.id, '');
    return openDashboard(env, dm, messageId, isPhoto, page);
  }

  const chatId = Number(parts[0]);
  const verb = parts[1] || 'home';
  if (!chatId || !(await canManage(env, chatId, userId))) {
    await answerCallback(env, cb.id, 'الجروب ده مش من جروباتك، أو مش انت مشرف فيه');
    return { ok: true };
  }

  const settings = await getSettings(env, chatId);
  let toast = '';

  if (verb === 'lock') {
    const key = parts[2];
    if (key && key in LOCK_LABELS) {
      settings.locks[key] = !settings.locks[key];
      await saveSettings(env, chatId, settings);
      toast = settings.locks[key] ? `قفلت ${LOCK_LABELS[key]} 🔒` : `فتحت ${LOCK_LABELS[key]} 🔓`;
    }
  } else if (verb === 'preset') {
    const preset = PRESETS[parts[2]];
    if (preset) {
      settings.locks = { ...settings.locks, ...preset };
      await saveSettings(env, chatId, settings);
      toast = 'ظبطت الحماية 🛡';
    }
  } else if (verb === 'pen') {
    const i = PENALTIES.indexOf(settings.penalty);
    settings.penalty = PENALTIES[(i + 1) % PENALTIES.length];
    await saveSettings(env, chatId, settings);
    toast = `العقوبة: ${PENALTY_LABELS[settings.penalty]}`;
  } else if (verb === 'wl') {
    const next = ((Number(settings.warn_limit || 3) - 1 + 1) % 5) + 1;
    settings.warn_limit = next;
    await saveSettings(env, chatId, settings);
    toast = `الإنذارات: ${ar(next)}`;
  } else if (verb === 'wa') {
    const cycle = ['kick', 'mute', 'ban', 'delete'];
    const i = cycle.indexOf(settings.warn_action);
    settings.warn_action = cycle[(i + 1) % cycle.length];
    await saveSettings(env, chatId, settings);
    toast = `بعد الإنذارات: ${PENALTY_LABELS[settings.warn_action]}`;
  } else if (verb === 'f') {
    const key = parts[2];
    if (key && settings[key] && typeof settings[key] === 'object') {
      settings[key].enabled = !settings[key].enabled;
      await saveSettings(env, chatId, settings);
      toast = settings[key].enabled ? 'شغّلته ✨' : 'قفلته';
    }
  } else if (verb === 'tags') {
    const i = TAGS.indexOf(settings.tags?.min_role);
    settings.tags = { ...(settings.tags || {}), min_role: TAGS[(i + 1) % TAGS.length] };
    await saveSettings(env, chatId, settings);
    toast = `التاك: ${TAG_LABELS[settings.tags.min_role]}`;
  } else if (verb === 'txt') {
    await rememberGroup(env, userId, chatId);
    await answerCallback(env, cb.id, '');
    return sendMessage(
      env,
      dm,
      '✏️ <b>نص الترحيب</b>\n' +
        'ابعت رسالة واحدة تبدأ بـ <b>ترحيب</b> وبعدها النص الجديد، وأنا أستبدله فورًا.\n' +
        `${LINE}\n` +
        'تقدر تستخدم <code>{NAME}</code> لاسم العضو و<code>{GROUP}</code> لاسم الجروب.\n' +
        `الحالي: <code>${escapeHtml(settings.welcome?.text || '')}</code>`,
    );
  }

  await answerCallback(env, cb.id, toast);
  return openGroupPanel(env, dm, chatId, tabOf(verb), messageId, isPhoto);
}

/** تعديل نص الترحيب من الخاص: «ترحيب <النص>». بيرجع true لو الرسالة دي بتاعة اللوحة. */
export async function handlePanelText(env, message) {
  const raw = String(message.text || '').trim();
  const match = raw.match(/^(?:نص\s+)?ترحيب\s+([\s\S]+)$/);
  if (!match) return false;
  const userId = message.from?.id;
  const chatId = await rememberedGroupFor(env, userId);
  if (!chatId) {
    await sendMessage(env, userId, 'افتح اللوحة الأول، اختار الجروب، وبعدها ابعت النص. عشان أعرف أظبط مين.');
    return true;
  }
  if (!(await canManage(env, chatId, userId))) {
    await sendMessage(env, userId, 'انت مش مشرف في الجروب ده، فمش هقدر أعدّل حاجته.');
    return true;
  }
  const text = match[1].trim().slice(0, 600);
  const settings = await getSettings(env, chatId);
  settings.welcome = { ...(settings.welcome || {}), text };
  await saveSettings(env, chatId, settings);
  await sendMessage(env, userId, `تم ✍️ نص الترحيب الجديد اتحفظ للجروب. عايزه يشتغل؟ افتح «✨ المميزات» وفعّل الترحيب.`);
  return true;
}
