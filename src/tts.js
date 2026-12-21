// صوت مصري: TTS مجاني من غير مفتاح (Google Translate TTS) — بيرجع MP3 جاهز.
import { call, sendMessage, sendVoice, sendAudioBytes } from './tg.js';
import { all, first, run } from './store.js';
import { VOICE_OGG } from './voice-clips.js';
import { edgeTtsMp3, EG_VOICES } from './edge-tts.js';
import { geminiTts } from './gemini-tts.js';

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
/** مدة MP3 بالثواني من الهيدر وحجم الملف — من غير أي مكتبة (CBR زي TTS جوجل). */
export function mp3Duration(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
  const BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
  let i = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    i = 10 + size;
  }
  const audioBytes = b.length - i;
  while (i + 4 <= b.length) {
    if (b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0) {
      const verBits = (b[i + 1] >> 3) & 0x03; // 3 = MPEG1, 2 = MPEG2
      const layer = (b[i + 1] >> 1) & 0x03; // 1 = Layer III
      if (layer === 1) {
        const brIdx = (b[i + 2] >> 4) & 0x0f;
        const bitrate = (verBits === 3 ? BR1[brIdx] : BR2[brIdx]) * 1000;
        if (bitrate > 0 && audioBytes > 0) {
          const secs = (audioBytes * 8) / bitrate;
          if (secs > 0.2 && secs < 3600) return Math.round(secs * 10) / 10;
        }
      }
    }
    i += 1;
  }
  return 0;
}

export async function sendVoiceText(env, chatId, text, extra = {}) {
  // الترتيب: Gemini (الأطبيع) → Edge (مصري) → جوجل (فصحى) — أول واحد ينجح يكفي
  const gem = await geminiTts(env, text, { voice: extra.geminiVoice || 'Orus' }).catch(() => null);
  if (gem) {
    const sentWav = await sendAudioBytes(env, chatId, gem.wav, {
      mime: 'audio/wav',
      filename: 'voice.wav',
      title: 'رسالة صوتية',
      duration: gem.seconds,
    });
    if (sentWav?.ok) {
      await run(env, 'INSERT INTO voice_log (chat_id, kind, at) VALUES (?, ?, ?)', [chatId, 'read-gemini', new Date().toISOString()]).catch(() => {});
      return true;
    }
  }
  const voice = extra.voice === 'female' ? EG_VOICES.female : EG_VOICES.male;
  let mp3 = await edgeTtsMp3(text, { voice }).catch(() => null);
  let kind = 'read-audio';
  if (mp3) kind = 'read-edge';
  if (!mp3) mp3 = await ttsMp3(text);
  if (!mp3) return false;
  await call(env, 'sendChatAction', { chat_id: chatId, action: 'record_voice' }).catch(() => {});
  const seconds = mp3Duration(mp3);
  const meta = seconds ? { duration: seconds, ...extra } : extra;
  // تيليجرام بيقبل «فويس» بصيغة OGG/Opus بس. اللي عندنا MP3، فبنبعته ملف صوت بالمدة الصح
  // (بيشتغل على طول) بدل ما يطلع فويس 0:00 مش بيتشغل.
  const sent = await sendAudioBytes(env, chatId, mp3, { ...meta, title: 'رسالة صوتية' });
  if (sent?.ok) await run(env, 'INSERT INTO voice_log (chat_id, kind, at) VALUES (?, ?, ?)', [chatId, kind, new Date().toISOString()]).catch(() => {});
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

const TEXT_JOKES = [
  'واحد صاحي قال لمراته أنا هعمل رجيم، قالتله طب هنعمل إيه في الأكل اللي في التلاجة؟ قالها خليه هو اللي يعمل الرجيم.',
  'واحد دخل يشتري نظارة، قال للبياع عندك نظارة شمس؟ قاله أيوه، قاله طيب هات واحدة قمر.',
  'مرة واحد غبي ركب أتوبيس، سأل السواق: الأتوبيس ده بيروح فين؟ قاله بيروح النهاية. نزل يزعل.',
];

const VOICE_TRIGGERS = [
  { clip: 'morning', words: ['صباح الخير', 'صباح الفل'] },
  { clip: 'night', words: ['تصبح على خير', 'تصبحوا على خير'] },
  { clip: 'thanks', words: ['العفو', 'شكرا يا بوت', 'متشكر يا بوت'] },
  { clip: 'goodluck', words: ['بالتوفيق', 'ادعيلي في الامتحان'] },
  { clip: 'comfort', words: ['متزعلش', 'ماتزعلش', 'هون عليك'] },
  { clip: 'play', words: ['يلا نلعب', 'نلعب ايه'] },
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
  if (ok) return true;
  // المقطع مش راضي يتبعت؟ نكتة نصية على طول بدل ما يسكت
  if (hit.clip === 'joke') {
    const joke = TEXT_JOKES[Math.floor(Math.random() * TEXT_JOKES.length)];
    await sendMessage(env, message.chat.id, joke, message.message_id
      ? { reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } }
      : {});
    return true;
  }
  return false;
}

