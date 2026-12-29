// The protection engine: decides whether a message breaks a lock, and applies the penalty.
import { deleteMessage, restrictMember, banMember, kickMember, sendMessage, MUTE_PERMISSIONS } from './tg.js';
import { containsBadWord, displayName, hasLink, hasMention, isForwarded, mediaKind, messageText } from './text.js';
import { first, run, warningsFor, setWarnings, forgetRow, prefetchedRow } from './store.js';
import { violationNote as voiceViolation } from './voice.js';

// Flood window kept in isolate memory: cheap, and a missed window is not dangerous.
const recent = new Map(); // key -> [timestamps]
// 2026-12-27 · الاحتياطي لو الإعدادات مش موجودة: ٨ في ١٠ ثواني — نفس افتراضي
// settings.flood، والفرق إن ده آخر خط دفاع في الكود مش القيمة اللي بيتحكم بيها.
const FLOOD_WINDOW_MS = 10_000;
const FLOOD_MAX = 8;

// النافذة السريعة في الذاكرة (رخيصة، وضياعها مش خطر)، والعدّاد والإنذار في D1:
// كتابة واحدة لكل عضو كل 5 ثواني بالكتير، عشان ميزانية الكتابة تفضل للعقوبات نفسها.
const FLOOD_FLUSH_MS = 5_000;
const pendingFlood = new Map(); // chat:user -> { chatId, userId, hits, violations, firstAt, at }

export function resetFlood() {
  recent.clear();
  pendingFlood.clear();
}

/**
 * بيسجل رسالة فوق الحد: بتتجمع في الذاكرة وبتتكتب في D1 كل 5 ثواني بالكتير.
 * لو الأيزوليت اتمسح، أقصى اللي بيضيع هو كام رسالة في العدّاد — مش العقوبة.
 */
export async function recordFlood(env, chatId, userId, { now = Date.now(), violation = true } = {}) {
  const key = `${chatId}:${userId}`;
  const row = pendingFlood.get(key) || { chatId, userId, hits: 0, violations: 0, firstAt: now, at: 0 };
  row.hits += 1;
  if (violation) row.violations += 1;
  pendingFlood.set(key, row);
  if (pendingFlood.size > 2000) pendingFlood.clear(); // حد للذاكرة في أيزوليت مزدحم
  if (now - row.at < FLOOD_FLUSH_MS) return false;
  const hits = row.hits;
  const violations = row.violations;
  row.hits = 0;
  row.violations = 0;
  row.at = now;
  await run(
    env,
    `INSERT INTO flood_counters (chat_id, user_id, hits, violations, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET
       hits = flood_counters.hits + excluded.hits,
       violations = flood_counters.violations + excluded.violations,
       last_at = excluded.last_at`,
    [chatId, userId, hits, violations, new Date(row.firstAt).toISOString(), new Date(now).toISOString()],
  );
  return true;
}

export function isFlooding(key, now = Date.now(), { max = FLOOD_MAX, windowMs = FLOOD_WINDOW_MS } = {}) {
  const limit = Number(max) > 0 ? Number(max) : FLOOD_MAX;
  const span = Number(windowMs) > 0 ? Number(windowMs) : FLOOD_WINDOW_MS;
  const list = (recent.get(key) || []).filter((t) => now - t < span);
  list.push(now);
  recent.set(key, list);
  if (recent.size > 5000) recent.clear(); // bound memory on a busy isolate
  return list.length > limit;
}

/**
 * Every lock the message breaks. Pure: no network, no storage, so it is testable.
 */
export function violationsFor(message, settings, { flood = false } = {}) {
  const found = [];
  if (!message || !settings) return found;
  const locks = settings.locks || {};
  const text = messageText(message);
  const entities = message.entities || message.caption_entities || [];

  if (locks.links && hasLink(text, entities)) found.push({ type: 'links', reason: 'لينك' });
  if (locks.forwards && isForwarded(message)) found.push({ type: 'forwards', reason: 'رسالة محوّلة' });
  if (locks.mentions && hasMention(text, entities)) found.push({ type: 'mentions', reason: 'منشن' });
  if (locks.words) {
    const word = containsBadWord(text, settings, false);
    if (word) found.push({ type: 'words', reason: `كلمة ممنوعة (${word})` });
  }

  const kind = mediaKind(message);
  if (locks.media && kind && kind !== 'sticker' && kind !== 'animation') {
    found.push({ type: 'media', reason: 'ميديا' });
  }
  if (locks.stickers && kind === 'sticker') found.push({ type: 'stickers', reason: 'ملصق' });
  if (locks.gifs && kind === 'animation') found.push({ type: 'gifs', reason: 'متحركة' });
  if (locks.flood && flood) found.push({ type: 'flood', reason: 'تكرار' });

  return found;
}

