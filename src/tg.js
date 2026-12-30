import { isOwner } from './owner.js';
import { stripRefs } from './text.js';
// Telegram Bot API client — thin, no dependencies.
const BASE = 'https://api.telegram.org';

// سطر المراجع بتاع الـAI بيتشال من أي نص خارج لتليجرام — شبكة أمان واحدة لكل المسارات.
function stripMarkdown(s) {
  return String(s)
    .replace(/\*\*([^*]+)\*\*/g, '$1') // **عريض**
    .replace(/(^|\s)[*_]{1,2}([^*_]+)[*_]{1,2}(?=\s|$)/g, '$1$2')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 $2')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function withoutRefs(payload) {
  const out = { ...payload };
  for (const key of ['text', 'caption', 'question']) {
    if (typeof out[key] === 'string') out[key] = stripMarkdown(stripRefs(out[key]));
  }
  return out;
}

// كيبورد الجروب («كيبورد زر١ | زر٢»): أي رسالة نص عادية بتاخده لو مفيش زراير inline،
// عشان الأزرار تفضل ظاهرة تحت خانة الكتابة زي ما العضو ظبطها.
let keyboardProvider = null;

export function setKeyboardProvider(fn) {
  keyboardProvider = fn;
}

// 2026-12-29 · طلب محمد: ألوان أزرار الألعاب (success/primary/danger بس).
export function styleKeyboard(markup) {
  const kb = markup?.inline_keyboard;
  if (!Array.isArray(kb)) return markup;
  const pick = (label) => {
    if (/ازاي|إزاي|الغاء|إلغاء|انهاء|إنهاء|اقفل|إقفال|خروج|وقف/i.test(label)) return 'danger';
    if (/احصائ|إحصائ|معلومات|توب|ترتيب|قائمه|قائمة|نتيج|شارك/i.test(label)) return 'primary';
    return 'success';
  };
  return {
    ...markup,
    inline_keyboard: kb.map((row) => (Array.isArray(row) ? row : [row]).map((b) => (b && b.text && !b.style ? { ...b, style: pick(String(b.text)) } : b))),
  };
}

