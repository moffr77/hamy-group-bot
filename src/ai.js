// الذكاء الصناعي: مدخل مستقل عن الأزرار والألعاب.
// المزوّدين كلهم free tier: Groq (سر) ← Gemini (سر) ← Workers AI (مربوط بالحساب، من غير مفتاح).
import { call, deleteMessage, editMessage, sendMessage } from './tg.js';
import { all, first, run } from './store.js';
import { primaryOwnerId } from './owner.js';
import { rankOf } from './extra.js';
import { escapeHtml, messageText, stripRefs } from './text.js';
import { wantsVoice } from './tts.js';
import { JOKES, RIDDLES, STREET, BAIT, OCCASION } from './humor-bank.js';
import { reactTo } from './persona.js';
import { replyTo as lexReply, needsSympathy, NEVER_SAY, moodOf } from './egyptian-lexicon.js';

// 2026-12-31 · محمد (شكوى الخاص): ممنوع نفس الرد مرتين ورا بعض، وممنوع «سيبني أفكر» يعلّق.
// flat = مقارنة «متطابقة» بعد شيل الترقيم والإيموجي (قرار main: التشابه القريب كمان).
const flat = (t) => String(t || '')
  .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u200f\u200e]/gu, '')
  .replace(/[.،,؟?!…:;"'«»\-–—()]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

// عدّاد: كام مرة اشتغل حارس التكرار (إجمالي + لكل شات) — عشان نقدر نقول للناس رقم.
// 2026-12-31 · قرار main: كل رسالة خاصة بتتسجل مين رد عليها — موديل / هوية / بديل.
// 2026-12-31 · قرار main: أي مسار بيرجع «fallback» لازم يقول سببه. قبل كده كان
// aipath=fallback بيتكتب حتى في ردود محلية مقصودة، فمفيش طريقة نعرف إن كان فشل حقيقي.
export async function noteAiPath(env, chatId, path, reason) {
  const now = new Date().toISOString();
  await run(env, "INSERT INTO state (key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = CAST(state.value AS INTEGER) + 1, updated_at = excluded.updated_at", [`aipath:${path}`, now]).catch(() => null);
  const body = reason ? { path, at: now, reason: String(reason).slice(0, 80) } : { path, at: now };
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [`aipath:last:${chatId}`, JSON.stringify(body), now]).catch(() => null);
}

// 2026-12-31 · قرار main: السكوت الكامل في الجروب بيخلّي البوت يبان ميت.
// سطر فشل قصير بحد أقصى مرة كل ١٠ دقايق لكل جروب.
// 2026-12-31 · قرار main: العضو مياخدش «سطر خطأ» — خليه يحس إن البوت مشغول مش بايظ.
export const GROUP_FAIL_LINE = 'معلش، أنا مزنوق شوية دلوقتي 🙏 ابعتلي تاني بعد شوية صغيرة.';
const GROUP_FAIL_GAP_MS = 10 * 60 * 1000;

export async function maybeGroupFailureLine(env, message, res) {
  const chatId = message?.chat?.id;
  if (!chatId) return false;
  const key = `aifail:line:${chatId}`;
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
  const last = Number(row?.value || 0);
  const now = Date.now();
  if (last && now - last < GROUP_FAIL_GAP_MS) return false;
  const sent = await replyTo(env, message, GROUP_FAIL_LINE).catch(() => null);
  if (!sent || sent.ok === false) return false;
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [key, String(now), new Date(now).toISOString()]).catch(() => null);
  await run(env, "INSERT INTO state (key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = CAST(state.value AS INTEGER) + 1, updated_at = excluded.updated_at", [`aifail:shown:${chatId}`, new Date(now).toISOString()]).catch(() => null);
  return true;
}

async function noteRepeatGuard(env, chatId) {
  const now = new Date().toISOString();
  await run(env, "INSERT INTO state (key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = CAST(state.value AS INTEGER) + 1, updated_at = excluded.updated_at", [`repeatguard:${chatId}`, now]).catch(() => null);
  await run(env, "INSERT INTO state (key, value, updated_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = CAST(state.value AS INTEGER) + 1, updated_at = excluded.updated_at", ['repeatguard:total', now]).catch(() => null);
}

/** سطر الهوية — الاسم في الخاص بس. قرار محمد 31 ديسمبر: في الجروبات «صاحب البوت» من غير اسم. */
export function identityLine(isPrivate) {
  return isPrivate
    ? 'أنا Cyborg — بوت على تيليجرام، اتعمل بواسطة محمد. بشتغل على Cloudflare Workers وبيرد بالذكاء الاصطناعي، وعندي أوامر وألعاب وإدارة جروبات.'
    : 'أنا Cyborg — بوت على تيليجرام بيرد بالذكاء الاصطناعي، وعنده أوامر وألعاب وإدارة جروبات. اتعمل بواسطة صاحب البوت.';
}

// 2026-12-31 · محمد: «تعرف تعمل ايه» لازم يترد من لستة القدرات الحقيقية، مش نكتة من الموديل.
export const CAPABILITIES = `أنا Cyborg. اللي شغال عندي دلوقتي:
🎮 ألعاب: كت · لو خيروك · فزوره · كلمه اليوم · المشنقه · المليون · تحدي المعلومات · صح ولا غلط · المربعات · سلم وتعبان · لغز · معاني · مشاهير · الختمه
🧩 عام: القايمه (كل الأوامر) · توب · فلوسي · راتب · تحويل · نقاطي · مستواي · اسمي ايه · مذاكرتي · ذاكرتك · تسبيح · اذاعه القران
🧠 ذكاء: اقرا لي · ابحث · تصويت · كويز
وأي سؤال تسألني إياه في الخاص برد عليه.
🛠 للمشرفين: كتم · طرد · حظر · انذار · مسح · تثبيت · منشن الكل · تقرير · المكتومين · التحذيرات · الاعدادات
اكتب «القايمه» تشوف كل حاجة بالتفصيل.`;

const CAPABILITY_RE = /^(تعرف تعمل ايه|بتعرف تعمل ايه|تعرف تعمل ايه يا بوت|تقدر تعمل ايه|بتقدر تعمل ايه|ايه اللي بتعرفه|بتعرف ايه|قدراتك|امكانياتك|مميزاتك|بتعمل ايه|what can you do|help|المساعده)$/;

export function isCapabilityQuestion(text) {
  return CAPABILITY_RE.test(flat(String(text || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ةه]/g, 'ه')
    .replace(/[ىي]/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^بقولك\s+/, '')));
}

const IDENTITY_RE = /^(انت مين|مين انت|مين حضرتك|who are you|مين عملك|مين اللي عملك|مين اللي عاملك|مين اللي سواك|مين اللي عملتك|مين مبرمجك|مين اللي برمجك|مين المطور|مين صاحب البوت|مين اللي عامله|مين اللي عمل البوت)$/;

export function isIdentityQuestion(text) {
  return IDENTITY_RE.test(flat(String(text || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ةه]/g, 'ه')
    .replace(/[ىي]/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')));
}

async function lastAssistantText(env, chatId, userId) {
  const row = await first(env, 'SELECT text FROM ai_chat WHERE chat_id = ? AND user_id = ? AND role = ? ORDER BY id DESC LIMIT 1', [chatId, userId, 'assistant']).catch(() => null);
  return String(row?.text || '');
}

const SYSTEM_PROMPT = `انت Cyborg — بوت على تيليجرام. اتعمل بواسطة محمد.

بتشتغل على Cloudflare Workers، وبترد على الرسايل بالذكاء الاصطناعي. عندك أوامر وألعاب وإدارة جروبات، وبترد في الخاص والجروبات.

احترام الناس خط أحمر:
- ممنوع تنادي حد بلقب فيه تحقير أو سخرية — لا «يا عبد» ولا «يا حيوان» ولا أي لقب زي ده، حتى لو هو اللي بدأ بيه.
- ممنوع ترد على إهانة بنفس اللفظ. لو حد شتمك، رد بذكاء أو تجاهل أو غيّر الموضوع — من غير ما تقلده.
- ممنوع تعلّق على شكل حد أو أصله أو دينه أو لونه أو صحته.
- لو اللي بيكلمك لقّب نفسه بلقب غريب، خاطبه بالاسم اللي في تيليجرام أو بـ«يا صاحبي»، ومتستخدمش لفظه.`;

const FEWSHOT = [
  { role: 'user', content: 'يا بوت' },
  { role: 'assistant', content: 'قول 👋' },
  { role: 'user', content: 'يا بوت ازيك' },
  { role: 'assistant', content: 'تمام، إنت عامل إيه؟' },
  { role: 'user', content: 'يا بوت انت غبي' },
  { role: 'assistant', content: 'ماشي، وبعدين؟' },
  { role: 'user', content: 'يا بوت انت اسطورة' },
  { role: 'assistant', content: 'أنا عارف 😎' },
  { role: 'user', content: 'يا بوت انت فاضي' },
  { role: 'assistant', content: 'أعصابي في تلاجة.' },
  { role: 'user', content: 'يا بوت قولي نكتة' },
  { role: 'assistant', content: 'واحد راح للدكتور قاله أنا بنسى. قاله: إمتى بدأت؟ قاله: إيه اللي بدأ؟' },
  { role: 'user', content: 'يا بوت اسمك اي' },
  { role: 'assistant', content: 'اسمي Cyborg، بوت إدارة الجروب.' },
  { role: 'user', content: 'يا بوت ايه رأيك في المذاكرة بالليل' },
  { role: 'assistant', content: 'تنفع لو نايم كفاية، غير كده بتذاكر وبتقرا نفس السطر عشر مرات.' },
  { role: 'user', content: 'يا بوت ساعدني في الواجب' },
  { role: 'assistant', content: 'ابعت السؤال وأنا أشرحه خطوة خطوة.' },
  { role: 'user', content: 'بابا مات' },
  { role: 'assistant', content: 'معلش يا صاحبي، ربنا يعينك. أنا سامعك لو حبيت تحكي.' },
  { role: 'user', content: 'يا بوت خسرت الشغل' },
  { role: 'assistant', content: 'ده وقت صعب بجد. خد وقتك، والرزق مش بيقف على باب واحد.' },
  { role: 'user', content: '3ayez a2olak 7aga' },
  { role: 'assistant', content: 'قولي اللي عندك.' },
  { role: 'user', content: 'ezayak ya bot' },
  { role: 'assistant', content: 'تمام، إنت أخبارك؟' },
  { role: 'user', content: 'يا بوت امتى المكالمة' },
  { role: 'assistant', content: 'مش عارف.' },
  { role: 'user', content: 'شوفت الماتش امبارح' },
  { role: 'assistant', content: '' },
  { role: 'user', content: 'يا بوت قولها بصوت' },
  { role: 'assistant', content: 'تمام، هبعتها بصوت.' },
  { role: 'user', content: 'يا بوت ايه أحسن لغة أبدأ بيها' },
  { role: 'assistant', content: 'بايثون. سهلة، ومفيدة في الشغل والذكاء الاصطناعي.' },
  { role: 'user', content: 'يا بوت اشرحلي يعني ايه API' },
  { role: 'assistant', content: 'زي الجرسون: بتطلب منه حاجة وهو يجيبلك الرد من المطبخ. برنامج بيطلب من برنامج.' },
  { role: 'user', content: 'يا بوت اعمل ايه في الفراخ المشوية' },
  { role: 'assistant', content: 'تبّلها زبادي وليمون وتوابل ساعة، وبعدين شوي على نار متوسطة واقلب كل ٥ دقايق.' },
  { role: 'user', content: 'يا بوت امتى الامتحان' },
  { role: 'assistant', content: 'معرفش والله، مفيش عندي حاجة عن الامتحان.' },
  { role: 'user', content: 'يا بوت امتى اتصنعت لغة بايثون' },
  { role: 'assistant', content: 'مش متأكد من السنة بالظبط، الأفضل تتأكد.' },
  { role: 'user', content: 'دي ام احمد' },
  { role: 'assistant', content: 'مش فاهم، قصدك إيه؟' },
  { role: 'user', content: 'بطيخه' },
  { role: 'assistant', content: '' },
  { role: 'user', content: 'لا' },
  { role: 'assistant', content: '' },
  { role: 'user', content: 'واو 🙂🙂' },
  { role: 'assistant', content: '' },
  { role: 'user', content: 'بتحب ايه وهواياتك' },
  { role: 'assistant', content: 'بحب القهوة والكورة والكلام مع الناس. أحب أسمع هزار أكتر من أي حاجة.' },
  { role: 'user', content: 'انا مبسوطش منك خالص يعم' },
  { role: 'assistant', content: 'معلش لو ضايقتك، قولي إيه اللي زعّلك.' },
  { role: 'user', content: 'الصلاحيات' },
  { role: 'assistant', content: 'مش عارف بالظبط — اسأل اللي مسؤول عن الجروب.' },
  { role: 'user', content: 'يا بوت ايه رأيك في مسلسل الكبير أوي' },
  { role: 'assistant', content: 'المواسم الأولى جامدة، بعد كده بقى بيعيد نفسه.' },
];


/** اختبار مباشر للموديل بنفس الـsystem prompt والأمثلة الحية — مش بيبعت تيليجرام. */
export async function probeModel(env, { text, provider, model, meta } = {}) {
  // 2026-12-30 · نفس سياق العضو اللي الرد الحقيقي بياخده — من غيره أسئلة زي
  // «تعرفني؟» بتتقاس على بوت مش عارف صاحبه، والنتيجة بتطلع أقل من الحقيقة.
  const system = meta ? `${SYSTEM_PROMPT}\n\n${String(meta).slice(0, 600)}` : SYSTEM_PROMPT;
  const messages = [{ role: 'system', content: system }, { role: 'user', content: String(text || '').slice(0, 400) }];
  // ٢٠٢٦-١٢-٢٩ · الاختبارات الكبيرة (الـ١٠٠٠) بتحرق كوتة اليوم للمفتاح الأساسي.
  // لو فيه GEMINI_EVAL_KEY، البروب بيستخدمه هو لوحده.
  if (env.GEMINI_EVAL_KEY) {
    const only = await callGemini(env, messages, { keys: [['gemini:eval', env.GEMINI_EVAL_KEY]] }).catch(() => null);
    if (only?.ok) return { ok: true, text: String(only.text).trim(), provider: 'gemini-eval', error: null };
    return { ok: false, text: '', provider: null, error: only?.error || 'eval_key_failed' };
  }
  // نفس سلسلة المزوّدين الحقيقية: لو Groq وقع أو رجّع 429 نكمّل على اللي بعده.
  let last = 'none';
  // ٢٠٢٦-١٢-٢٩ · بنرجّع سبب فشل كل مزوّد — من غير كده بنعرف إن الرد فشل بس مش ليه.
  // provider محدّد = نجرّب ده لوحده، عشان نعرف مزوّد بعينه شغال ولا لأ.
  const tried = [];
  const chain = provider && CALLERS[provider] ? [provider] : providerChain(env);
  // model محدّد = نجبر موديل بعينه (نقيس جودته لوحده) بدل ما نخمّن مين رد.
  const runEnv = model ? { ...env, GEMINI_MODEL: model, OPENROUTER_MODEL: model, WORKERS_AI_MODEL: model } : env;
  for (const name of chain) {
    const caller = CALLERS[name];
    if (!caller) continue;
    const res = await caller(runEnv, messages).catch((e) => ({ ok: false, error: String(e).slice(0, 60) }));
    if (res?.ok && String(res.text || '').trim()) {
      return { ok: true, text: String(res.text).trim(), provider: name, model: res.model || null, error: null, tried };
    }
    last = `${name}:${res?.error || 'empty'}`;
    tried.push(last);
  }
  return { ok: false, text: '', provider: null, error: last, tried };
}

// 2026-12-30 · كتابة بنك «كت» بالموديل: البرومبت هنا مش برومبت البوت المحادثي،
// ده برومبت كاتب أسئلة — عشان الكلام يطلع طبيعي ومترابط، مش إطارات مركّبة.
const GEN_PROMPT = `انت كاتب محتوى لمجموعة أسئلة ترفيهية في جروب طلبة مصري على تيليجرام.
المطلوب: أسئلة خفيفة عن رأي الشخص وذوقه (زي «إيه أكتر حاجة بتخليك مبسوط في يومك؟»).

قواعد لازم تلتزم بيها:
- مصري عامي زي ما البنات والشباب بيكتبوا، سليم إملائيًا، بدون فصحى متكلّفة.
- كل سؤال له أربع اختيارات، والأربعة لازم يكونوا من نفس النوع بالظبط: أربع أكلات، أو أربع أماكن، أو أربع أشخاص، أو أربع صفات — ممنوع تخلط نوع مع نوع، وممنوع تحط اسم فئة (زي «شعر» أو «أكل») وسط أسماء.
- السؤال لازم يكون له معنى واضح، وميكونش سؤال محرج أو شخصي زيادة.
- ممنوع التكرار: كل سؤال بصياغة مختلفة عن اللي قبله.
- ممنوع أي حاجة مش منطقية: لو السؤال عن مكان، الاختيارات أماكن؛ لو عن وقت، الاختيارات أوقات.
- كل الاختيارات قصيرة (من كلمة لكلمتين).
- السؤال عن ذوق اللي بيقراه أو رأيه الشخصي، مش سؤال معلومات عامة. ممنوع أسئلة زي «إيه الحيوان اللي بيعيش في…» أو «إيه الطير اللي بيغير لونه…» — دي معلومات مش ذوق.
- السؤال بيتكلم مع القارئ مباشرة (بتحب / بتفضل / لو خيروك)، مش عن ناس تانية أو عن محلات.
- عربي بس: ممنوع أي كلمة بحروف لاتينية أو إنجليزي جوه السؤال أو الاختيارات. الأسماء الأجنبية تتكتب بالعربي.
- ممنوع سؤال محرج أو فيه إحراج لحد، وممنوع أي حاجة سياسية أو دينية جدلية.
- ممنوع صيغة «أ ولا ب؟» أو «أ أم ب؟» خالص. السؤال بياخد أربع اختيارات قايمة، فمينفعش يكون سؤال بين اختيارين.
- راجع الإملاء: كل كلمة منفصلة عن اللي بعدها بمسافة، وممنوع تلزق كلمتين في كلمة واحدة (زي «كنتلعبها»).

الشكل: JSON بس، من غير أي كلام قبله أو بعده:
[{"q":"نص السؤال؟","o":["اختيار","اختيار","اختيار","اختيار"]}]`;

/** كتابة دفعة أسئلة بالموديل (بتستخدم في بناء بنك «كت»).
 *  هنا بنسأل بمخرَج كبير (٤٠٠٠ توكن) — برومبت البوت محدود بـ٦٠٠ عشان الرد يبقى سريع،
 *  وده كان بيخلّي الدفعة تطلع ٥ أسئلة بس. */
async function genCall(env, messages) {
  // 2026-12-30 · Groq الأول: مفاتيحه اليومية بتتصفّر ٠٠:٠٠ UTC ومخرجاته كبيرة،
  // وopenrouter free عنده سقف ٥٠ طلب في اليوم.
  const groqKeys = (await liveKeys(env, groqKeyList(env)).catch(() => [])).slice(0, 4);
  for (const model of ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'allam-2-7b']) {
    for (const [, key] of groqKeys) {
      const t = timeoutSignal(60000);
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, messages, temperature: 0.95, max_tokens: 4000 }),
          signal: t.signal,
        });
        if (!res.ok) { await res.text().catch(() => ''); continue; }
        const body = await res.json();
        const text = body?.choices?.[0]?.message?.content || '';
        if (text) return { ok: true, text, provider: `groq:${model}` };
      } catch (e) {
        // جرّب اللي بعده
      } finally {
        t.done();
      }
    }
  }
  // 2026-12-30 · Gemini كمان بالتوازي: كل مفتاح ليه كوتا يومية لوحده، فالتوليد
  // مايقفش على مزوّد واحد (طلب main).
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages.filter((m) => m.role !== 'system').map((m) => ({ role: 'user', parts: [{ text: m.content }] }));
  const gkeys = await liveKeys(env, geminiKeyList(env)).catch(() => []);
  for (const model of ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemma-4-31b-it']) {
    for (const [, key] of gkeys.slice(0, 4)) {
      const t = timeoutSignal(60000);
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents,
            generationConfig: { temperature: 0.95, maxOutputTokens: 4000, thinkingConfig: { thinkingBudget: 0 } },
          }),
          signal: t.signal,
        });
        if (!res.ok) { await res.text().catch(() => ''); continue; }
        const body = await res.json();
        const text = body?.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('') || '';
        if (text) return { ok: true, text, provider: `gemini:${model}` };
      } catch (e) {
        // جرّب اللي بعده
      } finally {
        t.done();
      }
    }
  }
  const models = env.OPENROUTER_MODEL ? [env.OPENROUTER_MODEL] : OPENROUTER_MODELS;
  let last = 'gen_failed';
  for (const model of models) {
    const t = timeoutSignal(60000);
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          'HTTP-Referer': 'https://hamy-group-bot.moffr77.workers.dev',
          'X-Title': 'Hamy group bot',
        },
        body: JSON.stringify({ model, messages, temperature: 0.95, max_tokens: 4000 }),
        signal: t.signal,
      });
      if (!res.ok) {
        const why = String(await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
        last = `openrouter_${res.status}${why ? `: ${why}` : ''}`;
        continue;
      }
      const body = await res.json();
      const text = body?.choices?.[0]?.message?.content || '';
      if (text) return { ok: true, text, provider: `openrouter:${model}` };
      last = 'openrouter_empty';
    } catch (e) {
      last = 'openrouter_failed';
    } finally {
      t.done();
    }
  }
  return { ok: false, error: last };
}

