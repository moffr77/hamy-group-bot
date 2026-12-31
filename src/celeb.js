// لعبة «مشاهير»: صورة حقيقية لمشهور + «مين المشهور ده؟» + ٥ دقايق + أول اسم صح ياخد نقطة.
// صفر صورة = صفر سؤال: لو مفيش صورة للاسم، بنجرّب غيره ومابنزلش سؤال بصور فاضية.
import { isGameAttempt, looksLikeGuess } from './game-gate.js';
import { sendMessage, sendPhoto } from './tg.js';
import { first, run, addPoints, prefetchedRow } from './store.js';
import { displayName, escapeHtml, messageText } from './text.js';
import { ar } from './voice.js';

export const WINDOW_MS = 5 * 60 * 1000;

// 2026-12-29: نسخة التلميح (مفيش صور): 10 اسماء وتلميح سطر واحد لكل اسم.
export const HINTS = [
  ['لاعب مصري اتلقب بـ«الملك المصري» وبرّق في ليفربول', 'محمد صلاح', ['صلاح', 'محمد صلاح']],
  ['مطرب مصري اتلقب بـ«الهضبة»', 'عمرو دياب', ['عمرو دياب']],
  ['ممثل مصري اتلقب بـ«الزعيم»', 'عادل إمام', ['عادل امام', 'عادل إمام']],
  ['ممثل ومطرب مصري غنّى «نمبر وان»', 'محمد رمضان', ['محمد رمضان']],
  ['ممثل مصري كوميدي، متجوز منى زكي', 'أحمد حلمي', ['احمد حلمي', 'أحمد حلمي']],
  ['ممثلة مصرية كوميدية، اتجوزت أحمد العوضي', 'ياسمين عبد العزيز', ['ياسمين عبدالعزيز', 'ياسمين عبد العزيز']],
  ['مطرب وممثل مصري اتلقب بـ«نجم الجيل»', 'تامر حسني', ['تامر حسني', 'تامر حسنى']],
  ['أديب مصري أول عربي ياخد نوبل في الأدب', 'نجيب محفوظ', ['نجيب محفوظ']],
  ['مطربة مصرية اتلقبت بـ«كوكب الشرق»', 'أم كلثوم', ['ام كلثوم', 'كلثوم', 'أم كلثوم']],
  ['مطربة لبنانية اتلقبت بـ«جارة القمر»', 'فيروز', ['فيروز']],
  // 2026-12-29 · محمد: ١٠ مشاهير بس كانوا بيخلصوا بسرعة — القايمة اتوسّعت مع أسماء بديلة.
  ['مطرب مصري اتلقب بـ«العندليب الأسمر»', 'عبد الحليم حافظ', ['عبدالحليم حافظ', 'عبد الحليم']],
  ['موسيقار مصري صاحب «ألف ليلة وليلة» وألحان لكوكب الشرق', 'محمد عبد الوهاب', ['عبد الوهاب', 'محمد عبدالوهاب']],
  ['شاعر مصري اتلقب بـ«شاعر النيل»', 'حافظ إبراهيم', ['حافظ ابراهيم']],
  ['أديب مصري اتلقب بـ«عميد الأدب العربي»', 'طه حسين', ['طه حسين']],
  ['شاعر مصري اتلقب بـ«أمير الشعراء»', 'أحمد شوقي', ['احمد شوقي']],
  ['ممثلة مصرية اتلقبت بـ«سندريلا الشاشة»', 'سعاد حسني', ['سعاد حسنى']],
  ['فنان مصري اتلقب بـ«الوحش»', 'فريد شوقي', ['فريد شوقي']],
  ['ممثل مصري بطل «الإرهاب والكباب» و«الكيف»', 'أحمد زكي', ['احمد زكي']],
  ['لاعب كرة قدم أرجنتيني فاز بكأس العالم ٢٠٢٢', 'ليونيل ميسي', ['ميسي', 'ميسى']],
  ['لاعب كرة قدم برتغالي شهير بالرقم ٧', 'كريستيانو رونالدو', ['رونالدو', 'كريستيانو']],
  ['لاعب مصري اتلقب بـ«الميسترو» وبرّق في الأهلي', 'محمد أبو تريكة', ['ابو تريكه', 'أبو تريكة']],
  ['ملاكم أمريكي اتلقب بـ«الأعظم»', 'محمد علي كلاي', ['محمد علي', 'كلاي']],
  ['زعيم جنوب أفريقيا اللي قضى ٢٧ سنة في السجن', 'نيلسون مانديلا', ['مانديلا']],
  ['عالم فيزياء ألماني صاحب النظرية النسبية', 'ألبرت أينشتاين', ['اينشتاين', 'أينشتاين']],
  ['رئيس وزراء بريطانيا وقت الحرب العالمية التانية', 'وينستون تشرشل', ['تشرشل']],
  ['مخترع المصباح الكهربائي', 'توماس إديسون', ['اديسون', 'أديسون']],
  ['أول إنسان مشى على سطح القمر', 'نيل أرمسترونج', ['ارمسترونج', 'نيل ارمسترونج']],
  ['ملكة مصر القديمة الشهيرة', 'كليوباترا', ['كليوباترا']],
  ['قائد مسلم حرّر القدس في معركة حطين', 'صلاح الدين الأيوبي', ['صلاح الدين']],
  ['عالم مسلم صاحب «القانون في الطب»', 'ابن سينا', ['ابن سينا']],
  ['رحالة مغربي لفّ العالم في القرن الـ١٤', 'ابن بطوطة', ['ابن بطوطه']],
  ['مؤسس علم الاجتماع وصاحب «المقدمة»', 'ابن خلدون', ['ابن خلدون']],
];

