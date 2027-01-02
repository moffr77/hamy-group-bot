// 2026-12-29 · سجل الأوامر: مصدر واحد للحقيقة (طلب محمد).
// الأمر بيتنفّذ بس لو الرسالة **تبدأ بيه** (أو تكون هي الأمر)، أو الرسالة رد على البوت،
// أو فيها منشن. أي أمر جوه جملة عادية ⇒ سكوت.
//
// trailing: هل الأمر بيقبل كلام/أرقام بعده؟ (اقرا لي · ابحث · كويز · تصويت … = yes)
// kind: game | admin | general

const G = 'general';
const A = 'admin';
const M = 'game';
// 2026-12-29 · محمد: أوامر معروفة بتتنفّذ بصفر رد — مش «كلام مش معروف» يروح للمحادثة.
const S = 'silent';

/** [النص, النوع, هل بيقبل كلام بعده] */
export const COMMAND_ROWS = [
  // ——— عام
  ['القايمه', G, false], ['الالعاب', G, false], ['مينفعش', G, false], ['اوامر الجروب', G, false],
  ['قايمه الاوامر', G, false], ['توب', G, false], ['مين ضافني', G, false], ['اخر الاضافات', A, false], ['توب الفلوس', G, false], ['توب الجروبات', G, false],
  ['توب المذاكره', G, false], ['فلوسي', G, false], ['راتب', G, false], ['ممتلكاتي', G, false],
  // 2027-01-01 · أوامر البنك التانية كانت ناقصة من السجل، فلما لعبة تكون مفتوحة
  // (زي «التشابه») كانت بتتاكل كإجابة: «كنز» و«عقارات» و«شرطة» بيرجعوا «لا، مش نفسه».
  ['البنك', G, false], ['كنز', G, false], ['عقارات', G, false], ['اسرق', G, true], ['شرطة', G, true], ['شرطه', G, true],
  ['تحويل', G, true], ['بقشيش', G, true], ['شيك', G, true], ['الهمسات', G, false],
  ['تسبيح', G, false], ['اذاعه القران', G, true], ['وقف الاذاعه', G, false],
  ['ذاكرتك', G, false], ['ذاكرتي', G, false], ['اللي فاكره', G, false], ['امسح ذاكرتك', G, false],
  ['اسمي ايه', G, false], ['مذاكرتي', G, false], ['نقاطي', G, false], ['مستواي', G, false], ['كيبورد', G, true], ['اقرا لي', G, true], ['ابحث', G, true],
  ['تصويت', G, true], ['كويز', G, true], ['استفتاء', G, true],

  // ——— أوامر ساكتة (كلمة الهمس لوحدها = مفيش أي رسالة في الجروب)
  ['همس', S, true], ['همسه', S, true], ['اهمس', S, true], ['اهمسه', S, true],

  // ——— ألعاب
  ['كلمه اليوم', M, false], ['المشنقه', M, true], ['فزوره', M, false], ['لغز', M, false],
  ['معاني', M, false], ['التشابه', M, false], ['دين', M, false], ['مشاهير', M, false],
  ['المربعات', M, true], ['سلم وتعبان', M, false], ['المليون', M, false], ['تحدي المعلومات', M, false],
  ['صح ولا غلط', M, false], ['لو خيروك', M, false], ['ذاكر', M, true], ['الختمه', M, false],
  ['خد', M, false], ['خلصت', M, false], ['كت', M, false],

  // ——— إدارة
  ['طرد', A, true], ['الطرد', A, true], ['حظر', A, true], ['كتم', A, true], ['انذار', A, true],
  ['مسح', A, true], ['مسح رسايلي', A, false], ['تثبيت', A, true], ['تاك', A, false], ['تاج للكل', A, false],
  ['تاك للكل', A, true], ['منشن الكل', A, true], ['منشن للكل', A, true], ['منشن', A, true], ['تقرير', A, false], ['كارت', A, true], ['عضو', A, true],
  ['صلاحيات المشرفين', A, true], ['ظبط المشرفين', A, true], ['رفع مشرف', A, true], ['تنزيل مشرف', A, true], ['مسح انذاراته', A, true], ['حمايه جاهزه', A, false], ['التكرار', A, false], ['الاعدادات', A, false], ['ضبط', A, false],
  ['ترحيب', A, false], ['نقاط', A, true], ['المكتومين', A, false], ['التحذيرات', A, true],
  ['قوانين', A, false], ['الغاء الكتم', A, true], ['الغاء كتم', A, true], ['فك الكتم', A, true],
  ['الغاء الحظر', A, true], ['فك الحظر', A, true],
];

export const REGISTRY = new Map(COMMAND_ROWS.map(([text, kind, trailing]) => [text, { text, kind, trailing }]));

/** أمر ساكت: معروف ومقصود، والرد عليه صفر رسايل. */
export function isSilentCommand(tokens) {
  const hit = commandAtStart(tokens);
  return Boolean(hit && hit.kind === 'silent');
}