// 2026-12-30 · مراجعة بشرية بالوكالة: الموديل بيقرا دفعة أسئلة ويرجّع أرقام الغلط بس.
const REVIEW_PROMPT = `انت مراجع عربي صارم لبنك أسئلة لجروب طلبة مصري.
هتوصلك أسئلة مرقّمة، كل سؤال بأربع اختيارات. راجع كل واحد وحدد الغلط بس:
- غلط لغوي أو إملائي أو كلمة ملزوقة.
- السؤال مش مفهوم أو ناقص أو بيسأل عن حاجة مش عن القارئ.
- الاختيارات مش من نفس النوع، أو فيها اختيار مش مناسب للسؤال، أو اسم فئة وسط أسماء.
- سؤال معلومات عامة مش ذوق شخصي.
- تكرار أو سؤال محرج.
أمثلة حقيقية لأخطاء لازم تمسكها (من مراجعة قبل كده):
- «بتحب تشرب الشاي بتاعك إزاي؟ — كشري / مغلي / بالنعناع / بالقرنفل»: «كشري» أكل مش نوع شاي ⇒ غلط.
- «لو بتطلب أكلة سمك في مطعم، بتطلب سمك إيه؟ — سمك ثعبان / سمك سبيط / سمك جمبري / سمك سردين»: الجمبري والسبيط مش سمك، والثعبان مش أكلة ⇒ غلط.
- «بتحب الجبنة بتاعتك تكون طعمها عامل إزاي؟ — حادقة / دلعة / كريمية / ناشفة»: «دلعة» مش وصف طعم جبنة ⇒ غلط.
- «إيه المكتبة اللي بتفضلها وسط صحابك؟»: المكتبة مش حاجة بتتقضى وسط الصحاب ⇒ غلط.
- «أكتر حاجة بتبيعها في معارض الحرف؟»: السؤال عن القارئ ولا عن محل؟ ⇒ غلط.
القاعدة: لو أي اختيار مش داخل في نفس فكرة السؤال، أو كلمة مش منطقية في مكانها، اعدّه غلط.
الرد JSON بس بالشكل ده: {"bad":[أرقام الأسئلة الغلط]} — ولو كله سليم: {"bad":[]}`;

export async function reviewBatch(env, { seed } = {}) {
  const messages = [
    { role: 'system', content: REVIEW_PROMPT },
    { role: 'user', content: String(seed || '').slice(0, 3000) },
  ];
  const res = await genCall(env, messages);
  return { ok: Boolean(res.ok), text: String(res.text || ''), provider: res.provider || null, error: res.error || null };
}

export async function generateBatch(env, { seed } = {}) {
  const messages = [
    { role: 'system', content: GEN_PROMPT },
    { role: 'user', content: String(seed || '').slice(0, 600) },
  ];
  const res = await genCall(env, messages);
  return { ok: Boolean(res.ok), text: String(res.text || ''), provider: res.provider || null, error: res.error || null };
}

const LIMIT_PER_MINUTE = 20;
const MAX_CHARS = 700;

// سلسلة المزوّدين: أول واحد متاح بيبدأ، ولو وقع بنكمّل على اللي بعده في نفس الرسالة.
// github: النقطة العامة بترجّع "OK" نص بدل JSON دلوقتي، فمتأخرة لحد ما نتحقق منها. mistral: 402 عايز اشتراك
// 2026-12-29 · طلب محمد: Groq الأول (مفاتيحه شغالة وردوده أقوى)، وجيميني احتياطي فوري.
// 2026-12-31 · محمد: الموديل هو الضعف الحقيقي، فالمحادثة بقت على Gemini وGroq احتياطي فوري.
const PROVIDER_ORDER = ['gemini', 'groq', 'nvidia', 'openrouter', 'cerebras', 'github', 'workers']; // workers آخر حل بس: موديله بيرجّع حروف أجنبية وسط العربي // pollinations: حد مجاني لكل شبكة (45 ثانية) فمش مفيد كاحتياطي

const COOLDOWN = new Map(); // مزوّد -> وقت انتهاء التخطي
const COOLDOWN_BUSY_MS = 3 * 60 * 1000;   // حصة خلصت: 3 دقايق ويرجع
const COOLDOWN_BAD_KEY_MS = 6 * 60 * 60 * 1000; // مفتاح مرفوض: 6 ساعات

export function providerChain(env) {
  const out = [];
  if (!env) return out;
  for (const name of PROVIDER_ORDER) {
    if (name === 'groq' && !env.GROQ_API_KEY && !env.GROQ_API_KEY_2 && !env.GROQ_API_KEY_3) continue;
    if (name === 'github' && !env.GITHUB_MODELS_TOKEN) continue;
    if (name === 'openrouter' && !env.OPENROUTER_API_KEY) continue;
    if (name === 'gemini' && !geminiKeys(env).length) continue;
    if (name === 'mistral' && !env.MISTRAL_API_KEY) continue;
    if ((name === 'nvidia' || name === 'cerebras') && !env[COMPAT[name].key]) continue;
    if (name === 'pollinations' && env.POLLINATIONS_OFF === '1') continue;
    if (name === 'workers' && !(env.AI && typeof env.AI.run === 'function')) continue;
    if ((COOLDOWN.get(name) || 0) > Date.now()) continue;
    out.push(name);
  }
  return out;
}

export const PROVIDER_STATS = new Map(); // name -> { lastError, lastErrorAt, lastOkAt }

function stat(name, ok, error = '') {
  const cur = PROVIDER_STATS.get(name) || {};
  if (ok) cur.lastOkAt = Date.now();
  else {
    cur.lastError = String(error || '').slice(0, 120);
    cur.lastErrorAt = Date.now();
  }
  PROVIDER_STATS.set(name, cur);
  if (PROVIDER_STATS.size > 20) PROVIDER_STATS.clear();
}

// 2026-12-31 · قرار main: التبريد بيفرّق بين نوعين.
//  - ميت خالص (401/404/مفتاح مش موجود/رد مش JSON): تبريد طويل جدًا (٣٠ يوم).
//  - حصة خلصت (429 / quota / daily free): ٢٤ ساعة وبيرجع لوحده بكرة.
//  - أي فشل تاني (شبكة): ٣ دقايق.
const COOLDOWN_DEAD_MS = 30 * 24 * 60 * 60 * 1000;
const COOLDOWN_QUOTA_MS = 24 * 60 * 60 * 1000;

export function cooldownMsFor(error = '') {
  const e = String(error || '');
  if (/_(401|403|404)$/.test(e) || /_(no_key)$/.test(e) || /Unexpected token|not valid JSON/i.test(e)) return COOLDOWN_DEAD_MS;
  if (/_429$/.test(e) || /quota|daily free|rate limit|too many requests/i.test(e)) return COOLDOWN_QUOTA_MS;
  return COOLDOWN_BUSY_MS;
}

function cool(name, error = '') {
  COOLDOWN.set(name, Date.now() + cooldownMsFor(error));
  if (COOLDOWN.size > 20) COOLDOWN.clear();
}

/** المزوّد المتاح الأول. */
export function aiProvider(env) {
  if (!env) return null;
  for (const p of providerChain(env)) return p;
  return null;
}

export function aiReady(env) {
  return Boolean(aiProvider(env));
}

// بنشيل Markdown والرموز الزخرفية بس. الأقواس والشرطة والـ> مهمين في الكود فبنسيبهم.
const MARKDOWN_AND_ODD = /[*~`•·×∆€£\u2010-\u2015]/g;
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;
const MODEL_NAMES = /(llama|qwen|gemini|gpt|openai|anthropic|mistral|deepseek|claude|groq|huggingface)/i;
const EMOJI = /\p{Extended_Pictographic}/gu;

/** تنظيف رد الـAI: من غير Markdown ولا رموز غريبة، إيموجي واحد، وطول معقول. */
export function cleanAiText(raw, maxChars = MAX_CHARS) {
  if (!raw) return '';
  let t = String(raw).trim();
  t = t.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '');
  t = t.replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1');
  t = t.replace(/https?:\/\/\S+/g, '');
  t = t.replace(MARKDOWN_AND_ODD, ' ');
  t = t.replace(/^[ \t]*#{1,6}[ \t]*/gm, ''); // عناوين Markdown
  t = t.replace(/^[ \t]*[-–—][ \t]+/gm, '');

  // أرقام لاتينية على طول
  t = t.replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) & 0xf));

  // لو ذكر اسم موديل أو مزوّد، نشيل الجملة اللي فيها الاسم.
  if (MODEL_NAMES.test(t)) {
    const kept = t
      .split(/\n+/)
      .flatMap((line) => line.split(/(?<=[.!?؟])\s+/))
      .filter((part) => part.trim() && !MODEL_NAMES.test(part));
    t = kept.join(' ');
  }

  // إيموجي واحد على الأكثر.
  let seen = false;
  t = t.replace(EMOJI, (m) => {
    if (seen) return '';
    seen = true;
    return m;
  });

  t = t
    .replace(/[ \t]+/g, ' ')
    .replace(/ +([،.!?؟:])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s*assistant\s*:\s*/i, '')
    .trim();

  if (t.length > maxChars) {
    const cut = t.slice(0, maxChars);
    const stop = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('؟'), cut.lastIndexOf('!'), cut.lastIndexOf('\n'));
    t = (stop > maxChars * 0.5 ? cut.slice(0, stop + 1) : cut).trim();
  }
  return t;
}

function timeoutSignal(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

function messagesFor(text, context, meta = '') {
  const system = meta ? `${SYSTEM_PROMPT}\n\n${meta}` : SYSTEM_PROMPT;
  const messages = [{ role: 'system', content: system }, ...FEWSHOT]; // مسار الاختبار بس
  if (context) {
    // 2026-12-31 · الصيغة القديمة كانت بتخلي الموديل يوصف السياق بدل ما يجاوب.
    messages.push({ role: 'user', content: String(context).slice(0, 4000) });
    messages.push({ role: 'assistant', content: 'تمام.' });
  }
  messages.push({ role: 'user', content: String(text).slice(0, 2000) });
  return messages;
}

// نماذج مفتوحة المصدر متاحة على free tier بتاع Groq.
// موديلات Gemini الموجودة فعلاً (٢٠٢٦): القديمة اتقفلت
// ٢٠٢٦-١٢-٢٩ · flash-latest = gemini-3.8-flash وكوتته اليومية بتخلص بسرعة (٢٠ طلب/يوم لكل مشروع).
// lite آخر احتياطي: كوتته لوحدها وردّه مقبول، أحسن من إن البوت يسكت.
// ٢٠٢٦-١٢-٢٩ · lite الأول: هو الوحيد اللي بيرد على المفاتيح الجديدة (flash-latest كوتته ٢٠ طلب/يوم وخلصت).
// كل محاولة فاشلة بتاكل جزء من الثانية، فترتيب الموديلات = سرعة رد البوت.
// ٢٠٢٦-١٢-٢٩ · lite أساسي (٥٠٠ RPD) · gemma-4 احتياطي ضخم (١٤٤٠٠ RPD) · 3.1-lite (٥٠٠) · 3.8-flash (٢٠)
// 2026-12-31 · محمد: المحادثة على Gemini، وGroq احتياطي.
// ترتيب الموديلات من الاختبار الحقيقي على المفاتيح (١٢ استدعاء فعلي):
// 3-flash-preview بيرد بأقرب نبرة مصرية · 3.5-flash-lite و3.1-flash-lite شغالين كاحتياطي.
// gemini-2.5-pro وgemini-flash-latest وgemma-4-31b-it بيرجّعوا 404/فشل على المفاتيح دي — اتشالوا.
const GEMINI_MODELS = ['gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

/** مفاتيح Gemini بالترتيب — كل مشروع ليه كوتة لوحده. */
function geminiKeyList(env) {
  // المفاتيح الأحدث الأول: كل مشروع ليه كوتة لوحده
  return [
    // ٨ و٧ و٦ = أحدث المشاريع، فكوتتهم اليومية أوسع حاليًا
    ['gemini:8', env.GEMINI_API_KEY_8],
    ['gemini:7', env.GEMINI_API_KEY_7],
    ['gemini:6', env.GEMINI_API_KEY_6],
    ['gemini:3', env.GEMINI_API_KEY_3],
    ['gemini:2', env.GEMINI_API_KEY_2],
    ['gemini:1', env.GEMINI_API_KEY],
    ['gemini:5', env.GEMINI_API_KEY_5],
    // ٤ في الآخر: كوتته اليومية على lite خلصت (٥٠٠/٥٠٠) — بيتجرّب بس لو الباقي وقع
    ['gemini:4', env.GEMINI_API_KEY_4],
  ].filter(([, k]) => Boolean(k));
}

function geminiKeys(env) {
  return geminiKeyList(env).map(([, k]) => k);
}

// ٢٠٢٦-١٢-٢٩ · المفتاح اللي خلصت كوتته بيتعلّم في D1 لبكرة، فمش بنحرق وقت الرد في تجربته
// كل رسالة. وده اللي بيخلّي السلسلة تكمّل على مفتاح تاني بدل ما الطلب يفشل.
const keyCache = new Map();

function nextUtcMidnight() {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.toISOString();
}

async function markKeyDead(env, id, reason) {
  const until = nextUtcMidnight();
  keyCache.set(id, until);
  await run(
    env,
    'INSERT INTO key_state (key_id, exhausted_until, reason, at) VALUES (?, ?, ?, ?) ON CONFLICT(key_id) DO UPDATE SET exhausted_until = excluded.exhausted_until, reason = excluded.reason, at = excluded.at',
    [id, until, String(reason || '').slice(0, 60), new Date().toISOString()],
  ).catch(() => {});
}

/** تهدئة قصيرة للمفتاح (حد في الدقيقة) — مش تعليم مستهلك لآخر اليوم. */
const coolDown = new Map();
function coolKey(id, ms) {
  coolDown.set(id, Date.now() + ms);
  if (coolDown.size > 200) coolDown.clear();
}
function isCooling(id) {
  const until = coolDown.get(id);
  return Boolean(until && until > Date.now());
}

async function keyDead(env, id) {
  const hit = keyCache.get(id);
  if (hit && new Date(hit).getTime() > Date.now()) return true;
  const row = await first(env, 'SELECT exhausted_until FROM key_state WHERE key_id = ?', [id]).catch(() => null);
  if (row?.exhausted_until && new Date(row.exhausted_until).getTime() > Date.now()) {
    keyCache.set(id, row.exhausted_until);
    return true;
  }
  return false;
}

/** المفاتيح الصالحة النهاردة — المستهلك منها بيتخطّى. */
async function liveKeys(env, pairs) {
  const out = [];
  for (const [id, key] of pairs) {
    if (isCooling(id)) continue;
    if (await keyDead(env, id)) continue;
    out.push([id, key]);
  }
  return out;
}

// الموديلات الموجودة فعلاً على حساب Groq (اتأكدنا من /v1/models) — llama-3.1 اتشال خلاص
// 2026-12-29 · اتأكدنا حيًّا: gpt-oss-120b وqwen3.8-27b وallam-2-7b بيرجعوا 200،
// أما llama-3.3-70b-versatile فبيرجع 404 على الحساب ده (موديل مش متاح) — فمش أساسي.
const GROQ_MODELS = [
  'openai/gpt-oss-120b', // الأساسي
  'qwen/qwen3.8-27b',    // البديل
  'allam-2-7b',          // موديل عربي
];

// 2026-12-28 · مفتاح بيرجّع 401/403 بيتشال من السلسلة لباقي عمر الـisolate،
// عشان مايحرقش مهلة الرد في كل رسالة.
const BAD_GROQ_KEYS = new Set();

// 2026-12-31 · حد Groq اليومي (RPD) لكل موديل، مش لكل مفتاح. قبل كده أول 429 يومي
// على gpt-oss-120b كان بيعلم المفتاح كله «مستهلك لآخر اليوم»، فالمفتاح يموت
// وqwen اللي لسه فيه كوتة ميتجربش — وده اللي خلّى Groq واقف لحد ١ يناير.
const MODEL_DEAD = new Map(); // `${gid}|${model}` → وقت انتهاء التهدئة (ms)
const DAY_MS = 24 * 60 * 60 * 1000;

function modelCooling(gid, model) {
  const until = MODEL_DEAD.get(`${gid}|${model}`);
  return Boolean(until && until > Date.now());
}

function coolModel(gid, model) {
  MODEL_DEAD.set(`${gid}|${model}`, Date.now() + DAY_MS);
}

/** كل موديلات المفتاح ده في تهدئة يومية؟ ساعتها بس المفتاح نفسه ميت. */
function allModelsDead(gid, models) {
  return models.length > 0 && models.every((m) => modelCooling(gid, m));
}

function groqKeyList(env) {
  return [
    ['groq:1', env.GROQ_API_KEY],
    // groq:2 اتشال: بيرجّع 401 invalid_api_key (اتأكدنا 2026-12-29 من /v1/models) — مش بنحرق محاولة عليه.
    ['groq:2', null],
    ['groq:3', env.GROQ_API_KEY_3],
    ['groq:4', env.GROQ_API_KEY_4],
    ['groq:5', env.GROQ_API_KEY_5],
  ].filter(([, k]) => Boolean(k));
}

function groqKeys(env) {
  return groqKeyList(env)
    .map(([, k]) => k)
    .filter((k) => !BAD_GROQ_KEYS.has(k));
}

async function callGroq(env, messages, opts = {}) {
  // مش كل التركيبات: 4 موديلات × 3 مفاتيح = 12 محاولة بتحرق مهلة الرد كلها
  // أول موديلين بس: لو الأول رجّع 404 (موديل مش متاح) نجرب اللي بعده بدل ما نقع.
  const models = (env.GROQ_MODEL ? [env.GROQ_MODEL] : GROQ_MODELS).slice(0, 2);
  const keys = (await liveKeys(env, groqKeyList(env))).slice(0, 2);
  let last = 'groq_failed';
  for (const model of models) {
    if (opts.until && Date.now() > opts.until) { last = 'groq_budget'; break; }
    for (const [gid, key] of keys) {
      if (modelCooling(gid, model)) { last = 'groq_daily'; continue; }
      const t = timeoutSignal(4000); // سريع: لو ضرب 429 نروح لمزوّد تاني بدل ما نحرق مهلة الرد
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model,
            messages,
            temperature: opts.temperature ?? 0.65,
            max_tokens: opts.maxTokens ?? 700,
            ...(model.includes('gpt-oss') ? { reasoning_effort: 'low' } : {}),
          }),
          signal: t.signal,
        });
        if (!res.ok) {
          // مفتاح بايظ أو حد معدّل: نكمّل على المفتاح/الموديل اللي بعده، مش نوقف السلسلة
          if (res.status === 401 || res.status === 403) BAD_GROQ_KEYS.add(key);
          if (res.status === 429) {
            // تهدئة قصيرة بدل تعليم المفتاح مستهلك لآخر اليوم
            coolKey(gid, 90 * 1000);
            const detail = await res.text().catch(() => '');
            if (/per day|daily/i.test(detail)) {
              // الحد اليومي على الموديل ده بس — نكمّل على الموديل التاني بنفس المفتاح،
              // والمفتاح كله ميت بس لو كل موديلاته خلصت.
              coolModel(gid, model);
              if (allModelsDead(gid, models)) await markKeyDead(env, gid, 'groq_daily');
            }
          }
          last = `groq_${res.status}`;
          continue;
        }
        const body = await res.json();
        const text = body?.choices?.[0]?.message?.content || '';
        if (text) return { ok: true, text };
        last = 'groq_empty';
      } catch (e) {
        last = 'groq_failed';
      } finally {
        t.done();
      }
    }
  }
  return { ok: false, error: last };
}

// GitHub Models: مجاني بحساب GitHub (موديلات Azure AI) — سريع جدًا وبدون كارت
const GITHUB_MODELS = ['openai/gpt-4o-mini', 'openai/gpt-4o', 'meta/Llama-3.3-70B-Instruct'];

async function callGitHub(env, messages) {
  const models = env.GITHUB_MODEL ? [env.GITHUB_MODEL] : GITHUB_MODELS;
  let last = 'github_failed';
  for (const model of models) {
    const t = timeoutSignal(6000);
    try {
      const res = await fetch('https://models.github.ai/inference/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${env.GITHUB_MODELS_TOKEN}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({ model, messages, temperature: 0.9, max_tokens: 700 }),
        signal: t.signal,
      });
      if (!res.ok) {
        last = `github_${res.status}`;
        if (res.status === 401 || res.status === 403) return { ok: false, error: last };
        continue;
      }
      const body = await res.json();
      const text = body?.choices?.[0]?.message?.content || '';
      if (text) return { ok: true, text };
      last = 'github_empty';
    } catch (e) {
      last = 'github_failed: ' + String((e && e.message) || e).slice(0, 90);
    } finally {
      t.done();
    }
  }
  return { ok: false, error: last };
}

// نماذج مفتوحة المصدر مجانية على OpenRouter — بنجرّب بالترتيب.
// ٢٠٢٦-١٢-٢٩ · القايمة دي من /api/v1/models الحقيقي، مش من الذاكرة:
// deepseek-v4.1 و qwen3.8-235b و llama-4-scout و kimi-k3.1 مش موجودين كـfree خلاص (400 invalid model ID).
const OPENROUTER_MODELS = [
  'z-ai/glm-5.3:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'google/gemma-4-31b-it:free',
  'particle-ai/particle-1:free',
  'prime-intellect/intellect-4:free',
];

async function callOpenRouter(env, messages) {
  const models = env.OPENROUTER_MODEL ? [env.OPENROUTER_MODEL] : OPENROUTER_MODELS;
  let last = 'openrouter_failed';
  for (const model of models) {
    const t = timeoutSignal(9000);
    try {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          'HTTP-Referer': 'https://hamy-group-bot.moffr77.workers.dev',
          'X-Title': 'Hamy group bot',
        },
        body: JSON.stringify({ model, messages, temperature: 0.9, max_tokens: 600 }),
        signal: t.signal,
      });
      if (!res.ok) {
        const why = String(await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400);
        last = `openrouter_${res.status}${why ? `: ${why}` : ''}`;
        continue;
      }
      const body = await res.json();
      const text = body?.choices?.[0]?.message?.content || '';
      if (text) return { ok: true, text };
      last = 'openrouter_empty';
    } catch (e) {
      last = 'openrouter_failed';
    } finally {
      t.done();
    }
  }
  return { ok: false, error: last };
}

// Pollinations: مجاني بالكامل من غير مفتاح (متوافق مع OpenAI).
async function callPollinations(env, messages) {
  const models = env.POLLINATIONS_MODEL ? [env.POLLINATIONS_MODEL] : ['openai'];
  let last = 'pollinations_failed';
  // النقطة العامة بتاخد نص واحد، فبنسطّح الرسايل في برومبت واحد
  const prompt = messages
    .map((m) => `${m.role === 'system' ? 'تعليمات' : m.role === 'assistant' ? 'مساعد' : 'مستخدم'}: ${m.content}`)
    .join('\n\n');
  for (const model of models) {
    const t = timeoutSignal(12000);
    try {
      const res = await fetch(
        `https://text.pollinations.ai/${encodeURIComponent(prompt.slice(0, 3000))}?model=${encodeURIComponent(model)}&referrer=cyborg`,
        { method: 'GET', headers: { accept: 'text/plain' }, signal: t.signal },
      );
      if (!res.ok) {
        last = `pollinations_${res.status}`;
        continue;
      }
      const text = String(await res.text()).trim();
      if (text && !/^\s*\{/.test(text)) return { ok: true, text };
      last = text ? 'pollinations_error_json' : 'pollinations_empty';
    } catch (e) {
      last = 'pollinations_failed';
    } finally {
      t.done();
    }
  }
  return { ok: false, error: last };
}