/** تطبيع الاسم: نشيل التشكيل والنقط والمسافات الزيادة، ونوحّد أ/ا · ه/ة · ى/ي. */
export function normName(value) {
  return String(value || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئي]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/[^\u0621-\u064A\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function nameMatches(guess, answer, forms = []) {
  const g = normName(guess);
  if (!g) return false;
  return [answer, ...forms].some((f) => normName(f) === g);
}


// 2026-12-30 · الصف بييجي في دفعة الرسالة — مفيش استعلام لوحده.
const active = (env, chatId) => {
  const cached = prefetchedRow(env, 'celeb');
  return cached !== undefined ? Promise.resolve(cached) : first(env, 'SELECT * FROM celeb_games WHERE chat_id = ?', [String(chatId)]).catch(() => null);
};
const clear = (env, chatId) => run(env, 'DELETE FROM celeb_games WHERE chat_id = ?', [String(chatId)]).catch(() => false);

export async function startCeleb(env, chatId, { rng = Math.random, index = null } = {}) {
  // 2026-12-29 · مفتاح «فيه لعبة مفتوحة» عشان منسألش كل لعبة في كل رسالة.
  await import('./game-flag.js').then((m) => m.markGameOpen(env, chatId)).catch(() => null);
  const open = await active(env, chatId);
  if (open) {
    await sendMessage(env, chatId, 'فيه لعبه «مشاهير» شغاله دلوقتي');
    return { started: false };
  }
  const i = index != null ? Number(index) % HINTS.length : Math.floor(rng() * HINTS.length) % HINTS.length;
  const [hint, name] = HINTS[i];
  await run(
    env,
    'INSERT OR REPLACE INTO celeb_games (chat_id, name, at) VALUES (?, ?, ?)',
    [String(chatId), name, new Date().toISOString()],
  ).catch(() => false);
  await sendMessage(
    env,
    chatId,
    [
      `🎬 مشاهير · ${ar(i + 1)} من ${ar(HINTS.length)}`,
      '━━━━━━━━━━━━',
      escapeHtml(hint),
      '━━━━━━━━━━━━',
      '1. اقرأ التلميح',
      '2. اكتب اسم المشهور في الشات (أو رد على الرسالة دي)',
      '3. أول اسم صح ياخد نقطة',
      '4. عندك ٥ دقايق قبل ما الوقت يخلص',
    ].join('\n'),
    { reply_markup: { inline_keyboard: [[{ text: 'ايقاف اللعبه', callback_data: `cb:stop:${chatId}` }]] } },
  ).catch(() => null);
  return { started: true, name };
}

/** بيتنادى مع كل رسالة: إجابة صح / إعلان انتهاء الوقت. */
export async function handleCeleb(env, message, { now = Date.now() } = {}) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  const text = String(messageText(message) || '').trim();
  if (!chatId || !user || user.is_bot || !text) return false;
  const row = await active(env, chatId);
  if (!row) return false;
  // 2026-12-31 · «الغاء» هي طريقة القفل اللي البوت نفسه بيعلمها للأعضاء — كانت بتتحسب إجابة.
  if (text.replace(/[إأآ]/g, 'ا').replace(/[ةه]/g, 'ه').trim() === 'الغاء') {
    await clear(env, chatId);
    await sendMessage(env, chatId, 'تمام، قفلت لعبة المشاهير.');
    return true;
  }
  // 2026-12-29 · محمد: الكلام العادي («هههههه 😂») مكانش لازم ياخد «غلط» ويكشف الاسم.
  const deliberate = isGameAttempt(message) || looksLikeGuess(text);
  if (!deliberate) return false;
  if (now - Date.parse(row.at) > WINDOW_MS) {
    await clear(env, chatId);
    await sendMessage(env, chatId, `⏳ الوقت خلص ومحدش عرفها\n\n✅ الاجابه كانت: ${escapeHtml(row.name)}\n🎮 اللعبه: مشاهير\n🔁 جوله تانيه؟ اكتب «مشاهير»`);
    return true;
  }
  // ٢٠٢٦-١٢-٢٩ · طلب محمد: الاسم الغلط ياخد رد «غلط» + الاسم الصح (دارك كان بيسكت).
  if (!nameMatches(text, row.name, (HINTS.find((h) => h[1] === row.name) || [])[2] || [])) {
    await clear(env, chatId);
    await sendMessage(env, chatId, `غلط — الاجابه الصح: <b>${escapeHtml(row.name)}</b>\nعشان تلعب تاني ابعت » مشاهير`);
    return true;
  }
  await clear(env, chatId);
  await addPoints(env, chatId, user.id, 1, user.first_name || null).catch(() => null);
  await sendMessage(
    env,
    chatId,
    `اجابه صح\n\nالمشهور: ${escapeHtml(row.name)}\nالفايز: ${escapeHtml(displayName(user))}\nاللعبه: مشاهير\nاتزودت نقطه في رصيدك`,
  );
  // 2026-12-29 · طلب محمد: الجولة بتكمّل لوحدها — تلميح جديد على طول بعد الإجابة الصح.
  const next = HINTS.findIndex((h) => h[1] === row.name) + 1;
  if (next > 0 && next < HINTS.length) await startCeleb(env, chatId, { index: next });
  return true;
}

export async function handleCelebCommand(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['مشاهير', 'المشاهير', 'مشهور'].includes(raw)) {
    const res = await startCeleb(env, chatId);
    if (!res.started && res.reason === 'no_photo') {
      await sendMessage(env, chatId, 'مش لاقي صورة لمشهور دلوقتي — جرّب تاني بعد شوية.');
    }
    return true;
  }
  return false;
}

export async function celebCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('cb:stop')) return false;
  const chatId = Number(data.split(':')[2]) || cq.message?.chat?.id;
  if (!chatId) return false;
  const row = await active(env, chatId);
  if (!row) return false;
  await clear(env, chatId);
  await sendMessage(env, chatId, `اتوقفت اللعبه.\n\nالمشهور كان: ${escapeHtml(row.name)}`);
  return true;
}
