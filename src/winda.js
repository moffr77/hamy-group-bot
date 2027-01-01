// مميزات «ويندا» اللي محمد طلبها — حماية متقدمة + ردود وتفاعل.
//
// الملف ده مستقل عن باقي البوت: بيقرا الإعدادات من settings.extras (مفتاح جديد
// مالوش علاقة بالمفاتيح القديمة)، وكل جدوله في schema.sql، وكل أمر بيرجع true
// لو اتنفّذ عشان features.js مايكملش معالجة.
import { sendMessage, sendPhoto, deleteMessage, editMessage, answerCallback, call, setKeyboardProvider } from './tg.js';
import { all, first, run, saveSettings, findUserByName, defaultExtras, forgetRow, prefetchedRow, prefetchedRows } from './store.js';
import { displayName, escapeHtml, normalise, mention } from './text.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';
import { isOwner } from './owner.js';

const iso = () => new Date().toISOString();
const q = (env, sql, p = []) => all(env, sql, p).catch(() => []);
const one = (env, sql, p = []) => first(env, sql, p).catch(() => null);
const w = (env, sql, p = []) => run(env, sql, p).catch(() => null);

export function extrasOf(settings) {
  return { ...defaultExtras(), ...(settings?.extras || {}) };
}

async function saveExtras(env, chatId, settings, patch) {
  const next = { ...settings, extras: { ...extrasOf(settings), ...patch } };
  await saveSettings(env, chatId, next);
  return next;
}

/** الهدف: بالرد، أو @يوزر، أو آيدي. */
async function targetOf(env, message, rest = '') {
  const reply = message.reply_to_message?.from;
  if (reply && !reply.is_bot) return reply;
  const handle = (rest.match(/@([A-Za-z0-9_]{4,32})/) || [])[1];
  const rawId = (rest.match(/(?:^|\s)(\d{5,})/) || [])[1];
  if (handle) {
    const known = await findUserByName(env, handle);
    if (known) return { id: Number(known.user_id || known.id), first_name: known.first_name, username: known.username };
  }
  if (rawId) return { id: Number(rawId), first_name: `عضو ${rawId}` };
  return null;
}

const isAdmin = (role) => role === 'creator' || role === 'admin';

/**
 * النص الأصلي بعد أول n كلمة من الأمر — بنكتب بيه الردود المخصصة زي ما العضو كتبها.
 * (raw في features.js متطبَّع: «تجربة» بتبقى «تجربه»، والرد لازم يفضل بالحرف.)
 */
function afterWords(message, n) {
  const words = String(message.text || '').trim().split(/\s+/);
  return words.slice(n).join(' ').trim();
}

// ======================= ١) قفل التعديل =======================
// ويندا: تعديل نص لنص مش مخالفة. تعديل وسائط أو لينك = يتحذف + إشعار للمالك.
const LINK_RE = /https?:\/\/|t\.me\/|www\./i;

export async function onEdit(env, message, settings) {
  const extras = extrasOf(settings);
  if (!extras.edit_guard.enabled) return false;
  // 2027-01-01 · الحماية ممنوعة تيجي على صاحب البوت (شكوى محمد في «Out of Office»).
  if (isOwner(env, message.from?.id)) return false;
  const chatId = message.chat.id;
  const hasMedia = Boolean(message.photo || message.video || message.document || message.animation || message.audio || message.voice);
  const hasLink = LINK_RE.test(message.text || message.caption || '');
  if (!hasMedia && !hasLink) return false;

  await deleteMessage(env, chatId, message.message_id).catch(() => {});
  const who = displayName(message.from);
  await sendMessage(env, chatId, `✏️ ${escapeHtml(who)}، تعديل ${hasMedia ? 'وسائط' : 'لينك'} مرفوض — الرسالة اتمسحت.`).catch(() => {});

  const ownerId = Number(env.OWNER_ID || 0);
  if (ownerId && extras.edit_guard.owner_notice) {
    const title = message.chat.title || String(chatId);
    await sendMessage(
      env,
      ownerId,
      `⚠️ <b>تعديل في «${escapeHtml(title)}»</b>\n${escapeHtml(who)} عدّل رسالة فيها ${hasMedia ? 'وسائط' : 'لينك'} — اتمسحت.`,
    ).catch(() => {});
  }
  return true;
}

// ======================= ٢) منعه: كلمة ممنوعة على عضو =======================
const wordCache = new Map(); // chat:user -> { words, at }
const WORDS_TTL = 60 * 1000;

// جداول الردود بتتقرا على كل رسالة — كاش دقيقة بدل ٣ قرايات D1 لكل رسالة.
const replyCache = new Map(); // chatId -> { at, special, inline, custom }
const REPLY_TTL = 60 * 1000;
// جروب لسه مفيهوش ردود: الكاش بيقعد ٥ ثواني بس.
const REPLY_TTL_EMPTY = 5 * 1000;

function dropReplyCache(env, chatId) {
  replyCache.delete(String(chatId));
  // الدفعة ممكن تكون جابت جداول الردود قبل الكتابة — نلغيها.
  for (const n of ['replies-special', 'replies-inline', 'replies-custom']) forgetRow(env, n);
}

async function replyTables(env, chatId) {
  const key = String(chatId);
  const hit = replyCache.get(key);
  if (hit) {
    const empty = !hit.special.length && !hit.inline.length && !hit.custom.length;
    if (Date.now() - hit.at < (empty ? REPLY_TTL_EMPTY : REPLY_TTL)) return hit;
  }
  // 2026-12-30 · لو الجداول التلاتة اتجابت في دفعة الرسالة، منسألش تاني.
  const pre = {
    special: prefetchedRows(env, 'replies-special'),
    inline: prefetchedRows(env, 'replies-inline'),
    custom: prefetchedRows(env, 'replies-custom'),
  };
  const [special, inline, custom] = pre.special && pre.inline && pre.custom
    ? [pre.special, pre.inline, pre.custom]
    : await Promise.all([
      q(env, 'SELECT keyword, text FROM special_replies WHERE chat_id = ?', [chatId]),
      q(env, 'SELECT keyword, text, label, url FROM inline_replies WHERE chat_id = ?', [chatId]),
      q(env, 'SELECT keyword, user_id, text FROM custom_replies WHERE chat_id = ?', [chatId]),
    ]);
  const value = { at: Date.now(), special, inline, custom };
  replyCache.set(key, value);
  if (replyCache.size > 500) replyCache.clear();
  return value;
}

