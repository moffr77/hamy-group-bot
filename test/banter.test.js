// معجم «قصف الجبهات»: الفئة ٢ الباردة هي الأصل، والهزار في حدود، ومفيش تريقة على شخص.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BANTER, BANTER_SAFE, BANNED_AT_PERSON, PERSON_TARGET } from '../src/banter.js';
import { replyTo, NEVER_SAY } from '../src/egyptian-lexicon.js';

const CASES = [
  ['انت غبي', 'mock'], ['كلام فاضي', 'mock'], ['بتفهم حاجة', 'mock'],
  ['انا الاول في الدفعة', 'praise'], ['انت اسطورة', 'praise'],
  ['وقعت على وشي', 'fail'], ['نسيت المفتاح', 'fail'],
  ['كريينج', 'trend'],
];

test('المعجم نزل بالحرف: ٤ فئات + قايمة الممنوع', () => {
  const total = Object.values(BANTER).reduce((s, l) => s + l.length, 0);
  assert.ok(total >= 60, `المعجم فيه ${total} رد مسموح`);
  assert.equal(BANNED_AT_PERSON.length, 10, '١٠ جمل مقفولة نهائي (أهل/دين/شكل/خلقة)');
  assert.ok(BANTER.edge.length >= 10, 'الجمل اللي رجعت مسموحة موجودة');
});

test('القفل النهائي بس: مفيش رد فيه شكل أو أهل أو دين', () => {
  for (const list of Object.values(BANTER)) {
    for (const line of list) assert.ok(!PERSON_TARGET.test(line), `رد على شخص: ${line}`);
  }
  // القايمة الممنوعة أصلاً ممنوعة
  for (const bad of BANNED_AT_PERSON) assert.ok(NEVER_SAY.includes(bad), `«${bad}» لازم تبقى ممنوعة`);
});

test('البوت ميقولش ولا جملة من الـ٢٦ الممنوعة', () => {
  for (const [text] of CASES) {
    for (const roll of [0, 0.1, 0.3, 0.6, 0.9]) {
      const r = replyTo(text, roll);
      assert.ok(r && r.length > 1, 'الرد مش فاضي');
      for (const bad of BANNED_AT_PERSON) assert.ok(!r.includes(bad), `رد فيه «${bad}»: ${r}`);
    }
  }
});

test('الفئة ٢ الباردة هي الأكتر استخدامًا في الاستظراف', () => {
  const cold = new Set(BANTER_SAFE.cold);
  let hits = 0;
  for (let i = 0; i < 200; i += 1) if (cold.has(replyTo('انت غبي', Math.random()))) hits += 1;
  assert.ok(hits > 85, `البرود ظهر ${hits} من ٢٠٠ — المفروض الأغلب`);
  assert.ok(hits < 150, `البرود ظهر ${hits} — لازم يبقى فيه تنويع`);
});

test('الموقف الحقيقي تعاطف مش قصف', () => {
  assert.match(replyTo('بابا مات'), /معلش|حاسس|وقت صعب/);
  assert.match(replyTo('جالي رفض في الشغل'), /معلش|حاسس|وقت صعب/);
});