export async function call(env, method, payload = {}) {
  let outgoing = withoutRefs(payload);
  if (outgoing.reply_markup?.inline_keyboard) outgoing = { ...outgoing, reply_markup: styleKeyboard(outgoing.reply_markup) };
  if (method === 'sendMessage' && !outgoing.reply_markup && keyboardProvider) {
    const keyboard = await keyboardProvider(env, outgoing.chat_id).catch(() => null);
    // 'clear' = الجروب ده لسه شايل كيبورد قديم: أول رسالة بتشيله بدل ما نبعت بوست زيادة.
    if (keyboard === 'clear') outgoing = { ...outgoing, reply_markup: { remove_keyboard: true } };
    else if (keyboard) outgoing = { ...outgoing, reply_markup: { keyboard, resize_keyboard: true } };
  }
  // 2026-12-30 · نعلّم لحظة ما هنبدأ نكلم تيليجرام — الفرق بينها وبين __tSend
  // هو تكلفة تيليجرام نفسها، والباقي شغلنا.
  if (env.__t0 && !env.__tPre && (method === 'sendMessage' || method === 'sendPhoto' || method === 'editMessageText')) {
    env.__tPre = Date.now();
  }
  const tgT = env.__t0 ? Date.now() : 0;
  const res = await fetch(`${BASE}/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(outgoing),
  }).catch((e) => ({ ok: false, json: async () => ({ ok: false, description: String(e) }) }));
  // 2026-12-30 · تشخيص: عدد نداءات تيليجرام وزمنها (شبكة) لكل رسالة.
  if (tgT) {
    env.__tgN = (env.__tgN || 0) + 1;
    env.__tgMs = (env.__tgMs || 0) + (Date.now() - tgT);
  }

  let body;
  try {
    body = await res.json();
  } catch {
    return { ok: false, error: 'bad_json' };
  }
  if (body.ok) {
    // 2026-12-29 · سجل رسايل البوت في الجروبات عشان «مسح رسايلي» (مش بيأثر على الإرسال).
    // 2026-12-29 · بنسجّل من نتيجة تيليجرام نفسها (result.chat.id) مش من payload —
    // كروت الصور بتتبعت بـFormData فـpayload.chat_id مش موجود، وكانت بتفلت من السجل.
    const resChat = body.result?.chat?.id;
    if ((method === 'sendMessage' || method === 'sendPhoto' || method === 'sendVideo' || method === 'sendDocument')
        && Number(resChat) < 0 && body.result?.message_id) {
      try {
        // 2026-12-30 · أول لحظة بيرد فيها البوت = اللي المستخدم بيحسها.
        if (env.__t0 && !env.__tSend && (method === 'sendMessage' || method === 'sendPhoto' || method === 'editMessageText')) {
          env.__tSend = Date.now();
        }
        const { logBotMessage } = await import('./botlog.js');
        await logBotMessage(env, resChat, body.result.message_id, String(body.result.caption || body.result.text || ''));
      } catch { /* السجل مش حرج */ }
    }
    return body;
  }

  const description = body.description || 'unknown';
  // Benign: nothing to do, not a failure of the feature.
  if (/message is not modified/i.test(description)) return { ok: true, ignored: true };
  // 2026-12-30 · تيليجرام بيقول استنى قد إيه في retry_after — بنمرّره عشان نستنى بالظبط.
  return { ok: false, error: description, code: body.error_code, retry_after: body.parameters?.retry_after ?? null };
}

/** استفتاء/كويز حقيقي في تيليجرام. */
export const sendPoll = (env, chat_id, question, options, extra = {}) =>
  call(env, 'sendPoll', { chat_id, question, options, ...extra });

export const sendMessage = (env, chat_id, text, extra = {}) =>
  call(env, 'sendMessage', { chat_id, text, parse_mode: 'HTML', ...extra });

export const editMessage = (env, chat_id, message_id, text, extra = {}) =>
  call(env, 'editMessageText', { chat_id, message_id, text, parse_mode: 'HTML', ...extra });

export async function sendPhoto(env, chat_id, photo, caption, reply_markup) {
  const form = new FormData();
  form.append('chat_id', String(chat_id));
  if (typeof photo === 'string') form.append('photo', photo);
  else form.append('photo', new Blob([photo], { type: 'image/png' }), 'card.png');
  if (caption) {
    form.append('caption', stripRefs(caption));
    form.append('parse_mode', 'HTML');
  }
  if (reply_markup) form.append('reply_markup', JSON.stringify(styleKeyboard(reply_markup)));

  const res = await fetch(`${BASE}/bot${env.BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form }).catch(
    (e) => ({ ok: false, json: async () => ({ ok: false, description: String(e) }) }),
  );
  let body;
  try {
    body = await res.json();
  } catch {
    return { ok: false, error: 'bad_json' };
  }
  if (body.ok) {
    // 2026-12-29 · سجل رسايل البوت: sendPhoto مش بيمر على call() فكانت الكروت بتفلت من «مسح رسايلي».
    const cid = body.result?.chat?.id;
    if (Number(cid) < 0 && body.result?.message_id) {
      try {
        const { logBotMessage } = await import('./botlog.js');
        await logBotMessage(env, cid, body.result.message_id, String(body.result.caption || caption || ''));
      } catch { /* السجل مش حرج */ }
    }
    return body;
  }
  return { ok: false, error: body.description || 'unknown', code: body.error_code };
}

export const editCaption = (env, chat_id, message_id, caption, extra = {}) =>
  call(env, 'editMessageCaption', { chat_id, message_id, caption, parse_mode: 'HTML', ...extra });

export async function sendVoice(env, chat_id, bytes, extra = {}) {
  const { mime = 'audio/ogg', filename = 'voice.ogg', ...rest } = extra;
  const form = new FormData();
  form.append('chat_id', String(chat_id));
  form.append('voice', new Blob([bytes], { type: mime }), filename);
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined && v !== null) form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  const res = await fetch(`${BASE}/bot${env.BOT_TOKEN}/sendVoice`, { method: 'POST', body: form }).catch(() => null);
  if (!res) return { ok: false, error: 'network' };
  const body = await res.json().catch(() => ({ ok: false }));
  return body.ok ? body : { ok: false, error: body.description || 'failed' };
}

