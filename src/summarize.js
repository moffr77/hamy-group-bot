// «لخص» و«ترجم» على رسالة بالرد (أو نص بعد الكلمة) — بالذكاء الاصطناعي اللي البوت شغال بيه.
import { aiRateOk, askAi } from './ai.js';
import { messageText } from './text.js';

const MAX_SOURCE = 4000;
const MIN_SOURCE = 40;

// الترتيب مهم: «ترجم انجليزي» لازم تتقري قبل «ترجم» العامة
const KINDS = [
  { key: 'sum', re: /^(?:لخص|لخّص|لخصلي|لخص لي|ملخص|اختصر)(?:\s+([\s\S]+))?$/ },
  { key: 'tr-en', re: /^(?:ترجم|ترجملي|ترجم لي)\s+(?:انجليزي|إنجليزي|انجليزى|english)(?:\s+([\s\S]+))?$|^(?:translate)(?:\s+([\s\S]+))?$/ },
  { key: 'tr-ar', re: /^(?:ترجم|ترجملي|ترجم لي)(?:\s+([\s\S]+))?$/ },
];

/** بيقرا الأمر: بيرجع { kind, rest } أو null. */
export function parseSummarizeCommand(text) {
  const clean = String(text || '').trim();
  for (const { key, re } of KINDS) {
    const m = clean.match(re);
    if (m) return { kind: key, rest: (m[1] || m[2] || '').trim() };
  }
  return null;
}

/** النص اللي هيتلخص: اللي بعد الكلمة، وإلا الرسالة المردود عليها. */
export function sourceText(message, rest) {
  const quoted = message?.reply_to_message ? messageText(message.reply_to_message).trim() : '';
  const own = (rest || '').trim();
  return (own || quoted).slice(0, MAX_SOURCE);
}

/** برومبت التلخيص/الترجمة — عربي بسيط ومحدد. */
export function promptFor(kind, text) {
  if (kind === 'tr-en') {
    return `Translate the following text to clear English. Output only the translation, no preamble.\n\n${text}`;
  }
  if (kind === 'tr-ar') {
    return `ترجم النص ده لعربي فصيح بسيط. اكتب الترجمة بس من غير أي مقدمة أو تعليق.\n\n${text}`;
  }
  return 'لخّص النص ده في ٥ نقاط قصيرة بالعربي المصري البسيط، كل نقطة في سطر يبدأ بـ«- »، '
    + `من غير مقدمة ولا خاتمة. لو النص قصير جدًا قول أهم فكرة في سطر واحد.\n\n${text}`;
}

// كلام بيتسرب من الموديل (اعتذارات وإخلاء مسؤولية) ومش بتاع المستخدم
const META_LINE = /^(?:sorry\b|i'?m sorry|i am sorry|as an ai\b|note:|please note|i'?m out of context|sorry,? i'?m out of context)/i;
// الموديل ساعات بيلزق اعتذاره في آخر سطر من غير سطر جديد — بنشيله من جوّه النص
const META_INLINE = /\s*(?:sorry[,.]?\s*)?i['’]?m out of context\.?/gi;
// آخر السطر فيه جملة إنجليزي طويلة في رد عربي؟ ده كلام الموديل مش ملخصنا
const LATIN_TAIL = /\s*[A-Za-z][A-Za-z0-9\s,'’"!?.:;-]{15,}$/;

/** بينضّف رد الموديل: يشيل سطور الاعتذار والسطور اللاتينية اللي في رد عربي. */
export function cleanSummary(text, kind = 'sum') {
  const lines = String(text || '')
    .split('\n')
    .map((l) => {
      const cleaned = kind === 'tr-en' ? l : l.replace(META_INLINE, '').replace(LATIN_TAIL, '');
      return cleaned.trim();
    })
    .filter(Boolean)
    .filter((line) => {
      if (META_LINE.test(line)) return false;
      // رد عربي فيه سطر إنجليزي؟ ده كلام الموديل مش الترجمة/الملخص
      if (kind !== 'tr-en' && !/[\u0600-\u06FF]/.test(line)) return false;
      return true;
    });
  return lines.slice(0, 10).join('\n').slice(0, 1200);
}

/** الرد الجاهز على الأمر، أو null لو مش أمر. */
export async function summarizeReply(env, message, user) {
  const cmd = parseSummarizeCommand(messageText(message));
  if (!cmd) return null;
  const body = sourceText(message, cmd.rest);
  if (!body) {
    return 'ردّ على الرسالة اللي عايزها، أو اكتب النص بعد الكلمة: «لخص …» / «ترجم …».';
  }
  if (body.length < MIN_SOURCE) {
    return `النص قصير أوي (${body.length} حرف) — ابعتهولي أطول شوية وأنا أ${cmd.kind === 'sum' ? 'لخصه' : 'ترجمه'}.`;
  }
  if (!(await aiRateOk(env, user?.id || 0))) {
    return 'استنى شوية — استخدمت الذكاء الاصطناعي كتير في الدقيقة الأخيرة. جرّب بعد دقيقة.';
  }
  const res = await askAi(env, { text: promptFor(cmd.kind, body), maxChars: 900, meta: 'summarize' });
  if (!res?.ok || !res.text) return 'مش قادر ألخص دلوقتي — الخدمة مش راضية ترد. جرّب تاني بعد شوية.';
  const cleaned = cleanSummary(res.text, cmd.kind);
  if (!cleaned) return 'مش قادر أطلع ملخص واضح من النص ده — جرّب نص تاني.';
  const title = cmd.kind === 'sum' ? '📝 <b>الملخص</b>' : '🌐 <b>الترجمة</b>';
  return `${title}\n${cleaned}`;
}