async function bannedWords(env, chatId, userId) {
  const key = `${chatId}:${userId}`;
  const hit = wordCache.get(key);
  if (hit && Date.now() - hit.at < WORDS_TTL) return hit.words;
  const cached = prefetchedRows(env, 'words');
  const rows = cached !== undefined ? cached : await q(env, 'SELECT word FROM member_words WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  const words = rows.map((r) => normalise(r.word)).filter(Boolean);
  wordCache.set(key, { words, at: Date.now() });
  if (wordCache.size > 4000) wordCache.clear();
  return words;
}

function forgetWords(env, chatId, userId) {
  forgetRow(env, 'words');
  wordCache.delete(`${chatId}:${userId}`);
}

/** بيرجّع الكلمة اللي العضو كتبها وهو ممنوع منها، أو null. */
export async function bannedWordHit(env, chatId, user, text) {
  if (!user?.id) return null;
  const words = await bannedWords(env, chatId, user.id);
  if (!words.length) return null;
  const norm = normalise(text);
  if (!norm) return null;
  return words.find((word) => norm.includes(word)) || null;
}

async function wordCommand(env, message, raw, admin) {
  const chatId = message.chat.id;
  const user = message.from || {};
  const m = raw.match(/^(?:منعه|منع)\s*(.*)$/);
  const del = raw.match(/^الغاء منعه\s*(.*)$/);
  const list = ['ممنوعاته', 'ممنوعاتي', 'كلمات ممنوعه'].includes(raw);
  const clearOne = /^مسح ممنوعاته\s*(.*)$/.test(raw);
  const clearAll = ['مسح جميع الممنوعات', 'مسح كل الممنوعات'].includes(raw);

  if (m) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    const rest = m[1].trim();
    const target = await targetOf(env, message, rest);
    const rawWord = afterWords(message, 1).replace(/@[A-Za-z0-9_]{4,32}/, '').replace(/^\d{5,}\s*/, '').trim();
    const word = rawWord || normalise(rest);
    if (!target || !word) {
      return sendMessage(env, chatId, 'الصيغة: ردّ على رسالة العضو واكتب «منعه الكلمة» — أو «منعه @يوزر الكلمة».');
    }
    await w(env, 'INSERT OR REPLACE INTO member_words (chat_id, user_id, word, at) VALUES (?, ?, ?, ?)', [chatId, target.id, word, iso()]);
    forgetWords(env, chatId, target.id);
    return sendMessage(env, chatId, `🚫 <b>${escapeHtml(displayName(target))}</b> ممنوع من كلمة «${escapeHtml(word)}» — أي رسالة فيها الكلمة بتتمسح.`);
  }

  if (del || clearOne) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    const rest = (del ? del[1] : raw.replace(/^مسح ممنوعاته\s*/, '')).trim();
    const target = await targetOf(env, message, rest);
    if (!target) return sendMessage(env, chatId, 'مين العضو؟ ردّ على رسالته أو اكتب @يوزره.');
    const word = normalise(rest.replace(/@[A-Za-z0-9_]{4,32}/, '').replace(/^\d{5,}\s*/, '').trim());
    if (word) await w(env, 'DELETE FROM member_words WHERE chat_id = ? AND user_id = ? AND word = ?', [chatId, target.id, word]);
    else await w(env, 'DELETE FROM member_words WHERE chat_id = ? AND user_id = ?', [chatId, target.id]);
    forgetWords(env, chatId, target.id);
    return sendMessage(env, chatId, `✅ ${word ? `شلت «${escapeHtml(word)}» من` : 'شلت كل الممنوعات عن'} <b>${escapeHtml(displayName(target))}</b>.`);
  }

  if (list) {
    const target = await targetOf(env, message, '') || user;
    const rows = await q(env, 'SELECT word FROM member_words WHERE chat_id = ? AND user_id = ? ORDER BY at DESC LIMIT 30', [chatId, target.id]);
    if (!rows.length) return sendMessage(env, chatId, `مفيش كلمات ممنوعة على <b>${escapeHtml(displayName(target))}</b>.`);
    return sendMessage(env, chatId, `🚫 <b>ممنوعات ${escapeHtml(displayName(target))}</b>\n${rows.map((r) => `• ${escapeHtml(r.word)}`).join('\n')}`);
  }

  if (clearAll) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    await w(env, 'DELETE FROM member_words WHERE chat_id = ?', [chatId]);
    wordCache.clear();
    return sendMessage(env, chatId, '✅ مسحت كل الكلمات الممنوعة في الجروب.');
  }
  return false;
}

// ======================= ٣) حظر وكتم القنوات =======================
async function channelCommand(env, message, raw, admin, settings) {
  const chatId = message.chat.id;
  if (!admin) return false;
  const extras = extrasOf(settings);

  const onBan = ['قفل القنوات بالحظر', 'حظر القنوات'].includes(raw);
  const onMute = ['قفل القنوات بالكتم', 'كتم القنوات'].includes(raw);
  const off = ['فتح القنوات', 'الغاء قفل القنوات'].includes(raw);
  const listBan = ['القنوات المحظوره', 'القنوات المحظورة'].includes(raw);
  const listMute = ['القنوات المكتومه', 'القنوات المكتومة'].includes(raw);

  if (onBan || onMute || off) {
    const patch = off
      ? { channel_lock: { ban: false, mute: false } }
      : { channel_lock: { ban: onBan, mute: onMute } };
    await saveExtras(env, chatId, settings, patch);
    if (off) return sendMessage(env, chatId, '🔓 فتحت القنوات — أي قناة تنشر هنا مسموح لها تاني.');
    return sendMessage(
      env,
      chatId,
      onBan
        ? '⛔ قفل القنوات شغال: أي قناة تنشر هنا هتتحظر من الجروب.'
        : '🔇 قفل القنوات شغال: رسايل القنوات بتتمسح.',
    );
  }

  if (listBan || listMute) {
    const kind = listBan ? 'ban' : 'mute';
    const rows = await q(env, 'SELECT sender_id, title FROM channel_locks WHERE chat_id = ? AND kind = ? ORDER BY at DESC LIMIT 30', [chatId, kind]);
    if (!rows.length) return sendMessage(env, chatId, `مفيش قنوات ${listBan ? 'محظورة' : 'مكتومة'} في الجروب.`);
    return sendMessage(
      env,
      chatId,
      `<b>القنوات ${listBan ? 'المحظورة' : 'المكتومة'} (${ar(rows.length)})</b>\n${rows
        .map((r) => `• ${escapeHtml(r.title || String(r.sender_id))} — <code>${escapeHtml(String(r.sender_id))}</code>`)
        .join('\n')}`,
    );
  }

  // حظر/كتم قناة يدوي: «حظر القناة @user» أو بالرد على رسالة القناة.
  const manual = raw.match(/^(?:حظر|كتم)\s+(?:القناه|القناة)\s*(.*)$/);
  if (manual) {
    const sender = message.reply_to_message?.sender_chat;
    if (!sender) return sendMessage(env, chatId, 'اعملي رد على رسالة القناة واكتب الأمر.');
    const kind = raw.startsWith('حظر') ? 'ban' : 'mute';
    await w(env, 'INSERT OR REPLACE INTO channel_locks (chat_id, sender_id, kind, title, at) VALUES (?, ?, ?, ?, ?)', [
      chatId, sender.id, kind, sender.title || '', iso(),
    ]);
    if (kind === 'ban') await call(env, 'banChatSenderChat', { chat_id: chatId, sender_chat_id: sender.id }).catch(() => {});
    return sendMessage(env, chatId, `${kind === 'ban' ? '⛔ اتحظرت' : '🔇 اتكتمت'} القناة «${escapeHtml(sender.title || String(sender.id))}».`);
  }
  return false;
}

