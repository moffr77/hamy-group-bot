// كروت Cyborg: بانر + كابشن بهيدر وفوتر + أزرار مسمّاة، اتنين في السطر، ورجوع في كل قايمة.
import { BANNERS } from './banners.js';
import { sendMessage, editMessage, editCaption, sendPhoto } from './tg.js';
import { ar, greeting } from './voice.js';
import { BACK, card, btn, linkBtn, backRow, pairs, shortName } from './theme.js';

const fileIds = new Map(); // نوع البانر -> file_id في تيليجرام، عشان مش نرفع كل مرة
const bytesCache = new Map();

const ADD_URL = 'https://t.me/HamyGroupBot?startgroup=true';
export const APP_URL = 'https://hamy-group-bot.moffr77.workers.dev/app';

function toBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function bannerBytes(kind) {
  const key = BANNERS[kind] ? kind : 'main';
  if (!bytesCache.has(key)) bytesCache.set(key, toBytes(BANNERS[key]));
  return bytesCache.get(key);
}

export function resetCardCache() {
  fileIds.clear();
}

// ٢٠٢٦-١٢-٢٩ · تيليجرام بترفض أزرار web_app بره الخاص، فالكارت اللي بينزل في جروب
// بيحوّل زرار الواجهة لرابط عادي — وإلا الرسالة كلها بتفشل ومفيش أي رد.
function groupSafe(rows, chatId) {
  if (!(Number(chatId) < 0)) return rows;
  return rows.map((row) => row.map((b) => {
    if (!b.web_app) return b;
    const out = { text: b.text, url: b.web_app.url };
    if (b.style) out.style = b.style;
    return out;
  }));
}

// 2026-12-29 · محمد: زرار «🤖 اسأل» مبيظهرش في الجروبات خالص — الذكاء في الخاص بس.
// بنشيله من أي كارت بينزل في جروب، وفي الخاص بيفضل زي ما هو.
function stripGroupAi(rows, chatId) {
  if (!(Number(chatId) < 0)) return rows;
  return rows.map((row) => row.filter((b) => b?.callback_data !== 'c:ai')).filter((row) => row.length);
}

export function markupOf(card, chatId) {
  if (card.buttons) return { inline_keyboard: groupSafe(stripGroupAi(card.buttons, chatId), chatId) };
  if (card.replyKeyboard) {
    return { keyboard: card.replyKeyboard, resize_keyboard: true, is_persistent: true };
  }
  return undefined;
}

/** يبعت كارت: صورة + كابشن + أزرار. لو تيليجرام رفض الصورة ينزل نص بنفس التنسيق. */
export async function sendCard(env, chatId, card) {
  const kind = card.banner || 'main';
  const markup = markupOf(card, chatId);
  const photo = fileIds.get(kind) || bannerBytes(kind);
  // 2026-12-29 · لو إرسال الصورة رمى استثناء (مش رجّع فشل)، الكارت ينزل نص بدل ما يختفي.
  const res = await sendPhoto(env, chatId, photo, card.caption, markup).catch((e) => ({ ok: false, error: String(e).slice(0, 80) }));
  if (res.ok) {
    const sizes = res.result?.photo;
    if (Array.isArray(sizes) && sizes.length) fileIds.set(kind, sizes[sizes.length - 1].file_id);
    return res;
  }
  return sendMessage(env, chatId, card.caption, markup ? { reply_markup: markup } : {});
}

/** يعدّل كارت موجود بدل ما يبعت واحد جديد. */
export async function editCard(env, chatId, messageId, card, isPhoto) {
  const markup = markupOf(card, chatId);
  const extra = markup ? { reply_markup: markup } : {};
  if (isPhoto) return editCaption(env, chatId, messageId, card.caption, extra);
  return editMessage(env, chatId, messageId, card.caption, extra);
}

export function addButton() {
  return linkBtn('➕ ضيفني لجروبك', ADD_URL, 'green');
}

export function backButton() {
  return backRow()[0];
}

// ---------------- الأقسام ----------------