export const sendAudio = (env, chat_id, audio, caption) =>
  call(env, 'sendAudio', { chat_id, audio, caption, parse_mode: 'HTML' });

/** ملف صوت من بايتات (MP3 مثلاً) — بيشتغل في تيليجرام وبيبان معاه وقته. */
export async function sendAudioBytes(env, chat_id, bytes, extra = {}) {
  const { mime = 'audio/mpeg', filename = 'voice.mp3', ...rest } = extra;
  const form = new FormData();
  form.append('chat_id', String(chat_id));
  form.append('audio', new Blob([bytes], { type: mime }), filename);
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined && v !== null) form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  const res = await fetch(`${BASE}/bot${env.BOT_TOKEN}/sendAudio`, { method: 'POST', body: form }).catch(() => null);
  if (!res) return { ok: false, error: 'network' };
  const body = await res.json().catch(() => ({ ok: false }));
  return body.ok ? body : { ok: false, error: body.description || 'failed' };
}

export const deleteMessage = (env, chat_id, message_id) =>
  call(env, 'deleteMessage', { chat_id, message_id });

// مسح جماعي: تيليجرام بيقبل لحد ١٠٠ آي دي في النداء الواحد.
export const deleteMessages = (env, chat_id, message_ids) =>
  call(env, 'deleteMessages', { chat_id, message_ids });

// 2026-12-29 · محمد: البوب-أب لازم يبقى في نص الشاشة (show_alert) — الدالة كانت بتهمل
// الخيار الرابع فكل الـalerts كانت toast فوق ومش باينة.
export const answerCallback = (env, id, text, opts = {}) =>
  call(env, 'answerCallbackQuery', { callback_query_id: id, text, ...(opts?.show_alert ? { show_alert: true } : {}) }).catch(() => ({ ok: true }));

// 2026-12-28 · حماية صريحة: البوت عمره ما يكتم/يحظر/يطرد صاحب البوت أو نفسه،
// حتى لو أمر أو فلتر تلقائي حاول.
export const restrictMember = (env, chat_id, user_id, permissions) =>
  (isOwner(env, user_id) ? Promise.resolve({ ok: false, description: 'صاحب البوت محمي' }) : call(env, 'restrictChatMember', { chat_id, user_id, permissions }));

export const banMember = (env, chat_id, user_id) =>
  (isOwner(env, user_id) ? Promise.resolve({ ok: false, description: 'صاحب البوت محمي' }) : call(env, 'banChatMember', { chat_id, user_id }));

export const unbanMember = (env, chat_id, user_id) =>
  call(env, 'unbanChatMember', { chat_id, user_id, only_if_banned: true });

/** يقفل أو يفتح الكتابة للكل في الجروب (الأدمن بيفضل يكتب). */
export const setChatPermissions = (env, chat_id, canSend) =>
  call(env, 'setChatPermissions', {
    chat_id,
    permissions: canSend
      ? {
          can_send_messages: true,
          can_send_audios: true,
          can_send_documents: true,
          can_send_photos: true,
          can_send_videos: true,
          can_send_polls: true,
          can_send_other_messages: true,
          can_add_web_page_previews: true,
        }
      : { can_send_messages: false },
  });

export const kickMember = async (env, chat_id, user_id) => {
  const ban = await banMember(env, chat_id, user_id);
  // لو الحظر فشل، الطرد فشل — منرجّعش نجاح كدب
  if (!ban?.ok) return ban;
  return unbanMember(env, chat_id, user_id);
};

export const getChatMember = (env, chat_id, user_id) =>
  call(env, 'getChatMember', { chat_id, user_id });

/** يرفع عضو مشرف بصلاحيات محددة (مش صلاحيات كاملة). */
export const promoteMember = (env, chat_id, user_id, rights = {}) =>
  call(env, 'promoteChatMember', { chat_id, user_id, ...rights });