/** بيرجّع true لو الرسالة دي من قناة واتعمل فيها حاجة. */
export async function channelGuard(env, message, settings) {
  const sender = message.sender_chat;
  const chatId = message.chat.id;
  if (!sender || sender.id === chatId) return false;
  const extras = extrasOf(settings);
  const lock = extras.channel_lock || {};
  const stored = await one(env, 'SELECT kind FROM channel_locks WHERE chat_id = ? AND sender_id = ?', [chatId, sender.id]);

  if (stored?.kind === 'ban' || (!stored && lock.ban)) {
    await deleteMessage(env, chatId, message.message_id).catch(() => {});
    await call(env, 'banChatSenderChat', { chat_id: chatId, sender_chat_id: sender.id }).catch(() => {});
    await w(env, 'INSERT OR REPLACE INTO channel_locks (chat_id, sender_id, kind, title, at) VALUES (?, ?, ?, ?, ?)', [
      chatId, sender.id, 'ban', sender.title || '', iso(),
    ]);
    return true;
  }
  if (stored?.kind === 'mute' || (!stored && lock.mute)) {
    await deleteMessage(env, chatId, message.message_id).catch(() => {});
    if (!stored) {
      await w(env, 'INSERT OR REPLACE INTO channel_locks (chat_id, sender_id, kind, title, at) VALUES (?, ?, ?, ?, ?)', [
        chatId, sender.id, 'mute', sender.title || '', iso(),
      ]);
    }
    return true;
  }
  return false;
}

// ======================= ٤) أسباب العقوبات + برنت =======================
export async function recordReason(env, { chatId, actor, target, action, reason }) {
  if (!reason) return;
  await w(env, 'INSERT INTO action_notes (chat_id, target, actor, action, reason, at) VALUES (?, ?, ?, ?, ?, ?)', [
    chatId, target, actor, action, String(reason).slice(0, 160), iso(),
  ]);
}

const ACTION_LABEL = {
  mute: 'كتم', unmute: 'الغاء كتم', kick: 'طرد', ban: 'حظر', unban: 'الغاء حظر',
  promote: 'رفع مشرف', demote: 'تنزيل مشرف', warn: 'انذار',
};

function agoText(at) {
  const ms = Date.now() - new Date(at).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'دلوقتي';
  if (mins < 60) return `من ${ar(mins)} دقيقة`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `من ${ar(hours)} ساعة`;
  return `من ${ar(Math.floor(hours / 24))} يوم`;
}

async function printCommand(env, message, raw, admin) {
  const chatId = message.chat.id;
  if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
  const target = await targetOf(env, message, raw);
  if (!target) return sendMessage(env, chatId, 'اعملي رد على العضو أو اكتب «برنت @يوزر».');

  const notes = await q(env, 'SELECT actor, action, reason, at FROM action_notes WHERE chat_id = ? AND target = ? ORDER BY at DESC LIMIT 5', [chatId, target.id]);
  const log = await q(env, "SELECT actor, action, at FROM admin_log WHERE chat_id = ? AND target = ? ORDER BY at DESC LIMIT 5", [chatId, String(target.id)]);
  if (!notes.length && !log.length) {
    return sendMessage(env, chatId, `مفيش سجل على <b>${escapeHtml(displayName(target))}</b>.`);
  }
  const lines = [`🧾 <b>برنت ${escapeHtml(displayName(target))}</b>`, `<code>${target.id}</code>`, RULE];
  const seen = new Set();
  for (const n of notes) {
    seen.add(`${n.action}:${n.at}`);
    lines.push(`• ${ACTION_LABEL[n.action] || n.action} — بواسطة <code>${n.actor}</code> · ${agoText(n.at)}${n.reason ? `\n   ↳ السبب: ${escapeHtml(n.reason)}` : ''}`);
  }
  for (const l of log) {
    if (seen.has(`${l.action}:${l.at}`)) continue;
    lines.push(`• ${ACTION_LABEL[l.action] || l.action} — بواسطة <code>${l.actor}</code> · ${agoText(l.at)}`);
    if (lines.length > 14) break;
  }
  return sendMessage(env, chatId, lines.join('\n'));
}

// ======================= ١ب) قفل وفتح التعديل كأمر شات =======================
async function editGuardToggle(env, message, raw, admin, settings) {
  const chatId = message.chat.id;
  const on = ['قفل التعديل', 'قفل تعديل الرسايل'].includes(raw);
  const off = ['فتح التعديل', 'فتح تعديل الرسايل'].includes(raw);
  if (!on && !off) return false;
  if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
  const extras = extrasOf(settings);
  await saveExtras(env, chatId, settings, { edit_guard: { ...extras.edit_guard, enabled: on } });
  return sendMessage(
    env,
    chatId,
    on
      ? '🔒 قفل التعديل اتفعّل — أي تعديل على وسائط أو لينك بيتحذف، وتعديل الكلام العادي بيعدي.'
      : '🔓 قفل التعديل اتفقفل — التعديل مسموح تاني.',
  );
}