/** لو السؤال طلب رد صوتي. */
export function wantsVoice(text) {
  return /(بصوت|صوتك|قولها بصوت|رد صوتي|فويس|voice)/i.test(String(text || ''));
}

// ---------------- الإرسال التلقائي ----------------

const VOICE_GAP_MS = 30 * 60 * 1000; // مقطع واحد كل 30 دقيقة في نفس الجروب
const LAST10_LIMIT = 10;

const MORNING = /(صباح الخير|صباح الفل|صباح النور)/;
const NIGHT = /(تصبح على خير|تصبحوا على خير|مساء الخير|يلا انام|هنام)/;
const THANKS = /(شكرا|شكرًا|متشكر|تسلم|ربنا يخليك)/;
const GOODLUCK = /(امتحان|امتحانات|مشروع|انترفيو|مقابلة شغل|عندي اختبار)/;
const PLAY = /(يلا نلعب|نلعب ايه|عايز العب|هات لعبة)/;
const HAPPY = /(نجحت|اتجوزت|اتجوز|جالي بيبي|جبت بيبي|قبلوني|ربحت|اتقبلت|اتعينت|خطوبتي|خطوبة|الحمد لله على حاجة حلوة|فرحان|مبسوط|جالي شغل)/;
const SAD = /(زهقت|زهقان|تعبان|تعبت|مخنوق|مخنوقة|فشلت|مكتئب|زعلان|مضايق|مش قادر|حزين|ضايع)/;
const GREET = /(عيد سعيد|كل سنة وانت طيب|كل سنه وانت طيب|رمضان كريم|عيد مبارك)/;

async function recentVoiceSent(env, chatId) {
  const row = await first(env, 'SELECT at FROM voice_log WHERE chat_id = ? ORDER BY at DESC LIMIT 1', [chatId]).catch(() => null);
  if (!row?.at) return false;
  return Date.now() - new Date(row.at).getTime() < VOICE_GAP_MS;
}

async function noteVoice(env, chatId, kind) {
  await run(env, 'INSERT INTO voice_log (chat_id, kind, at) VALUES (?, ?, ?)', [chatId, kind, new Date().toISOString()]).catch(() => {});
}

/** تحذير صوتي قبل الكتم/الطرد (بيحترم نفس حد الـ30 دقيقة). */
export async function warnVoice(env, chatId) {
  if (await recentVoiceSent(env, chatId)) return false;
  const sent = await sendClip(env, chatId, 'warn');
  if (sent) await noteVoice(env, chatId, 'warn');
  return sent;
}

/** يبعت مقطع تلقائي لو المناسبة واضحة والقواعد سامحة. */
export async function autoVoice(env, message, { newMember = false } = {}) {
  const chatId = message.chat?.id;
  if (!chatId) return false;
  const text = String(message.text || '');
  const user = message.from || {};
  if (user.is_bot) return false;

  let clip = null;
  if (newMember) clip = 'welcome';
  else if (GREET.test(text)) clip = 'eid';
  else if (MORNING.test(text)) clip = 'morning';
  else if (NIGHT.test(text)) clip = 'night';
  else if (THANKS.test(text)) clip = 'thanks';
  else if (GOODLUCK.test(text)) clip = 'goodluck';
  else if (PLAY.test(text)) clip = 'play';
  else if (HAPPY.test(text)) clip = 'congrats';
  else if (SAD.test(text)) clip = 'cheer';

  // رجع بعد غياب أسبوع+
  if (!clip && user.id) {
    const row = await first(env, 'SELECT last_seen FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]).catch(() => null);
    if (row?.last_seen) {
      const days = (Date.now() - new Date(row.last_seen).getTime()) / 86400000;
      if (days >= 7) clip = 'back';
    }
  }
  if (!clip) return false;

  // القيود: مقطع واحد كل 30 دقيقة، ومش لو بعتنا فويس في آخر 10 رسايل
  if (await recentVoiceSent(env, chatId)) return false;
  const recent = await all(env, 'SELECT role FROM ai_chat WHERE chat_id = ? ORDER BY id DESC LIMIT ?', [chatId, LAST10_LIMIT]).catch(() => []);
  if (recent.some((r) => r.role === 'voice')) return false;

  const sent = await sendClip(env, chatId, clip);
  if (sent) {
    await noteVoice(env, chatId, clip);
    await run(env, 'INSERT INTO ai_chat (chat_id, user_id, role, text, ts) VALUES (?, ?, ?, ?, ?)', [
      chatId, user.id || 0, 'voice', clip, new Date().toISOString(),
    ]).catch(() => {});
  }
  return sent;
}