/** ينزّل مشرف لعضو عادي. */
export const demoteMember = (env, chat_id, user_id) =>
  call(env, 'promoteChatMember', {
    chat_id,
    user_id,
    can_manage_chat: false,
    can_delete_messages: false,
    can_manage_video_chats: false,
    can_restrict_members: false,
    can_promote_members: false,
    can_change_info: false,
    can_invite_users: false,
    can_pin_messages: false,
    can_manage_topics: false,
  });

/** صور بروفايل العضو — بيرجع أكبر مقاس كـfile_id أو null. */
export async function userPhotoFileId(env, user_id) {
  const res = await call(env, 'getUserProfilePhotos', { user_id, limit: 1 });
  if (!res?.ok) return null;
  const sizes = res.result?.photos?.[0];
  if (!Array.isArray(sizes) || !sizes.length) return null;
  return sizes[sizes.length - 1].file_id || null;
}

export const pinMessage = (env, chat_id, message_id, notify = false) =>
  call(env, 'pinChatMessage', { chat_id, message_id, disable_notification: !notify });

export const unpinMessage = (env, chat_id, message_id) =>
  call(env, 'unpinChatMessage', { chat_id, message_id });

export const getChat = (env, chat_id) => call(env, 'getChat', { chat_id });

export const leaveChat = (env, chat_id) => call(env, 'leaveChat', { chat_id });

export const getMe = (env) => call(env, 'getMe');

export const approveJoinRequest = (env, chat_id, user_id) =>
  call(env, 'approveChatJoinRequest', { chat_id, user_id });

export const declineJoinRequest = (env, chat_id, user_id) =>
  call(env, 'declineChatJoinRequest', { chat_id, user_id });

export const setWebhook = (env, url, secret) =>
  call(env, 'setWebhook', {
    url,
    secret_token: secret,
    allowed_updates: ['message', 'edited_message', 'callback_query', 'my_chat_member', 'chat_join_request', 'chat_member', 'message_reaction'],
    drop_pending_updates: true,
  });

export const getWebhookInfo = (env) => call(env, 'getWebhookInfo');

export const MUTE_PERMISSIONS = {
  can_send_messages: false,
  can_send_audios: false,
  can_send_documents: false,
  can_send_photos: false,
  can_send_videos: false,
  can_send_video_notes: false,
  can_send_voice_notes: false,
  can_send_polls: false,
  can_send_other_messages: false,
  can_add_web_page_previews: false,
  can_change_info: false,
  can_invite_users: false,
  can_pin_messages: false,
};

export const FREE_PERMISSIONS = {
  can_send_messages: true,
  can_send_audios: true,
  can_send_documents: true,
  can_send_photos: true,
  can_send_videos: true,
  can_send_video_notes: true,
  can_send_voice_notes: true,
  can_send_polls: true,
  can_send_other_messages: true,
  can_add_web_page_previews: true,
  can_change_info: false,
  can_invite_users: true,
  can_pin_messages: false,
};

// الحقول اللي setChatPermissions بيفهمها (مش كل اللي getChat بيرجّعه).
const PERM_KEYS = [
  'can_send_messages', 'can_send_audios', 'can_send_documents', 'can_send_photos', 'can_send_videos',
  'can_send_video_notes', 'can_send_voice_notes', 'can_send_polls', 'can_send_other_messages',
  'can_add_web_page_previews', 'can_change_info', 'can_invite_users', 'can_pin_messages', 'can_manage_topics',
];

/** صورة كاملة من صلاحيات الجروب دلوقتي. */
export async function chatPermissions(env, chat_id) {
  const res = await call(env, 'getChat', { chat_id });
  const perms = res?.result?.permissions;
  if (!perms) return null;
  const out = {};
  for (const key of PERM_KEYS) if (key in perms) out[key] = Boolean(perms[key]);
  return Object.keys(out).length ? out : null;
}

/** بيرجّع الصلاحيات زي ما كانت بالحرف. لو مفيش صورة، بيفتح الكتابة بس. */
export async function restoreChatPermissions(env, chat_id, snapshot) {
  if (!snapshot || !Object.keys(snapshot).length) {
    return call(env, 'setChatPermissions', { chat_id, permissions: { can_send_messages: true } });
  }
  return call(env, 'setChatPermissions', { chat_id, permissions: snapshot });
}
