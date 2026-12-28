// معجم المصري: ٥٠ جملة حقيقية (عامية + فرانكو + هزار + أوامر مموّهة) والنية المتوقعة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectIntent, francoSentence, francoToArabic, FRANCO_WORDS } from '../src/egyptian-lexicon.js';
import { strictAdminCommand, stripWake } from '../src/admin-words.js';

const CASES = [
  // تحيات (عربي)
  ['ازيك يا معلم', 'greeting'], ['إزيك عامل ايه', 'greeting'], ['اخبارك ايه', 'greeting'],
  ['ايه الاخبار يا جماعة', 'greeting'], ['صباح الخير', 'greeting'], ['مساء الخير', 'greeting'],
  ['السلام عليكم', 'greeting'], ['هاي', 'greeting'],
  // تحيات (فرانكو)
  ['ezayak ya basha', 'greeting'], ['ezayik ya 7abibty', 'greeting'],
  // ضحك
  ['هههههه', 'laughter'], ['ههه', 'laughter'], ['😂😂😂', 'laughter'], ['والله بهزر', 'laughter'], ['lol', 'laughter'],
  // سؤال
  ['ايه ده', 'question'], ['فين الشغل', 'question'], ['ليه كده', 'question'], ['ازاي اعمل كده', 'question'],
  ['مين ده', 'question'], ['امتى الميعاد', 'question'], ['كام الساعة', 'question'],
  ['delwa2ty 3ayz eh', 'question'], ['feen el 7aga', 'question'],
  // كلام عادي
  ['انا رايح الشغل دلوقتي', 'chatter'], ['3ayz a2olak 7aga', 'chatter'],
  ['النهاردة الجو حر', 'chatter'], ['معلش اتأخرت', 'chatter'], ['تمام كده', 'chatter'],
  ['خلاص خلصت', 'chatter'], ['ماشي يا صاحبي', 'chatter'], ['هو قفلت ليه', 'question'],
  ['الامتحان قرب', 'chatter'], ['انا مسح الرسالة', 'chatter'], ['رفع سعره', 'chatter'],
  ['اطلع من التعليم', 'chatter'], ['طردوه امبارح', 'chatter'], ['يا جماعة الجروب اتقفل', 'chatter'],
  ['بجد؟', 'laughter'], ['يا ساتر', 'laughter'], ['حصل خير', 'chatter'],
  ['تمام', 'chatter'], ['مفيش مشكلة', 'chatter'], ['استنى شوية', 'chatter'],
  ['براحتك', 'chatter'], ['كفاية كده', 'chatter'], ['زي ما تحب', 'chatter'],
  ['انا زهقت', 'chatter'], ['مفيش حاجة', 'chatter'], ['كمان مرة', 'chatter'],
];

test('٥٠ جملة مصرية: النية بتتحدد صح', () => {
  let bad = 0;
  for (const [text, expected] of CASES) {
    const got = detectIntent(text).type;
    if (got !== expected) {
      bad += 1;
      console.error(`✖ «${text}» متوقع ${expected} وطلع ${got}`);
    }
  }
  assert.equal(CASES.length, 50, '٥٠ جملة بالظبط');
  assert.equal(bad, 0, `${bad} جملة النية فيها غلط`);
});

test('فرانكو: الكلمات الشائعة بتترجم صح', () => {
  assert.equal(francoSentence('3ayz eh'), 'عايز إيه');
  assert.equal(francoSentence('delwa2ty 5alas'), 'دلوقتي خلاص');
  // francoToArabic بتحوّل الأرقام/الثنائيات لحروف؛ الكلمات المعروفة بتترجم من المعجم.
  assert.equal(francoToArabic('3'), 'ع');
  assert.equal(francoToArabic('5'), 'خ');
  assert.equal(francoSentence('7abibi'), 'حبيبي');
  assert.equal(francoSentence('mesh 3aref'), 'مش عارف');
  assert.ok(Object.keys(FRANCO_WORDS).length >= 40, 'المعجم فيه ٤٠ كلمة على الأقل');
});

test('النية مش بتكسر الأوامر: الأمر الصارم بيفضل أمر', () => {
  assert.equal(strictAdminCommand(stripWake('يا بوت اقفل الدردشة')).action, 'lock');
  assert.equal(strictAdminCommand(stripWake('قفلت')), null);
  assert.equal(strictAdminCommand(stripWake('اطلع من التعليم')), null);
});