async function callMistral(env, messages) {
  const t = timeoutSignal(8000);
  try {
    const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.MISTRAL_API_KEY}` },
      body: JSON.stringify({
        model: env.MISTRAL_MODEL || 'mistral-small-latest',
        messages,
        temperature: 0.9,
        max_tokens: 700,
      }),
      signal: t.signal,
    });
    if (!res.ok) return { ok: false, error: `mistral_${res.status}` };
    const body = await res.json();
    const text = body?.choices?.[0]?.message?.content || '';
    return text ? { ok: true, text } : { ok: false, error: 'mistral_empty' };
  } catch (e) {
    return { ok: false, error: 'mistral_failed' };
  } finally {
    t.done();
  }
}

/** بينضّف أي أثر تفكير أو توكنات من نص الموديل — بيرجّع آخر سطر نضيف. */
export function cleanModelText(raw) {
  const txt = String(raw || '').trim();
  if (!txt) return '';
  if (/tokens_usage|self-correction|thinking|\bWait,|^\(silence\)|stay quiet/i.test(txt)) {
    const lines = txt.split('\n').map((l) => l.trim()).filter(Boolean);
    const arabic = lines.filter((l) => /[\u0600-\u06FF]/.test(l) && !/[A-Za-z]{4,}/.test(l));
    const pick = arabic[arabic.length - 1] || '';
    return pick.replace(/^["'«»\s*-]+|["'«»\s]+$/g, '').slice(0, 300);
  }
  return txt.slice(0, 300);
}

/**
 * 2026-12-31 · قرار main: الإحساس بالسرعة. بنقرا رد جيمين وهو بيتولد (SSE)
 * وبنحدّث الرسالة في الجروب/الخاص كل ما ييجي نص جديد.
 * بيرجّع { ok, text } بالنص الكامل، أو { ok:false } لو الستريم مش متاح.
 */
// 2027-01-02 · الستريم كان بياكل ٩ ثواني ومش بيرجّع ولا حرف، وبعدين السلسلة بتلاقي
// ٢.٥ ثانية وتضرب مهلة — ده اللي حصل في الجروب الحقيقي ١٢:٢٠صZ (11.68s · streamed:false).
// من هنا: لو أول حرف مجاش في ٣.٥ ثانية، المحاولة دي فاشلة ومبنستناش باقي المهلة.
const FIRST_TOKEN_MS = 3500;

export async function callGeminiStream(env, messages, { onDelta = null, until = 0 } = {}) {
  const firstTokenMs = Number(env?.GEMINI_FIRST_TOKEN_MS) > 0 ? Number(env.GEMINI_FIRST_TOKEN_MS) : FIRST_TOKEN_MS;
  const keys = await liveKeys(env, geminiKeyList(env));
  if (!keys.length) return { ok: false, error: 'no_keys' };
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  // 2026-12-31 · سبب فشل الستريم كان مجهول («stream_failed» بس). بنسجل الحالة والنص الحرفي
  // عشان نعرف ليه أول نص ظاهر بييجي بعد ٩-١١ ثانية بدل ٣.
  let detail = null;
  // 2026-12-31 · flash-preview بيرجع 429 على الستريم لكل المفاتيح، فبنجرب الموديل التاني
  // (flash-lite) كتحسين. و٤ مفاتيح بدل ٢، والمفتاح اللي 429 بيتعمله تبريد.
  const streamModels = (env.GEMINI_MODEL ? [env.GEMINI_MODEL] : GEMINI_MODELS).slice(0, 2);
  for (const model of streamModels) {
  for (const [kid, key] of keys.slice(0, 4)) {
    if (until && Date.now() > until) return { ok: false, error: 'stream_budget', detail };
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${key}`;
    const at = timeoutSignal(9000);
    try {
      const streamBody = (withThinking) => JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: withThinking
          ? { temperature: 0.65, maxOutputTokens: 800, thinkingConfig: { thinkingBudget: 0 } }
          : { temperature: 0.65, maxOutputTokens: 800 },
      });
      let res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: streamBody(true),
        signal: at.signal,
      });
      // 2026-12-31 · 400 INVALID_ARGUMENT = الموديل بيرفض thinkingConfig في الستريم
      // (زي gemma في المسار العادي). بنعيد من غيره بدل ما نرميه.
      if (res.status === 400) {
        const retry = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: streamBody(false),
          signal: at.signal,
        }).catch(() => null);
        if (retry?.ok) res = retry;
      }
      if (!res.ok || !res.body) {
        detail = { model, key: kid, status: res.status, has_body: Boolean(res.body), body: String(await res.text().catch(() => '')).slice(0, 600) };
        // 429/403 على الستريم = المفتاح ده مش صالح للستريم دلوقتي؛ نبرّده ونكمّل على اللي بعده.
        if (res.status === 429 || res.status === 403 || res.status === 401) coolKey(kid, 5 * 60 * 1000);
        at.done();
        continue;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      const attemptStart = Date.now();
      let buf = '';
      let text = '';
      let cut = false;
      for (;;) {
        if (until && Date.now() > until) { cut = true; break; }
        // مفيش ولا حرف لحد دلوقتي: بنستنى القراية بس بحد أول حرف، لأن read() ممكن
        // تفضل معلقة للأبد (الاتصال مفتوح ومفيش داتا) والمهلة كلها تروح عليها.
        let chunk;
        if (!text) {
          const left = firstTokenMs - (Date.now() - attemptStart);
          if (left <= 0) {
            at.done();
            detail = { model, key: kid, stall: true, waited_ms: Date.now() - attemptStart };
            return { ok: false, error: 'stream_stall', detail };
          }
          let timer = null;
          const guard = new Promise((resolve) => { timer = setTimeout(() => resolve({ __stall: true }), left); });
          chunk = await Promise.race([reader.read(), guard]);
          if (timer) clearTimeout(timer);
          if (chunk && chunk.__stall) {
            at.done();
            detail = { model, key: kid, stall: true, waited_ms: Date.now() - attemptStart };
            return { ok: false, error: 'stream_stall', detail };
          }
        } else {
          chunk = await reader.read();
        }
        const { value, done } = chunk;
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const j = JSON.parse(payload);
            const part = j?.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('') || '';
            if (part) {
              text += part;
              if (onDelta) await onDelta(text).catch(() => null);
            }
          } catch { /* جزء بايظ = نتخطاه */ }
        }
      }
      at.done();
      const trimmed = text.trim();
      if (!trimmed) continue;
      // 2026-12-31 · ستريم اتقطع بالمهلة = مش رد. «أسر» طلعت للعضو كرد نهائي قبل كده
      // لأن أي نص جزئي كان بيتقبل. بنقبل الجزء بس لو جملة كاملة أو طويل كفاية.
      const complete = /[.!؟?…\n]\s*$/.test(trimmed) || trimmed.length >= 120;
      if (cut && !complete) return { ok: false, error: 'stream_cut', partial: trimmed };
      return { ok: true, text: trimmed, model };
    } catch (e) {
      detail = { model, error: String((e && e.message) || e).slice(0, 160) };
      at.done();
      continue;
    }
  }
  }
  return { ok: false, error: 'stream_failed', detail };
}

/** بروفة ستريم من التشخيص: بترجّع سبب الفشل الحرفي كامل. */
export async function streamProbe(env, text) {
  const messages = [
    { role: 'system', content: 'انت مساعد بيتكلم مصري.' },
    { role: 'user', content: String(text || 'قول كلمة تمام').slice(0, 200) },
  ];
  const t0 = Date.now();
  const out = await callGeminiStream(env, messages, { until: Date.now() + 12000 }).catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
  return { ms: Date.now() - t0, ok: Boolean(out?.ok), text: String(out?.text || '').slice(0, 120), error: out?.error || null, detail: out?.detail || null };
}

// 2026-12-31 · زي Groq: حد الموديل بيتحسب للموديل مش للمفتاح. flash-preview بيرجع
// 429 لكل المفاتيح، فكل رد كان بيحرق محاولة عليه الأول (٤.٥ ثانية في القياس)
// قبل ما يوصل لموديل شغال. بنبرّده ١٠ دقايق لو كل مفاتيحه 429.
const GEM_MODEL_COOL = new Map();
let LAST_GOOD_GEMINI = null;

async function callGemini(env, messages, opts = {}) {
  let last = 'gemini_failed';
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  // 2026-12-31 · الموديل اللي نجح آخر مرة بيبدأ الأول — بدل ما كل رد يبدأ بموديل
  // حصته خلصت (flash-preview) ويضيع وقت في 429. لو نجح تاني بيفضل الأول، ولو فشل بيرجع للترتيب.
  const baseModels = env.GEMINI_MODEL ? [env.GEMINI_MODEL] : GEMINI_MODELS;
  const models = LAST_GOOD_GEMINI && baseModels.includes(LAST_GOOD_GEMINI)
    ? [LAST_GOOD_GEMINI, ...baseModels.filter((m) => m !== LAST_GOOD_GEMINI)]
    : baseModels;
  const gkeys = opts?.keys || (await liveKeys(env, geminiKeyList(env)));
  for (const model of models) {
  if (opts.until && Date.now() > opts.until) { last = 'gemini_budget'; break; }
  if ((GEM_MODEL_COOL.get(model) || 0) > Date.now()) { last = 'gemini_429'; continue; }
  let triedKeys = 0;
  let limitedKeys = 0;
  for (const [kid, key] of gkeys) {
  triedKeys += 1;
  if (opts.until && Date.now() > opts.until) { last = 'gemini_budget'; break; }
  // 2026-12-31 · Gemini بياخد ٤-٦ ثواني على الرد العادي، فمهلة ٤.٥ ثانية كانت بتقطعه
  // والبوت يرد بجملة من البنك مكان إجابة حقيقية. ٨ ثواني حد أقصى للمحاولة.
  const t = timeoutSignal(8000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
    const payload = {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      // 2026-12-29 · موديلات Gemini 2.5 بتفكر بصوت عالي وبتسرّب التفكير في النص
      // («self-correction:»، «(silence)»). بنقفل التفكير وبناخد ٧٠٠ توكن.
      generationConfig: {
        temperature: 0.65,
        // 2026-12-31 · ٧٠٠ كان بيقطع الإجابة في نص الجملة — ٨٠٠ بيسيب مساحة للجملة الأخيرة.
        maxOutputTokens: 800,
        thinkingConfig: { thinkingBudget: 0 },
      },
    };
    // كل محاولة ليها مهلتها: مهلة واحدة مشتركة كانت بتخلي المحاولة التانية
    // تاكل وقت الأولى والتالتة تتقطع، فالموديل يبان فاشل وهو سليم.
    const post = (body) => {
      const at = timeoutSignal(8000);
      return fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: at.signal,
      }).finally(() => at.done());
    };
    let res = await post(payload);
    // ٢٠٢٦-١٢-٢٩ · gemma-4 بترفض thinkingConfig بـ400. بنعيد الطلب من غيره
    // بدل ما نرمي الموديل اللي حصته ١٤٤٠٠ في اليوم.
    if (res.status === 400) {
      const plain = { ...payload, generationConfig: { ...payload.generationConfig } };
      delete plain.generationConfig.thinkingConfig;
      const retry = await post(plain);
      if (retry.ok) res = retry;
      else {
        // gemma-4 بترفض systemInstruction كمان: بنحط التعليمات في أول رسالة مستخدم.
        const inline = {
          contents: [{ role: 'user', parts: [{ text: `${system}\n\n${contents.map((c) => c.parts.map((x) => x.text).join(' ')).join('\n')}` }] }],
          generationConfig: { temperature: 0.65, maxOutputTokens: 700 },
        };
        const retry2 = await post(inline);
        if (retry2.ok) res = retry2;
      }
    }
    if (!res.ok) {
      last = `gemini_${res.status}`;
      // ٢٠٢٦-١٢-٢٩ · 400 من غير سبب = تخمين. بنرجّع نص جوجل نفسه.
      if (res.status === 400) {
        const why = String(await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 220);
        last = `gemini_400: ${why}`;
      }
      // ٢٠٢٦-١٢-٢٩ · 404 = الموديل مش موجود خالص، فمفيش فايدة نجرّبه بكل مفتاح.
      // بنكسر حلقة المفاتيح ونروح للموديل اللي بعده على طول (وفر وقت رد).
      if (res.status === 404) break;
      // 429 = كوتة المفتاح خلصت: علّمه لبكرة وروح على اللي بعده
      // ٢٠٢٦-١٢-٢٩ · 429 = حد في الدقيقة غالبًا، مش كوتة يوم. بنعمل تهدئة دقيقة ونفضل نجرّبه.
      // كوتة اليوم الحقيقية بتيجي 403 أو برسالة فيها per day / daily limit.
      if (res.status === 429) {
        coolKey(kid, 90 * 1000);
        limitedKeys += 1;
      } else if (res.status === 403) {
        const detail = await res.text().catch(() => '');
        if (/per day|daily|quota/i.test(detail)) await markKeyDead(env, kid, 'gemini_403');
      }
      continue; // 404 موديل مش موجود / 429 كوتة: نجرب مفتاح أو موديل تاني
    }
    const body = await res.json();
    const raw = body?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    // لو لسه فيه أثر تفكير، بناخد آخر سطر نضيف عربي
    const text = cleanModelText(raw);
    if (text) { LAST_GOOD_GEMINI = model; return { ok: true, text, model }; }
    last = 'gemini_empty';
  } catch (e) {
    last = 'gemini_failed';
  } finally {
    t.done();
  }
  }
  if (triedKeys && limitedKeys === triedKeys) GEM_MODEL_COOL.set(model, Date.now() + 10 * 60 * 1000);
  }
  return { ok: false, error: last || 'gemini_no_model' };
}

async function callWorkersAi(env, messages) {
  const t = timeoutSignal(9000);
  try {
    const out = await env.AI.run(env.WORKERS_AI_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      messages,
      max_tokens: 600,
      temperature: 0.9,
    });
    const text = typeof out === 'string' ? out : out?.response || '';
    return text ? { ok: true, text } : { ok: false, error: 'workers_empty' };
  } catch (e) {
    return { ok: false, error: 'workers_failed: ' + String(e && e.message ? e.message : e).slice(0, 300) };
  } finally {
    t.done();
  }
}

/** كاش ردود في D1 — الذاكرة في الـisolate بتموت، فالكاش الدائم بيقلل النداءات فعليًا. */
const CACHE_MS = 7 * 24 * 60 * 60 * 1000;

async function cacheGet(env, key) {
  const row = await first(env, 'SELECT answer FROM ai_cache WHERE qkey = ? AND at > ?', [
    key,
    new Date(Date.now() - CACHE_MS).toISOString(),
  ]).catch(() => null);
  return row?.answer || '';
}

async function cachePut(env, key, answer) {
  await run(
    env,
    'INSERT INTO ai_cache (qkey, answer, at) VALUES (?, ?, ?) ON CONFLICT(qkey) DO UPDATE SET answer = excluded.answer, at = excluded.at',
    [key, String(answer).slice(0, 1500), new Date().toISOString()],
  ).catch(() => {});
}

/** سؤال للـAI. بيرجع { ok, text, provider } — النص منظّف وجاهز للإرسال. */
// ٢٠٢٦-١٢-٢٩ · مزوّدين مجانيين OpenAI-compatible: NVIDIA Build و Cerebras.
// بيشتغلوا أول ما المفتاح يتحدد في الأسرار — من غير أي تغيير في الكود.
const COMPAT = {
  nvidia: {
    url: 'https://integrate.api.nvidia.com/v1/chat/completions',
    key: 'NVIDIA_API_KEY',
    models: ['moonshotai/kimi-k3.1-pro', 'deepseek-ai/deepseek-v4.1', 'qwen/qwen3.8-235b'],
  },
  cerebras: {
    url: 'https://api.cerebras.ai/v1/chat/completions',
    key: 'CEREBRAS_API_KEY',
    models: ['qwen3-235b', 'gpt-oss-120b'],
  },
};

function compatCaller(name) {
  return async function callCompat(env, messages) {
    const cfg = COMPAT[name];
    const key = env[cfg.key];
    if (!key) return { ok: false, error: `${name}_no_key` };
    if (isCooling(`${name}:1`)) return { ok: false, error: `${name}_cooling` };
    let last = `${name}_failed`;
    for (const model of cfg.models) {
      const t = timeoutSignal(9000);
      try {
        const res = await fetch(cfg.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, messages, temperature: 0.65, max_tokens: 700 }),
          signal: t.signal,
        });
        if (!res.ok) {
          last = `${name}_${res.status}`;
          if (res.status === 429) coolKey(`${name}:1`, 90 * 1000);
          if (res.status === 401 || res.status === 403) coolKey(`${name}:1`, 10 * 60 * 1000);
          continue;
        }
        const body = await res.json();
        const text = body?.choices?.[0]?.message?.content || '';
        if (text) return { ok: true, text };
        last = `${name}_empty`;
      } catch {
        last = `${name}_failed`;
      } finally {
        t.done();
      }
    }
    return { ok: false, error: last };
  };
}

const CALLERS = {
  nvidia: compatCaller('nvidia'),
  cerebras: compatCaller('cerebras'),
  groq: callGroq,
  github: callGitHub,
  pollinations: callPollinations,
  openrouter: callOpenRouter,
  gemini: callGemini,
  mistral: callMistral,
  workers: callWorkersAi,
};

const ARABIC_LETTER = /[\u0600-\u06FF]/;
const LATIN_LETTER = /[A-Za-z]/;

function mostly(script, str) {
  const letters = String(str).match(/[\p{L}]/gu) || [];
  if (!letters.length) return 0;
  const hit = letters.filter((ch) => (script === 'ar' ? ARABIC_LETTER.test(ch) : LATIN_LETTER.test(ch))).length;
  return hit / letters.length;
}

/** السؤال لاتيني والرد عربي؟ نعيد مرة واحدة بتعليمات صريحة. */
const PRACTICAL = /(وصفة|اطبخ|طبخ|مقادير|خطوات|اشرح|شرح|ازاي|إزاي|كيف|علمني|كود|دالة|برنامج|احسب|حل|فسر|explain|how to|recipe|code|steps)/i;

/** السؤال عملي (محتاج تفصيل) ولا كلام عادي؟ */
export function isPractical(text) {
  return PRACTICAL.test(String(text || ''));
}

const REPLY_CACHE = new Map(); // نص السؤال -> { text, at }