// ======================= ٤ب) تفعيل أسباب العقوبات =======================
async function reasonsToggle(env, message, raw, admin, settings) {
  const chatId = message.chat.id;
  const on = ['تفعيل الاسباب للمشرفين', 'تفعيل الأسباب للمشرفين'].includes(raw);
  const off = ['تعطيل الاسباب للمشرفين', 'تعطيل الأسباب للمشرفين'].includes(raw);
  if (!on && !off) return false;
  if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
  await saveExtras(env, chatId, settings, { reasons: { enabled: on } });
  return sendMessage(
    env,
    chatId,
    on
      ? '✅ أسباب العقوبات شغالة: «كتم @يوزر السبب» — والسبب بيظهر في «برنت».'
      : '🔕 قفلت أسباب العقوبات — الأمر بيرجع لصيغته القديمة (هدف بس).',
  );
}

// ======================= ٥) مانع الإباحي =======================
const NSFW_MODEL = '@cf/llava-hf/llava-1.5-7b-hf';
const pornSeen = new Map(); // chat:user -> at (كولداون للفحص)

async function looksNsfw(env, message) {
  const photo = (message.photo || []).at(-1);
  if (!photo?.file_id || !env.AI?.run) return null;
  const key = `${message.chat.id}:${message.from?.id}`;
  if (Date.now() - (pornSeen.get(key) || 0) < 2000) return null; // مش أكتر من صورة كل ثانيتين
  pornSeen.set(key, Date.now());
  if (pornSeen.size > 2000) pornSeen.clear();

  try {
    return await nsfwDecide(env, photo.file_id);
  } catch {
    return null;
  }
}

