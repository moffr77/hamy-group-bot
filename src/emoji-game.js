// لعبة «خمّن الإيموجي» — تلميح بإيموجي والاختيارات أزرار، من غير صور خارجية.
import { sendMessage, answerCallback } from './tg.js';

export const EMOJI_PUZZLES = [
  { e: '🦁👑', a: 'الأسد الملك', opts: ['الأسد الملك', 'مدغشقر', 'البحث عن نيمو', 'كتاب الأدغال'] },
  { e: '❄️👸', a: 'فروزن', opts: ['فروزن', 'سندريلا', 'بياض الثلج', 'موانا'] },
  { e: '🕷️👨', a: 'سبايدرمان', opts: ['سبايدرمان', 'باتمان', 'سوبرمان', 'آيرون مان'] },
  { e: '🐟🔍', a: 'البحث عن نيمو', opts: ['البحث عن نيمو', 'حورية البحر', 'شارك', 'مدغشقر'] },
  { e: '🚗⚡', a: 'كارتون', opts: ['كارتون', 'فاست أند فيوريوس', 'ترانسفورمرز', 'تاكسي'] },
  { e: '🇪🇬', a: 'مصر', opts: ['مصر', 'السودان', 'سوريا', 'العراق'] },
  { e: '🇸🇦', a: 'السعودية', opts: ['السعودية', 'الإمارات', 'الكويت', 'قطر'] },
  { e: '🇲🇦', a: 'المغرب', opts: ['المغرب', 'تونس', 'الجزائر', 'ليبيا'] },
  { e: '🍅🧀', a: 'بيتزا', opts: ['بيتزا', 'سلطة', 'ساندوتش', 'مكرونة'] },
  { e: '🥔🍟', a: 'بطاطس مقلية', opts: ['بطاطس مقلية', 'بطاطا مشوية', 'شيبسي', 'مهروس'] },
  { e: '🐝🍯', a: 'عسل', opts: ['عسل', 'سكر', 'دبس', 'مربى'] },
  { e: '🌙⭐', a: 'ليل', opts: ['ليل', 'نهار', 'غروب', 'فجر'] },
  { e: '🌧️☂️', a: 'مطر', opts: ['مطر', 'تلج', 'شمس', 'ريح'] },
  { e: '📚✏️', a: 'مذاكرة', opts: ['مذاكرة', 'سفر', 'رياضة', 'طبخ'] },
  { e: '⚽🥅', a: 'كورة قدم', opts: ['كورة قدم', 'كورة سلة', 'تنس', 'سباحة'] },
  { e: '🎸🎤', a: 'حفلة', opts: ['حفلة', 'مذاكرة', 'شغل', 'نوم'] },
  { e: '☕🥐', a: 'فطار', opts: ['فطار', 'غدا', 'عشا', 'سحور'] },
  { e: '🚀🌕', a: 'فضاء', opts: ['فضاء', 'بحر', 'صحرا', 'جبل'] },
  { e: '🐫🏜️', a: 'صحرا', opts: ['صحرا', 'غابة', 'بحر', 'نهر'] },
  { e: '🧊🐧', a: 'القطب', opts: ['القطب', 'الصحرا', 'الغابة', 'الجبل'] },
];

const AR = ['أ', 'ب', 'ج', 'د'];

export function pickEmoji(seed = Math.floor(Math.random() * 1e9)) {
  const p = EMOJI_PUZZLES[seed % EMOJI_PUZZLES.length];
  const shift = seed % 4;
  const rotated = p.opts.slice(shift).concat(p.opts.slice(0, shift));
  return { emoji: p.e, options: rotated, correct: rotated.indexOf(p.a) };
}

export function emojiCard(puzzle) {
  const buttons = puzzle.options.map((opt, idx) => [
    { text: `${AR[idx] || idx + 1}) ${opt}`, callback_data: `eg:${idx}:${puzzle.correct}` },
  ]);
  return {
    text: `🎯 <b>خمّن الإيموجي</b>\n\n${puzzle.emoji}\n\nإيه أقرب حاجة للي فوق؟`,
    reply_markup: { inline_keyboard: buttons },
  };
}

export async function postEmojiGame(env, chatId) {
  const card = emojiCard(pickEmoji());
  return sendMessage(env, chatId, card.text, { reply_markup: card.reply_markup });
}

export async function answerEmoji(env, cb, chosen, correct) {
  if (Number(chosen) === Number(correct)) {
    await answerCallback(env, cb.id, 'صح ✅');
    return { ok: true, correct: true };
  }
  await answerCallback(env, cb.id, 'غلط ❌');
  return { ok: true, correct: false };
}
