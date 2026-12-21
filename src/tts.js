// صوت مصري: TTS مجاني من غير مفتاح (Google Translate TTS) — بيرجع MP3 جاهز.
import { call, sendVoice } from './tg.js';
import { VOICE_OGG } from './voice-clips.js';

const MAX = 190;

export function splitForTts(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return [];
  if (t.length <= MAX) return [t];
  const parts = [];
  let rest = t;
  while (rest.length > MAX) {
    let cut = rest.slice(0, MAX);
    const stop = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('،'), cut.lastIndexOf('؟'), cut.lastIndexOf('!'), cut.lastIndexOf(' '));
    const at = stop > MAX * 0.5 ? stop + 1 : MAX;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** بيرجع بايتات MP3 لنص عربي (بأول جزء بس لو طويل). */
export async function ttsMp3(text) {
  const parts = splitForTts(text);
  if (!parts.length) return null;
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=ar&q=${encodeURIComponent(parts[0])}`;
  const res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36' },
    signal: AbortSignal.timeout(12000),
  }).catch(() => null);
  if (!res || !res.ok || typeof res.arrayBuffer !== 'function') return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 2000) return null;
  return bytes;
}

/** بيفك base64 لمقطع صوتي جاهز. */
export function clipBytes(key) {
  const b64 = VOICE_OGG[key];
  if (!b64) return null;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** بيبعت المقطع الجاهز (صوت مصري مسجّل) لو موجود، وإلا TTS. */
export async function sendClip(env, chatId, key) {
  const bytes = clipBytes(key);
  if (bytes) {
    await call(env, 'sendChatAction', { chat_id: chatId, action: 'record_voice' }).catch(() => {});
    const sent = await sendVoice(env, chatId, bytes);
    if (sent?.ok) return true;
  }
  if (VOICE_CLIPS[key]) return sendVoiceText(env, chatId, VOICE_CLIPS[key]);
  return false;
}

/** بيبعت فويس نوت بالنص ده. بيرجع true لو اتبعت. */
export async function sendVoiceText(env, chatId, text, extra = {}) {
  const mp3 = await ttsMp3(text);
  if (!mp3) return false;
  await call(env, 'sendChatAction', { chat_id: chatId, action: 'record_voice' }).catch(() => {});
  const sent = await sendVoice(env, chatId, mp3, extra);
  return Boolean(sent?.ok);
}

/** مقاطع جاهزة (بتتولّد مرة واحدة في assets/voice). */
export const VOICE_CLIPS = {
  welcome: 'أهلاً بيك يا صاحبي، نورت الجروب. أنا معاك في أي حاجة تحتاجها.',
  joke: 'واحد صاحي قال لمراته، أنا هعمل رجيم. قالتله طب هنعمل إيه في الأكل اللي في التلاجة؟ قالها خليه هو اللي يعمل الرجيم.',
  cheer: 'متستسلمش يا صاحبي، كل حاجة كبيرة بتبدأ بخطوة صغيرة. كمّل وأنا معاك.',
  congrats: 'مبروك يا بطل، تستاهل كل خير. عقبال اللي بعده.',
  miss: 'وحشتني يا صاحبي، فينك مختفي كده؟',
  eid: 'كل سنة وإنت طيب يا صاحبي، عيد سعيد عليك وعلى أهلك.',
};

const VOICE_TRIGGERS = [
  { clip: 'joke', words: ['نكتة بصوت', 'نكته بصوت', 'قولي نكتة', 'قولي نكته', 'نكتة', 'نكته'] },
  { clip: 'welcome', words: ['ترحيب بصوت', 'رحب بيا بصوت', 'قول ترحيب'] },
  { clip: 'cheer', words: ['حفزني', 'حمسني', 'قولي حاجة تحفزني'] },
  { clip: 'congrats', words: ['قولي مبروك', 'مبروك بصوت'] },
  { clip: 'miss', words: ['وحشتني', 'وحشني'] },
  { clip: 'eid', words: ['عيد سعيد', 'كل سنة وانت طيب', 'كل سنه وانت طيب'] },
];

const norm = (t) => String(t || '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

/** مقطع صوتي جاهز لو الرسالة طلبت حاجة منهم. */
export async function handleVoiceRequest(env, message) {
  const text = norm(message?.text || '');
  if (!text) return false;
  const hit = VOICE_TRIGGERS.find((v) => v.words.some((w) => text.includes(norm(w))));
  if (!hit) return false;
  const ok = await sendClip(env, message.chat.id, hit.clip);
  if (!ok) return false;
  return true;
}

/** لو السؤال طلب رد صوتي. */
export function wantsVoice(text) {
  return /(بصوت|صوتك|قولها بصوت|رد صوتي|فويس|voice)/i.test(String(text || ''));
}
