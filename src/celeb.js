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
  // 2027-01-01 · الدفعة الجديدة: القايمة كانت ٣٢ وبتبدا تتكرر بسرعة، وكمان كل الأسماء
  // دي ليها صورة على ويكيبيديا — عشان اللعبة تنزل بصورة زي ويندا.
  ['ملاكم أمريكي اتلقب بـ«إيرون مايك» واعتُبر الأقوى في عصره', 'مايك تايسون', ['تايسون', 'مايك تايسون']],
  ['لاعب كرة قدم برازيلي اتلقب بـ«الجوهرة» وفاز بكأس العالم ٣ مرات', 'بيليه', ['بيليه', 'بيلى']],
  ['لاعب كرة قدم أرجنتيني اتلقب بـ«يد الله» ومدرب الأرجنتين في ٢٠٢٢', 'دييجو مارادونا', ['مارادونا']],
  ['لاعب كرة سلة أمريكي اتلقب بـ«الملك» ولاعب ليكرز التاريخي', 'ليبرون جيمس', ['ليبرون']],
  ['لاعب كرة سلة أمريكي أسود شهير برقم ٢٣ مع شيكاغو بولز', 'مايكل جوردان', ['جوردان', 'مايكل جوردان']],
  ['لاعب تنس إسباني اتلقب بـ«ملك الطوب الأحمر»', 'رافائيل نادال', ['نادال']],
  ['لاعب تنس سويسري صاحب أكثر ألقاب جراند سلام في تاريخ الرجال', 'روجر فيدرر', ['فيدرر']],
  ['عداء جامايكي صاحب الرقم العالمي في ١٠٠ و٢٠٠ متر', 'يوسين بولت', ['بولت', 'يوسين بولت']],
  ['مؤسس مايكروسوفت وأحد أغنى الناس في العالم', 'بيل جيتس', ['بيل جيتس', 'جيتس']],
  ['مؤسس شركة تسلا وسبيس إكس', 'إيلون ماسك', ['ايلون ماسك', 'ماسك']],
  ['فيزيائي بريطاني مشلول كتب «تاريخ موجز للزمن»', 'ستيفن هوكينج', ['هوكينج', 'ستيفن هوكينج']],
  ['رئيس وزراء الهند وزعيم استقلالها', 'جواهر لال نهرو', ['نهرو']],
  ['زعيم هندي قاد المقاومة السلمية ضد الاحتلال البريطاني', 'المهاتما غاندي', ['غاندي', 'مهاتما غاندي']],
  ['راهب تبتي زعيم روحي حاصل على نوبل للسلام', 'الدالاي لاما', ['دالاي لاما', 'الدالاي']],
  ['مغنية أمريكية اتلقبت بـ«ملكة البوب»', 'مادونا', ['مادونا']],
  ['مغني بريطاني من فرقة البيتلز', 'بول مكارتني', ['مكارتني', 'بول مكارتني']],
  ['مخرج أمريكي صاحب «تايتانيك» و«أفاتار»', 'جيمس كاميرون', ['كاميرون', 'جيمس كاميرون']],
  ['ممثل أمريكي بطل سلسلة «مهمة مستحيلة»', 'توم كروز', ['توم كروز', 'كروز']],
  ['ممثل بريطاني شهير بدور «هارى بوتر» في صغره', 'دانيال رادكليف', ['رادكليف', 'دانيال رادكليف']],
  ['مؤلفة بريطانية كتبت سلسلة «هارى بوتر»', 'ج. ك. رولينج', ['رولينج', 'رولينغ']],
  ['عالمة بولندية-فرنسية أول من فازت بنوبل مرتين', 'مارى كورى', ['مارى كورى', 'كورى']],
  ['كيميائي روسي صاحب الجدول الدوري للعناصر', 'ديمترى مندليف', ['مندليف', 'مندليف']],
  ['عالم نفس نمساوي مؤسس التحليل النفسي', 'سيجموند فرويد', ['فرويد']],
  ['فيلسوف يوناني قديم أستاذ أفلاطون ومعلّم الإسكندر', 'أرسطو', ['ارسطو', 'أرسطو']],
  ['رسام إيطالي رسم «الموناليزا»', 'ليوناردو دافنشي', ['دافنشي', 'ليوناردو']],
  ['رسام هولندي رسم «ليلة النجوم» وقص ودنيه', 'فان جوخ', ['فان جوخ', 'فانجوخ']],
  ['موسيقار ألماني أصم كتب «السيمفونية التاسعة»', 'بيتهوفن', ['بيتهوفن', 'بيتوفن']],
  ['موسيقار نمساوي كتب «الناي السحري» في طفولته', 'موتسارت', ['موتسارت']],
  ['مخترع الصربي-الأمريكي صاحب ملفات التيار المتردد', 'نيكولا تسلا', ['تسلا', 'نيكولا تسلا']],
  ['شاعر مصري معاصر صاحب «أنا الذي رأى» واشتهر بالقصائد الغنائية', 'أمل دنقل', ['امل دنقل', 'أمل دنقل']],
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