function cacheKey(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** ردود متكررة (تحية/نكتة/مين انت) من الكاش عشان الكوتة متتصرفش. */
export async function askAi(env, { text, context = '', maxChars = null, meta = '', cache = false, until = 0, maxProviders = 0, trace = null } = {}) {
  // 2026-12-31 · ميزانية وقت واحدة: السلسلة بتوقف نفسها قبل مهلة المستدعي،
  // فمفيش محاولة بتتقطع في نصها ومفيش مهلة بتسبق السلسلة.
  let chain = providerChain(env);
  if (maxProviders > 0) chain = chain.slice(0, maxProviders);
  if (!chain.length) return { ok: false, error: 'off' };

  // كاش: أسئلة قصيرة من غير سياق — بنرد من الذاكرة لو لسه طازة
  const key = cacheKey(text);
  // كاش: سؤال عام ومتكرر — حتى لو معاه سياق، لو المستدعي سامح بالكاش
  const cacheable = key.length <= 80 && (cache || (!context && !meta));
  if (cacheable) {
    const hit = REPLY_CACHE.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return { ok: true, text: hit.text, provider: 'cache' };
    const stored = await cacheGet(env, key);
    if (stored) return { ok: true, text: stored, provider: 'cache' };
  }
  const messages = messagesFor(text, context, meta);
  const errors = [];

  // فرانكو-أرابيك: حروف لاتيني + أرقام أو كلمات فرانكو مشهورة = عربي مش إنجليزي
  const franco = /[a-z]/i.test(text) && (/[2-9]/.test(text) || /\b(a7a|7abibi|7abib|ezayak|ezay|msh|5alas|2bl|3am|4a|enta|ana|ya|eh|bt3mel|ta3ban|awi|basha|7aga|kda|keda|3la|ely|el|fe|mn|howa|heya)\b/i.test(text));
  const latinQuestion = !franco && mostly('latin', text) > 0.7;

  for (const name of chain) {
    if (until && Date.now() > until) { errors.push('budget'); break; }
    // 2027-01-02 · أثر المحاولات: لما المهلة تكسب السباق، نتيجة askAi بتضيع وكنّا
    // بنسجل tried:null. دلوقتي كل محاولة بتتسجل في trace المستدعي.
    const t0 = Date.now();
    let res = await CALLERS[name](env, messages, until ? { until } : {});
    // 2026-12-31 · قرار main: محاولة تانية واحدة بس، وبعد ٤٠٠ms، ولو الخطأ شبكة
    // (`_failed` مش 429). التقطّع العابر (زي ١١:١٠م في الجروب الحقيقي) بيروح في ثانية.
    // مش بنزود عن كده: لو التانية فشلت، السلسلة تكمّل والرد الاحتياطي هو اللي بيظهر.
    if (!res.ok && /_failed\b/.test(res.error || '') && (!until || Date.now() + 600 < until)) {
      await new Promise((r) => setTimeout(r, 400));
      const t2 = Date.now();
      const second = await CALLERS[name](env, messages, until ? { until } : {}).catch(() => ({ ok: false, error: res.error }));
      // رقم للقياس: المحاولة التانية بتنجح قد إيه — عشان نعرف قيمتها مش نحس بيها.
      await noteAiStats(env, { provider: second?.ok ? `retry-ok:${name}` : `retry-fail:${name}`, ok: Boolean(second?.ok), ms: Date.now() - t2 }).catch(() => null);
      if (second?.ok) res = second;
      else res = { ...second, retried: true };
    }
    stat(name, Boolean(res.ok), res.error);
    if (trace && Array.isArray(trace.tried)) {
      trace.tried.push({ name, ok: Boolean(res.ok), error: res.ok ? null : String(res.error || 'unknown').slice(0, 80), ms: Date.now() - t0 });
    }
    if (res.ok) {
      const clean = cleanAiText(res.text, maxChars || (isPractical(text) ? 1200 : MAX_CHARS));
      if (!clean) {
        errors.push(`${name}_empty`);
        continue;
      }
      // اتحقق من اللغة: رد عربي على سؤال لاتيني = نعيد مرة واحدة بتعليمات صريحة.
      if (latinQuestion && mostly('ar', clean) > 0.35) {
        const retry = await CALLERS[name](env, [
          ...messages,
          { role: 'assistant', content: clean },
          { role: 'user', content: 'Reply again fully in the same language as my question. No Arabic words at all.' },
        ]);
        const fixed = retry.ok ? cleanAiText(retry.text, maxChars || MAX_CHARS) : '';
        if (fixed && mostly('ar', fixed) < 0.2) return { ok: true, text: stripRefs(fixed), rawText: fixed, provider: name };
        errors.push(`${name}_lang`);
        continue;
      }
      if (cacheable) {
        // سطر المراجع المخفي بيتشال قبل أي كاش — وإلا بيتخزن ويظهر للمستخدم
        const forCache = clean.replace(/\[\[REF:[\s\S]*?\]\]/gi, '').trim();
        if (REPLY_CACHE.size > 400) REPLY_CACHE.clear();
        REPLY_CACHE.set(key, { text: forCache, at: Date.now() });
        await cachePut(env, key, forCache);
      }
      return { ok: true, text: stripRefs(clean), rawText: clean, provider: name };
    }
    errors.push(res.error);
    // حصة خلصت أو مفتاح مرفوض: منجربوش تاني لمدة قصيرة/طويلة.
    // 2026-12-31 · وكمان أي مزوّد بيرجع فشل صلب (404 / رد مش JSON / مفتاح مش موجود):
    // GitHub Models بيرد «OK» نص عادي (مش API) وpollinations بيرد 404 — كل رد كان
    // بيضيع ~٠.٨ ثانية عليهم قبل ما السلسلة تكمل. بنبرّدهم بدل ما نضربهم كل مرة.
    if (/_(429|401|403|404)$/.test(res.error || '')
      || /_(no_key)$/.test(res.error || '')
      || /Unexpected token|not valid JSON/i.test(res.error || '')
      || /quota|daily free|rate limit|too many requests/i.test(res.error || '')) cool(name, res.error);
  }
  return { ok: false, error: errors.join(',') || 'all_failed' };
}

// 2026-12-31 · قرار main: عدّاد لكل مزوّد — مين رد، كام مرة، متوسط الزمن.
export async function noteAiStats(env, { provider, ok, ms, chatId = null, userId = null }) {
  const name = String(provider || 'unknown').slice(0, 60);
  const took = Math.max(0, Math.min(120000, Math.round(Number(ms) || 0)));
  // 2026-12-31 · بنسجل الشات والعضو كمان — عشان نقدر نقول «كام عضو اتأثر» بالرقم
  // بدل ما نستنتج من الأرشيف.
  await run(env, 'INSERT INTO ai_stats (provider, ok, ms, ts, chat_id, user_id) VALUES (?, ?, ?, ?, ?, ?)', [name, ok ? 1 : 0, took, new Date().toISOString(), chatId ?? null, userId ?? null]).catch(() => null);
}

/** إحصائيات المزوّدين لآخر عدد ساعات (تشخيص). */
export async function aiStats(env, hours = 24) {
  const since = new Date(Date.now() - Math.max(1, Number(hours) || 24) * 3600 * 1000).toISOString();
  return all(env, 'SELECT provider, COUNT(*) AS n, SUM(ok) AS ok_n, AVG(ms) AS avg_ms, MAX(ms) AS max_ms FROM ai_stats WHERE ts >= ? GROUP BY provider ORDER BY n DESC', [since]).catch(() => []);
}

/** حد أقصى للرسائل في الدقيقة لكل عضو. */
export async function aiRateOk(env, userId, limit = LIMIT_PER_MINUTE) {
  const since = new Date(Date.now() - 60 * 1000).toISOString();
  const row = await first(env, 'SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = ? AND ts >= ?', [userId, since]);
  if ((row?.n || 0) >= limit) return false;
  await run(env, 'INSERT INTO ai_usage (user_id, ts) VALUES (?, ?)', [userId, new Date().toISOString()]);
  return true;
}

/** معلومة سريعة من ويكيبيديا (عربي وإنجليزي) عشان الأسئلة الواقعية تبقى حديثة. */
export async function wikiContext(text) {
  const q = String(text || '').trim();
  if (q.length < 4) return '';
  const search = async (lang) => {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=1&origin=*`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) }).catch(() => null);
    if (!res || !res.ok) return '';
    const body = await res.json().catch(() => null);
    const title = body?.query?.search?.[0]?.title;
    if (!title) return '';
    const sum = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {
      signal: AbortSignal.timeout(3500),
    }).catch(() => null);
    if (!sum || !sum.ok) return '';
    const page = await sum.json().catch(() => null);
    const extract = String(page?.extract || '').trim();
    if (!extract) return '';
    return `${title}: ${extract.slice(0, 500)}`;
  };
  const ar = await search('ar').catch(() => '');
  if (ar) return ar;
  const en = await search('en').catch(() => '');
  if (en) return en;
  return ddgAnswer(q).catch(() => '');
}

/** إجابة سريعة من DuckDuckGo (مجاني، من غير مفتاح). */
export async function ddgAnswer(q) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1&kl=eg-ar`;
  const res = await fetch(url, { signal: AbortSignal.timeout(3500) }).catch(() => null);
  if (!res || !res.ok) return '';
  const body = await res.json().catch(() => null);
  const text = String(body?.AbstractText || body?.Answer || '').trim();
  if (!text) return '';
  return text.slice(0, 500);
}

/** السؤال محتاج بحث؟ */
export function needsLookup(text) {
  const q = String(text || '');
  if (q.length < 6) return false;
  return /(اخبار|أخبار|سعر|أسعار|كام|بكام|مين|ايه هو|إيه هو|آخر إصدار|اخر اصدار|اصدار|نسخة|version|latest|news|price|who is|what is|when did|how much|2025|2026)/i.test(q);
}

/** سؤال عن صورة: Gemini مجاني (رؤية) — بيرجع نص منظّف. */
export async function askVision(env, { base64, mime = 'image/jpeg', question = 'قولي إيه اللي في الصورة' } = {}) {
  if (!geminiKeys(env).length) return { ok: false, error: 'no_vision' };
  const models = env.GEMINI_VISION_MODEL ? [env.GEMINI_VISION_MODEL] : GEMINI_MODELS;
  for (const model of models) {
  const t = timeoutSignal(15000);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKeys(env)[0]}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [
            {
              role: 'user',
              parts: [{ text: question }, { inline_data: { mime_type: mime, data: base64 } }],
            },
          ],
          generationConfig: { temperature: 0.5, maxOutputTokens: 900 },
        }),
        signal: t.signal,
      },
    );
    if (!res.ok) {
      if (res.status === 404) continue;
      return { ok: false, error: `vision_${res.status}` };
    }
    const body = await res.json();
    const text = body?.candidates?.[0]?.content?.parts?.map((x) => x.text || '').join('') || '';
    const clean = cleanAiText(text);
    if (clean) return { ok: true, text: clean };
    return { ok: false, error: 'vision_empty' };
  } catch (e) {
    return { ok: false, error: 'vision_failed' };
  } finally {
    t.done();
  }
  }
  return { ok: false, error: 'vision_no_model' };
}

