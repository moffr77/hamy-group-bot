// كروت Cyborg: بانر + كابشن منسّق + أزرار. نفس التنسيق في كل قسم.
import { BANNERS } from './banners.js';
import { sendMessage, editMessage, editCaption, sendPhoto } from './tg.js';
import { ar, greeting } from './voice.js';

const fileIds = new Map(); // نوع البانر -> file_id في تيليجرام، عشان مش نرفع كل مرة
const bytesCache = new Map();

const ADD_URL = 'https://t.me/HamyGroupBot?startgroup=true';

function toBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function bannerBytes(kind) {
  const key = BANNERS[kind] ? kind: 'main';
  if (!bytesCache.has(key)) bytesCache.set(key, toBytes(BANNERS[key]));
  return bytesCache.get(key);
}

export function resetCardCache() {
  fileIds.clear();
}

function markupOf(card) {
  if (card.buttons) return { inline_keyboard: card.buttons };
  if (card.replyKeyboard) {
    return { keyboard: card.replyKeyboard, resize_keyboard: true, is_persistent: true };
  }
  return undefined;
}

/** يبعت كارت: صورة + كابشن + أزرار. لو تيليجرام رفض الصورة ينزل نص بنفس التنسيق. */
export async function sendCard(env, chatId, card) {
  const kind = card.banner || 'main';
  const markup = markupOf(card);
  const photo = fileIds.get(kind) || bannerBytes(kind);
  const res = await sendPhoto(env, chatId, photo, card.caption, markup);
  if (res.ok) {
    const sizes = res.result?.photo;
    if (Array.isArray(sizes) && sizes.length) fileIds.set(kind, sizes[sizes.length - 1].file_id);
    return res;
  }
  return sendMessage(env, chatId, card.caption, markup ? { reply_markup: markup }: {});
}

/** يعدّل كارت موجود بدل ما يبعت واحد جديد. */
export async function editCard(env, chatId, messageId, card, isPhoto) {
  const markup = markupOf(card);
  const extra = markup ? { reply_markup: markup }: {};
  if (isPhoto) return editCaption(env, chatId, messageId, card.caption, extra);
  return editMessage(env, chatId, messageId, card.caption, extra);
}

const LINE = '——————————';

const ADD_BUTTON = { text: '➕ ضيفني لجروبك واكسب نقط', url: ADD_URL };
const BACK_BUTTON = { text: '« رجوع', callback_data: 'c:main' };

export function addButton() {
  return { text: ADD_BUTTON.text, url: ADD_URL };
}

export function backButton() {
  return { text: BACK_BUTTON.text, callback_data: BACK_BUTTON.callback_data };
}

