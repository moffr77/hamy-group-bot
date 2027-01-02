// اختيار سورة القناة من غير تكرار (قرار محمد ٢ يناير: «نفس السورة مرتين عيب»).
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditPosts, planSurahs, surahOf, surahName, BANNED_SURAHS } from '../src/quran-plan.js';

test('بيعرف السورة من نص البوست نفسه', () => {
  assert.equal(surahOf('﴿قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ﴾ ﴿مَلِكِ ٱلنَّاسِ﴾'), 114, 'سورة الناس');
  assert.equal(surahOf('﴿أَلْهَاكُمُ التَّكَاثُرُ﴾'), 102, 'سورة التكاثر');
  assert.equal(surahOf('﴿قُلْ يَٰٓأَيُّهَا ٱلْكَٰفِرُونَ﴾'), 109, 'سورة الكافرون');
  assert.equal(surahOf('كلام عادي مش قرآن'), null, 'مش عارف = null مش تخمين');
});

test('التكرار بيبان: نفس السورة مرتين في الطابور', () => {
  const { dupes, used } = auditPosts([
    { id: 5, body: '﴿قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ﴾' },
    { id: 11, body: '﴿قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ﴾ ﴿مَلِكِ ٱلنَّاسِ﴾' },
    { id: 12, body: '﴿أَلْهَاكُمُ التَّكَاثُرُ﴾' },
  ]);
  assert.deepEqual(used, [114, 114, 102]);
  assert.deepEqual(dupes, [114], 'الناس اتكررت — وده اللي حصل ١ يناير');
});

test('الاختيار بيتجنّب المستخدم والممنوع', () => {
  const picks = planSurahs([114, 102, 109], 3);
  assert.deepEqual(picks, [1, 2, 3]);
  const withBanned = planSurahs([], 98);
  assert.ok(!withBanned.includes(110), 'النصر مش تتنشر');
  assert.ok(!withBanned.includes(97), 'القدر ممنوعة');
  for (const b of BANNED_SURAHS) assert.ok(!planSurahs([], 113).includes(b));
});

test('لو استُخدمت ١١٣ سورة، الجاي واحدة بس والباقي فاضي', () => {
  const all = Array.from({ length: 114 }, (_, i) => i + 1);
  assert.deepEqual(planSurahs(all, 2), [], 'كله اتستخدم: مفيش اختيار');
  assert.deepEqual(planSurahs(all.slice(0, 113), 2), [114]);
});

test('كل الـ١١٤ سورة ليها فاتحة معروفة', () => {
  for (let n = 1; n <= 114; n += 1) assert.ok(surahName(n), `سورة ${n} ناقصة من الجدول`);
});

test('بوست اسمه اسم السورة بس (بوستات الفيديو)', () => {
  assert.equal(surahOf(' البروج'), 85);
  assert.equal(surahOf(' الانشقاق'), 84);
  assert.equal(surahOf(' الطارق'), 86);
});

test('البسملة لوحدها مش بتخلي كل بوست «الفاتحة»', () => {
  // التكاثر مع البسملة: لازم تطلع ١٠٢ مش ١
  assert.equal(surahOf('<blockquote>\nبِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ\nأَلْهَىٰكُمُ ٱلتَّكَاثُرُ\nحَتَّىٰ زُرْتُمُ ٱلْمَقَابِرَ</blockquote>'), 102);
  assert.equal(surahOf('﴿بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ﴾\n﴿ٱلْقَارِعَةُ﴾\n﴿مَا ٱلْقَارِعَةُ﴾'), 101);
});