async function nsfwDecide(env, fileId) {
  const info = await call(env, 'getFile', { file_id: fileId }).catch(() => null);
  const path = info?.result?.file_path;
  if (!path) return null;
  const file = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${path}`).catch(() => null);
  if (!file?.ok) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > 2_000_000) return null;
  const out = await env.AI.run(NSFW_MODEL, {
    image: [...bytes],
    prompt: 'Is this image sexually explicit or pornographic? Answer with one word: yes or no.',
    max_tokens: 8,
  }).catch(() => null);
  const answer = String(out?.description || out?.response || '').toLowerCase();
  if (!answer) return null;
  return /^\s*yes|نعم|explicit|porn|nsfw/.test(answer);
}

/** بيرجّع true لو الصورة اتشالت بسبب مانع الإباحي. */
export async function pornGuard(env, message, settings) {
  const extras = extrasOf(settings);
  const cfg = extras.porn || {};
  if (!cfg.enabled) return false;
  if (!message.photo?.length || message.from?.is_bot) return false;
  // 2027-01-01 · نفس القاعدة: مانع الإباحي مش بيمسح صورة صاحب البوت.
  if (isOwner(env, message.from?.id)) return false;
  const chatId = message.chat.id;
  const bad = await looksNsfw(env, message);
  if (!bad) return false;

  const key = `porn:${chatId}:${message.from.id}`;
  const row = await one(env, 'SELECT value FROM state WHERE key = ?', [key]);
  const count = (Number(row?.value) || 0) + 1;
  const limit = Math.max(1, Number(cfg.limit) || 3);
  await w(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
    key, String(count), iso(),
  ]);
  await deleteMessage(env, chatId, message.message_id).catch(() => {});

  if (count >= limit) {
    await w(env, 'DELETE FROM state WHERE key = ?', [key]);
    await call(env, 'restrictChatMember', {
      chat_id: chatId,
      user_id: message.from.id,
      permissions: { can_send_messages: false },
      until_date: Math.floor(Date.now() / 1000) + Math.max(1, Number(cfg.mute_minutes) || 60) * 60,
    }).catch(() => {});
    await sendMessage(
      env,
      chatId,
      `⛔ ${mention(message.from.id, displayName(message.from))} وصل ${ar(limit)} مخالفات في مانع الإباحي — اتكتم ${ar(Number(cfg.mute_minutes) || 60)} دقيقة.`,
    ).catch(() => {});
    return true;
  }

  const ownerId = Number(env.OWNER_ID || 0);
  await sendMessage(env, chatId, `🚫 صورة مخالفة اتمسحت. تحذير ${ar(count)} من ${ar(limit)}.`, {
    reply_markup: {
      inline_keyboard: [[
        { text: 'غير مخالفة', callback_data: `pw:ok:${chatId}:${message.from.id}` },
        { text: 'مسح انذاراته', callback_data: `pw:clr:${chatId}:${message.from.id}` },
      ]],
    },
  }).catch(() => {});
  if (ownerId) {
    await sendMessage(env, ownerId, `🚫 صورة مخالفة في الجروب ${chatId} من <code>${message.from.id}</code> — تحذير ${ar(count)} من ${ar(limit)}.`).catch(() => {});
  }
  return true;
}

async function pornCommand(env, message, raw, admin, settings) {
  const chatId = message.chat.id;
  if (!admin) return false;
  const extras = extrasOf(settings);
  const cfg = extras.porn || {};

  if (raw === 'مانع الاباحي' || raw === 'مانع الاباحه') {
    const next = { ...cfg, enabled: !cfg.enabled };
    await saveExtras(env, chatId, settings, { porn: next });
    return sendMessage(
      env,
      chatId,
      next.enabled
        ? `🛡 مانع الإباحي شغال — حد ${ar(next.limit || 3)} تحذيرات وبعدها كتم ${ar(next.mute_minutes || 60)} دقيقة.`
        : '🔓 قفلت مانع الإباحي.',
    );
  }
  if (raw === 'اوامر الاباحي' || raw === 'أوامر الاباحي') {
    return sendMessage(
      env,
      chatId,
      `🛡 <b>مانع الإباحي</b>\nالحالة: ${cfg.enabled ? 'شغال' : 'مقفول'}\nحد التحذيرات: ${ar(cfg.limit || 3)}\nمدة الكتم: ${ar(cfg.mute_minutes || 60)} دقيقة\n${RULE}\nمانع الاباحي · عدد تحذير الاباحي 5 · مدة تحذير الاباحي 60`,
    );
  }
  const limit = raw.match(/^(?:عدد تحذير الاباحي|عدد تحذيرات الاباحي)\s+(\d{1,2})$/);
  if (limit) {
    const value = Math.min(10, Math.max(1, Number(limit[1])));
    await saveExtras(env, chatId, settings, { porn: { ...cfg, limit: value } });
    return sendMessage(env, chatId, `✅ حد التحذيرات بقى ${ar(value)}.`);
  }
  const minutes = raw.match(/^(?:مدة تحذير الاباحي|مدة كتم الاباحي)\s+(\d{1,4})$/);
  if (minutes) {
    const value = Math.min(1440, Math.max(1, Number(minutes[1])));
    await saveExtras(env, chatId, settings, { porn: { ...cfg, mute_minutes: value } });
    return sendMessage(env, chatId, `✅ مدة الكتم بقت ${ar(value)} دقيقة.`);
  }
  return false;
}

// ======================= ٦) اضف ردي (رد شخصي) =======================
async function pendingKey(chatId, userId, kind) {
  return `wp:${kind}:${chatId}:${userId}`;
}

async function setPending(env, chatId, userId, kind, value) {
  const key = await pendingKey(chatId, userId, kind);
  await w(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [key, value, iso()]);
}

async function takePending(env, chatId, userId, kind) {
  const key = await pendingKey(chatId, userId, kind);
  const row = await one(env, 'SELECT value FROM state WHERE key = ?', [key]);
  if (!row?.value) return null;
  await w(env, 'DELETE FROM state WHERE key = ?', [key]);
  return row.value;
}

async function replyCommand(env, message, raw, admin, settings) {
  const chatId = message.chat.id;
  const user = message.from || {};
  const extras = extrasOf(settings);

  if (raw === 'اضف ردي') {
    await setPending(env, chatId, user.id, 'my', 'wait');
    return sendMessage(env, chatId, '✍️ ابعت دلوقتي الرد اللي عايزه يطلع لما حد يكتب اسمك.', {
      reply_markup: { force_reply: true, input_field_placeholder: 'الرد بتاعك…' },
    });
  }
  if (raw === 'حذف ردي') {
    await w(env, 'DELETE FROM custom_replies WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    dropReplyCache(env, chatId);
    return sendMessage(env, chatId, '🗑 شلت ردك.');
  }
  if (raw === 'ردي') {
    const row = await one(env, 'SELECT keyword, text FROM custom_replies WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    if (!row) return sendMessage(env, chatId, 'مفيش رد ليك لسه — اكتب «اضف ردي».');
    return sendMessage(env, chatId, `📝 ردك على كلمة «${escapeHtml(row.keyword)}»:\n${escapeHtml(row.text)}`);
  }
  if (['تعطيل ردود الاعضاء', 'تعطيل ردود الأعضاء'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    await saveExtras(env, chatId, settings, { replies: { ...extras.replies, member_replies: false } });
    return sendMessage(env, chatId, '🔕 قفلت ردود الأعضاء.');
  }
  if (['تفعيل ردود الاعضاء', 'تفعيل ردود الأعضاء'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    await saveExtras(env, chatId, settings, { replies: { ...extras.replies, member_replies: true } });
    return sendMessage(env, chatId, '🔔 فتحت ردود الأعضاء.');
  }
  if (['تعطيل ردي بالصوره', 'تعطيل ردي بالصورة'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    await saveExtras(env, chatId, settings, { replies: { ...extras.replies, with_photo: false } });
    return sendMessage(env, chatId, '🖼 قفلت صور الردود.');
  }
  if (['تفعيل ردي بالصوره', 'تفعيل ردي بالصورة'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    await saveExtras(env, chatId, settings, { replies: { ...extras.replies, with_photo: true } });
    return sendMessage(env, chatId, '🖼 فتحت صور الردود.');
  }
  return false;
}

// ======================= ٧) ردود مميزة =======================
async function specialCommand(env, message, raw, admin) {
  const chatId = message.chat.id;
  const add = raw.match(/^اضف رد مميز\s+([\s\S]+)$/);
  const del = raw.match(/^مسح رد مميز\s+([\s\S]+)$/);

  if (add) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    const parts = afterWords(message, 3).split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) return sendMessage(env, chatId, 'الصيغة: «اضف رد مميز الكلمة | الرد» — مثال: اضف رد مميز فيصل | تعال يا فيصل يتكلموا عنك');
    const [keyword, ...rest] = parts;
    await w(env, 'INSERT OR REPLACE INTO special_replies (chat_id, keyword, text, at) VALUES (?, ?, ?, ?)', [chatId, normalise(keyword), rest.join(' | ').slice(0, 500), iso()]);
    dropReplyCache(env, chatId);
    return sendMessage(env, chatId, `✅ الرد المميز على «${escapeHtml(keyword)}» اتضاف.`);
  }
  if (del) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    await w(env, 'DELETE FROM special_replies WHERE chat_id = ? AND keyword = ?', [chatId, normalise(del[1].trim())]);
    dropReplyCache(env, chatId);
    return sendMessage(env, chatId, '🗑 اتشال.');
  }
  if (['مسح الردود المميزه', 'مسح الردود المميزة'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    await w(env, 'DELETE FROM special_replies WHERE chat_id = ?', [chatId]);
    dropReplyCache(env, chatId);
    return sendMessage(env, chatId, '🗑 مسحت كل الردود المميزة.');
  }
  if (['الردود المميزه', 'الردود المميزة'].includes(raw)) {
    const rows = await q(env, 'SELECT keyword, text FROM special_replies WHERE chat_id = ? ORDER BY at DESC LIMIT 40', [chatId]);
    if (!rows.length) return sendMessage(env, chatId, 'مفيش ردود مميزة لسه — «اضف رد مميز الكلمة | الرد».');
    return sendMessage(env, chatId, `<b>الردود المميزة (${ar(rows.length)})</b>\n${rows.map((r) => `• ${escapeHtml(r.keyword)} ← ${escapeHtml(r.text.slice(0, 60))}`).join('\n')}`);
  }
  return false;
}

// ======================= ٨) رد انلاين + كيبورد =======================
async function inlineCommand(env, message, raw, admin) {
  const chatId = message.chat.id;
  const add = raw.match(/^اضف رد انلاين\s+([\s\S]+)$/);
  const del = raw.match(/^مسح رد انلاين\s+([\s\S]+)$/);
  if (add) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    const parts = afterWords(message, 3).split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 3) return sendMessage(env, chatId, 'الصيغة: «اضف رد انلاين الكلمة | نص الزرار | الرابط | نص الرسالة (اختياري)».');
    const [keyword, label, ...rest] = parts;
    // الجزء الرابع اختياري: نص الرسالة. من غيره بنبعت كلام مفهوم مش الكلمة نفسها.
    const url = rest[0] || '';
    // 2026-12-29 · محمد: ممنوع «اتفضل 👇» لوحدها — النص الافتراضي بيقول اسم الزرار.
    const messageText2 = rest.slice(1).join(' | ').trim() || `🔗 ${label} 👇`;
    if (!/^https?:\/\//i.test(url)) return sendMessage(env, chatId, 'الرابط لازم يبدأ بـ http أو https.');
    await w(env, 'INSERT OR REPLACE INTO inline_replies (chat_id, keyword, text, label, url, at) VALUES (?, ?, ?, ?, ?, ?)', [
      chatId, normalise(keyword), messageText2.slice(0, 300), label.slice(0, 40), url.slice(0, 500), iso(),
    ]);
    dropReplyCache(env, chatId);
    return sendMessage(env, chatId, `✅ الرد الانلاين على «${escapeHtml(keyword)}» اتضاف بزرار «${escapeHtml(label)}».`);
  }
  if (del) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    await w(env, 'DELETE FROM inline_replies WHERE chat_id = ? AND keyword = ?', [chatId, normalise(del[1].trim())]);
    dropReplyCache(env, chatId);
    return sendMessage(env, chatId, '🗑 اتشال.');
  }
  if (['الردود الانلاين', 'الردود الانلاينيه'].includes(raw)) {
    const rows = await q(env, 'SELECT keyword, label, url FROM inline_replies WHERE chat_id = ? ORDER BY at DESC LIMIT 40', [chatId]);
    if (!rows.length) return sendMessage(env, chatId, 'مفيش ردود انلاين لسه.');
    return sendMessage(env, chatId, `<b>الردود الانلاين (${ar(rows.length)})</b>\n${rows.map((r) => `• ${escapeHtml(r.keyword)} ← ${escapeHtml(r.label)}`).join('\n')}`);
  }
  return false;
}

async function keyboardCommand(env, message, raw, admin) {
  const chatId = message.chat.id;
  if (raw === 'كيبورد') {
    const row = await one(env, 'SELECT rows FROM keyboards WHERE chat_id = ?', [chatId]);
    if (!row?.rows) return sendMessage(env, chatId, 'مفيش كيبورد متظبط. اكتب: «كيبورد زر1 | زر2 | زر3»');
    return sendMessage(env, chatId, `⌨️ الكيبورد الحالي:\n${escapeHtml(row.rows)}`);
  }
  if (['كيبورد مسح', 'مسح الكيبورد'].includes(raw)) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    // '-' = الكيبورد الافتراضي مقفول في الجروب ده (مش بنمسح الصف عشان مايرجعش).
    await w(env, "INSERT OR REPLACE INTO keyboards (chat_id, rows, at) VALUES (?, '-', ?)", [chatId, iso()]);
    dropKeyboard(env, chatId);
    return sendMessage(env, chatId, '⌨️ شلت الكيبورد.', { reply_markup: { remove_keyboard: true } });
  }
  const add = raw.match(/^كيبورد\s+([\s\S]+)$/);
  if (add) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    const rows = afterWords(message, 1).split('|').map((s) => s.trim()).filter(Boolean).slice(0, 3);
    if (!rows.length) return sendMessage(env, chatId, 'الصيغة: «كيبورد زر1 | زر2 | زر3»');
    const keyboard = rows.map((label) => [{ text: label.slice(0, 30) }]);
    await w(env, 'INSERT OR REPLACE INTO keyboards (chat_id, rows, at) VALUES (?, ?, ?)', [chatId, rows.join(' | '), iso()]);
    dropKeyboard(env, chatId);
    return sendMessage(env, chatId, '⌨️ الكيبورد اتظبط.', { reply_markup: { keyboard, resize_keyboard: true } });
  }
  return false;
}

// ======================= ٩) جنسي =======================
async function genderCommand(env, message, raw) {
  const chatId = message.chat.id;
  const user = message.from || {};
  const set = raw.match(/^تحديد جنسي\s+(ولد|بنت|ولادة|بنتا)$/);
  if (set) {
    const gender = set[1].startsWith('ولد') ? 'male' : 'female';
    await w(env, 'INSERT OR REPLACE INTO genders (chat_id, user_id, gender, at) VALUES (?, ?, ?, ?)', [chatId, user.id, gender, iso()]);
    return sendMessage(env, chatId, gender === 'male' ? '✅ سجلتك ولد.' : '✅ سجلتك بنت.');
  }
  if (raw === 'حذف جنسي') {
    await w(env, 'DELETE FROM genders WHERE chat_id = ? AND user_id = ?', [chatId, user.id]);
    return sendMessage(env, chatId, '🗑 شلت تحديد الجنس بتاعك.');
  }
  if (raw === 'جنسي' || raw === 'جنسه') {
    const target = raw === 'جنسه' ? await targetOf(env, message, '') : user;
    const who = target || user;
    const row = await one(env, 'SELECT gender FROM genders WHERE chat_id = ? AND user_id = ?', [chatId, who.id]);
    if (!row) return sendMessage(env, chatId, `${escapeHtml(displayName(who))}: مش محدد.`);
    return sendMessage(env, chatId, `${escapeHtml(displayName(who))}: ${row.gender === 'male' ? 'ولد 👦' : 'بنت 👧'}`);
  }
  return false;
}

// كيبورد الجروب: بيتقرا مرة ويتكاش، وأي كتابة بتفضّي الكاش.
const keyboardCache = new Map();
const KEYBOARD_TTL = 60 * 1000;

function dropKeyboard(env, chatId) {
  forgetRow(env, 'keyboards');
  keyboardCache.delete(String(chatId));
}

// ٢٠٢٦-١٢-٢٩ · كيبورد افتراضي زي دارك: الالعاب · كروتي · نقاطي · مسح الكيبورد.
// الأدمن يقدر يشيله بـ«مسح الكيبورد» (بنخزّن '-' عشان مايرجعش لوحده).
// ٢٠٢٦-١٢-٢٩ · طلب محمد: مفيش كيبورد ثابت خالص — لا افتراضي ولا قايمة تحت خانة الكتابة.
const DEFAULT_KEYS = [];

async function keyboardRows(env, chatId) {
  const id = Number(chatId);
  if (!Number.isFinite(id) || id > 0) return null; // الجروبات بس، مش الخاص
  const key = String(chatId);
  const hit = keyboardCache.get(key);
  if (hit && Date.now() - hit.at < KEYBOARD_TTL) return hit.rows;
  const pre = prefetchedRow(env, 'keyboards');
  const row = pre !== undefined ? pre : await one(env, 'SELECT rows FROM keyboards WHERE chat_id = ?', [chatId]);
  let rows;
  if (row && String(row.rows) === '-') rows = null; // اتشال بطلب الأدمن
  else if (row?.rows) rows = String(row.rows).split('|').map((x) => x.trim()).filter(Boolean).slice(0, 4);
  else rows = null; // مفيش افتراضي — الكيبورد بيظهر بس لو المشرف ظبطه
  keyboardCache.set(key, { rows, at: Date.now() });
  if (keyboardCache.size > 500) keyboardCache.clear();
  return rows;
}

// tg.js بيستخدم المزوّد ده على كل sendMessage من غير reply_markup.
// جروبات لسه شايلين كيبورد قديم ومقدرناش نبعتلها رسالة مسح (بوت مش عضو أو جروب كبير):
// أول رسالة بتبعتها هناك بتشيله، من غير أي بوست زيادة.
const KB_CLEAR_ONCE = new Set([-5235880963, -1005763170680, -1004316047539, -2073945976264]);

setKeyboardProvider(async (env, chatId) => {
  const rows = await keyboardRows(env, chatId);
  if (rows) return rows.map((label) => [{ text: label }]);
  if (KB_CLEAR_ONCE.has(Number(chatId))) return 'clear';
  return null;
});

// ======================= ١٠) متفاعلين =======================
async function interactionCommand(env, message, raw, admin, settings) {
  const chatId = message.chat.id;
  const extras = extrasOf(settings);
  if (raw === 'اخفاء منشن التفاعل' || raw === 'اظهار منشن التفاعل') {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    const mentionOn = raw.startsWith('اظهار');
    await saveExtras(env, chatId, settings, { interaction: { ...extras.interaction, mention: mentionOn } });
    return sendMessage(env, chatId, mentionOn ? '🔔 منشن المتفاعلين رجع.' : '🔕 منشن المتفاعلين اتخفي.');
  }
  if (raw === 'متفاعلين' || raw === 'توب المتفاعلين' || raw === 'المتفاعلين') {
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const rows = await q(
      env,
      'SELECT user_id, COUNT(*) AS n FROM msg_log WHERE chat_id = ? AND at >= ? AND user_id IS NOT NULL GROUP BY user_id ORDER BY n DESC LIMIT 10',
      [String(chatId), since],
    );
    if (!rows.length) return sendMessage(env, chatId, 'لسه مفيش تفاعل مسجل في آخر أسبوع.');
    const lines = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const who = await one(env, 'SELECT first_name FROM members WHERE chat_id = ? AND user_id = ?', [chatId, r.user_id]);
      const name = who?.first_name || `عضو ${r.user_id}`;
      const label = extras.interaction.mention ? mention(r.user_id, name) : escapeHtml(name);
      lines.push(`${ar(i + 1)}. ${label} — ${ar(r.n)} رسالة`);
    }
    return sendMessage(env, chatId, `🔥 <b>المتفاعلين آخر أسبوع</b>\n${lines.join('\n')}`);
  }
  return false;
}

// ======================= ١١) لايك ايدي =======================
export async function likeCount(env, chatId, userId) {
  const row = await one(env, 'SELECT likes FROM id_likes WHERE chat_id = ? AND user_id = ?', [String(chatId), userId]);
  return Number(row?.likes) || 0;
}

export async function likeCallback(env, cq) {
  const data = String(cq.data || '');
  const m = data.match(/^wl:(-?\d+):(\d+)$/);
  if (!m) return false;
  const chatId = Number(m[1]);
  const target = Number(m[2]);
  if (cq.from?.id === target) {
    await answerCallback(env, cq.id, 'متقدرش تعمل لايك لنفسك 🙂');
    return true;
  }
  await w(env, 'INSERT INTO id_likes (chat_id, user_id, likes) VALUES (?, ?, 1) ON CONFLICT(chat_id, user_id) DO UPDATE SET likes = id_likes.likes + 1', [String(chatId), target]);
  const likes = await likeCount(env, chatId, target);
  await answerCallback(env, cq.id, `❤️ ${ar(likes)}`);
  return true;
}

// ======================= ١٢) كليشه =======================
async function clicheCommand(env, message, raw, admin) {
  const chatId = message.chat.id;
  const set = raw.match(/^كليشه\s+(عضو|مشرف)$/);
  const show = raw.match(/^(العضو المثالي|المشرف المثالي)$/);
  if (set) {
    if (!admin) return sendMessage(env, chatId, 'الأمر ده للمشرفين بس.');
    const kind = set[1] === 'عضو' ? 'member' : 'admin';
    const target = message.reply_to_message?.from || null;
    const photo = message.reply_to_message?.photo?.at(-1)?.file_id || null;
    const text = (message.reply_to_message?.caption || message.reply_to_message?.text || '').slice(0, 400);
    if (!photo && !text) return sendMessage(env, chatId, 'اعملي رد على صورة أو رسالة واكتب «كليشه عضو» أو «كليشه مشرف».');
    await w(env, 'INSERT OR REPLACE INTO cliches (chat_id, kind, user_id, photo, text, label, url, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      chatId, kind, target?.id || null, photo, text, kind === 'member' ? 'عضو مثالي ⭐' : 'مشرف مثالي 🛡', null, iso(),
    ]);
    return sendMessage(env, chatId, `✅ كليشه ${kind === 'member' ? 'العضو' : 'المشرف'} اتظبطت.`);
  }
  if (show) {
    const kind = show[1] === 'العضو المثالي' ? 'member' : 'admin';
    const row = await one(env, 'SELECT photo, text, label FROM cliches WHERE chat_id = ? AND kind = ?', [chatId, kind]);
    if (!row) return sendMessage(env, chatId, 'مفيش كليشه متظبطة لسه.');
    const caption = `🏅 <b>${escapeHtml(row.label || '')}</b>\n${escapeHtml(row.text || '')}`;
    if (row.photo) return sendPhoto(env, chatId, row.photo, caption);
    return sendMessage(env, chatId, caption);
  }
  return false;
}

// ======================= التوجيه =======================

/** أوامر المميزات الجديدة. بيرجع true لو اتنفّذ. */
export async function handleExtrasCommand(env, message, ctx) {
  const raw = String(ctx?.raw || '').trim();
  if (!raw) return false;
  const admin = Boolean(ctx?.admin);
  const settings = ctx?.settings;
  const chatId = message.chat.id;

  const handlers = [
    () => editGuardToggle(env, message, raw, admin, settings),
    () => reasonsToggle(env, message, raw, admin, settings),
    () => wordCommand(env, message, raw, admin),
    () => channelCommand(env, message, raw, admin, settings),
    () => (/^برنت(\s|$)/.test(raw) ? printCommand(env, message, raw, admin) : false),
    () => pornCommand(env, message, raw, admin, settings),
    () => replyCommand(env, message, raw, admin, settings),
    () => specialCommand(env, message, raw, admin),
    () => inlineCommand(env, message, raw, admin),
    () => keyboardCommand(env, message, raw, admin),
    () => genderCommand(env, message, raw),
    () => interactionCommand(env, message, raw, admin, settings),
    () => clicheCommand(env, message, raw, admin),
  ];
  for (const handler of handlers) {
    const res = await handler();
    if (res) return true;
  }
  void chatId;
  return false;
}

/**
 * اللي بيشتغل على أي رسالة عادية: ردود مكتوبة، رد انلاين، منعه، كيبورد.
 * بيرجع true لو الرسالة اتعالجت.
 */
export async function handleExtrasMessage(env, message, settings) {
  const chatId = message.chat.id;
  const user = message.from;
  const text = String(message.text || '').trim();
  if (!text || !user || user.is_bot) return false;
  const extras = extrasOf(settings);
  const norm = normalise(text);

  // الرد الجاي بعد «اضف ردي»
  const pending = await takePending(env, chatId, user.id, 'my');
  if (pending) {
    const keyword = normalise(displayName(user));
    if (!keyword) return false;
    await w(env, 'INSERT OR REPLACE INTO custom_replies (chat_id, keyword, user_id, text, at) VALUES (?, ?, ?, ?, ?)', [
      chatId, keyword, user.id, text.slice(0, 300), iso(),
    ]);
    dropReplyCache(env, chatId);
    await sendMessage(env, chatId, `✅ ردك اتسجل على كلمة «${escapeHtml(displayName(user))}».`);
    return true;
  }

  // منعه: كلمة ممنوعة على العضو ده
  const banned = isOwner(env, user?.id) ? null : await bannedWordHit(env, chatId, user, text);
  if (banned) {
    await deleteMessage(env, chatId, message.message_id).catch(() => {});
    await sendMessage(env, chatId, `🚫 ${mention(user.id, displayName(user))}، الكلمة دي ممنوعة عليك هنا.`).catch(() => {});
    return true;
  }

  if (norm.split(' ').length < 2) {
    // كلمة واحدة: ممكن تكون رد مميز/انلاين/رد عضو
  }

  const tables = await replyTables(env, chatId);
  const specialHit = tables.special.find((r) => r.keyword === norm) || tables.special.find((r) => norm.includes(r.keyword));
  if (specialHit) {
    const owner = await one(env, 'SELECT user_id FROM custom_replies WHERE chat_id = ? AND keyword = ?', [chatId, specialHit.keyword]);
    const body = owner ? `${specialHit.text} ${mention(owner.user_id, '')}`.trim() : specialHit.text;
    await sendMessage(env, chatId, escapeHtml(body).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
    return true;
  }

  const inline = tables.inline.find((r) => norm.includes(r.keyword));
  if (inline) {
    // 2026-12-29 · الصفوف القديمة اللي اتسجلت بـ«اتفضل 👇» بتتعرض باسم الزرار بدل السطر الفاضي.
    const inlineText = !inline.text || inline.text === 'اتفضل 👇' ? `🔗 ${inline.label} 👇` : inline.text;
    await sendMessage(env, chatId, escapeHtml(inlineText), {
      reply_markup: { inline_keyboard: [[{ text: inline.label, url: inline.url }]] },
    });
    return true;
  }

  if (extras.replies.member_replies) {
    const own = tables.custom.find((r) => r.user_id !== user.id && norm.includes(r.keyword));
    if (own) {
      const label = `${escapeHtml(own.text)}\n${mention(own.user_id, own.keyword)}`;
      if (extras.replies.with_photo) {
        const photo = await call(env, 'getUserProfilePhotos', { user_id: own.user_id, limit: 1 }).catch(() => null);
        const fileId = photo?.result?.photos?.[0]?.at(-1)?.file_id;
        if (fileId) {
          const sent = await sendPhoto(env, chatId, fileId, label).catch(() => null);
          if (sent?.ok) return true;
        }
      }
      await sendMessage(env, chatId, label);
      return true;
    }
  }
  return false;
}

/** أزرار مانع الإباحي. */
export async function extrasCallback(env, cq) {
  const data = String(cq.data || '');
  if (await likeCallback(env, cq)) return true;
  const m = data.match(/^pw:(ok|clr):(-?\d+):(\d+)$/);
  if (!m) return false;
  const [, kind, chatId, userId] = m;
  const role = await call(env, 'getChatMember', { chat_id: Number(chatId), user_id: cq.from.id }).catch(() => null);
  const status = role?.result?.status;
  if (!['creator', 'administrator'].includes(status)) {
    await answerCallback(env, cq.id, 'ده للمشرفين بس');
    return true;
  }
  const key = `porn:${chatId}:${userId}`;
  if (kind === 'ok') {
    await w(env, 'DELETE FROM state WHERE key = ?', [key]);
    await answerCallback(env, cq.id, 'تمام، مسحت التحذير');
  } else {
    await w(env, 'DELETE FROM state WHERE key = ?', [key]);
    await answerCallback(env, cq.id, 'مسحت كل انذاراته');
  }
  if (cq.message?.message_id) {
    await editMessage(env, cq.message.chat.id, cq.message.message_id, '✅ اتظبط من المشرف.').catch(() => {});
  }
  return true;
}