export const CARD = {
  main: () => ({
    banner: 'main',
    caption:
      '🛡 <b>أنا Cyborg</b>\n' +
      '<i>ابن بلد بيحرس جروبك: حماية، ألعاب، همسة، نقط</i>\n' +
      LINE + '\n' +
      '🔒 <b>حماية</b>: قفل الروابط والتوجيه والكلام الوسخ، وإنذار وكتم وطرد وحظر بالرد\n' +
      '🎮 <b>ألعاب</b>: تخمين، سؤال وجواب، أسرع واحد\n' +
      '🤫 <b>همسة</b> و 💌 <b>صارحني</b>: رسالة سرية محدش يشوفها غير صاحبها\n' +
      '🏆 <b>نقط وتوب</b>: نقاط على الكلام والمشاركة\n' +
      LINE + '\n' +
      'ضيفني لجروبك وارفعني <b>مشرف</b> (مسح رسايل + حظر)، وبعدها اكتب <b>الاعدادات</b> في الجروب.',
    buttons: [
      [
        { text: '⚙️ جروباتي', callback_data: 'c:groups' },
        { text: '🛡 لوحة التحكم', callback_data: 'p:dash:0' },
      ],
      [{ text: '🎮 الالعاب', callback_data: 'c:games' }],
      [ADD_BUTTON],
      [{ text: '✨ كل المميزات', callback_data: 'c:all' }],
    ],
  }),

  add: () => ({
    banner: 'points',
    caption:
      '➕ <b>ضيفني لجروبك</b>\n' +
      'هتشوف الفرق من أول يوم.\n' +
      '١. اضغط الزرار تحت واختار جروبك\n' +
      '٢. ارفعني <b>مشرف</b> بصلاحية «مسح الرسايل» و«حظر الأعضاء»\n' +
      '٣. اكتب <b>الاعدادات</b> في الجروب واختار «حماية جاهزه»\n' +
      LINE + '\n' +
      'كل واحد يدخل جروبك عن طريقك بياخد نقط في جروبه: والنقط للتحفيز جوه البوت، مش فلوس.',
    buttons: [[ADD_BUTTON], [backButton()]],
  }),

  games: () => ({
    banner: 'games',
    caption:
      '🎮 <b>الألعاب</b>\n' +
      'تعالى نلعب، وأنا هحاسب على النقط.\n' +
      LINE + '\n' +
      '🔎 <b>تخمين</b>: البوت بيفكر في كلمة ويوصفها، وانت تخمن\n' +
      '❓ <b>سؤال وجواب</b>: سؤال بأربع اختيارات، والصح بياخد نقط\n' +
      '⚡ <b>أسرع واحد</b>: حروف مبعترة، أول واحد يكتب الكلمة\n' +
      '💌 <b>صارحني</b>: صراحتك توصل لصاحبك من غير اسم\n' +
      LINE + '\n' +
      'تقدر تلعب لوحدك من هنا في الخاص، أو في جروبك مع أصحابك.',
    buttons: [
      [
        { text: '🔎 تخمين', callback_data: 'g:guess' },
        { text: '❓ سؤال وجواب', callback_data: 'g:quiz' },
      ],
      [
        { text: '⚡ أسرع واحد', callback_data: 'g:fast' },
        { text: '💌 صارحني', callback_data: 'g:confess' },
      ],
      [ADD_BUTTON],
      [backButton()],
    ],
  }),

  whisper: () => ({
    banner: 'whisper',
    caption:
      '🤫 <b>همسة</b>\n' +
      'عندك كلام مش عايز حد يشوفه؟ ابعتهولي وأنا هوصّله، ومحدش في الجروب هيشوفه.\n' +
      LINE + '\n' +
      '<b>إزاي</b>\n' +
      '١. في الجروب، رد على رسالة الشخص اللي عايز تهمسله\n' +
      '٢. اكتب: <b>همسه</b>\n' +
      '٣. زرار «افتح الهمسة» بيوصل لصاحبه بس\n' +
      LINE + '\n' +
      '⚠️ البوت بيقرا نص الهمسة عشان يوصّلها، والأعضاء التانيين مش شايفينها.',
    buttons: [
      [
        { text: '⚙️ جروباتي', callback_data: 'c:groups' },
        { text: '💌 صارحني', callback_data: 'c:confess' },
      ],
      [ADD_BUTTON],
      [backButton()],
    ],
  }),

  confess: () => ({
    banner: 'confess',
    caption:
      '💌 <b>صارحني</b>\n' +
      'قول اللي في نفسك، وأنا هوصّله من غير اسمك.\n' +
      LINE + '\n' +
      '<b>إزاي</b>\n' +
      '١. في الجروب، رد على رسالة الشخص واكتب: <b>صارحني</b>\n' +
      '٢. البوت هيبعتلك في الخاص: اكتب اللي عايز تقوله\n' +
      '٣. هيوصله من غير اسمك\n' +
      LINE + '\n' +
      '⚠️ البوت بيقرا اللي بتكتبه عشان يوصّله، ومحدش غير صاحب الرسالة بيشوفه.',
    buttons: [
      [
        { text: '🤫 همسة', callback_data: 'c:whisper' },
        { text: '⚙️ جروباتي', callback_data: 'c:groups' },
      ],
      [ADD_BUTTON],
      [backButton()],
    ],
  }),

  protect: () => ({
    banner: 'protect',
    caption:
      '🛡 <b>الحماية</b>\n' +
      'شغلتي الأساسية، وهنا مفيش هزار.\n' +
      '<b>الأقفال</b>\n' +
      '🔒 الروابط\n' +
      '🔒 التوجيه\n' +
      '🔒 المنشن\n' +
      '🔒 الكلام الوسخ\n' +
      '🔒 التكرار\n' +
      '🔒 الصور والفيديو\n' +
      '🔒 الملصقات\n' +
      '🔒 المتحركة\n' +
      '<b>العقوبات</b>\n' +
      '⚖️ مسح، بعدها إنذار، بعدها كتم، بعدها طرد، بعدها حظر\n' +
      LINE + '\n' +
      '<b>وكمان</b>\n' +
      '👋 ترحيب بالأعضاء الجداد\n' +
      '🚪 بوابة تحقق قبل ما يكتبوا\n' +
      '📣 تاك للكل\n' +
      '✏️ مسح الرسايل المعدّلة\n' +
      '⚠️ محتاج أكون <b>مشرف</b> بصلاحية مسح الرسايل وحظر الأعضاء.',
    buttons: [
      [
        { text: '⚙️ إعدادات جروب', callback_data: 'c:groups' },
        { text: '🎮 الالعاب', callback_data: 'c:games' },
      ],
      [backButton()],
    ],
  }),

  points: () => ({
    banner: 'points',
    caption:
      '🏆 <b>النقط</b>\n' +
      'النقط بتيجي من الكلام واللعب والشكر.\n' +
      LINE + '\n' +
      '↳ كل رسالة في الجروب: نقطة للعضو\n' +
      '↳ «شكرا» بالرد على حد: +1 سمعة\n' +
      '↳ الفوز في لعبة: من 2 لـ3 نقط\n' +
      '↳ <b>نقاطي</b> في الجروب: رصيدك هناك\n' +
      '↳ <b>توب</b> في الجروب: أول ١٠ أعضاء\n' +
      LINE + '\n' +
      'النقط للتحفيز جوه البوت، مش فلوس ولا جوائز مالية.',
    buttons: [
      [
        { text: '🏆 نقاطي', callback_data: 'c:points:me' },
        { text: '⚙️ جروباتي', callback_data: 'c:groups' },
      ],
      [ADD_BUTTON],
      [backButton()],
    ],
  }),

  all: () => ({
    banner: 'main',
    caption:
      '✨ <b>كل المميزات</b>\n' +
      'خد لفة على اللي بعمله.\n' +
      '1️⃣ <b>حماية</b>: ٨ أقفال + ٥ عقوبات + إنذارات + بوابة تحقق\n' +
      '2️⃣ <b>ألعاب الجروب</b>: تخمين، سؤال وجواب، أسرع واحد\n' +
      '3️⃣ <b>يوصلك في الخاص</b>: همسة، صارحني\n' +
      '4️⃣ <b>لصاحب الجروب</b>: إعدادات بالزراير، تاك للكل، ترحيب، حماية جاهزة\n' +
      '5️⃣ <b>نقط</b>: نقاط، سمعة، توب\n' +
      LINE + '\n' +
      'اختار من الأزرار تحت.',
    buttons: [
      [
        { text: '🛡 الحماية', callback_data: 'c:protect' },
        { text: '🎮 الالعاب', callback_data: 'c:games' },
      ],
      [
        { text: '🤫 همسة', callback_data: 'c:whisper' },
        { text: '💌 صارحني', callback_data: 'c:confess' },
      ],
      [
        { text: '🏆 النقط', callback_data: 'c:points' },
        { text: '⚙️ جروباتي', callback_data: 'c:groups' },
      ],
      [
        { text: '📖 ازاي أشغّله؟', callback_data: 'c:how' },
        { text: 'ℹ️ عن البوت', callback_data: 'c:about' },
      ],
      [backButton()],
    ],
  }),

  how: () => ({
    banner: 'settings',
    caption:
      '📖 <b>ازاي أشغّل Cyborg؟</b>\n' +
      'خطوتين وشغلانة.\n' +
      '١. ضيفني لجروبك من زرار «ضيفني لجروبك»\n' +
      '٢. ارفعني <b>مشرف</b> بصلاحية «مسح الرسايل» و«حظر الأعضاء»\n' +
      '٣. في الجروب اكتب <b>الاعدادات</b> واختار «حماية خفيفة» أو «متوسطة» أو «قوية»\n' +
      '٤. افتح اللي انت عايزه بس: كل حاجة مقفولة افتراضيًا\n' +
      LINE + '\n' +
      'كل أمر عربي من غير سلاش: <b>قفل الروابط</b> ، <b>فتح الروابط</b> ، <b>همسه</b> ، <b>نقاطي</b> ، <b>توب</b>.',
    buttons: [[ADD_BUTTON], [backButton()]],
  }),

  about: () => ({
    banner: 'main',
    caption:
      'ℹ️ <b>عن Cyborg</b>\n' +
      'ابن بلد شغال على النت ببلاش، مفيش فلوس ومفيش اشتراكات.\n' +
      LINE + '\n' +
      'بيشتغل على Cloudflare بحدود الخطة المجانية: صفر تكلفة، وبيستحمل لحد ٧٥ جروب.\n' +
      'البوت بيشوف رسايل الجروبات اللي هو مشرف فيها بس، وبيقولك قبل أي حاجة بتتخزن.',
    buttons: [[backButton()]],
  }),
};