/** أول كلمة في النص (بعد التطبيع) لو هي أمر مسجّل. */
export function commandAtStart(tokens) {
  if (!tokens.length) return null;
  const first = tokens[0];
  // 2026-12-31 · الأطول الأول: «توب الفلوس» كان بيتقري «توب» ويسيب الأمر الحقيقي،
  // و«صح ولا غلط» (٣ كلمات) مكانش بيتعرف خالص.
  const three = tokens.length > 2 ? REGISTRY.get(`${first} ${tokens[1]} ${tokens[2]}`) : null;
  if (three) return three;
  const two = tokens.length > 1 ? REGISTRY.get(`${first} ${tokens[1]}`) : null;
  if (two) return two;
  return REGISTRY.get(first) || null;
}

// 2026-12-31 · كلمات شائعة مسجّلة كأوامر بكلمة واحدة (قرار main): «ذاكر» جوه اسم أغنية
// كان بيمنع أمر «يوت» كله. الكلمات دي بتشتغل أمر بس لو هي الرسالة لوحدها،
// ومبتوقفش أي جملة فيها بحث أو سؤال.
export const WEAK_COMMANDS = new Set(['ذاكر', 'كلمه', 'فزوره', 'مين', 'توب', 'لغز', 'المشنقه', 'كنز', 'عقارات']);

/** هل فيه أمر مسجّل ظاهر في وسط الجملة (مش في البداية)؟ */
export function commandInMiddle(tokens) {
  if (tokens.length < 2) return null;
  for (let i = 1; i < tokens.length; i += 1) {
    const one = REGISTRY.get(tokens[i]);
    if (one && !WEAK_COMMANDS.has(tokens[i])) return one;
    if (i + 1 < tokens.length) {
      const two = REGISTRY.get(`${tokens[i]} ${tokens[i + 1]}`);
      if (two) return two;
    }
  }
  return null;
}

/**
 * القرار: هل نكمّل تنفيذ الأمر؟
 * aimed = منشن أو رد على رسالة البوت (بيتحدد عند المستدعي).
 */
export function commandAllowed(tokens, aimed) {
  if (aimed) return true;
  const start = commandAtStart(tokens) || fuzzyCommandAtStart(tokens);
  if (start) {
    if (start.trailing) return true;
    // أمر مبياخدش كلام بعده: لازم تكون الرسالة هي الأمر نفسه (بعد شيل علامات الترقيم).
    const len = String(start.text).split(' ').length;
    // نفس السلوك القديم (كلمة زيادة مسموحة للأمر القصير) + مساحة لأوامر الـ٣ كلمات.
    return tokens.length <= Math.max(2, len) && !REGISTRY.get(tokens.slice(len).join(' '));
  }
  // مفيش أمر في البداية: لو فيه أمر جوه الجملة ⇒ سكوت.
  return !commandInMiddle(tokens);
}

/**
 * 2027-01-02 · الرسالة دي أمر؟ (بأي صيغة: أمر مسجّل · فعل إشرافي عامي · /أمر)
 * مستخدمة في الجروب المقفول: القفل بيمنع الكلام، مش الأوامر.
 */
export function isCommandMessage(text) {
  const said = String(text || '').trim();
  if (!said) return false;
  if (/^\//.test(said)) return true;
  const norm = said.replace(/^[/@]+/, '').replace(/@[A-Za-z0-9_]*bot\b/gi, ' ').replace(/\s+/g, ' ').trim();
  // «الغاء» لوحدها = إلغاء اللعبة المفتوحة، مش أمر إداري.
  if (/^(?:الغاء|الغي|الغى)$/.test(norm)) return false;
  const tokens = norm.split(/\s+/).filter(Boolean).slice(0, 3);
  if (commandAtStart(tokens) || fuzzyCommandAtStart(tokens)) return true;
  return Boolean(ADMIN_VERB_RE.test(said));
}

const ADMIN_VERB_RE = /^\s*(?:يا\s+\S+\s+)?(?:اطرد|طرد|اشيل|شيل|امسح|مسح|اكتم|كتم|احظر|حظر|انذر|انذار|ثبت|تثبيت|ارفع|رفع|نزل|تنزيل|تاك|منشن|الغاء|فك)(?=\s|$|ه|ها|هم|و|وا|وه)/;

/**
 * 2027-01-02 · الأمر مكتوب بغلطة حرف واحد («فزورا» · «نقاطى» بعد التطبيع · «كوية»)
 * بيتعرف على أقرب أمر مسجّل — بنفس قاعدة أفعال الإدارة. الشرط: نفس أول حرف،
 * طول ٥ حروف على الأقل، ومسافة حرف واحد بس — عشان الكلام العادي مايتحولش لأمر
 * («كويس» مش هتتحول لـ«كويز»).
 */
export function fuzzyCommandAtStart(tokens) {
  if (!tokens?.length) return null;
  const first = String(tokens[0] || '');
  if (first.length < 5) return null;
  let best = null;
  for (const [text, entry] of REGISTRY) {
    const word = text.split(' ')[0];
    if (word.length < 5) continue;
    if (word[0] !== first[0]) continue;
    if (Math.abs(word.length - first.length) > 1) continue;
    const d = distance(first, word);
    if (d <= 1 && (!best || d < best.d)) best = { d, entry };
  }
  return best ? best.entry : null;
}

function distance(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m || !n) return Math.max(m, n);
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