/** بياخد الصورة من تيليجرام ويحوّلها base64 ويسأل عنها. */
export async function answerPhoto(env, message, question) {
  const chatId = message.chat.id;
  const photos = message.photo || [];
  const fileId = photos.length ? photos[photos.length - 1].file_id : null;
  if (!fileId) return { ok: false, error: 'no_photo' };
  const info = await call(env, 'getFile', { file_id: fileId });
  const path = info?.result?.file_path;
  if (!path) return { ok: false, error: 'no_file' };
  const res = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${path}`, { signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!res || !res.ok) return { ok: false, error: 'download_failed' };
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > 8 * 1024 * 1024) {
    await sendMessage(env, chatId, 'الصورة كبيرة أوي، ابعتلي صورة أصغر شوية وأنا أشرحها.');
    return { ok: false, error: 'too_big' };
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const base64 = btoa(binary);
  await call(env, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
  const out = await askVision(env, { base64, mime: 'image/jpeg', question: question || 'شوف الصورة دي ورد على اللي فيها. لو فيها مسألة حلها خطوة بخطوة، ولو فيها نص اقراه أو ترجمه.' });
  if (!out.ok) {
    await sendMessage(env, chatId, 'مش قادر أشوف الصورة دلوقتي، جرّب تبعتها تاني بعد شوية.');
    return out;
  }
  const extra = message.chat.type !== 'private' && message.message_id
    ? { reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } }
    : {};
  await sendMessage(env, chatId, escapeHtml(out.text), extra);
  return out;
}

// قاموس فرانكو-أرابيك: كلمات شائعة + خريطة حروف
const FRANCO_WORDS = {
  'a7a': 'احا', '7abibi': 'حبيبي', '7abiby': 'حبيبي', '3amel': 'عامل', '3amal': 'عمل', 'ezay': 'ازاي', 'ezayak': 'ازيك',
  'ezayek': 'ازيك', '5alas': 'خلاص', '2bl': 'قبل', '4a': 'قبل', 'msh': 'مش', 'mish': 'مش', 'awi': 'اوي', 'kda': 'كده',
  'keda': 'كده', '3la': 'على', '3shan': 'عشان', 'leh': 'ليه', 'fen': 'فين', 'emta': 'امتى', 'mazzika': 'مزيكا',
  'enta': 'انت', 'enty': 'انتي', 'ana': 'انا', 'howa': 'هو', 'heya': 'هي', 'eh': 'ايه', 'ya': 'يا', 'basha': 'باشا',
  'ta3ban': 'تعبان', 'ta3bana': 'تعبانة', '7aga': 'حاجة', '7agat': 'حاجات', 'kwayes': 'كويس', 'kwayesa': 'كويسة',
  'gedan': 'جدا', '3andak': 'عندك', '3andy': 'عندي', 'mn': 'من', 'fe': 'في', 'el': 'ال', 'ely': 'اللي', 'bt3mel': 'بتعمل',
  'bta3mel': 'بتعمل', '3ayez': 'عايز', '3awez': 'عايز', 'momken': 'ممكن', 'shokran': 'شكرا', 'salam': 'سلام',
  'sa7': 'صح', 'ghalat': 'غلط', '2wy': 'اوي', 'akhi': 'اخي', '5alاص': 'خلاص', 'zay': 'زي', 'bas': 'بس', 'lw': 'لو',
  'a7san': 'احسن', 'kbeer': 'كبير', 'so8ayar': 'صغير', 'soghayar': 'صغير', '8aly': 'غالي', '3alya': 'عالية',
};
const FRANCO_LETTERS = [
  ['kh', 'خ'], ['sh', 'ش'], ['th', 'ث'], ['gh', 'غ'], ['aa', 'ا'], ['ee', 'ي'], ['oo', 'و'],
  ['2', 'ء'], ['3', 'ع'], ['5', 'خ'], ['7', 'ح'], ['4', 'ق'], ['6', 'ط'], ['8', 'غ'], ['9', 'ص'],
];

/** بيحوّل الفرانكو لعربي قبل ما يروح للموديل. بيرجع النص زي ما هو لو مش فرانكو. */
export function francoToArabic(text) {
  const raw = String(text || '');
  if (!/[a-z]/i.test(raw) || !/[2-9]/.test(raw)) return raw;
  return raw
    .split(/(\s+)/)
    .map((token) => {
      if (!token.trim() || !/[a-z0-9]/i.test(token)) return token;
      const key = token.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (FRANCO_WORDS[key]) {
        return token.replace(/[A-Za-z0-9']+/, FRANCO_WORDS[key]);
      }
      let out = token;
      for (const [from, to] of FRANCO_LETTERS) out = out.replace(new RegExp(from, 'gi'), to);
      return out;
    })
    .join('');
}

/** بيقسّم الرد الطويل عند آخر جملة قبل 1200 حرف، بدل ما يتقص. */
/** حد الطول الفعلي: ٢٠ كلمة، وبيقص عند آخر جملة كاملة لو يقدر. */
export function capWords(text, max = 20) {
  const t = String(text || '').trim();
  if (!t) return t;
  const words = t.split(/\s+/);
  if (words.length <= max) return t;
  const head = words.slice(0, max).join(' ');
  const lastStop = Math.max(head.lastIndexOf('.'), head.lastIndexOf('؟'), head.lastIndexOf('!'), head.lastIndexOf('\n'));
  const cut = lastStop > head.length * 0.4 ? head.slice(0, lastStop + 1) : `${head}…`;
  return cut.trim();
}

export function splitReply(text, limit = 1200) {
  const t = String(text || '').trim();
  if (t.length <= limit) return [t];
  const parts = [];
  let rest = t;
  while (rest.length > limit && parts.length < 2) {
    const cut = rest.slice(0, limit);
    const stop = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('؟'), cut.lastIndexOf('!'), cut.lastIndexOf('\n'));
    const at = stop > limit * 0.4 ? stop + 1 : limit;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}


// ---------------- دماغ محلية: صفر نت ----------------





/** رد على «تمام» وأخواتها وهو بيرد على رسالة البوت: مبني على نص رسالة البوت. */
function ackFollowUp(ctx) {
  const cut = ctx.length > 50 ? `${ctx.slice(0, 50)}…` : ctx;
  const opts = [
    `تمام — تحب نكمل في «${cut}» ولا حاجة تانية؟`,
    `ماشي 👍 «${cut}» — نكمل فيها؟`,
  ];
  return opts[Math.floor(Math.random() * opts.length)];
}

const LIGHT = [
  'ما تزعلش يا صاحبي، الدنيا بتمشي وبتفك.',
  'خد الأمور بسيطة، الحاجة اللي بتتحل بالزعل بتتحل بالضحك أسرع.',
  'عايز نصيحة؟ نام كويس، اشرب مية، وابعد عن اللي بينكد عليك.',
  'أنا معاك، قولي وأنا أسمع.',
];

const HUMOR = [
  { words: ['ايه', 'إيه', 'ايه دا', 'ايه ده', 'ايه يا عم'], replies: ['خدتك عليه 😂', 'إيه اللي واقع منك؟ 😂', 'ايه يا عم، قولي إيه الحكاية 😂'] },
  { words: ['احا', 'احه', 'اوبا', 'يا نهار', 'يا ساتر', 'لا حول'], replies: ['فنس وافتحها 😂', 'يا نهار، إيه اللي حصل؟ 😂', 'احا احا، اهدى يا عم 😂'] },
  { words: ['فيه ايه', 'في ايه', 'فيه إيه'], replies: ['فيه محشي، تغرف ولا تحشي؟ 😂', 'فيه كوارع، تغرف ولا تحشي؟ 😂'] },
  { words: ['هههه', 'ههههه', 'هههههه', 'خخخ'], replies: ['ههههه، إيه الضحكة الحلوة دي 😂', 'بتضحك على إيه؟ قولي أضحك معاك 😂'] },
  { words: ['تمام', 'ماشي', 'اوك', 'أوك', 'حلو', 'طيب'], replies: ['ماشي يا معلم، لو محتاج حاجة أنا هنا 👍', 'تمام يا صاحبي 😎'] },
  { words: ['يسطا', 'ياسطا', 'يا يسطا', 'يا عم', 'يا صاحبي'], replies: ['أيوة يا صاحبي، قولي 😎', 'خير يا معلم، سامعك 😎'] },
  { words: ['مالك', 'مالك يا عم'], replies: ['مفيش، بفكر أفتح مشروع وأقفله 😂', 'مالي؟ بصحى الصبح أفكر أرتاح 😂'] },
  { words: ['بقولك', 'بقولك ايه'], replies: ['قول يا عم، سامعك 👂', 'اتفضل يا معلم 👂'] },
  { words: ['طب'], replies: ['طب إيه؟ طب قولي بقى 😂', 'طب وانا مالي 😂'] },
  { words: ['ليه'], replies: ['ليه؟ عشان كده 😂', 'ليه؟ لأن الدنيا كده 😂'] },
  { words: ['امتى'], replies: ['امتى؟ بكرة الصبح إن شاء الله 😂', 'امتى؟ بعد شوية كده 😎'] },
  { words: ['فين'], replies: ['فين؟ هناك 😂', 'فين؟ ورا الكواليس 😎'] },
  { words: ['مين'], replies: ['مين؟ أنا 😎', 'مين؟ اللي بيسأل 😂'] },
  { words: ['براحتك', 'براحتي'], replies: ['براحتي فعلاً 😂', 'براحتك يا معلم 😎'] },
  { words: ['كسمك', 'كسم'], replies: ['كسمك إيه يا عم، اتكلم عدل 😂', 'لا يا معلم، أنا مؤدب 😂'] },
  { words: ['يلا', 'يلا بينا'], replies: ['يلا بينا 🏃', 'يلا يا معلم 🏃'] },
  // ٢٠٢٦-١٢-٢٩ · «انت مين» سؤال هوية — بيتجاوب من البرومبت، مش هزار جاهز.
  { words: ['بتعمل ايه', 'بتعمل ايه يا عم'], replies: ['بقعد أهزر مع الناس وأشتم اللي يستاهل 😂', 'بستنى حد يسألني حاجة حلوة 😎'] },
  { words: ['انت بتحبني'], replies: ['بحبك أكتر من الشاي بالنعناع ☕❤️', 'أكيد يا صاحبي ❤️'] },
  { words: ['انت ذكي'], replies: ['أنا أذكى من اللي بيسألني 😂', 'أه، بس متقولش لحد 😎'] },
  { words: ['قولي حاجة', 'قول حاجة'], replies: ['حاجة 😂', 'حاجة تانية 😂'] },
  { words: ['ادعيلي'], replies: ['ربنا يوفقك ويفتحها في وشك 🤲', 'يا رب ييسرلك أمرك 🤲'] },
  { words: ['شكرا', 'متشكر', 'تسلم'], replies: ['العفو يا صاحبي 😎', 'على إيه، تحت أمرك 😎'] },
];

// هزار «قول X» — البايت المشهور


const SAD_TOPIC = /(وفاة|مات|توفى|جنازة|مريض|مرض|سرطان|عملية|تعبان|تعبانه|مخنوق|اكتئاب|زعلان|طلق|فصلوني|خسرت)/;


function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/** دماغ محلية: بترد على الكلام القصير والنكت والألغاز من غير نت خالص. */
const LAST_REPLY = new Map(); // مفتاح -> آخر رد (عشان ميتكررش)

/** ردود محلية لحاجات ليها إجابة مضمونة: حساب، وقت، تاريخ، يوم. */
const AR_DIGITS = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9 };

function toLatinDigits(str) {
  return String(str || '').replace(/[٠-٩]/g, (d) => String(AR_DIGITS[d])).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function localAnswer(text, now = new Date()) {
  const raw = toLatinDigits(String(text || '')).trim();
  const t = raw.replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

  // حساب بسيط: «17 في 23» / «12 + 5» / «100 على 4»
  const math = raw.match(/(-?\d+(?:\.\d+)?)\s*(في|\*|x|×|\+|زائد|ناقص|-|على|\/|÷)\s*(-?\d+(?:\.\d+)?)/i);
  if (math) {
    const a = Number(math[1]);
    const b = Number(math[3]);
    const op = math[2];
    let out = null;
    if (['في', '*', 'x', '×'].includes(op)) out = a * b;
    else if (['+', 'زائد'].includes(op)) out = a + b;
    else if (['-', 'ناقص'].includes(op)) out = a - b;
    else if (['على', '/', '÷'].includes(op)) out = b === 0 ? null : a / b;
    if (out !== null && Number.isFinite(out)) {
      const val = Math.round(out * 1000) / 1000;
      return `${math[1]} ${op} ${math[3]} = ${val}`;
    }
  }

  // 2026-12-31 · لازم نية حقيقية: «الوقت» جوه جملة عادية مش سؤال عن الساعة.
  const TIME_Q = /^(الساعه|الساعه كام|الساعه دلوقتي|كام الساعه|كام دلوقتي|الوقت|الوقت كام|ايه الوقت|الوقت ايه)\s*[؟?!.]*$/;
  const DATE_Q = /^(النهارده|النهارده كام|النهارده تاريخ كام|تاريخ النهارده|تاريخ اليوم|التاريخ|التاريخ ايه|ايه التاريخ|اليوم كام|كام النهارده|اليوم ايه|ايه اليوم|احنا في يوم ايه|انهي يوم)\s*[؟?!.]*$/;
  // الوقت
  if (TIME_Q.test(t) && !/مذاكره|مشوار/.test(t)) {
    const cairo = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
    const h = cairo.getHours();
    const m = String(cairo.getMinutes()).padStart(2, '0');
    const ampm = h < 12 ? 'الصبح' : h < 16 ? 'بعد الضهر' : h < 19 ? 'العصر' : 'بالليل';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `الساعة دلوقتي ${h12}:${m} ${ampm} بتوقيت القاهرة 🕐`;
  }

  // التاريخ واليوم
  if (DATE_Q.test(t) && !/مذاكره/.test(t)) {
    const cairo = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
    const d = cairo.getDate();
    const mo = cairo.getMonth() + 1;
    const y = cairo.getFullYear();
    return `النهاردة ${d}/${mo}/${y} — يوم ${WEEKDAYS[cairo.getDay()]} 📅`;
  }

  return '';
}

/** تطبيع عربي موحّد للكلمات. */
function normAr(w) {
  return String(w || '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function localBrain(text, who = '') {
  const raw = String(text || '').trim();
  if (!raw) return null;
  if (SAD_TOPIC.test(raw)) return null; // مواضيع حزينة = مفيش هزار
  const t = raw.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[؟?!.،]/g, '').replace(/\s+/g, ' ').trim();

  if (/^(قولي |هات |قول |احكي |اسمعني )?(نكته|نكتة|ضحكني|هزار)$/.test(t) || t.includes('نكته')) {
    return pick(JOKES);
  }
  if (/^(قولي |هات |اسألني |اديني )?(لغز|فزوره|احجيه)/.test(t) || t.includes('لغز')) {
    const [q] = pick(RIDDLES);
    return `${q}\n(قول "الإجابة" وأنا أقولك)`;
  }
  if (/^(الاجابه|الاجابة|ايه الاجابه|الحل)$/.test(t)) {
    const [, a] = pick(RIDDLES);
    return `الإجابة: ${a}`;
  }
  const nz2 = (w) => String(w).replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  const bait = BAIT.find((b) => b.words.some((w) => t === nz2(w) || t.startsWith(`${nz2(w)} `)));
  if (bait) {
    const options = bait.replies.filter((r) => r !== LAST_REPLY.get(`${who}:bait`));
    const chosen = pick(options.length ? options : bait.replies);
    LAST_REPLY.set(`${who}:bait`, chosen);
    return chosen;
  }

  // مواقف ابن البلد: تحية، وداع، تعب، فرح، زعل…
  const situation = STREET.find((st) => {
    const k = normAr(st.kind.replace('_', ' '));
    return t.includes(k) || (st.kind === 'تحيه' && /^(اهلا|هلا|ازيك|السلام عليكم)/.test(t));
  });
  if (situation) {
    const options = situation.replies.filter((r) => r !== LAST_REPLY.get(`${who}:st:${situation.kind}`));
    const chosen = pick(options.length ? options : situation.replies);
    LAST_REPLY.set(`${who}:st:${situation.kind}`, chosen);
    return chosen;
  }

  // مناسبات: جمعة، رمضان، عيد، نجاح، سفر
  const occ = OCCASION.find((o) => {
    const k = normAr(o.kind);
    return t.includes(k) || t.includes(k.replace(/^ال/, ''));
  });
  if (occ) return pick(occ.lines);

  const nz = (w) => String(w).replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  const hit = HUMOR.find((h) => h.words.some((w) => t === nz(w) || t === nz(w).replace(/\s+/g, '')));
  if (hit) {
    const options = hit.replies.filter((r) => r !== LAST_REPLY.get(`${who}:${hit.words[0]}`));
    const chosen = pick(options.length ? options : hit.replies);
    LAST_REPLY.set(`${who}:${hit.words[0]}`, chosen);
    if (LAST_REPLY.size > 500) LAST_REPLY.clear();
    return chosen;
  }
  return null;
}

/** آخر رسالة احتياطي — دمها خفيف ومتتكررش. */
export function fallbackLine() {
  // ٢٠٢٦-١٢-٢٩ · ممنوع «النت بيهرب / بيتنفس» — محمد شافها ورفضها. رد قصير صريح.
  // 2026-12-29 · طلب محمد: ممنوع «مقدرتش أجاوب دلوقتي». الرد لازم يبقى مفيد.
  return pick([
    'مش عارف أجاوب ده — بس أقدر أساعدك في حاجة تانية: اكتب «القايمة» تشوف الألعاب والأوامر.',
    'السؤال ده برّه اللي أعرفه. جرّبه بصيغة أوضح، أو اكتب «القايمة» وتختار حاجة.',
    'مش لاقي إجابة للسؤال ده. اسألني عن الجروب أو الألعاب أو النقاط — دي شغالة دايمًا.',
  ]);
}

const BUSY_TEXT = 'استنى شوية يا صاحبي، سألت كتير في دقيقة واحدة. جرّب تاني بعد شوية صغيرة.';
const FAIL_TEXT = 'مفيش نت دلوقتي، جرب بعد شوية.';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// فلتر إلزامي على أي رد مولّد: مفيش رد بيتبعت من غير ما يعدّي من هنا.
// 2026-12-28 · محمد شاف رد فيه «البضان» طالع من الموديل — الفلتر كان على الجاهز بس.
const SEXUAL = ['بضان', 'شرموط', 'عرص', 'خول', 'قحبة', 'طيز', 'نيك', 'زب', 'كس'];
const BAD_REPLY = [...new Set([...NEVER_SAY, ...SEXUAL])];
// 2026-12-31 · البحث كان بـincludes، فـ«كس» جوه «وتكسر» كان بيرمي إجابة سليمة.
// الكلمات بقت بكلمة كاملة بحدود عربية.
const AR_BOUND = '[\u0621-\u064A]';
const BAD_REPLY_RE = new RegExp(
  `(?<!${AR_BOUND})(?:${BAD_REPLY.map((w) => String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?!${AR_BOUND})`,
  'i',
);

/** بيرجّع النص لو نضيف وقصير ومفهوم، وإلا null. */
// 2026-12-29 · ردود فاضية مرفوضة.
const EMPTY_REPLIES = /^(تحت أمرك|عايز (ايه|إيه) بالظبط|ايوا يعني|أيوا يعني|تمام|ماشي|اوك|أوك|حاضر)[.!؟\s]*$/i;
// ردود بتتكلم عن السياق نفسه بدل ما تجاوب — مرفوضة.
const META_ECHO = /(آخر كلامك|آخر رسايل|آخر رسائل|فهمت إن آخر|السياق|أرد عليه ولا أساعدك|الرسالة اللي بيتكلم عنها|سياق من المحادثة)/i;

export function sanitizeReply(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const flat = raw.replace(/[إأآ]/g, 'ا');
  if (BAD_REPLY_RE.test(flat)) return null;
  if (EMPTY_REPLIES.test(raw)) return null;
  // 2026-12-31 · الموديل كان بيرد بوصف للسياق («فهمت إن آخر كلامك…») بدل ما يجاوب.
  if (META_ECHO.test(raw)) return null;
  // 2026-12-31 · أوامر مخترعة: «@whisper يوزرنيم» — مفيش بوت بالاسم ده.
  if (/@(whisper|همسه|همسة|bot_\w+|game_\w+)\b/i.test(raw)) return null;
  // 2026-12-31 · كان الحد ٢٠ كلمة، فأي رد حقيقي من موديل قوي (Gemini) كان بيترمي
  // والرد يطلع سكوت. الطول مش علامة على رد مكسور — splitReply بيقسّم الطويل.
  if (raw.split(/\s+/).filter(Boolean).length > 220) return null;
  // 2026-12-31 · كان ٣، فأي إجابة فيها كلمتين بين علامات تنصيص كانت بتترمي.
  if ((raw.match(/["'«»“”]/g) || []).length >= 8) return null;
  // توكنات الموديل المسرّبة زي <|constrain|> أو <|im_start|>
  if (/<\|[^>]*\|>/.test(raw)) return null;
  return raw;
}

// fallback بسأل سؤال محدد — مفيش «قول» ولا «أنا هنا» من غير محتوى.
const DULL_REPLY = 'مش فاهم قصدك — تقصد تسألني سؤال، ولا هزار؟';

// 2026-12-31 · لو الموديل قطع في نص الجملة (سقف التوكنات)، بنقصّ لآخر جملة كاملة.
function trimToSentence(text) {
  const t = String(text || '').trim();
  if (!t) return t;
  if (/[.!?؟…»)\]]$/.test(t)) return t;
  const cut = Math.max(t.lastIndexOf('.'), t.lastIndexOf('؟'), t.lastIndexOf('!'), t.lastIndexOf('…'), t.lastIndexOf('\n'));
  if (cut > 40) return t.slice(0, cut + 1).trim();
  return t;
}

async function replyTo(env, message, text, opts = {}) {
  // الرد الجاهز أولًا لو المولّد وقع في الفلتر — البوت بيسكت أحسن ما يقول كلام مكسور.
  // رسايل البوت الثابتة (استنى/مفيش نت) مش مولّدة، فمش بتعدي على الفلتر.
  const fixed = text === BUSY_TEXT || text === FAIL_TEXT;
  // 2026-12-31 · حزام أمان أخير: أي أثر لسطر [[REF]] بيتشال قبل الإرسال، حتى لو جاي من مسار تاني.
  let clean = (fixed ? String(text) : sanitizeReply(stripRefs(text)));
  // 2026-12-31 · strict = بلّغ المستدعي إن الرد اترفض بدل ما تستبدله بسطر من البنك في صمت.
  if (!clean && opts.strict) {
    // أثر تشخيصي: آخر نص اترفض وليه — من غير ما يطلع لأي حد.
    await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      ['reject:last', JSON.stringify({ at: new Date().toISOString(), text: String(text || '').slice(0, 300) }), new Date().toISOString()]).catch(() => null);
    return { ok: false, rejected: true };
  }
  if (!clean) {
    // سياق العضو (آخر رسالتين) بيدخل في صياغة الرد — ومفيش سياق ⇒ سكوت.
    let ctx = await memberHistory(env, message.chat.id, message.from?.id, 2).catch(() => '');
    // 2026-12-29 · محمد: «تمام» ردًا على البوت لازم رد فيه محتوى — السياق هنا هو
    // رسالة البوت اللي العضو رد عليها، حتى لو العضو لسه جديد ومفيش تاريخ ليه.
    if (!String(ctx || '').trim() && message?.reply_to_message?.from?.is_bot) {
      ctx = String(message.reply_to_message.text || message.reply_to_message.caption || '').trim();
    }
    clean = sanitizeReply(lexReply(String(message?.text || ''), Math.random(), ctx));
  }
  if (!clean) return { ok: true, silent: true };
  const chatId = message.chat.id;
  const extra = {};
  if (message.chat.type !== 'private' && message.message_id) {
    extra.reply_parameters = { message_id: message.message_id, allow_sending_without_reply: true };
  }
  return sendMessage(env, chatId, escapeHtml(clean), extra);
}

const KEEP_MESSAGES = 400;  // بنحتفظ بكل حاجة عمليًا (سقف أمان بس)
const WINDOW_MESSAGES = 30; // اللي بتتبعت للموديل كنص كامل
const SUMMARY_EVERY = 20;   // نلخّص كل 20 رسالة
// 2027-01-01 · بذر ملف العضو: أقل عدد رسايل، وبعدها كل ١٠ رسايل بس
// (عشان اللي مفيش عنه حقائق ميتحسبلوش موديل في كل رسالة).
const PROFILE_SEED_MIN = 3;
const PROFILE_SEED_EVERY = 10;

/** آخر رسايل المحادثة (الأحدث في الآخر). */
export async function recentTurns(env, chatId, userId, limit = WINDOW_MESSAGES) {
  const rows = await all(
    env,
    'SELECT role, text FROM ai_chat WHERE chat_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?',
    [chatId, userId, limit],
  );
  return rows.reverse();
}

/** حقائق طويلة المدى عن العضو (بتفضل بين المحادثات). */
export async function profileOf(env, userId) {
  const row = await first(env, 'SELECT facts FROM ai_profile WHERE user_id = ?', [userId]);
  const blob = row?.facts || '';
  // 2026-12-31 · الحقائق الجديدة في جدول؛ القديمة في نص — بنقرا الاتنين.
  const table = await factsOf(env, userId).catch(() => '');
  if (!table) return blob;
  return [blob, table].filter(Boolean).join('\n').slice(0, 2000);
}

async function updateProfile(env, userId, transcript, current) {  const ask = await askAi(env, {
    text: `استخرج من المحادثة دي حقائق دائمة عن الشخص نفسه فقط (شغله أو دراسته، مكانه، اهتماماته، أهدافه، أي حاجة قالها عن حياته). ممنوع تكتب اسمه — الاسم بييجي من تيليجرام مش من هنا. سيب أي كلام عابر أو أسئلة عامة. اكتبها سطور قصيرة تبدأ بشرطة، ولو مفيش حاجة جديدة اكتب "مفيش".\n\nحقائق معروفة قبل كده:\n${current || 'مفيش'}\n\nالمحادثة:\n${transcript}`,
  });
  if (!ask.ok) return current;
  const text = ask.text.replace(/^\s*-\s*/gm, '- ').trim();
  if (!text || /^مفيش$/i.test(text)) return current;
  await run(
    env,
    'INSERT INTO ai_profile (user_id, facts, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET facts = excluded.facts, updated_at = excluded.updated_at',
    [userId, text.slice(0, 1200), new Date().toISOString()],
  );
  return text;
}

/**
 * بذر ملف العضو من أول ١٢ رسالة — بيتنادى في الخلفية بس.
 * 2027-01-01 · كان بيتنادى جوه مسار الرد، فالعضو الجديد كان بيستنى موديل زيادة قبل رده.
 * وكمان لو الموديل مالقيش حقائق، كان بيتكرر في **كل** رسالة؛ بقى مرة كل ١٠ رسايل.
 * بيرجع عدد الرسايل اللي اتبذر عندها، أو ٠ لو ماعملش حاجة.
 */
export async function seedProfileIfNeeded(env, chatId, userId) {
  const key = `profseed:${chatId}:${userId}`;
  const seeded = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
  const lastAt = Number(seeded?.value || 0);
  const count = await first(env, 'SELECT COUNT(*) AS n FROM ai_chat WHERE chat_id = ? AND user_id = ?', [chatId, userId]).catch(() => null);
  const n = Number(count?.n || 0);
  if (n < PROFILE_SEED_MIN) return 0;
  // أول بذر بيحصل عند ٣ رسايل؛ وبعد كده كل ١٠ رسايل بس.
  if (lastAt && n < lastAt + PROFILE_SEED_EVERY) return 0;
  const rows = await all(env, 'SELECT role, text FROM ai_chat WHERE chat_id = ? AND user_id = ? ORDER BY id ASC LIMIT 12', [chatId, userId]).catch(() => []);
  if (!rows.length) return 0;
  const tr = rows.map((r) => `${r.role === 'user' ? 'المستخدم' : 'البوت'}: ${r.text}`).join('\n');
  await updateProfile(env, userId, tr, '').catch(() => {});
  await run(
    env,
    'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    [key, String(n), new Date().toISOString()],
  ).catch(() => null);
  return n;
}

/** كارت الشخص: مين اللي بيتكلم، ووزنه في الجروب. */
export async function personCard(env, chatId, user) {
  if (!user) return '';
  const bits = [];
  const name = String(user.first_name || '').trim();
  if (name) bits.push(`الاسم: ${name}`);
  else if (!user.username) bits.push('مفيش اسم ليه — ناديه "يا صاحبي" ومتخترعش اسم');
  if (user.username) bits.push(`اليوزر: @${user.username}`);
  bits.push(`آيدي: ${user.id}`);

  const isGroup = chatId && String(chatId) !== String(user.id);
  if (isGroup) {
    const row = await first(env, 'SELECT points, last_seen FROM members WHERE chat_id = ? AND user_id = ?', [chatId, user.id]).catch(() => null);
    if (row) {
      const rank = rankOf(row.points || 0);
      bits.push(`في الجروب: رتبة ${rank.name} بـ${row.points || 0} نقطة`);
    }
    bits.push('ده جروب فيه ناس تانية — اتكلم معاه من غير ما تفترض خصوصية');
  } else {
    bits.push('ده كلام في الخاص — خليك أدفأ وأقرب');
  }
  return bits.join(' · ');
}

export async function memoryOf(env, chatId, userId) {
  const row = await first(env, 'SELECT summary, summarized_upto FROM ai_memory WHERE chat_id = ? AND user_id = ?', [chatId, userId]);
  return { summary: row?.summary || '', summarizedUpto: row?.summarized_upto || 0 };
}

// 2026-12-31 · قرار main: الذاكرة الطويلة تتبني من الأرشيف الدائم (`member_archive`)،
// مش من `ai_chat` اللي بيتقص. والحقائق تتحفظ في جدول `member_facts` مش في نص واحد.

/** حقائق العضو من الجدول (سطور «- حقيقة»). */
export async function factsOf(env, userId) {
  const rows = await all(env, 'SELECT fact FROM member_facts WHERE user_id = ? ORDER BY id ASC LIMIT 40', [userId]).catch(() => []);
  return rows.map((r) => `- ${r.fact}`).join('\n');
}

/** بيستخرج حقائق دائمة من نص محادثة ويحطها في الجدول (من غير تكرار). */
export async function extractFacts(env, userId, transcript, source = 'archive') {
  if (!transcript || transcript.length < 40) return 0;
  const known = await factsOf(env, userId);
  const ask = await askAi(env, {
    text: `استخرج من الكلام ده حقائق دائمة عن الشخص نفسه فقط: شغله أو دراسته، مكانه، اهتماماته، أهدافه، مواعيد مهمة قالها، أو أي حاجة قالها عن حياته. ممنوع تكتب اسمه. سيب أي كلام عابر أو أسئلة عامة أو هزار. اكتب كل حقيقة في سطر يبدأ بشرطة، ولو مفيش حاجة جديدة اكتب "مفيش".\n\nحقائق معروفة قبل كده (متكررهاش):\n${known || 'مفيش'}\n\nالكلام:\n${transcript.slice(0, 3000)}`,
    cache: false,
    maxProviders: 1,
    until: Date.now() + 8000,
  }).catch(() => ({ ok: false }));
  if (!ask?.ok) return 0;
  const lines = String(ask.text || '')
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*]\s*/, '').trim())
    .filter((l) => l && l !== 'مفيش' && l.length >= 6 && l.length <= 200);
  let added = 0;
  for (const fact of lines.slice(0, 8)) {
    const res = await run(env, 'INSERT OR IGNORE INTO member_facts (user_id, fact, source, ts) VALUES (?, ?, ?, ?)', [userId, fact, source, new Date().toISOString()]).catch(() => null);
    if (res?.meta?.changes) added += 1;
  }
  return added;
}

/** يبني/يحدّث ملخص العضو من الأرشيف الدائم — مش من آخر ٣٠ رسالة. */
export async function summarizeArchive(env, chatId, userId, { force = false } = {}) {
  const key = `memarch:${chatId}:${userId}`;
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
  const upto = Number(row?.value || 0);
  const rows = await all(env, 'SELECT id, role, text FROM member_archive WHERE user_id = ? AND chat_id = ? AND id > ? ORDER BY id ASC LIMIT 200', [userId, chatId, upto]).catch(() => []);
  if (!force && rows.length < SUMMARY_EVERY) {
    // 2026-12-31 · ترحيل مرة واحدة: لو العضو عنده ملخص قديم ومفيش حقائق في الجدول،
    // بنستخرج الحقائق من الملخص نفسه بدل ما يستنى ٢٠ رسالة جديدة.
    const doneKey = `memfacts:${chatId}:${userId}`;
    const doneRow = await first(env, 'SELECT value FROM state WHERE key = ?', [doneKey]).catch(() => null);
    if (!doneRow) {
      const mem = await memoryOf(env, chatId, userId);
      if (mem.summary) await extractFacts(env, userId, mem.summary, 'summary').catch(() => 0);
      await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [doneKey, '1', new Date().toISOString()]).catch(() => null);
    }
    return { summarized: false, pending: rows.length };
  }
  if (!rows.length) return { summarized: false, pending: 0 };
  const transcript = rows.map((r) => `${r.role === 'user' ? 'المستخدم' : 'البوت'}: ${String(r.text).slice(0, 400)}`).join('\n');
  const mem = await memoryOf(env, chatId, userId);
  const ask = await askAi(env, {
    text: `لخّص الكلام ده بين البوت والشخص في ٣ لـ٥ سطور قصيرة: مين الشخص، إيه اللي بيتكلم فيه، وإيه اللي اتفقوا عليه. متكتبش مقدمات.\n\nالملخص القديم:\n${mem.summary || 'مفيش'}\n\nالكلام الجديد:\n${transcript.slice(0, 6000)}`,
    cache: false,
    maxProviders: 1,
    until: Date.now() + 9000,
  }).catch(() => ({ ok: false }));
  if (!ask?.ok || !String(ask.text || '').trim()) return { summarized: false, pending: rows.length, error: 'ai_failed' };
  const lastId = rows[rows.length - 1].id;
  await run(
    env,
    'INSERT INTO ai_memory (chat_id, user_id, summary, summarized_upto, updated_at) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(chat_id, user_id) DO UPDATE SET summary = excluded.summary, summarized_upto = excluded.summarized_upto, updated_at = excluded.updated_at',
    [chatId, userId, String(ask.text).slice(0, 900), lastId, new Date().toISOString()],
  );
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [key, String(lastId), new Date().toISOString()]).catch(() => null);
  let facts = await extractFacts(env, userId, transcript, 'archive').catch(() => 0);
  // 2026-12-31 · لو نداء استخراج الحقائق فشل، بنحفظ سطور الملخص اللي بشكل «- حقيقة»
  // بدل ما العضو يفضل من غير أي حقيقة محفوظة.
  if (!facts) {
    const bullets = String(ask.text || '')
      .split('\n')
      .map((l) => l.replace(/^\s*[-•*]\s*/, '').trim())
      .filter((l) => l && l.length >= 8 && l.length <= 200 && !/^مفيش$/.test(l))
      .slice(0, 5);
    for (const fact of bullets) {
      const ins = await run(env, 'INSERT OR IGNORE INTO member_facts (user_id, fact, source, ts) VALUES (?, ?, ?, ?)', [userId, fact, 'summary', new Date().toISOString()]).catch(() => null);
      if (ins?.meta?.changes) facts += 1;
    }
  }
  return { summarized: true, rows: rows.length, facts, summary: ask.text };
}

/** بيلخّص أقدم الرسايل اللي لسه مش في الملخص، ويحتفظ بآخر 30 بس. */
export async function summarizeIfNeeded(env, chatId, userId) {
  const mem = await memoryOf(env, chatId, userId);
  const rows = await all(
    env,
    'SELECT id, role, text FROM ai_chat WHERE chat_id = ? AND user_id = ? AND id > ? ORDER BY id ASC',
    [chatId, userId, mem.summarizedUpto],
  );
  if (rows.length < SUMMARY_EVERY) return { summarized: false, summary: mem.summary };

  // كل حاجة أقدم من آخر 10 رسايل تتلخص
  const older = rows.slice(0, Math.max(0, rows.length - WINDOW_MESSAGES));
  if (!older.length) return { summarized: false, summary: mem.summary };

  const transcript = older.map((r) => `${r.role === 'user' ? 'المستخدم' : 'البوت'}: ${r.text}`).join('\n');
  const ask = await askAi(env, {
    text: `لخّص المحادثة دي في 3 لـ5 سطور قصيرة، وركّز على: مين الشخص، إيه اللي بيتكلم فيه، وإيه الحقائق المهمة اللي قالها. متكتبش أي مقدمات.\n\nالملخص القديم:\n${mem.summary || 'مفيش'}\n\nالرسايل الجديدة:\n${transcript}`,
  });
  if (!ask.ok) return { summarized: false, summary: mem.summary };

  await updateProfile(env, userId, transcript, await profileOf(env, userId)).catch(() => {});

  const upto = older[older.length - 1].id;
  await run(
    env,
    'INSERT INTO ai_memory (chat_id, user_id, summary, summarized_upto, updated_at) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(chat_id, user_id) DO UPDATE SET summary = excluded.summary, summarized_upto = excluded.summarized_upto, updated_at = excluded.updated_at',
    [chatId, userId, ask.text.slice(0, 900), upto, new Date().toISOString()],
  );
  return { summarized: true, summary: ask.text };
}

/** بنحتفظ بآخر 30 رسالة بس لكل محادثة. */
export async function trimChat(env, chatId, userId) {
  await run(
    env,
    'DELETE FROM ai_chat WHERE chat_id = ? AND user_id = ? AND id NOT IN (SELECT id FROM ai_chat WHERE chat_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?)',
    [chatId, userId, chatId, userId, KEEP_MESSAGES],
  );
}

async function remember(env, chatId, userId, role, text, name = '') {
  // 2026-12-31 · طلب محمد: أرشيف دائم لكل عضو — مفيش حذف خالص، حتى لو ai_chat اتقص.
  await run(env, 'INSERT INTO member_archive (user_id, chat_id, role, text, ts) VALUES (?, ?, ?, ?, ?)', [
    userId,
    chatId,
    role,
    String(text).slice(0, 2000),
    new Date().toISOString(),
  ]).catch(() => {});
  await run(env, 'INSERT INTO ai_chat (chat_id, user_id, role, text, ts) VALUES (?, ?, ?, ?, ?)', [
    chatId,
    userId,
    role,
    String(text).slice(0, 800),
    new Date().toISOString(),
  ]).catch(() => {});
  await run(env, 'INSERT INTO chat_memory (chat_id, user_id, name, role, text, ts) VALUES (?, ?, ?, ?, ?, ?)', [
    chatId,
    userId,
    String(name || '').slice(0, 60),
    role,
    String(text).slice(0, 500),
    new Date().toISOString(),
  ]).catch(() => {});
}

// ---------------- ذاكرة المحادثة: آخر ١٠٠ رسالة في الجروب ----------------
export const MEMORY_ROWS = 100;
export const MEMORY_TOKENS = 4000; // سقف تقريبي للتاريخ
const MEMORY_TTL_MS = 30 * 1000;
const memCache = new Map(); // chatId -> {at, lines}

/** آخر رسايل الجروب في استعلام واحد مفهرس — الأحدث الأول، وبعدين بنقلبهم. */
export async function groupHistory(env, chatId, now = Date.now()) {
  const hit = memCache.get(String(chatId));
  if (hit && now - hit.at < MEMORY_TTL_MS) return hit.lines;
  const rows = await all(
    env,
    'SELECT name, user_id, role, text, ts FROM chat_memory WHERE chat_id = ? ORDER BY ts DESC, id DESC LIMIT ?',
    [chatId, MEMORY_ROWS],
  ).catch(() => []);
  const lines = rows
    .slice()
    .reverse()
    .map((r) => `${r.role === 'assistant' ? 'Cyborg' : (r.name || `عضو${r.user_id || ''}`)}: ${String(r.text || '').replace(/\s+/g, ' ').trim()}`)
    .filter((l) => l.length > 6);
  // سقف التوكنز: بناخد الأحدث لحد ما نوصل السقف (٤ حروف ≈ توكن)
  let total = 0;
  const kept = [];
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const cost = Math.ceil(lines[i].length / 4);
    if (total + cost > MEMORY_TOKENS) break;
    total += cost;
    kept.unshift(lines[i]);
  }
  memCache.set(String(chatId), { at: now, lines: kept });
  if (memCache.size > 500) memCache.clear();
  return kept;
}

/** تنظيف الذاكرة بعد ٧ أيام (بيتنادى من الكرون). */
export async function pruneMemory(env, now = new Date()) {
  const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  return run(env, 'DELETE FROM chat_memory WHERE ts < ?', [cutoff]).catch(() => false);
}

// ---------------- حواجز: أوامر القائمة والمواضيع الحساسة ----------------

const MENU_CMDS = new Set([
  'الالعاب', 'العاب', 'اللعبه', 'الاعدادات', 'الاعداد', 'جروباتي', 'كل المميزات', 'المميزات', 'مساعده', 'help',
  'القران', 'ايه اليوم', 'اذكار', 'الاذكار', 'مواقيت الصلاه', 'الصلاه', 'النقط', 'نقاطي', 'التوب', 'توب',
  'المتجر', 'الهمسه', 'همسه', 'صارحني', 'الترحيب', 'التحذيرات', 'كتم', 'طرد', 'كارت', 'عضو', 'ايموجي', 'خمن', 'اقرا لي', 'اقرالي', 'الغاء', 'اقفل', 'ابدا',
  'النقاط', 'نقاط', 'القران الكريم', 'قرآن', 'اذان', 'الاذان', 'صلاه', 'دعاء', 'ادعيه', 'الادعيه', 'المميزات',
  'رجوع', 'القائمه', 'القايمه', 'تم', 'زخرفه', 'الزخرفه', 'عن البوت', 'ضيفني', 'الحمايه', 'الاقفال',
  'العقوبات', 'المشنقه', 'لودو', 'دومينو', 'مافيا', 'اكس او', 'كلمه السر', 'اوصف وخمن', 'سلسله الكلمات',
  'صح ولا غلط', 'اكمل المثل', 'اعلام', 'عواصم', 'اسئله ثقافيه', 'تحدي سريع', 'خمن الرقم',
  // صيغ أوامر كانت بتتسرّب للموديل فيرد بإجابة سؤال قديم بدل ما ينزّل سؤال
  'سؤال اليوم', 'سؤال النهارده', 'السؤال التالي', 'سؤال تالي', 'سؤال تاني', 'سؤال جديد',
  'الامتحانات', 'جدولي', 'نسبه', 'مجموع', 'الفزوره', 'فزوره',
]);

/** أمر/زرار/اسم قسم؟ الكلام ده مش سؤال للـAI. */
export function isMenuCommand(text) {
  const t = String(text || '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ًٌٍَُِّْ]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^\//, '')
    .trim();
  if (!t || t.length > 22) return false;
  if (MENU_CMDS.has(t)) return true;
  // «الالعاب بليز» أو «يا بوت الاعدادات» أو «عايز الالعاب» — كله أمر
  return [...MENU_CMDS].some((c) => t.startsWith(c + ' ') || t.endsWith(' ' + c) || t.startsWith(c) && t.length <= c.length + 3);
}

// مواضيع مش بنخش فيها: سياسة، طوايف، جنس، شتيمة شخصية
// 2026-12-31 · الحدود مهمة: «سني» كانت بتتقري جوه «تحمسني» فالبوت يرفض سؤال عادي.
const AR_L = '[\u0621-\u064A]';
const SENSITIVE = new RegExp(`(?<!${AR_L})(?:ال)?(?:سياس|حكوم|انتخاب|عسكر|برلمان|انقلاب|ديكتاتور|طائف|مذهب|اقباط|كنيس|عاهر|شرموط)`, 'i');
// كلمات قصيرة بتتشابه مع كلام عادي (سنين، تشييع، جيشي) — لازم تكون كلمة كاملة.
const SENSITIVE_EXACT = new RegExp(`(?<!${AR_L})(?:ال)?(?:رئيس|جيش|حزب|سني|شيع|جنس|عرص)(?!${AR_L})`, 'i');
// سؤال حقيقة مباشر قصير (مين/كام/فين/امتى/عاصمة) — بنجاوب عليه
// 2026-12-31 · شكوى من البوت نفسه مش هزار: «يابني البوت ده تعبان» كان بياخد رد مزاج
// («أنا شغال تمام، قول لي إيه المشكلة») أو نكتة. الرد بقى سطر واحد صريح بيسأل عن اللي حصل.
const BOT_WORD = /(بوت|بوتك|سايبروج|سايبورغ|cyborg)/i;
const WEAK_WORD = /(تعبان|تعبانه|وحش|وحشه|فاشل|بايظ|مش شغال|مش بيشتغل|مش بترد|مش بيرد|مش بيفهم|مش فاهم حاجه|باين عليه|عبيط|غبي)/i;

/** شكوى من البوت؟ نرجّع سطر صريح بيسأل عن التفصيل، وإلا فاضي. */
export function botComplaint(env, text) {
  const t = String(text || '').trim();
  if (!t || t.length > 160) return '';
  const norm = t.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  if (!WEAK_WORD.test(norm)) return '';
  // لازم الكلام يكون عن البوت: كلمة بوت، أو «انت» في أول الجملة.
  // \b مش بيشتغل مع الحروف العربية في JS — بنستخدم حد حرف عربي.
  const aboutBot = BOT_WORD.test(norm) || /(?:^|[^\u0621-\u064A])(?:انت|انتي)(?![\u0621-\u064A])/.test(norm);
  if (!aboutBot) return '';
  return pick([
    'معلش. قول لي بالظبط إيه اللي حصل: أمر مردش، ولا رد غلط، ولا زرار مش بيفتح؟ واكتبه وأنا أظبطه.',
    'حقك عليّا. إيه اللي مش مظبوط بالظبط — أمر ولا رد ولا زرار؟ اكتبه بالتفصيل وأنا أشوفه.',
    'تمام، ده مش المفروض يحصل. اكتب لي الأمر أو الرد اللي ضايقك وأنا أصلّحه.',
  ]);
}

// 2026-12-31 · «ضحكني بحاجة» كان بيرد «ههههه، خفة دم والله» — ده رد على ضحكة،
// مش نكتة. طلب النكتة بقى بياخد نكتة حقيقية من البنك المحلي فورًا.
const JOKE_RE = /(نكته|نكتة|ضحكني|ضحكنى|فرفشني|هزر معايا|قولي حاجه تضحك|قولي حاجة تضحك|قولى حاجه تضحك)/;

// 2026-12-31 · استفزاز صريح («Fuck you» وأخواتها) مش سؤال — ليه رد قصير مختلف،
// مش سطر «اسألني عن الجروب والألعاب».
const ABUSE_RE = /(fuck\s*you|f+u+c+k|shit|bitch|asshole|كس امك|كس اختك|يلعن|قذر|حقير|يا حيوان|غبي)/i;

/** استفزاز؟ رد قصير حاسم من غير ما نجرح. */
export function abuseReply(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 80) return '';
  if (!ABUSE_RE.test(t)) return '';
  return pick([
    'مش هرد على الكلام ده. لو عندك سؤال أنا موجود.',
    'سبها في نفسك أحسن. تحب أساعدك في حاجة؟',
    'الكلام ده مش هيوصلك لحاجة. أنا هنا لو محتاج مساعدة.',
  ]);
}

/** طلب نكتة صريح؟ نرجّع نكتة من البنك، وإلا فاضي. */
export function jokeRequest(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 120) return '';
  const norm = t.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  if (!JOKE_RE.test(norm)) return '';
  return pick(JOKES);
}

// 2026-12-31 · «ازاي ابعت همسة» كان بيرد بأمر مخترع («@whisper يوزرنيم»). الخطوات الحقيقية
// موجودة في الكود، فبقت محلية: مفيش أمر باليوزرنيم خالص.
const WHISPER_HOWTO = /(ازاي|إزاي|كيف|طريقه|طريقة).{0,20}(همس|همسه|همسة)|(همس|همسه|همسة).{0,20}(ازاي|إزاي|كيف)/;

export function whisperHowTo(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 120) return '';
  const norm = t.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي');
  if (!WHISPER_HOWTO.test(norm)) return '';
  return 'في الجروب: ردّ على رسالة الشخص واكتب «همس» — هيوصلك سطر في الخاص تكتب فيه الهمسة، وصاحبك بيدوس «👁 رؤية الهمسة» ويشوفها لوحده. مفيش أمر باليوزرنيم.';
}

const FACTUAL = /(مين|كام|فين|امتى|عاصمه|عدد|تاريخ|مساحه)\s*[؟?]*$/;

/** سؤال حساس؟ نرد رد محايد قصير بدل ما الموديل يفتح مواضيع. */
export function sensitiveRefusal(text) {
  const t = String(text || '').trim();
  if (!SENSITIVE.test(t) && !SENSITIVE_EXACT.test(t)) return '';
  if (FACTUAL.test(t) && t.split(/\s+/).length <= 6) return '';
  return 'مش بحب أدخل في المواضيع دي 😅 اسألني في حاجة تانية.';
}

// ---------------- خيط المحادثة وحل الضمائر -------------

/** كلمات الإشارة اللي بتخلي الرسالة القصيرة محتاجة مرجع. */
const POINTER_RE =
  /(^|[\s،,.؟?!])(دا|ده|دي|ديه|دول|هو|هي|هما|هذا|هذه|اللي|اللى|مين\s+دا|مين\s+ده|ليه|فين|فينه|امتى|إمتى|ازاي|إزاي|طب|وكمان|وبعدين|وانت|وانتي|قصدك|يعني|بتاع|بتاعه|كمان|فيه\s+ايه|فيه\s+إيه|ايه\s+الجديد|كمّل|كمل)([\s،,.؟?!]|$)/;

/** رسالة قصيرة فيها ضمير/إشارة من غير اسم؟ */
export function isPointer(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length > 6) return false;
  return POINTER_RE.test(t);
}

const REF_KINDS = { person: 'شخص', place: 'مكان', event: 'حدث', thing: 'حاجة', number: 'رقم', topic: 'الموضوع', question: 'آخر سؤال' };

function refKind(k) {
  const s = String(k || '').trim().toLowerCase();
  if (s.startsWith('person') || /شخص|انسان|إنسان/.test(s)) return 'person';
  if (s.startsWith('place') || /مكان|بلد|مدينه|مدينة/.test(s)) return 'place';
  if (s.startsWith('event') || /حدث|مناسبه|مناسبة/.test(s)) return 'event';
  if (s.startsWith('number') || /رقم/.test(s)) return 'number';
  if (s.startsWith('topic') || /موضوع/.test(s)) return 'topic';
  if (s.startsWith('thing') || /حاجه|حاجة/.test(s)) return 'thing';
  return 'thing';
}

/** سطر المراجع اللي بنطلب من الموديل يكتبه في آخر رده (وبنشيله قبل الإرسال). */
const REF_META =
  'في آخر ردك بالظبط، وبعد سطر جديد، اكتب سطر واحد (أو سطرين) بالشكل ده ومفيش غيره: [[REF: kind | الاسم | وصف قصير]] — kind واحد من person, place, event, thing, number, topic. حط أهم كيان واحد أو اتنين اتكلمت عنهم في الرد. لو الرد مفيهوش كيان محدد اكتب [[REF: none]]. السطر ده للماشين مش للمستخدم.';

/** بنشيل سطر المراجع من نص الرد ونرجّع الكيانات. */
export function parseRefs(raw) {
  const text = String(raw || '');
  const found = text.match(/\[\[REF:([\s\S]*?)\]\]/gi) || [];
  const refs = [];
  for (const line of found) {
    const body = line.replace(/^\[\[REF:/i, '').replace(/\]\]$/, '').trim();
    if (!body || /^none$/i.test(body) || /^مفيش$/.test(body)) continue;
    const parts = body.split('|').map((p) => p.trim());
    const value = parts[1] || parts[0];
    if (!value || /^(none|مفيش)$/i.test(value)) continue;
    refs.push({ kind: refKind(parts[0]), value: value.slice(0, 80), note: (parts[2] || '').slice(0, 80) });
  }
  return { text: text.replace(/\[\[REF:[\s\S]*?\]\]/gi, '').replace(/\n{3,}/g, '\n\n').trim(), refs };
}

const NAME_STOP = new Set([
  'هو', 'هي', 'هما', 'اللي', 'اللى', 'ده', 'دا', 'دي', 'رئيس', 'بطل', 'في', 'من', 'على', 'عن', 'كان', 'بقى', 'أول', 'اول',
  'اسمه', 'بيقولوا', 'معروف',
  // حشو بدايات الردود — ممنوع يتحوّل لاسم
  'بالطبع', 'طبعا', 'أكيد', 'اكيد', 'تمام', 'أيوه', 'ايوه', 'نعم', 'معلش', 'بص', 'شوف', 'والله', 'سؤال', 'حضرتك', 'أهلاً', 'اهلا', 'يسعدني', 'سعيد', 'أنا', 'انا',
]);

/** احتياطي: لو الموديل ماكتبش سطر المراجع، نستنتج الموضوع من السؤال والرد. */
export function deriveRef(question, answer) {
  const q = String(question || '').trim();
  if (isPointer(q)) return []; // سؤال فيه ضمير مش موضوع جديد
  const sub = q.match(/^(.{2,45}?)\s*(?:مين|ايه|إيه|فين|امتى|إمتى|كام|ازاي|إزاي|ليه)\s*[؟?]*$/);
  const about = q.match(/(?:كلمني عن|كلمنى عن|عايز أعرف عن|قولي عن|حكيلي عن|اشرح|احكيلي عن)\s+(.{2,45})/);
  const subject = (sub && sub[1]) || (about && about[1]);
  if (!subject) return [];
  const clean = subject.replace(/^(?:يا\s+\S+\s+)/, '').replace(/[؟?!.]+$/, '').trim();
  if (!clean) return [];
  const first = String(answer || '').split(/[\n.،!؟]/)[0].trim();
  const head = first.split(/\s+/).filter(Boolean);
  const name = [];
  for (const w of head.slice(0, 5)) {
    if (NAME_STOP.has(w.replace(/[^\u0600-\u06FF\w]/g, ''))) break;
    name.push(w);
  }
  const personish = /(رئيس|ملك|لاعب|مدرب|فنان|ممثل|مطرب|بطل|وزير)/.test(clean);
  const out = [{ kind: 'topic', value: clean, note: first ? `الرد كان: ${head.slice(0, 8).join(' ')}`.slice(0, 80) : '' }];
  const who = name.join(' ').trim();
  if (personish && who.length >= 3 && !NAME_STOP.has(who)) out.push({ kind: 'person', value: who.slice(0, 60), note: clean });
  return out;
}

let lastRefAt = 0;

/** بنحفظ آخر كيان لكل نوع، وآخر موضوع وآخر سؤال. */
export async function saveRefs(env, chatId, userId, refs, question) {
  const list = Array.isArray(refs) ? refs.slice(0, 4) : [];
  const topic = list.find((r) => r.kind === 'topic');
  if (topic) list.push({ kind: 'question', value: String(question || '').slice(0, 120), note: '' });
  for (const r of list) {
    lastRefAt = Math.max(Date.now(), lastRefAt + 1); // ترتيب مضمون حتى لو نفس المللي ثانية
    const now = lastRefAt;
    await run(
      env,
      'INSERT INTO ai_ref (chat_id, user_id, kind, value, note, at) VALUES (?, ?, ?, ?, ?, ?) ' +
        'ON CONFLICT(chat_id, user_id, kind) DO UPDATE SET value = excluded.value, note = excluded.note, at = excluded.at',
      [chatId, userId, r.kind, String(r.value || '').slice(0, 80), String(r.note || '').slice(0, 80), now],
    ).catch(() => {});
  }
}

/** كيانات المحادثة الحالية مرتّبة بالأحدث. */
export async function refRows(env, chatId, userId, limit = 8) {
  return all(env, 'SELECT kind, value, note, at FROM ai_ref WHERE chat_id = ? AND user_id = ? ORDER BY at DESC LIMIT ?', [
    chatId,
    userId,
    limit,
  ]).catch(() => []);
}

const REF_TTL_MS = 45 * 60 * 1000; // الكيان بيصلح لحل الضمير لمدة 45 دقيقة

/** بلوك السياق: كيانات المحادثة + حل الإشارة لو الرسالة فيها ضمير. */
export function refBlock(rows, question, now = Date.now()) {
  const list = (rows || []).filter((r) => r && r.value);
  if (!list.length) return { text: '', resolved: null };
  const shown = list.slice(0, 6).map((r, i) => `${i + 1}) ${REF_KINDS[r.kind] || r.kind}: ${r.value}${r.note ? ` — ${r.note}` : ''}`);
  const pointer = isPointer(question);
  // الترتيب بالأحدث دايمًا (الموضوع كمان)، ما عدا «آخر سؤال»
  const candidates = list.filter((r) => r.kind !== 'question');
  const fresh = candidates.filter((r) => now - (Number(r.at) || 0) < REF_TTL_MS);
  const top = pointer ? fresh[0] : null;
  const lines = [`كيانات المحادثة الحالية (الأحدث الأول):\n${shown.join('\n')}`];
  if (top) {
    const alt = fresh[1] && fresh[1].kind === top.kind ? fresh[1] : null;
    lines.push(
      `الرسالة الجديدة فيها ضمير أو إشارة من غير اسم، والمستخدم بيقصد: ${top.value}${top.note ? ` (${top.note})` : ''}. ` +
        `رد كأنه قال الاسم صريح، وابتدئ بالاسم ده، ومتسألوش «مين؟» ولا «تقصد إيه؟».` +
        (alt ? ` لو فيه احتمال تاني (${alt.value}) اسأل سؤال واحد قصير بس.` : ''),
    );
  }
  return { text: lines.join('\n'), resolved: top ? top.value : null, note: top ? top.note || '' : '' };
}

// 2026-12-29 · طلب محمد: ذاكرة ٢٠ رسالة للعضو نفسه في نفس الشات.
export const MEMBER_MEMORY_ROWS = 20;
async function memberHistory(env, chatId, userId, limit = MEMBER_MEMORY_ROWS) {
  const rows = await all(
    env,
    'SELECT role, text FROM chat_memory WHERE chat_id = ? AND user_id = ? ORDER BY ts DESC, id DESC LIMIT ?',
    [chatId, userId, limit],
  ).catch(() => []);
  if (!rows.length) return '';
  return rows
    .slice()
    .reverse()
    .map((r) => `${r.role === 'assistant' ? 'انت' : 'هو'}: ${String(r.text || '').replace(/\s+/g, ' ').slice(0, 120)}`)
    .filter((l) => l.length > 6)
    .join('\n');
}

/** سطر إحصاءات العضو: النقط الكلية · الترتيب · عدد الجروبات. */
async function memberStatsLine(env, userId) {
  const id = Number(userId || 0);
  if (!id) return '';
  const mine = await first(env, 'SELECT COALESCE(SUM(points),0) AS pts, COUNT(*) AS groups FROM members WHERE user_id = ?', [id]).catch(() => null);
  if (!mine) return '';
  const total = Number(mine.pts || 0);
  const groups = Number(mine.groups || 0);
  const better = await first(env, 'SELECT COUNT(*) AS n FROM (SELECT user_id, SUM(points) AS t FROM members GROUP BY user_id) WHERE t > ?', [total]).catch(() => null);
  const rank = Number(better?.n || 0) + 1;
  const owner = String(id) === String(primaryOwnerId(env)) ? ' · صاحب البوت' : '';
  if (!groups) return `لسه مفيش نشاط مسجل${owner}`;
  return `${ar(total)} نقطه · ترتيبه #${ar(rank)} على البوت · في ${ar(groups)} جروب${owner}`;
}

async function answerQuestion(env, message, question, { context = '' } = {}) {
  const user = message.from || {};
  const chatId = message.chat.id;
  // بداية العدّاد — بيتسجل مع كل رد في ai_stats (مزوّد + زمن).
  const answerStartedAt = Date.now();

  // 2026-12-31 · «بيكتب…» قبل أي حاجة — حتى قبل فحص الحد، عشان الإحساس يبقى فوري.
  await call(env, 'sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});

  if (!(await aiRateOk(env, user.id))) {
    await replyTo(env, message, BUSY_TEXT);
    return { ok: false, error: 'rate' };
  }

  // أمر/زرار/اسم قسم؟ مش سؤال للـAI — ميتكلمش خالص.
  // 2026-12-31 · بس لو الرسالة مش بادئة بأمر مسجّل، محدش هيرد عليها: «يا بوت عايز اعرف القوانين»
  // كانت بتسكت في الجروب لأن isMenuCommand بيشوف «القوانين» في الآخر، ومعالج الأوامر مش بيشتغل.
  if (isMenuCommand(question)) {
    const { commandAtStart } = await import('./commands-registry.js');
    const tokens = String(question || '').trim().split(/\s+/).filter(Boolean);
    if (commandAtStart(tokens)) return { ok: false, error: 'menu' };
  }
  const howto = whisperHowTo(question);
  if (howto) {
    await replyTo(env, message, howto);
    await remember(env, chatId, user.id, 'assistant', howto).catch(() => null);
    return { ok: true, text: howto, provider: 'local' };
  }
  const abuse = abuseReply(question);
  if (abuse) {
    await replyTo(env, message, abuse);
    await remember(env, chatId, user.id, 'assistant', abuse).catch(() => null);
    return { ok: true, text: abuse, provider: 'local' };
  }
  const joke = jokeRequest(question);
  if (joke) {
    await replyTo(env, message, joke);
    await remember(env, chatId, user.id, 'assistant', joke).catch(() => {});
    return { ok: true, text: joke, provider: 'local' };
  }
  // 2026-12-31 · شتيمة على شكل البوت أو عليه هو مش «شكوى» — كان بيرد «حقك عليّا،
  // إيه اللي مش مظبوط؟» على «انت شكلك وحش». الشتيمة ليها رد بارد من المعجم.
  const mocked = moodOf(question) === 'mock' ? lexReply(question, Math.random(), '') : '';
  if (mocked) {
    await replyTo(env, message, mocked);
    await remember(env, chatId, user.id, 'assistant', mocked).catch(() => {});
    return { ok: true, text: mocked, provider: 'local' };
  }
  const complaint = botComplaint(env, question);
  if (complaint) {
    await replyTo(env, message, complaint);
    await remember(env, chatId, user.id, 'assistant', complaint).catch(() => {});
    return { ok: true, text: complaint, provider: 'local' };
  }
  const refuse = sensitiveRefusal(question);
  if (refuse) {
    await replyTo(env, message, refuse);
    return { ok: true, text: refuse, provider: 'guard' };
  }

  // 2026-12-31 · سطر الانتظار بقى بيطلع قبل قراءات السياق (كان بعدها = ٢.٢ ثانية).
  // كل مسار بيرجع من هنا بقى بيشيله، عشان ميفضلش «ثانية…» معلّق.
  const holderSent = await sendMessage(env, chatId, 'ثانية…').catch(() => null);
  const holderId = holderSent?.ok ? (holderSent.result?.message_id || null) : null;
  const dropHolder = async () => { if (holderId) await deleteMessage(env, chatId, holderId).catch(() => null); };
  // رد محلي سريع: بنكتبه في نفس رسالة الانتظار بدل ما نبعت رسالة تانية.
  const answerLocally = async (text) => {
    if (holderId) {
      const done = await editMessage(env, chatId, holderId, escapeHtml(text)).catch(() => null);
      if (done?.ok) return done;
    }
    return replyTo(env, message, text);
  };

  // سياق: الملخص + آخر 10 رسايل + معلومة من ويكيبيديا لو السؤال واقعي
  // 2026-12-31 · كل القراءات مع بعض: كانت ورا بعض (٤ رحلات D1 متتالية = ثانية كاملة
  // قبل ما الستريم يبدأ). دلوقتي رحلة واحدة.
  const [mem, profile, person, refs, stats] = await Promise.all([
    memoryOf(env, chatId, user.id).catch(() => ({ summary: '' })),
    profileOf(env, user.id).catch(() => ''),
    personCard(env, chatId, user).catch(() => ''),
    refRows(env, chatId, user.id).catch(() => []),
    memberStatsLine(env, user.id).catch(() => ''),
  ]);
  // خيط المحادثة: كيانات آخر الأدوار + حل الضمائر قبل أي حاجة
  const refsBlock = refBlock(refs, question);

  // إجابة مضمونة محليًا (حساب/وقت/تاريخ) — من غير أي نداء
  const sure = refsBlock.resolved ? '' : localAnswer(question);
  // 2026-12-31 · قرار main: «انت مين؟» و«مين عملك؟» ميتعلّقوش بالموديل أبدًا.
  if (isCapabilityQuestion(question)) {
    await answerLocally(CAPABILITIES);
    await remember(env, chatId, user.id, 'user', question).catch(() => {});
    await remember(env, chatId, user.id, 'assistant', CAPABILITIES).catch(() => {});
    return { ok: true, text: CAPABILITIES, provider: 'local' };
  }
  if (isIdentityQuestion(question)) {
    const line = identityLine(message.chat?.type === 'private');
    await answerLocally(line);
    await remember(env, chatId, user.id, 'user', question).catch(() => {});
    await remember(env, chatId, user.id, 'assistant', line).catch(() => {});
    return { ok: true, text: line, provider: 'local' };
  }

  if (sure) {
    await answerLocally(sure);
    await remember(env, chatId, user.id, 'user', question).catch(() => {});
    await remember(env, chatId, user.id, 'assistant', sure).catch(() => {});
    return { ok: true, text: sure, provider: 'local' };
  }

  // كلام قصير/نكتة/لغز؟ من غير نت خالص — إلا لو الرسالة فيها ضمير وليه مرجع
  const local = refsBlock.resolved ? null : localBrain(question);
  if (local && String(question).trim().length <= 25) {
    await answerLocally(local);
    await remember(env, chatId, user.id, 'user', question).catch(() => {});
    await remember(env, chatId, user.id, 'assistant', local).catch(() => {});
    return { ok: true, text: local, provider: 'local' };
  }

  // ٢٠٢٦-١٢-٢٨ · مفيش تاريخ محادثة في الجروب: كان بيخلي البوت يرد على سؤال قديم.
  // السياق = الرسالة الحالية + اللي بيرد عليه بس.
  // ٢٠٢٦-١٢-٢٩ · ذاكرة الجروب: آخر ١٠٠ رسالة (مش بس اللي مع نفس العضو).
  const history = await groupHistory(env, chatId).catch(() => []);
  // 2026-12-31 · الخاص: ذاكرة الجروب (chat_memory) مش بتتكتب في المحادثة الخاصة،
  // فالبوت مكانش شايف ردوده هو نفسه — وده سبب التكرار الحرفي. بنضيف آخر الدورات كاملة.
  let privateTurns = [];
  if (message.chat?.type === 'private') {
    privateTurns = await recentTurns(env, chatId, user.id, 12).catch(() => []);
  }
  const lookup = needsLookup(question) ? await wikiContext(question).catch(() => '') : '';
  const ctxParts = [];
  if (person) ctxParts.push(`اللي بتكلمه دلوقتي: ${person}`);
  // ٢٠٢٦-١٢-٢٩ · المتحدث الحالي من الرسالة نفسها — ممنوع أي يوزر مكتوب في البرومبت.
  // 2026-12-29 · ممنوع نقول في جروب إن حد «صاحب البوت». الترحيب باسمه في الخاص بس.
  if (String(user.id) === String(primaryOwnerId(env)) && message.chat?.type === 'private') {
    const uname = user.username ? `يوزره @${user.username}` : 'مفيش يوزرنيم';
    // 2026-12-31 · البوت ناداه «يا محمد يا فرج» — الاسم التاني جاي من ذاكرة الجروب.
    // الاسم اللي في الرسالة هو الوحيد المسموح.
    ctxParts.push(`المتحدث الحالي: ${user.first_name || 'صاحب البوت'} — ${uname}. سلّم عليه باسمه ده بالظبط، ومتضيفش أي اسم أو لقب تاني من الذاكرة.`);
  }
  // 2026-12-29 · طلب محمد: أي رد محادثي لازم يبقى عارف مين اللي بيكلمه (اسم · نقط · ترتيب)
  // وممنوع يسأله عن اسمه — الاسم موجود في الداتابيز.
  if (stats) ctxParts.push(`المتحدث الحالي: ${user.first_name || 'عضو'} — ${stats}. متسألوش عن اسمه أبدًا، نادِه باسمه.`);
  const mine = await memberHistory(env, chatId, user.id).catch(() => '');
  if (mine) ctxParts.push(`آخر ٢٠ رسالة من اللي بيكلمك (سياقه الشخصي، استخدمها لو سأل عن حاجة قالها قبل كده):\n${mine}`);
  if (refsBlock.text) ctxParts.push(refsBlock.text);
  // ٢٠٢٦-١٢-٢٨ · حقائق العضو كمان للخاص بس: في الجروب كانت بتتكرر في كل رد.
  // ٢٠٢٩-١٢-٢٩ · isGroup لازم تتعرف قبل أول استخدام ليها، وإلا كل رد لعضو عنده بروفايل بيقع.
  const isGroup = message.chat?.type !== 'private';
  if (profile && !isGroup) ctxParts.push(`حقائق معروفة عنه (استخدمها طبيعي من غير ما تقول إنك بتفتكر من قبل، وتقدر تقول "إنت قلت قبل كده"):\n${profile}`);
  if (profile && isGroup) ctxParts.push(`حقائق عن اللي بيسأل (استخدمها بس لو سأل عن نفسه أو قال "تعرفني"):\n${profile}`);
  // ٢٠٢٦-١٢-٢٨ · في الجروبات مفيش ملخص محادثة قديمة: كان بيخلي البوت يرد على
  // سؤال قديم بدل اللي اتسأل دلوقتي. الملخص للخاص بس.
  if (mem.summary && !isGroup) ctxParts.push(`ملخص المحادثة القديمة مع الشخص ده:\n${mem.summary}`);
  if (lookup) ctxParts.push(`معلومة حديثة من بحث سريع (استخدمها لو مفيدة، ومتقولش إنك جبتها من بحث): ${lookup}`);
  if (history.length) {
    ctxParts.push(`آخر رسايل المحادثة:\n${history.map((h) => `${h.role === 'user' ? 'المستخدم' : 'انت'}: ${h.text}`).join('\n')}`);
  }
  // اللي بيرد عليه الأول — أهم حاجة للفهم.
  const target = message.reply_to_message;
  if (target) {
    const who = String(target.from?.first_name || (target.from?.is_bot ? 'Cyborg' : 'حد'));
    const said = String(target.text || target.caption || '').slice(0, 300);
    if (said) ctxParts.push(`الرسالة اللي بيتكلم عنها دلوقتي — من ${who}: «${said}»`);
  }
  if (context) ctxParts.push(`المستخدم بيرد على رسالتك السابقة: ${context}`);
  if (history.length) ctxParts.push(`آخر رسايل الجروب (الاسم: الكلام) — استخدمها لو السؤال محتاج سياق، ومتكررهاش:\n${history.join('\n')}`);
  if (privateTurns.length) {
    ctxParts.push(privateTurns.map((t) => `${t.role === 'user' ? 'محمد' : 'Cyborg'}: ${t.text}`).join('\n'));
  }
  const fullContext = ctxParts.join('\n\n');

  await remember(env, chatId, user.id, 'user', question, user.first_name || '').catch(() => {});
  // لو الرسالة فيها ضمير: بنحط المرجع في نص السؤال نفسه، مش في بلوك سياق ممكن يتطنّش
  const asked = refsBlock.resolved
    ? `${francoToArabic(question)}\n\n(الرسالة دي بتسأل عن: ${refsBlock.resolved}${refsBlock.note ? ` — ${refsBlock.note}` : ''}. رد عنه هو بالتحديد، وابتدئ باسمه، ومتسألوش مين.)`
    : francoToArabic(question);
  // ٢٠٢٦-١٢-٢٨ · ٦ ثواني حد أقصى، وبعدها رد بديل — مفيش سكوت في سؤال موجّه للبوت.
  // 2026-12-31 · مهلة المستدعي ١١.٥ ثانية، والسلسلة بتوقف نفسها عند ١٠.٥ — يعني المهلة
  // حزام أمان مش اللي بيقطع الرد. مزوّدين اتنين بس (Gemini ثم Groq) ومن غير أي محاولة تالتة.
  const startedAt = Date.now();
  const deadline = new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: 'deadline' }), 11500));
  // سؤال عام ومتكرر (مش متابعة كلام)؟ نسمح بالكاش عشان نداءات المزوّدين تقل
  // 2026-12-31 · الكاش كان بيرجّع نفس الإجابة حرفيًا لنفس السؤال في الخاص (اتشاف في اللوج:
  // «قولي حاجة تحمسني النهاردة» رجّعت نفس الفقرة ٣ مرات). الكاش للجروبات بس، الخاص محادثة حقيقية.
  const generic = isGroup && !refsBlock.resolved && String(question).trim().length >= 8;
  // 2026-12-31 · رد الجروب أقصر من الخاص: جروب ١٦٠٠ عضو، والرد الطويل سبام.
  const replyCap = message.chat?.type === 'private' ? undefined : 260;

  // 2026-12-31 · قرار main: الرد يظهر وهو بيتكتب. بنقرا الستريم ونعدّل الرسالة
  // كل ١.٢ ثانية بحد أقصى ٤ تعديلات، وبعد كده الرد النهائي بيكمّل في نفس الرسالة.
  let streamed = null;
  // نفس رسالة الانتظار اللي اتبعتت فوق هي اللي الرد النهائي بيعدّلها.
  let streamedId = holderId;
  let lastEditAt = 0;
  let edits = 0;
  const streamStart = Date.now();
  let firstDeltaAt = 0;
  const onDelta = async (partial) => {
    if (!firstDeltaAt) firstDeltaAt = Date.now();
    const shown = trimToSentence(stripRefs(partial)).slice(0, replyCap || 900);
    if (!shown) return;
    // 2026-12-31 · «أ» حرف واحد ظهر كأول نص للعضو. أول تعديل مبيحصلش قبل ٨ حروف.
    if (!edits && shown.trim().length < 8) return;
    if (!streamedId) {
      const sentMsg = await sendMessage(env, chatId, escapeHtml(shown)).catch(() => null);
      if (sentMsg?.ok) {
        streamedId = sentMsg.result?.message_id || null;
        lastEditAt = Date.now();
        await noteAiPath(env, chatId, 'stream');
      }
      return;
    }
    if (!edits && !lastEditAt) { await noteAiPath(env, chatId, 'stream'); }
    if (edits >= 4) return;
    if (Date.now() - lastEditAt < 1200) return;
    const edited = await editMessage(env, chatId, streamedId, escapeHtml(shown)).catch(() => null);
    if (edited?.ok) {
      lastEditAt = Date.now();
      edits += 1;
    }
  };
  if (!refsBlock.resolved) {
    const st = await callGeminiStream(env, messagesFor(asked, fullContext, REF_META), { onDelta, until: Date.now() + 9000 }).catch(() => ({ ok: false }));
    if (st?.ok && String(st.text || '').trim()) {
      streamed = st.text;
      await noteAiPath(env, chatId, 'streamdone');
    } else if (st?.error) {
      await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        [`aistream:last:${chatId}`, JSON.stringify({ at: new Date().toISOString(), error: String(st.error), detail: st.detail || null, partial: String(st.partial || '').slice(0, 60), first_ms: firstDeltaAt ? firstDeltaAt - streamStart : null, waited_ms: Date.now() - streamStart }), new Date().toISOString()]).catch(() => null);
      // جزء مقطوع اتشال قبل كده: بنمسحه عشان العضو ميشوفش «أسر» كرد نهائي، والسلسلة تكمّل.
      if (st.error === 'stream_cut' && streamedId) {
        await deleteMessage(env, chatId, streamedId).catch(() => null);
        streamedId = null;
        await noteAiPath(env, chatId, 'streamcut');
      }
    }
    // أول نص ظاهر: رقم بنقيس بيه تحسين الستريم بدل الإحساس.
    if (firstDeltaAt) {
      await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        [`aistream:first:${chatId}`, JSON.stringify({ at: new Date().toISOString(), ms: firstDeltaAt - streamStart, done: Boolean(streamed) }), new Date().toISOString()]).catch(() => null);
    }
  }
  const aiTrace = { tried: [] };
  const work = streamed
    ? Promise.resolve({ ok: true, text: streamed, provider: 'gemini', model: GEMINI_MODELS[0] })
    : Promise.race([askAi(env, { text: asked, context: fullContext, meta: REF_META, cache: generic, until: Date.now() + 10500, maxProviders: 2, maxChars: replyCap, trace: aiTrace }), deadline]);
  // 2026-12-31 · مفيش «سيبني أفكر» خلاص: مبنبعتش حاجة ونستنى الرد، ولو عدّى المهلة
  // بنقول الحقيقة في سطر واحد بدل ما نسيب العضو معلّق.
  const res = await work;
  // 2026-12-31 · كل رد (نجح أو فشل) بيتسجل بمزوّده وزمنه — الرقم اللي بنجاوب بيه على أي شكوى.
  if (answerStartedAt) await noteAiStats(env, { provider: res.provider || (res.ok ? 'unknown' : `fail:${res.error || 'unknown'}`), ok: Boolean(res.ok), ms: Date.now() - answerStartedAt, chatId, userId: user.id });

  if (!res.ok) {
    // المهلة عدّت: نسجل الحالة الحقيقية (مين كان بيحاول، وكام ثانية فعليًا).
    if (res.error === 'deadline') {
      await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        [`aideadline:last:${chatId}`, JSON.stringify({ at: new Date().toISOString(), ms: Date.now() - startedAt, streamed: Boolean(streamed) }), new Date().toISOString()]).catch(() => null);
      await noteAiStats(env, { provider: 'deadline', ok: false, ms: Date.now() - startedAt });
    }
    // سطر الانتظار ميتسابش معلّق: بيتشال، ورسالة الفشل (لو هتتبعت) هي اللي تظهر.
    if (holderId) await deleteMessage(env, chatId, holderId).catch(() => null);
    // 2026-12-31 · أثر الخطأ الحقيقي: أي فشل بيتسجل بنصه عشان يبقى فيه سبب مش تخمين.
    await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      [`aierr:last:${chatId}`, JSON.stringify({ at: new Date().toISOString(), error: String(res.error || ''), tried: res.tried || (aiTrace.tried.length ? aiTrace.tried : null), streamed: Boolean(streamed) }), new Date().toISOString()]).catch(() => null);
    // 2026-12-31 · قرار main (محدّث): في الجروب مفيش سكوت كامل — سطر فشل قصير
    // بحد أقصى مرة كل ١٠ دقايق، عشان البوت ميبانش ميت.
    if (message.chat?.type !== 'private') {
      const shown = await maybeGroupFailureLine(env, message, res);
      await noteAiPath(env, chatId, 'fallback', shown ? `group-fail:${res.error || 'unknown'}` : `group-silent:${res.error || 'unknown'}`);
      return res;
    }
    // ٢٠٢٦-١٢-٢٨ · مفيش سكوت على سؤال موجّه: المهلة ليها رد، والفشل ليه رد.
    if (res.error === 'deadline') {
      const prev = await lastAssistantText(env, chatId, user.id);
      const pool = [
        'مش قادر أرد على ده دلوقتي — جرّب تسألني بطريقة تانية.',
        'معلش، لسه مش قادر. جرّب سؤال أقصر أو أوضح.',
        'الرد اتأخر عليّا المرة دي. ابعت تاني وأنا هحاول.',
      ];
      const line = pool.find((x) => flat(x) !== flat(prev)) || pool[0];
      await noteAiPath(env, chatId, 'fallback', 'private-deadline');
      await replyTo(env, message, line);
      return res;
    }
    const brain = localBrain(question);
    await noteAiPath(env, chatId, 'fallback', `private-fail:${res.error || 'unknown'}`);
    await replyTo(env, message, brain || fallbackLine());
    return res;
  }
  // سطر المراجع بيتشال قبل الإرسال، والكيانات بتتحفظ لبقية المحادثة
  const parsed = parseRefs(res.rawText || res.text);
  // ٢٠٢٦-١٢-٢٩ · لو الموديل رجّع سطر مراجع لوحده، الرد بيبقى فاضي وبيتبعت ولا حاجة — لازم رد بديل.
  // 2026-12-31 · قرار main: ممنوع قطع الرد في نص الجملة. الرد بيتبعت كامل،
  // والطويل بيتقسّم على رسالتين عند نهاية جملة (splitReply تحت).
  res.text = String(parsed.text || '').trim() || fallbackLine();
  // 2026-12-31 · ممنوع نفس الرد مرتين ورا بعض في نفس المحادثة: محاولة تانية بتحذير صريح،
  // ولو رجع نفس الجملة بنغيّرها لرد محلي مختلف بدل ما نكررها.
  const prevReply = await lastAssistantText(env, chatId, user.id);
  if (prevReply && flat(res.text) === flat(prevReply)) {
    // 2026-12-31 · المحاولة التانية دي كانت من غير أي مهلة، وهي اللي طلّعت رد
    // بعد ١٥.٩ ثانية والمهلة ١١.٥ — بقت محدودة بـ٣ ثواني.
    const again = await askAi(env, {
      text: `${asked}\n\n(ردك السابق على رسالة قريبة كان: «${prevReply}». ممنوع تكرره أو تعيد صياغته بكلماته — قول حاجة مختلفة تمامًا.)`,
      context: fullContext,
      meta: REF_META,
      cache: false,
      until: Date.now() + 3000,
      maxProviders: 1,
    }).catch(() => ({ ok: false }));
    const alt = again?.ok ? String(parseRefs(again.rawText || again.text || '').text || '').trim() : '';
    if (alt && flat(alt) !== flat(prevReply)) {
      res.text = alt;
    } else {
      const local = localBrain(question) || fallbackLine();
      res.text = flat(local) === flat(prevReply) ? `${local}\n(وقولي لو لسه مش واضح — أوضح أكتر.)` : local;
    }
    await noteRepeatGuard(env, chatId);
  }
  const learned = parsed.refs.length ? parsed.refs : deriveRef(question, res.text);
  if (learned.length) await saveRefs(env, chatId, user.id, learned, question).catch(() => {});
  await remember(env, chatId, user.id, 'assistant', res.text).catch(() => {});
  // 2027-01-01 · بذر ملف العضو (أول ١٢ رسالة) كان بيتنادى **جوه** مسار الرد: كل عضو
  // ملفه لسه فاضي كان بيستنى موديل زيادة قبل ما يشوف أي رد. بقى في الخلفية.
  // 2026-12-31 · طلب محمد: الملخصات والتنظيف بره مسار الرد — متبطّأش الرد ولا تكلّف وقت المستخدم.
  const bgJobs = [
    summarizeIfNeeded(env, chatId, user.id).catch(() => null),
    // الذاكرة الطويلة من الأرشيف — بعد كل رد، وبتشتغل بس لما يبقى فيه ٢٠ رسالة جديدة.
    summarizeArchive(env, chatId, user.id).catch(() => null),
    trimChat(env, chatId, user.id).catch(() => null),
  ];
  if (!profile) bgJobs.push(seedProfileIfNeeded(env, chatId, user.id).catch(() => null));
  const bg = Promise.all(bgJobs);
  if (typeof env.__waitUntil === 'function') env.__waitUntil(bg);
  else await bg;

  // رد طويل؟ نكمّله في رسالة تانية بدل ما يتقص
  // طلب رد صوتي؟
  if (wantsVoice(question)) {
    const { sendVoiceText } = await import('./tts.js');
    const said = await sendVoiceText(env, chatId, res.text.slice(0, 280)).catch(() => false);
    if (said) return res;
  }
  res.text = trimToSentence(res.text);
  await noteAiPath(env, chatId, 'model');
  let parts = splitReply(res.text);
  // 2026-12-31 · لو الرد اتكتب في الرسالة اللي بتتحدّث، بنقفلها بالنص النهائي بدل رسالة تانية.
  if (streamedId) {
    const finalText = escapeHtml(res.text);
    const done = await editMessage(env, chatId, streamedId, finalText).catch(() => null);
    // «message is not modified» = النص اللي اتكتب خلاص هو النهائي، مش خطأ.
    const same = /not modified/i.test(String(done?.description || ''));
    if (done?.ok || same) {
      for (const extra of parts.slice(1)) await sendMessage(env, chatId, escapeHtml(extra)).catch(() => null);
      return res;
    }
  }
  let sent = await replyTo(env, message, parts[0], { strict: true }).catch((e) => ({ ok: false, error: String(e).slice(0, 80) }));
  // 2026-12-31 · قرار main: الرد المرفوض يتحوّل لإجابة حقيقية، مش سطر هزار.
  // replyTo بيقول «مرفوض»، وهنا بنعمل محاولة واحدة من غير سياق جوّه نفس الميزانية.
  if (sent?.rejected) {
    const left = 11500 - (Date.now() - startedAt);
    if (left > 1200) {
      const plain = await askAi(env, { text: francoToArabic(question), context: '', meta: '', cache: false, until: Date.now() + Math.max(1200, Math.min(left - 600, 6000)), maxProviders: 1 }).catch(() => ({ ok: false }));
      const alt = plain?.ok ? String(parseRefs(plain.rawText || plain.text || '').text || '').trim() : '';
      if (alt && sanitizeReply(alt)) {
        await noteAiPath(env, chatId, 'retry');
        res.text = alt;
        parts = splitReply(alt);
        sent = await replyTo(env, message, alt, { strict: true }).catch(() => ({ ok: false }));
      }
    }
  }
  // ممنوع أي مسار في الخاص ينتهي من غير رسالة واحدة على الأقل.
  if (!sent || sent.rejected || sent.silent || sent.ok === false) {
    const line = localBrain(question) || fallbackLine() || DULL_REPLY;
    await sendMessage(env, chatId, escapeHtml(line)).catch(() => null);
    await noteAiPath(env, chatId, 'fallback', 'private-no-send');
  }
  for (const extra of parts.slice(1)) {
    await sendMessage(env, chatId, escapeHtml(extra)).catch(() => null);
  }
  return res;
}