/** كارت جروبات العضو اللي هو مشرف فيها. */
export function groupsCard(groups, { title = 'جروباتي', note = '👇 اختار الجروب اللي عايز تظبطه' } = {}) {
  const rows = groups.map((g) => [
    { text: '⚙️ ' + (g.title || String(g.chat_id)), callback_data: 'dg:' + g.chat_id },
  ]);
  rows.push([{ text: '❌ اقفل', callback_data: 'x:close' }]);
  return {
    banner: 'settings',
    caption:
      '⚙️ <b>' + title + '</b>\n' + note + '\n' + LINE + '\n' +
      (groups.length ? `عندك <b>${ar(groups.length)}</b> جروب شايفني فيه مشرف.`: 'لسه مش في جروب شايفني فيه مشرف.'),
    buttons: rows,
  };
}

export const PRIVATE_QUICK = {
  caption:
    '⚡ <b>الأزرار تحت</b>\n' +
    'أو اكتب أي حاجة من غير سلاش: <b>جروباتي</b> ، <b>الالعاب</b> ، <b>الاعدادات</b> ، <b>كل المميزات</b>',
};

export const GROUP_WELCOME = (groupTitle) => ({
  banner: 'main',
  caption:
    greeting() + '\n' +
    `هحرس <b>${groupTitle}</b>، وأشغّل الألعاب، وأوصّل الهمس.\n` +
    LINE + '\n' +
    '<b>عشان أشتغل صح:</b> ارفعني <b>مشرف</b> بصلاحية «مسح الرسايل» و«حظر الأعضاء».\n' +
    'وبعدها اكتب <b>الاعدادات</b> واختار «حماية خفيفة» أو «متوسطة» أو «قوية».',
  buttons: [
    [
      { text: '⚙️ الاعدادات', callback_data: 'g:panel' },
      { text: '🎮 الالعاب', callback_data: 'c:games' },
    ],
    [{ text: '✨ كل المميزات', callback_data: 'c:all' }],
  ],
});
