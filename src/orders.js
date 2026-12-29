// «الاوامر»: منيو رسمي بتسعة أقسام، وزر «القسم اللي بعده ›» بيقلّب الصفحات —
// نفس شكل دارك. المحتوى كله من مميزات البوت الحقيقية، وأي قسم إحنا لسه مش بنعمله
// بيقول الحقيقة بدل ما يوعد بحاجة مش موجودة.
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { RULE } from './theme.js';
import { ar } from './voice.js';

export const ORDER_SECTIONS = [
  {
    id: 'members',
    title: 'اوامر لكل الاعضاء',
    lines: [
      'الاوامر بتتكتب على طول — من غير / ولا !',
      '',
      '«الالعاب» — كل الألعاب المتاحة',
      '«قران» · «ايه اليوم» · «ابحث قرآن كلمة»',
      '«زخرف اسمك» — ٣٦ شكل و١٢ إطار',
      '«نقاطي» · «رتبتي» · «التوب» · «توب الاسبوع»',
      '«معلوماتي» · «جروباتي» · «القوانين»',
      '«كل المميزات» — كارت بكل حاجة',
    ],
  },
  {
    id: 'friends',
    title: 'انت وصحابك',
    lines: [
      '«همسه» بالرد — كلام محدش يشوفه غير صاحبه',
      '«صارحني» — كلام من غير اسم',
      '«كروتي» — كروت النجوم اللي جمعتها (٧٥ كارت)',
      '«اهدي كارت + الاسم» بالرد — تهدي مكرر',
      '«توب المجمعين» — مين جمع أكتر',
      '«لقبي» · «الألقاب» — لقب الأسبوع',
    ],
  },
  {
    id: 'games',
    title: 'الالعاب',
    lines: [
      'سؤال · صح ولا غلط · اسرع · خمن الرقم',
      'لو خيروك · اكس او · المشنقه · حجر ورقه مقص',
      'لودو · دومينو · مافيا · كلمه السر · سلسلة',
      'اكمل المثل · اعلام · عواصم · اوصف وخمن · احكام',
      '«تحدي اليوم» — لعبة واحدة كل يوم والترتيب لايف',
      '',
      'أي لعبة بتتكتب في الجروب وتبدأ على طول.',
    ],
  },
  {
    id: 'fun',
    title: 'التشغيل والتسليه',
    lines: [
      '«كاس» — كاس الجروبات الليلي ٩ بالليل',
      '«ملوك الكلام» — أبطال النهاردة',
      '«تحدي اليوم» — مسابقة يومية بجوايز',
      '«لو خيروك» — سؤال بين اختيارين',
      '',
      'تشغيل الصوت والفيديو في الكول محتاج حساب مستخدم، مش بوت — فمش موجود هنا.',
    ],
  },
  {
    id: 'tools',
    title: 'الادوات',
    lines: [
      '«زخرف <نص>» — أشكال وإطارات وحروف مزخرفة',
      '«ابحث قرآن <كلمة>» — بحث في المصحف',
      '«ايه اليوم» — آية النهاردة',
      '«معلوماتي» — كارتك الكامل',
      '«جروباتي» — الجروبات اللي إنت فيها',
      '«ازاي اشغله» — تشغيل البوت خطوة بخطوة',
    ],
  },
  {
    id: 'bank',
    title: 'لعبه البنك',
    lines: [
      '«فلوسي» — كارت البنك وأزراره',
      '«راتب» — راتب يومي، والاستمرارية بتزوّده',
      '«كنز» — كل ٣ ساعات',
      '«عقارات» — ميكروباص لحد برج، وإيجار يومي',
      '«اسرق» بالرد — والحصالة أمان',
      '«شرطة» بالرد على مطلوب — غرامة وحبس',
    ],
  },
  {
    id: 'ai',
    title: 'الذكاء الاصطناعي',
    lines: [
      '«اسأل <سؤالك>» — في الخاص أو الجروب',
      '',
      'لو الأدمن قافل الذكاء الاصطناعي في الجروب، اسأل في الخاص.',
    ],
  },
  {
    id: 'how',
    title: 'ازاي تشغّل البوت',
    lines: [
      '١. ضيف البوت للجروب',
      '٢. ارفعه مشرف وخليه يقدر يمسح ويكتم',
      '٣. اكتب «تفعيل»',
      '٤. من «الاعدادات» ظبط الأقفال — أو اكتب «القواعد» واختار نوع جاهز',
      '',
      'محتاج مساعدة؟ «كل المميزات» فيها كل حاجة.',
    ],
  },
  {
    id: 'add',
    title: 'ضيفني لجروبك',
    lines: [
      'ضيف البوت لأي جروب وارفعه مشرف — وكل حاجة بتشتغل من أول «تفعيل».',
      '',
      'ملاحظة: مفيش مكافأة فلوس على الإضافة عندنا — لو عايزها زي دارك قول وأنا أعملها.',
    ],
  },
];

export const ORDERS_FIRST = 0;

export function ordersCard(index = 0) {
  const i = Math.min(Math.max(0, Number(index) || 0), ORDER_SECTIONS.length - 1);
  const section = ORDER_SECTIONS[i];
  const lines = [
    '📖 <b>اوامرك</b>',
    `<i>القسم ${ar(i + 1)} من ${ar(ORDER_SECTIONS.length)}</i>`,
    RULE,
    `<b>${section.title}</b>`,
    '',
    ...section.lines,
  ];
  const nav = [];
  if (i > 0) nav.push({ text: '‹ القسم اللي قبله', callback_data: `ord:${i - 1}` });
  if (i < ORDER_SECTIONS.length - 1) nav.push({ text: 'القسم اللي بعده ›', callback_data: `ord:${i + 1}` });
  const rows = [];
  if (nav.length) rows.push(nav);
  rows.push([{ text: '⌂ البدايه', callback_data: 'ord:home' }]);
  return { text: lines.join('\n'), keyboard: { inline_keyboard: rows } };
}

const WORDS = ['الاوامر', 'الأوامر', 'اوامري', 'أوامري', 'اوامر'];

export async function handleOrdersCommand(env, message) {
  const raw = String(message.text || '').trim();
  if (!WORDS.includes(raw)) return false;
  const chatId = message.chat.id;
  const card = ordersCard(ORDERS_FIRST);
  return sendMessage(env, chatId, card.text, { reply_markup: card.keyboard });
}

export async function ordersCallback(env, cq) {
  const data = String(cq.data || '');
  if (!data.startsWith('ord:')) return false;
  const chatId = cq.message?.chat?.id;
  if (!chatId) return false;
  const arg = data.slice(4);
  const index = arg === 'home' ? ORDERS_FIRST : Number(arg) || 0;
  const card = ordersCard(index);
  await answerCallback(env, cq.id, '');
  const edited = await editMessage(env, chatId, cq.message.message_id, card.text, { reply_markup: card.keyboard }).catch(() => null);
  if (!edited?.ok) await sendMessage(env, chatId, card.text, { reply_markup: card.keyboard }).catch(() => {});
  return true;
}