const GAMES = [
  ['🪢 المشنقة', 'g:hangman'],
  ['✊ حجر ورقة مقص', 'g:rps'],
  ['🔢 خمّن الرقم', 'g:num'],
  ['⚡ تحدي سريع', 'g:fast'],
  ['❓ أسئلة ثقافية', 'g:quiz'],
  ['🎲 لودو', 'g:ludo'],
  ['🧱 دومينو', 'g:domino'],
  ['🕵️ مافيا', 'g:mafia'],
  ['🔑 كلمة السر', 'g:password'],
  ['🎯 اوصف وخمن', 'g:describe'],
  ['❌ إكس أو', 'g:xo'],
  ['🔗 سلسلة الكلمات', 'g:chain'],
  ['✅ صح ولا غلط', 'g:tf'],
  ['📜 أكمل المثل', 'g:proverb'],
  ['🚩 أعلام', 'g:flag'],
  ['🌍 عواصم', 'g:capital'],
  ['🎯 خمّن الإيموجي', 'g:emoji'],
  ['🟥 المربعات', 'g:squares'],
];

const LOCKS = [
  '🔗 روابط',
  '↪️ توجيه',
  '📣 منشن',
  '🤬 كلام',
  '🌊 تكرار',
  '🖼 صور',
  '🏷 ملصقات',
  '🎞 متحركة',
  '🚨 درع الجروب',
  '🎭 كشف التنكر',
];

const PENALTY_STEPS = ['مسح', 'إنذار', 'كتم', 'طرد', 'حظر'];