export async function isMuted(env, chatId, userId) {
  // 2026-12-30 · لو الصف اتجاب في دفعة الرسالة، منعملش استعلام تاني.
  const cached = prefetchedRow(env, 'mutes');
  const row = cached !== undefined
    ? cached
    : await first(env, 'SELECT mode, until FROM mutes WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  if (!row) return null;
  if (row.until && new Date(row.until).getTime() < Date.now()) {
    await run(env, 'DELETE FROM mutes WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
    return null;
  }
  return row;
}

export async function mute(env, chatId, userId, mode = 'delete', until = null) {
  forgetRow(env, 'mutes');
  await run(
    env,
    `INSERT INTO mutes (chat_id, user_id, mode, until) VALUES (?, ?, ?, ?)
     ON CONFLICT(chat_id, user_id) DO UPDATE SET mode = excluded.mode, until = excluded.until`,
    [chatId, userId, mode, until],
  );
  // الكتم بقى بيقيّد العضو في تيليجرام على طول (مش بس بيسجل في الداتابيز).
  return restrictMember(env, chatId, userId, MUTE_PERMISSIONS);
}

export async function unmute(env, chatId, userId) {
  await run(env, 'DELETE FROM mutes WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  return restrictMember(env, chatId, userId, { can_send_messages: true, can_send_audios: true, can_send_documents: true, can_send_photos: true, can_send_videos: true, can_send_polls: true, can_send_other_messages: true });
}

async function logAction(env, chatId, actor, action, target) {
  await run(env, 'INSERT INTO admin_log (chat_id, actor, action, target, at) VALUES (?, ?, ?, ?, ?)', [
    chatId,
    actor,
    action,
    target,
    new Date().toISOString(),
  ]);
}

/**
 * Apply the group's chosen penalty for a violation, then tell the group briefly.
 * Returns what happened, so tests can assert on it without the network.
 */
export async function punish(env, message, settings, violation, { actor = 0 } = {}) {
  const chatId = message.chat.id;
  const user = message.from || {};
  const penalty = settings.penalty || 'delete';
  const steps = [];

  if (message.message_id) {
    await deleteMessage(env, chatId, message.message_id);
    steps.push('delete');
  }

  if (penalty === 'warn') {
    const before = await warningsFor(env, chatId, user.id);
    const after = before + 1;
    const limit = Number(settings.warn_limit || 3);
    await setWarnings(env, chatId, user.id, after);
    if (after >= limit) {
      const action = settings.warn_action || 'kick';
      if (action === 'ban') await banMember(env, chatId, user.id);
      else if (action === 'mute') await mute(env, chatId, user.id, 'restrict');
      else await kickMember(env, chatId, user.id);
      await setWarnings(env, chatId, user.id, 0);
      steps.push(`warn-limit:${action}`);
    } else {
      steps.push(`warn:${after}`);
    }
  } else if (penalty === 'mute') {
    await mute(env, chatId, user.id, 'delete');
    steps.push('mute');
  } else if (penalty === 'kick') {
    await kickMember(env, chatId, user.id);
    steps.push('kick');
  } else if (penalty === 'ban') {
    await banMember(env, chatId, user.id);
    steps.push('ban');
  }

  // التكرار: العدّاد بيتسجل في D1 (العقوبة نفسها بتتسجل في admin_log تحت).
  if (violation?.type === 'flood') await recordFlood(env, chatId, user.id || 0);

  await logAction(env, chatId, actor || user.id || 0, `auto:${violation.type}:${penalty}`, user.id || 0);
  return steps;
}

export function violationNote(violation, user, settings) {
  const who = displayName(user);
  const penalty = settings.penalty || 'delete';
  const label =
    penalty === 'delete' ? '' : penalty === 'warn' ? 'إنذار' : penalty === 'mute' ? 'اتكتم' : penalty === 'kick' ? 'اتطرد' : 'اتحظر';
  return voiceViolation(violation, who, label);
}

export async function announce(env, chatId, text) {
  return sendMessage(env, chatId, text);
}
