// حد تيليجرام نفسه، مش حد البوت: البوت بينزّل لحد 20 ميجا (getFile) ويبعت لحد 50 ميجا.
// القاعدة: لو الملف أكبر من 20 ميجا، البوت ما يحاولش ينزّله خالص — يقول اسمه وحجمه
// واللينك المباشر، ويشرح إن ده حد تيليجرام.
import { ar } from './voice.js';
import { escapeHtml } from './text.js';
import { sendMessage } from './tg.js';

export const DOWNLOAD_LIMIT = 20 * 1024 * 1024;
export const UPLOAD_LIMIT = 50 * 1024 * 1024;

/** الحجم بكلام الناس: «4٫2 ميجا» أو «963 كيلو»، بأرقام عربية-هندية. */
export function humanSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) {
    const mb = n / (1024 * 1024);
    return `${ar(mb.toFixed(mb >= 10 ? 0 : 1).replace('.', '٫'))} ميجا`;
  }
  if (n >= 1024) return `${ar(Math.round(n / 1024))} كيلو`;
  return `${ar(n)} بايت`;
}

const KINDS = [
  ['document', 'ملف'],
  ['video', 'فيديو'],
  ['audio', 'صوت'],
  ['voice', 'رسالة صوتية'],
  ['animation', 'صورة متحركة'],
  ['video_note', 'فيديو دايرة'],
];

/** تفاصيل أي ملف مبعوت في رسالة، أو null لو مفيش ملف. */
export function fileOf(message) {
  if (!message) return null;
  for (const [field, label] of KINDS) {
    const item = message[field];
    if (item && (item.file_id || item.file_unique_id)) {
      return {
        field,
        kind: label,
        file_id: item.file_id || null,
        size: Number(item.file_size || 0),
        name: item.file_name || null,
        mime: item.mime_type || null,
        duration: item.duration || null,
      };
    }
  }
  const biggest = message.photo?.[message.photo.length - 1];
  if (biggest?.file_id) {
    return { field: 'photo', kind: 'صورة', file_id: biggest.file_id, size: Number(biggest.file_size || 0), name: null, mime: 'image/jpeg', duration: null };
  }
  return null;
}

/** لينك الرسالة نفسها: جروب عام بلينك عادي، وجروب مقفول بلينك داخلي. */
export function messageLink(chat, messageId) {
  if (!chat || !messageId) return null;
  if (chat.username) return `https://t.me/${chat.username}/${messageId}`;
  const id = String(chat.id || '');
  if (chat.type === 'supergroup' && id.startsWith('-100')) return `https://t.me/c/${id.slice(4)}/${messageId}`;
  return null;
}

function title(info) {
  return info.name ? escapeHtml(info.name) : info.kind;
}

/**
 * رد البوت على ملف أكبر من الحد: الاسم والحجم واللينك، وسبب إنه مش هينزّله.
 * مفيش محاولة تنزيل، ومفيش وعد إنه هيعمل حاجة مستحيلة.
 */
export function tooBigNote(info, { chat, messageId } = {}) {
  const link = messageLink(chat, messageId);
  const lines = [
    `مش هقدر أنزّل ده يا صاحبي 🙏`,
    `${title(info)} — ${humanSize(info.size)}`,
    'حد تيليجرام نفسه: البوت ينزّل لحد 20 ميجا بس. مش عيب فيّا ولا فيك.',
  ];
  if (link) lines.push(`اللينك المباشر: ${link}`);
  else lines.push('افتح الرسالة من عندك ونزّلها على جهازك، أو ابعتها لنفسك في الرسائل المحفوظة.');
  return lines.join('\n');
}

/** رد مختصر للملف اللي في الحد: البوت شافه، بس مش بينزّله من غير سبب. */
export function withinLimitNote(info) {
  return `وصلني ${title(info)} — ${humanSize(info.size)}. ده جوه الحد (20 ميجا) وأقدر أستلمه.`;
}

/**
 * بيتنادى لأي رسالة فيها ملف. بيرد بس لما حد يطلب من البوت حاجة في الملف
 * (في الخاص دايمًا، وفي الجروب لما يرد على البوت أو يقول «نزّل»/«حمّل»).
 * بيرجع true لو رد، عشان اللي بعده ما يردش تاني.
 */
export async function handleFileMessage(env, message, { isPrivate = false, settings = null } = {}) {
  const info = fileOf(message);
  if (!info || !info.size) return false;

  const text = String(message.caption || message.text || '');
  const asked = /نزل|نزّل|حمل|حمّل|نفس اللينك|لينك/.test(text);
  const repliedToBot = Boolean(message.reply_to_message?.from?.is_bot);
  if (!isPrivate && !asked && !repliedToBot) return false;
  if (isPrivate && !asked && info.size <= DOWNLOAD_LIMIT) {
    // في الخاص بنشرح القاعدة مرة واحدة، وبعدها بنسكت.
    if (settings?.fileNoteSeen) return false;
  }

  const body = info.size > DOWNLOAD_LIMIT ? tooBigNote(info, { chat: message.chat, messageId: message.message_id }) : withinLimitNote(info);
  await sendMessage(env, message.chat.id, body, message.message_id ? { reply_to_message_id: message.message_id } : {});
  return true;
}