export const CARD = {
  main: () => ({
    banner: 'main',
    caption: card({
      title: 'الرئيسية',
      status: 'بوت جروبات مصري',
      body: [],
      foot: null,
    }),
    // ٢٠٢٦-١٢-٢٩ · طلب محمد: زرارين في الصف، إيموجي على كل زرار، ونص قصير.
    buttons: [
      [{ text: '🖥 افتح الواجهة', web_app: { url: APP_URL }, style: 'primary' }],
      [btn('🤖 اسأل', 'c:ai', 'green'), btn('🎮 الألعاب', 'c:games', 'green')],
      [btn('📖 القرآن', 'c:quran', 'blue'), btn('🕌 المواقيت', 'c:salah', 'blue')],
      [btn('📿 أذكار', 'c:athkar', 'blue'), btn('📜 حديث اليوم', 'c:hadith', 'blue')],
      [btn('🛡 الحماية', 'c:protect', 'blue'), btn('🏆 النقط', 'c:points', 'blue')],
      [btn('🤫 همسة', 'c:whisper', 'blue'), btn('💌 صارحني', 'c:confess', 'blue')],
      [btn('⚙️ جروباتي', 'c:groups', 'blue'), btn('🛡 اللوحة', 'p:dash:0', 'blue')],
      [addButton(), btn('✨ المميزات', 'c:all', 'blue')],
      [btn('ℹ️ عن البوت', 'c:about', 'blue'), btn('✖️ اقفل', 'x:close', 'red')],
    ],
  }),

  ai: () => ({
    banner: 'main',
    caption: card({
      title: 'اسأل',
      status: 'أي سؤال، بأي لغة',
      body: [
        'اكتب سؤالك على طول وأنا أجاوبك',
        'في الجروب: «اسأل ...» أو ريبلي على رسالتي',
      ],
      foot: 'عامية مصرية، وبأي لغة تكتبها',
    }),
    buttons: [
      [btn('💬 اكتب سؤالي', 'c:aiask')],
      [backButton()],
    ],
  }),

  games: () => ({
    banner: 'games',
    caption: card({
      title: 'الألعاب',
      status: `${ar(GAMES.length)} لعبة · كل لعبة بنقاط`,
      body: ['اضغط اسم اللعبة وأنا أبدأ فورًا', 'فردية، أو مع أصحابك في الجروب'],
      foot: null,
    }),
    buttons: [...pairs(GAMES.map(([label, data]) => btn(label, data, 'green'))), backRow()],
  }),

  protect: () => ({
    banner: 'protect',
    caption: card({
      title: 'الحماية',
      status: 'أقفال وعقوبات وبوابة تحقق',
      body: ['🔒 عشر أقفال: روابط وتوجيه ومنشن وكلام', '⚖️ عقوبة بتتصاعد: مسح ← إنذار ← كتم ← طرد', '🚪 ترحيب وبوابة تحقق قبل أول رسالة'],
      foot: 'اختار الجزء اللي عايز تعرفه',
    }),
    buttons: [
      [btn('🔒 الأقفال العشرة', 'c:locks'), btn('⚖️ العقوبات', 'c:penalties')],
      [btn('👋 الترحيب والبوابة', 'c:welcome'), btn('⚙️ اضبطها لجروبك', 'p:dash:0')],
      backRow(),
    ],
  }),

  locks: () => ({
    banner: 'protect',
    caption: card({
      title: 'الأقفال العشرة',
      status: 'كل قفل بيتفتح ويتقفل بضغطة',
      body: [LOCKS.slice(0, 4).join(' · '), LOCKS.slice(4, 8).join(' · '), LOCKS.slice(8).join(' · ')],
      foot: 'افتح لوحة التحكم واختار جروبك',
    }),
    buttons: [[btn('🛡 لوحة التحكم', 'p:dash:0'), btn('⚖️ العقوبات', 'c:penalties')], backRow('c:protect', 'رجوع للحماية')],
  }),

  penalties: () => ({
    banner: 'protect',
    caption: card({
      title: 'العقوبات',
      status: 'بتتصاعد لوحدها مع كل مخالفة',
      body: [`⚖️ الترتيب: ${PENALTY_STEPS.join(' ← ')}`, '⚠️ الإنذارات من 2 لـ5 وبعدها العقوبة', '🛠 كل واحدة بتتظبط من لوحة التحكم'],
      foot: 'الأدمن بس هو اللي بيغيّرها',
    }),
    buttons: [[btn('🛡 لوحة التحكم', 'p:dash:0'), btn('🔒 الأقفال', 'c:locks')], backRow('c:protect', 'رجوع للحماية')],
  }),

  welcome: () => ({
    banner: 'protect',
    caption: card({
      title: 'الترحيب والبوابة',
      status: 'أول رسالة في الجروب',
      body: ['👋 ترحيب باسم العضو واسم الجروب', '🚪 بوابة تحقق قبل أول رسالة', '🚨 درع ضد هجوم الانضمام والتنكر'],
      foot: 'تفتحهم أو تقفلهم من لوحة التحكم',
    }),
    buttons: [[btn('🛡 لوحة التحكم', 'p:dash:0'), btn('⚖️ العقوبات', 'c:penalties')], backRow('c:protect', 'رجوع للحماية')],
  }),

  whisper: () => ({
    banner: 'whisper',
    caption: card({
      title: 'همسة',
      status: 'رسالة سرية لشخص واحد',
      body: ['1. في الجروب، رد على رسالة الشخص', '2. اكتب: همسه', '3. هيوصله زرار يفتحه لوحده'],
      foot: 'محدش غير صاحبها يشوفها',
    }),
    buttons: [[btn('💌 صارحني', 'c:confess'), btn('⚙️ جروباتي', 'c:groups')], [addButton()], backRow()],
  }),

  confess: () => ({
    banner: 'confess',
    caption: card({
      title: 'صارحني',
      status: 'صراحتك توصل من غير اسمك',
      body: ['1. رد على رسالة الشخص في الجروب', '2. اكتب: صارحني', '3. اكتب اللي في نفسك في الخاص وأنا أوصّله'],
      foot: 'البوت بيقرا النص عشان يوصّله وبس',
    }),
    buttons: [[btn('🤫 همسة', 'c:whisper'), btn('⚙️ جروباتي', 'c:groups')], [addButton()], backRow()],
  }),

  points: () => ({
    banner: 'points',
    caption: card({
      title: 'النقط والتوب',
      status: 'نقط على الكلام واللعب والشكر',
      body: ['🔹 كل رسالة في الجروب: نقطة', '🔹 الفوز في لعبة: 2 أو 3 نقط', '🔹 «شكرا» بالرد على حد: سمعة زيادة'],
      foot: 'النقط للتحفيز جوه البوت، مش فلوس',
    }),
    buttons: [[btn('🏆 نقاطي', 'c:points:me'), btn('🥇 التوب', 'c:top')], [btn('⚙️ جروباتي', 'c:groups'), addButton()], backRow()],
  }),

  zakhrafa: () => ({
    banner: 'zakhrafa',
    caption: card({
      title: 'الزخرفة',
      status: 'تسعة أشكال للنص العربي',
      body: ['اكتب: زخرفه محمد', 'وبتبعتلك 9 أشكال جاهزة للنقل', 'الأرقام مبتتلمسش، ومفيش لينكات ولا منشن'],
      foot: 'لحد 60 حرف في المرة',
    }),
    buttons: [[btn('📖 القرآن', 'c:quran'), btn('⚙️ جروباتي', 'c:groups')], backRow()],
  }),

  add: () => ({
    banner: 'points',
    caption: card({
      title: 'ضيفني لجروبك',
      status: 'دقيقة واحدة وأنا جاهز',
      body: ['1. اضغط الزرار تحت واختار جروبك', '2. ارفعني مشرف: مسح الرسايل + حظر الأعضاء', '3. اكتب في الجروب: الاعدادات'],
      foot: 'كل واحد يدخل منك بياخد نقط — مش فلوس',
    }),
    buttons: [[addButton()], backRow()],
  }),

  all: () => ({
    banner: 'main',
    caption: card({
      title: 'كل المميزات',
      status: 'خد لفة على اللي بعمله',
      body: [
        '🛡 حماية · 🎮 ألعاب · 🏆 نقط',
        '🕌 مواقيت الصلاة · 🌿 أذكار · 📜 حديث اليوم',
        '🤫 همسة · 💌 صارحني · 📖 قرآن · ✨ زخرفة',
      ],
      foot: 'كل قسم بزراره — وضغطتين على الأكتر',
    }),
    buttons: [
      [btn('🛡 الحماية', 'c:protect'), btn('🎮 الألعاب', 'c:games')],
      [btn('🕌 مواقيت الصلاة', 'c:salah'), btn('🌿 أذكار', 'c:athkar')],
      [btn('📜 حديث اليوم', 'c:hadith'), btn('📖 القرآن', 'c:quran')],
      [btn('🏆 النقط', 'c:points'), btn('🤫 همسة', 'c:whisper')],
      [btn('💌 صارحني', 'c:confess'), btn('🤖 اسأل', 'c:ai')],
      [btn('✨ الزخرفة', 'c:zakhrafa'), btn('📖 ازاي أشغّله؟', 'c:how')],
      backRow(),
    ],
  }),

  how: () => ({
    banner: 'settings',
    caption: card({
      title: 'ازاي أشغّله؟',
      status: 'ثلاث خطوات',
      body: ['1. ضيفني لجروبك من الزرار', '2. ارفعني مشرف: مسح الرسايل + حظر الأعضاء', '3. اكتب «الاعدادات» واختار حماية جاهزة'],
      foot: 'كل حاجة مقفولة افتراضيًا، وانت اللي بتفتح',
    }),
    buttons: [[addButton()], backRow()],
  }),

  about: () => ({
    banner: 'main',
    caption: card({
      title: 'عن Cyborg',
      status: 'بوت جروبات مصري',
      body: ['مجاني بالكامل: صفر فلوس وصفر اشتراكات', 'بيشوف الجروبات اللي هو مشرف فيها بس', 'وبيقولك قبل أي حاجة بتتخزن'],
      foot: 'لسه في البداية، وكل حاجة بتتحسّن',
    }),
    buttons: [[btn('✨ كل المميزات', 'c:all'), btn('📋 خطوة بخطوة', 'c:add')], [addButton()], backRow()],
  }),
};

