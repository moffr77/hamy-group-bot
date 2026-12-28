// معجم محمد: يفهم كل الكلمات، ميقولش القبيح، ويعرف يفرّق بين الهزار والتعاطف.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MO_SLANG, NEVER_SAY, needsSympathy, replyTo, slangFor, detectIntent } from '../src/egyptian-lexicon.js';

const CASES = [
  ['إيه الحلاوة دي', false], ['يا جامد إنت', false], ['كبر دماغك يا عم', false],
  ['فكك منها', false], ['هات من الآخر', false], ['إنت بتحور عليا', false],
  ['يا نهار أبيض', false], ['لا بجد؟', false], ['إيه العظمة دي', false],
  ['يا برنس', false], ['جامد طحن', false], ['مية مية', false], ['دماغك شغالة', false],
  ['اتكبس', false], ['لبس في الحيط', false], ['بيهبد', false], ['راحت عليه', false],
  ['كريينج', false], ['فاكس', false], ['بيطبل', false],
  // مواقف محتاجة تعاطف
  ['والدي تعبان في المستشفى', true], ['معلش أنا زعلان أوي', true], ['خسرت الشغل', true],
  ['أنا مش قادر أكمل', true],
];

test('٢٠+ جملة: الهزار والموقف الحقيقي بيفرقوا', () => {
  for (const [text, sympathy] of CASES) {
    assert.equal(needsSympathy(text), sympathy, `«${text}» ${sympathy ? 'لازم' : 'مش'}: تعاطف`);
  }
});

test('البوت ميقولش أي كلمة من القايمة الممنوعة', () => {
  for (const [text] of CASES) {
    for (const roll of [0, 0.1, 0.25, 0.5, 0.9]) {
      const reply = replyTo(text, roll);
      assert.ok(reply && reply.length > 2, 'الرد مش فاضي');
      for (const bad of NEVER_SAY) assert.ok(!reply.includes(bad), `رد فيه «${bad}»: ${reply}`);
    }
  }
});

test('التنويع: العامية في أقل من نص الردود', () => {
  // توزيع ثابت مش عشوائي — الاختبار العشوائي كان بيفشل مرة كل كام تشغيل
  let slang = 0;
  for (let i = 0; i < 100; i += 1) if (slangFor('praise', i / 100)) slang += 1;
  assert.ok(slang >= 20 && slang <= 31, `العامية ظهرت ${slang} من ١٠٠ — المفروض ٢٠–٣٠٪`);
  assert.equal(slangFor('praise', 0.9), null, 'الاحتمال العالي = كلام عادي');
});

test('المعجم فيه الخمس فئات وكلمات محمد كلها', () => {
  const total = Object.values(MO_SLANG).reduce((s, list) => s + list.length, 0);
  assert.ok(total >= 25, `المعجم فيه ${total} كلمة`);
  for (const cat of ['mock', 'surprise', 'praise', 'fail', 'trend']) assert.ok(MO_SLANG[cat]?.length, cat);
});

test('كل كلمة ليها: معنى · إمتى تتقال · إمتى متتقالش', () => {
  for (const list of Object.values(MO_SLANG)) {
    for (const w of list) {
      assert.ok(w.word && w.when && w.never, `ناقص بيانات: ${JSON.stringify(w)}`);
    }
  }
});

test('النية الأساسية: تحية/ضحك/سؤال/كلام', () => {
  assert.equal(detectIntent('ezayak').type, 'greeting');
  assert.equal(detectIntent('هههههه').type, 'laughter');
  assert.equal(detectIntent('ايه ده').type, 'question');
  assert.equal(detectIntent('انا رايح الشغل').type, 'chatter');
});