/** الاسم جوه كلام أطول («هو محمد علي كلاي بطل الملاكمة») — بكلمة كاملة مش جزء منها. */
export function containsName(guess, answer, forms = []) {
  const g = ` ${normName(guess)} `;
  if (g.trim().length < 4) return false;
  return [answer, ...forms].some((f) => {
    const n = normName(f);
    return n.length >= 4 && g.includes(` ${n} `);
  });
}

// 2027-01-02 · غلطة حرف واحد في اسم طويل مكانتش بتتقبل: العضو يكتب «توم كروزز»
// وياخد «غلط» والاسم يتكشف. مسافة حرف واحد للأسماء الطويلة بس، عشان مانقبلش
// اسم مكان اسم تاني.
function oneEditApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else { i += 1; j += 1; }
  }
  return true;
}

/** قريب كفاية: نفس الاسم بغلطة حرف واحدة (للأسماء الطويلة). */
export function closeName(guess, answer, forms = []) {
  const g = normName(guess);
  if (g.length < 7) return false;
  return [answer, ...forms].some((f) => {
    const n = normName(f);
    return n.length >= 7 && oneEditApart(g, n);
  });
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
  const start = index != null ? Number(index) % HINTS.length : Math.floor(rng() * HINTS.length) % HINTS.length;
  // 2027-01-01 · صورة حقيقية أولًا (زي ويندا): بنجرّب لحد ٣ أسماء لحد ما نلاقي صورة.
  // لو مفيش ولا صورة، بننزل بالتلميح النصي — اللعبة متقفش أبدًا.
  const { wikiPhoto } = await import('./stars.js');
  let chosen = start;
  let photoUrl = null;
  for (let k = 0; k < 3; k += 1) {
    const i = (start + k) % HINTS.length;
    const url = await wikiPhoto(env, HINTS[i][1]).catch(() => null);
    if (url) { chosen = i; photoUrl = url; break; }
  }
  const [hint, name] = HINTS[chosen];
  await run(
    env,
    'INSERT OR REPLACE INTO celeb_games (chat_id, name, at) VALUES (?, ?, ?)',
    [String(chatId), name, new Date().toISOString()],
  ).catch(() => false);
  const lines = [
    `🎬 مشاهير · ${ar(chosen + 1)} من ${ar(HINTS.length)}`,
    '━━━━━━━━━━━━',
    photoUrl ? 'مين المشهور اللي في الصورة؟' : escapeHtml(hint),
    '━━━━━━━━━━━━',
    '1. بص على الصورة (أو اقرأ التلميح)',
    '2. اكتب اسم المشهور في الشات (أو رد على الرسالة دي)',
    '3. أول اسم صح ياخد نقطة',
    '4. عندك ٥ دقايق قبل ما الوقت يخلص',
  ];
  const markup = { inline_keyboard: [[{ text: 'ايقاف اللعبه', callback_data: `cb:stop:${chatId}` }]] };
  if (photoUrl) {
    await sendPhoto(env, chatId, photoUrl, lines.join('\n'), markup).catch(() => null);
  } else {
    await sendMessage(env, chatId, lines.join('\n'), { reply_markup: markup }).catch(() => null);
  }
  return { started: true, name, photo: Boolean(photoUrl) };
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
  // 2027-01-02 · بس ده كان بيبلع إجابة صح مكتوبة معاها كلام («هو محمد علي كلاي بطل الملاكمة»):
  // الشرط كان ٣ كلمات أو أقل. دلوقتي: أي رسالة فيها الاسم الصح = إجابة، مهما كان طولها.
  const forms = (HINTS.find((h) => h[1] === row.name) || [])[2] || [];
  const correct = nameMatches(text, row.name, forms) || containsName(text, row.name, forms) || closeName(text, row.name, forms);
  const deliberate = correct || isGameAttempt(message) || looksLikeGuess(text);
  if (!deliberate) return false;
  if (now - Date.parse(row.at) > WINDOW_MS) {
    await clear(env, chatId);
    await sendMessage(env, chatId, `⏳ الوقت خلص ومحدش عرفها\n\n✅ الاجابه كانت: ${escapeHtml(row.name)}\n🎮 اللعبه: مشاهير\n🔁 جوله تانيه؟ اكتب «مشاهير»`);
    return true;
  }
  // ٢٠٢٦-١٢-٢٩ · طلب محمد: الاسم الغلط ياخد رد «غلط» + الاسم الصح (دارك كان بيسكت).
  if (!correct) {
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