/** كارت جروبات العضو اللي هو مشرف فيها. */
export function groupsCard(groups, { title = 'جروباتي', note = 'اختار الجروب اللي عايز تظبطه' } = {}) {
  const rows = groups.map((g) => [
    btn('⚙️ ' + shortName(g.title || String(g.chat_id)), 'dg:' + g.chat_id),
  ]);
  const caption = card({
    title,
    status: groups.length ? `شايفك مشرف في ${ar(groups.length)} جروب` : 'لسه مش في جروب',
    body: groups.length ? [note] : ['ضيفني لجروبك وارفعني مشرف', 'وهتلاقي كل جروباتك هنا'],
    foot: groups.length ? 'كل جروب بزراره، والرجوع تحت' : 'ضيفني من الزرار اللي تحت',
  });
  return {
    banner: 'settings',
    caption,
    buttons: [...rows, [addButton()], backRow()],
  };
}

export const PRIVATE_QUICK = {
  caption: card({
    title: 'الأزرار تحت',
    status: 'أو اكتب اللي انت عايزه',
    body: ['جروباتي · الالعاب · الاعدادات · كل المميزات'],
    foot: 'من غير سلاش، عربي عادي',
  }),
};

export const GROUP_WELCOME = (groupTitle) => ({
  banner: 'main',
  caption: card({
    title: 'وصلت الجروب',
    status: `هحرس «${groupTitle}»`,
    body: [greeting().split('\n')[0], 'ارفعني مشرف بصلاحية مسح الرسايل وحظر الأعضاء', 'وبعدها اكتب «الاعدادات» واختار حماية جاهزة'],
    foot: 'من غير الصلاحيات دي مش هقدر أحمي',
  }),
  buttons: [
    [btn('⚙️ الاعدادات', 'g:panel'), btn('🎮 الالعاب', 'c:games')],
    [btn('✨ كل المميزات', 'c:all')],
  ],
});

export { BACK };