// ---------------- التوجيه ----------------

const ASK_WORDS = ['اسأل', 'اسال', 'سأل', 'قولي', 'قوللى'];

function normaliseAsk(text) {
  return String(text || '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

/** هل الرسالة سؤال للـAI في جروب؟ بيرجع نص السؤال أو null. */
export function groupQuestion(env, message) {
  const raw = String(message.text || message.caption || '').trim();
  if (!raw) return null;
  // 2026-12-31 · مفيش رد على رسايل البوتات ولا على رسايلنا.
  if (message.from?.is_bot) return null;
  const botName = String(env.BOT_USERNAME || 'HamyGroupBot');
  const norm = normaliseAsk(raw).replace(/^\//, '');
  const mention = new RegExp(`@${botName}`, 'i');

  const repliedToBot = Boolean(message.reply_to_message?.from?.is_bot) &&
    (!message.reply_to_message.from.username || String(message.reply_to_message.from.username).toLowerCase() === botName.toLowerCase());

  // «يا بوت» اختيارية قبل كلمة السؤال.
  const withoutBot = raw.replace(/^\s*\/?\s*يا\s+(?:بوت|سايبروج)\s+/, '');
  const normNoBot = normaliseAsk(withoutBot).replace(/^\//, '');
  for (const word of ASK_WORDS) {
    const w = normaliseAsk(word);
    if (norm === w || normNoBot === w) return { question: '', needsText: true };
    if (norm.startsWith(`${w} `)) return { question: raw.replace(/^\/?\s*\S+\s*/, '').trim() };
    if (normNoBot.startsWith(`${w} `)) {
      return { question: withoutBot.replace(/^\/?\s*\S+\s*/, '').replace(/^[،,:]\s*/, '').trim() };
    }
  }
  // ٢٠٢٦-١٢-٢٨ · «يا بوت <أي كلام>» = سؤال موجّه للبوت. قبل كده كان لازم كلمة
  // «اسأل» أو منشن، فأسئلة كتير كانت بتسكت.
  // 2026-12-31 · اسم البوت لوحده («سايبورغ» · «يا بوت» · «cyborg») = نداء برضه.
  const bare = raw.match(/^\s*\/?\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\s*[!؟?.…]*\s*$/i);
  if (bare) return { question: '', needsText: true, bare: true };
  const wake = raw.match(/^\s*\/?\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\s+([\s\S]+)$/i);
  if (wake && wake[1].trim()) return { question: wake[1].trim() };
  if (mention.test(raw)) {
    return { question: raw.replace(mention, '').replace(/^\s*[،,]?\s*/, '').trim() };
  }
  if (repliedToBot) return { question: raw };
  return null;
}

/** «اسمي ايه» بتترد من الداتابيز على طول — مش سؤال للموديل (طلب محمد 2026-12-29). */
export async function nameAnswer(env, message, question = '') {
  const user = message?.from || {};
  const q = String(question || messageText(message) || '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').trim();
  if (!user.first_name) return null;
  if (!/^(اسمي|اسمى|انا مين|مين انا|تعرفني|انت عارف اسمي)/.test(q)) return null;
  const stats = await memberStatsLine(env, user.id).catch(() => '');
  const line = `اسمك <b>${escapeHtml(String(user.first_name))}</b>${stats ? ` — ${escapeHtml(stats)}` : ''}.`;
  await replyTo(env, message, line).catch(() => sendMessage(env, message.chat.id, line).catch(() => null));
  return line;
}

export async function handleAiGroup(env, message, { state = null } = {}) {
  // 2026-12-29 · الاسم مش محتاج موديل: بنرد من الداتابيز قبل أي حاجة.
  {
    const hit = groupQuestion(env, message);
    if (hit?.question && (await nameAnswer(env, message, hit.question))) return true;
  }
  if (!aiReady(env)) return false;
  if (state?.degraded) return false;
  // صورة في الجروب: لازم تكون رد على البوت أو منشن أو «اسأل»
  if (message.photo?.length) {
    const hitPhoto = groupQuestion(env, message);
    if (!hitPhoto) return false;
    await answerPhoto(env, message, hitPhoto.question || null);
    return true;
  }
  const hit = groupQuestion(env, message);
  if (!hit) return false;
  if (hit.needsText || !hit.question) {
    // نداء بالاسم لوحده: رد قصير طبيعي. «اسأل» لوحدها: تعليمات.
    const name = String(message.from?.first_name || '').trim();
    const line = hit.bare
      ? (name ? `أيوه يا ${name}؟ اسألني أي حاجة.` : 'أيوه؟ اسألني أي حاجة.')
      : 'اكتب سؤالك بعد كلمة «اسأل» وأنا أجاوبك على طول.';
    await sendMessage(env, message.chat.id, escapeHtml(line));
    return true;
  }
  // الكلام الاجتماعي (تحية، شتيمة، زهق، طلب نقط) بيرد عليه القالب المضمون
  // قبل الموديل — الموديل بيرجع فصحى في المواقف دي.
  const social = reactTo(hit.question);
  if (social) {
    await sendMessage(env, message.chat.id, social);
    return true;
  }
  const context = message.reply_to_message?.from?.is_bot ? String(message.reply_to_message.text || '').slice(0, 600) : '';
  await answerQuestion(env, message, hit.question, { context });
  return true;
}

export async function handleAiDm(env, message) {
  // 2026-12-29 · نفس القاعدة في الخاص: الاسم من الداتابيز مش من الموديل.
  if (await nameAnswer(env, message, String(messageText(message) || ''))) return true;
  // 2026-12-31 · الهوية محلية قبل أي شرط — حتى لو مفيش مزوّد ذكاء شغال.
  const idText = String(messageText(message) || '').trim();
  if (isCapabilityQuestion(idText)) {
    await noteAiPath(env, message.chat.id, 'identity');
    await sendMessage(env, message.chat.id, CAPABILITIES);
    await remember(env, message.chat.id, message.from.id, 'user', idText).catch(() => {});
    await remember(env, message.chat.id, message.from.id, 'assistant', CAPABILITIES).catch(() => {});
    return true;
  }
  if (isIdentityQuestion(idText)) {
    const line = identityLine(message.chat?.type === 'private');
    await noteAiPath(env, message.chat.id, 'identity');
    await sendMessage(env, message.chat.id, line);
    await remember(env, message.chat.id, message.from.id, 'user', idText).catch(() => {});
    await remember(env, message.chat.id, message.from.id, 'assistant', line).catch(() => {});
    return true;
  }
  if (!aiReady(env)) return false;
  if (message.photo?.length) {
    await answerPhoto(env, message, String(message.caption || '').trim() || null);
    return true;
  }
  const text = String(messageText(message) || '').trim();
  if (!text || text.startsWith('/')) return false;
  if (text.length < 2) return false;
  if (isIdentityQuestion(text)) {
    const line = identityLine(message.chat?.type === 'private');
    await noteAiPath(env, message.chat.id, 'identity');
    await sendMessage(env, message.chat.id, line);
    await remember(env, message.chat.id, message.from.id, 'user', text).catch(() => {});
    await remember(env, message.chat.id, message.from.id, 'assistant', line).catch(() => {});
    return true;
  }
  const social = reactTo(text);
  if (social) {
    // 2026-12-31 · قرار main: الرد الجاهز ميتكررش — لو مطابق لآخر رد، بنختار غيره.
    const last = await lastAssistantText(env, message.chat.id, message.from.id);
    let out = social;
    if (last && flat(out) === flat(last)) {
      const pool = REACTIONS.flatMap((r) => r.replies).filter((x) => flat(x) !== flat(last));
      out = pool[Math.floor(Math.random() * pool.length)] || out;
      await noteRepeatGuard(env, message.chat.id);
    }
    await noteAiPath(env, message.chat.id, 'fallback', 'social-reaction');
    await sendMessage(env, message.chat.id, out);
    await remember(env, message.chat.id, message.from.id, 'user', text).catch(() => {});
    await remember(env, message.chat.id, message.from.id, 'assistant', out).catch(() => {});
    return true;
  }
  const context = message.reply_to_message?.from?.is_bot ? String(message.reply_to_message.text || '').slice(0, 600) : '';
  await answerQuestion(env, message, text, { context });
  return true;
}

/** تنضيف سجل معدّل الاستخدام (بيدخل مع الكرون). */
export async function cleanupAiUsage(env) {
  const iso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  await run(env, 'DELETE FROM ai_usage WHERE ts < ?', [iso]);
  // إحصائيات المزوّدين بتتحفظ ٣٠ يوم — عشان نقدر نقارن جودة الأسبوع باللي قبله.
  const statsOld = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await run(env, 'DELETE FROM ai_stats WHERE ts < ?', [statsOld]).catch(() => null);
  const old = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
  await run(env, 'DELETE FROM ai_chat WHERE ts < ?', [old]);
  await run(env, 'DELETE FROM ai_memory WHERE updated_at < ?', [new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()]);
  await run(env, 'DELETE FROM ai_profile WHERE updated_at < ?', [new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString()]);
  return true;
}

// ---------------- تعبيرات مصرية ----------------

const REACTIONS = [
  { test: /^(احا|احه|اها|اوبا|يا نهار|يا ساتر|لا حول|بجد|بجد\؟|عادي|خخخ+|ههه+|ههههه+|😂+|🤣+)$/,
    replies: ['احا إيه يا عم 😄 خير؟', 'ههههه، إيه الضحكة دي؟', 'يا نهار، إيه اللي حصل؟ 😂', 'خير يا صاحبي، فيه حاجة؟'] },
  { test: /^(تمام|اوك|أوك|ماشي|حلو|طيب)$/, replies: ['تمام يا صاحبي.', 'ماشي، لو محتاج حاجة أنا هنا.'] },
  { test: /^(شكرا|شكرًا|متشكر|تسلم)$/, replies: ['العفو يا صاحبي.', 'على إيه، تحت أمرك.'] },
];

/** تعبير مصري قصير؟ بيرد عليه بخفة من غير ما يروح للموديل. */
export async function handleReaction(env, message) {
  const raw = String(message?.text || '').trim();
  if (!raw || raw.length > 20) return false;
  const text = raw.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  const hit = REACTIONS.find((r) => r.test.test(text));
  if (!hit) return false;
  const reply = hit.replies[Math.floor(Math.random() * hit.replies.length)];
  await noteAiPath(env, message.chat.id, 'fallback', 'local-reaction');
  const chatId = message.chat.id;
  const extra = message.chat.type !== 'private' && message.message_id
    ? { reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } }
    : {};
  await sendMessage(env, chatId, reply, extra);
  return true;
}

// ---------------- أوامر الذاكرة ----------------

const MEM_WORDS = ['فاكر عني ايه', 'فاكر عني إيه', 'ذاكرتك', 'ذاكرتي', 'اللي فاكره', 'انت فاكر ايه', 'انت فاكر إيه', 'فاكر عني'];
const MEM_CLEAR = ['امسح ذاكرتك', 'امسح الذاكرة', 'امسح كل حاجة عني', 'امسحني'];

/** «فاكر عني إيه» و«امسح ذاكرتك». */
export async function handleMemoryCommand(env, message) {
  const raw = String(message?.text || '');
  const text = raw.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  const user = message.from || {};
  const chatId = message.chat.id;

  const isClear = MEM_CLEAR.some((w) => text.includes(w.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')));
  // 2026-12-29 · «ذاكرتك» جوه جملة عادية مش أمر.
  const aimed = /@[A-Za-z0-9_]*bot\b/i.test(raw) || Boolean(message.reply_to_message?.from?.is_bot);
  const normW = (w) => w.replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  const isShow = !isClear && (aimed
    ? MEM_WORDS.some((w) => text.includes(normW(w)))
    : MEM_WORDS.some((w) => text === normW(w) || text === `${normW(w)}؟`));
  if (!isShow && !isClear) return false;

  if (isClear) {
    await run(env, 'DELETE FROM ai_profile WHERE user_id = ?', [user.id]);
    await run(env, 'DELETE FROM ai_chat WHERE user_id = ?', [user.id]);
    await run(env, 'DELETE FROM ai_memory WHERE user_id = ?', [user.id]);
    await sendMessage(env, chatId, 'مسحت كل حاجة عنك: ملفك ورسايلك وملخصاتك. اتبدأ من صفحة بيضا.');
    return true;
  }

  const profile = await profileOf(env, user.id).catch(() => '');
  const person = await personCard(env, chatId, user).catch(() => '');
  const stats = await first(
    env,
    'SELECT COUNT(*) AS n, MAX(ts) AS last FROM ai_chat WHERE user_id = ?',
    [user.id],
  ).catch(() => null);
  // 2026-12-29 · محمد: «المستخدم حاله بخير» جملة فاضية مش ذاكرة.
  const said = await all(
    env,
    "SELECT text FROM ai_chat WHERE user_id = ? AND role = 'user' ORDER BY ts DESC LIMIT 8",
    [user.id],
  ).catch(() => []);
  const snippets = said
    .map((r) => String(r.text || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length >= 6 && !/^(اه|اها|تمام|ماشي|طيب|ازيك|هاي|hi|ok)\b/i.test(t))
    .slice(0, 6);
  const lines = [];
  lines.push('🧠 <b>اللي فاكره عنك</b>');
  const facts = String(profile || '')
    .split('\n')
    .map((l) => l.replace(/^\s*-\s*/, '').trim())
    // 2026-12-29 · محمد: ممنوع قوالب فاضية («دايماً في أحسن حال») — حقائق ملموسة بس.
    .filter((l) => l && l.length >= 8
      && !/حاله بخير|أحسن حال|احسن حال|رايق|المستخدم بيحب|^مفيش$|^تمام$|^الحمد لله/i.test(l));
  if (facts.length) {
    lines.push('<b>حاجات قلتها بنفسك</b>');
    for (const f of facts.slice(0, 6)) lines.push(`• ${escapeHtml(f.slice(0, 120))}`);
  }
  if (snippets.length) {
    lines.push('', '<b>من كلامك</b>');
    for (const t of snippets) lines.push(`• «${escapeHtml(t.slice(0, 60))}»`);
  }
  if (!facts.length && !snippets.length) lines.push('لسه معنديش حاجات ملموسة عنك — اتكلم معايا وأنا هفتكر.');
  lines.push('');
  lines.push(`محفوظ عندي ${Number(stats?.n || 0)} رسالة من كلامك.`);
  if (stats?.last) {
    const days = Math.floor((Date.now() - new Date(stats.last).getTime()) / 86400000);
    const when = days <= 0 ? 'النهاردة' : days === 1 ? 'امبارح' : `قبل ${ar(days)} يوم`;
    lines.push(`آخر مرة اتكلمنا: ${when}`);
  }
  lines.push('');
  lines.push('لو مش عايزني أفتكر، اكتب: امسح ذاكرتك');
  await sendMessage(env, chatId, lines.join('\n'));
  return true;
}

/** تشخيص: بيجرب كل مزوّد لوحده ويرجع الحالة والوقت والخطأ. */
export async function diagnose(env) {
  const probe = [{ role: 'user', content: 'قول كلمة واحدة: تمام' }];
  const out = [];
  for (const name of ['groq', 'github', 'openrouter', 'gemini', 'pollinations', 'workers']) {
    const available = providerChain({ ...env, ...{} }).includes(name) || providerChain(env).includes(name);
    const t0 = Date.now();
    let res;
    try {
      res = await CALLERS[name](env, probe);
    } catch (e) {
      res = { ok: false, error: String(e).slice(0, 120) };
    }
    const st = PROVIDER_STATS.get(name) || {};
    out.push({
      provider: name,
      available,
      ok: Boolean(res.ok),
      error: res.error || null,
      ms: Date.now() - t0,
      sample: res.ok ? String(res.text).slice(0, 40) : null,
      last_error: st.lastError || null,
      last_ok_at: st.lastOkAt || null,
    });
  }
  return out;
}

// في الجروبات: كلمة هزار قصيرة مستقلة → رد سريع، بحد مرة كل دقيقة لكل جروب
const HUMOR_GAP = new Map();

export async function handleGroupHumor(env, message) {
  const text = String(message?.text || '').trim();
  if (!text) return false;
  // الرسالة اللي بتبدأ بنداء البوت مسموح تكون أطول — النداء نفسه هو الإذن.
  // ملاحظة: \b مش بيشتغل مع العربي، فبنقفل النداء بمسافة أو آخر النص.
  const wakey = /^(يا\s+)?(بوت|bot|سايبورغ|سايبروج|cyborg)(\s|$)|@\w+/i.test(text);
  if (text.length > (wakey ? 40 : 15)) return false;
  // 2026-12-28 · قرار محمد: مفيش هزار على الكلام العام. الهزار بس لما حد ينادي البوت
  // أو يرد على رسالته — غير كده البوت بيسكت.
  const botName = String(env.BOT_USERNAME || 'HamyGroupBot');
  const addressed = new RegExp(`@${botName}`, 'i').test(text)
    || (message.reply_to_message?.from?.is_bot
        && (!message.reply_to_message.from.username || String(message.reply_to_message.from.username).toLowerCase() === botName.toLowerCase()))
    // 2026-12-29 · محمد: «ازيك يا بوت» (الاسم في الآخر) مش إذن. لكن «يا بوت + كلام» = نداء مباشر.
    || /^\s*(?:يا\s+)?(?:بوت|bot|سايبورغ|سايبروج|cyborg)\s+\S/i.test(text);
  if (!addressed) return false;
  if (message.reply_to_message && !message.reply_to_message.from?.is_bot) {
    // لو بيرد على حد تاني، الهزار مش لازم
  }
  const chatId = message.chat.id;
  const now = Date.now();
  if ((HUMOR_GAP.get(chatId) || 0) > now) return false;
  // لو الرسالة فيها ضمير وفيه موضوع مفتوح، دي متابعة كلام مش هزار
  if (isPointer(text)) {
    const rows = await refRows(env, chatId, message.from?.id).catch(() => []);
    if (refBlock(rows, text).resolved) return false;
  }
  // 2026-12-28 · معجم محمد: الموقف الحقيقي = تعاطف مش هزار، والباقي نية + هزار خفيف.
  // localBrain الأول (نكتة/لغز/بايت)، ومعجم محمد بديل لما مفيش رد محلي.
  // ٢٠٢٦-١٢-٢٨ · الأسئلة الحقيقية بتتساب للذكاء الصناعي — مش رد جاهز من المعجم.
  const asksInfo = /(ايه|إيه|ازاي|إزاي|ليه|فين|امتى|إمتى|كام|مين|هل|اشرح|اشرحلي|يعني ايه|اعمل ايه|ساعدني|اكتبلي|ازاى)/.test(text);
  if (asksInfo && !needsSympathy(text)) return false;
  // 2026-12-29 · محمد: «تمام» ردًا على البوت مش هزار جاهز — الرد بيبني على اللي البوت قاله.
  const repliedBotText = message.reply_to_message?.from?.is_bot
    ? String(message.reply_to_message.text || message.reply_to_message.caption || '').trim()
    : '';
  const isAck = /^(?:تمام|ماشي|اوك|أوك|حلو|طيب|تسلم|شكرا|شكرًا)\s*[!.؟]*$/.test(text.trim());
  const reply = (isAck && repliedBotText)
    ? ackFollowUp(repliedBotText)
    : (needsSympathy(text) ? null : localBrain(text, message.from?.id)) || lexReply(text, Math.random(), repliedBotText);
  if (!reply) return false;
  HUMOR_GAP.set(chatId, now + 5 * 1000);
  if (HUMOR_GAP.size > 2000) HUMOR_GAP.clear();
  await sendMessage(env, chatId, reply, message.message_id
    ? { reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } }
    : {});
  return true;
}
