import test from 'node:test';
import assert from 'node:assert/strict';
import { capWords } from '../src/ai.js';
import { stripRefs } from '../src/text.js';

test('capWords: سطر قصير بيعدي زي ما هو', () => {
  assert.equal(capWords('مش فاهم، قصدك إيه؟'), 'مش فاهم، قصدك إيه؟');
});

test('capWords: الرد الطويل بيتقص عند ٢٠ كلمة', () => {
  const long = Array.from({ length: 43 }, (_, i) => `كلمة${i + 1}`).join(' ');
  const out = capWords(long);
  assert.ok(out.split(/\s+/).length <= 20, `لسه ${out.split(/\s+/).length} كلمة`);
});

test('capWords: بيقص عند آخر جملة كاملة', () => {
  const out = capWords('أهلاً بيك يا صاحبي. إزيك النهاردة يا معلم؟ أنا تمام جدًا وشغال كويس والدنيا ماشية والسلام عليكم ورحمة الله وبركاته وكل سنة وإنت طيب وبالتوفيق في الامتحان');
  assert.ok(out.endsWith('.') || out.endsWith('؟') || out.endsWith('…'), out);
  assert.ok(out.split(/\s+/).length <= 20);
});

test('سطر المراجع لوحده = نص فاضي (المسار لازم يحط fallback)', () => {
  assert.equal(stripRefs('[[REF: none]]').trim(), '');
});

test('سؤال الهوية مش هزار جاهز', async () => {
  const { localBrain } = await import('../src/ai.js');
  for (const q of ['انت مين', 'مين انت']) {
    const out = localBrain(q);
    assert.ok(!out || !/هزر|مزح|بضحك/.test(out), `«${q}» رجع هزار: ${out}`);
  }
});
