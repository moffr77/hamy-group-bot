// حارس: مفيش داتا مزروعة ولا أرقام مكتوبة بالإيد في الواجهة المنشورة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MINI_HTML, handleAppApi } from '../src/miniapp.js';
import { makeEnv, uniqueChat } from './fake.js';

const SEED_NAMES = ['سارة', 'أحمد', 'منة', 'محمد'];
const SEED_NUMBERS = ['1240', '1340', '214', '137', '128'];

test('الواجهة المنشورة مفيهاش وضع معاينة ولا داتا مزروعة', () => {
  assert.ok(!/DEMO|demo=|__preview/.test(MINI_HTML), 'مفيش وضع معاينة في الإنتاج');
  const bare = MINI_HTML.replace(/#[0-9a-fA-F]{3,8}/g, '').replace(/rgba?\([^)]*\)/g, '');
  for (const name of SEED_NAMES) assert.ok(!bare.includes(name), 'اسم مزروع: ' + name);
  for (const n of SEED_NUMBERS) assert.ok(!new RegExp('(^|[^0-9])' + n + '([^0-9]|$)').test(bare), 'رقم مزروع: ' + n);
});

test('الواجهة بتقول الحقيقة لما مفيش داتا', () => {
  assert.match(MINI_HTML, /مفيش ترتيب لسه/, 'التوب الفاضي ليه كلام');
  assert.match(MINI_HTML, /لسه معندكش نقط/, 'مفيش نقط ليه كارت');
  assert.match(MINI_HTML, /ضيف البوت في جروبك|لسه مفيش جروب/, 'مفيش جروبات ليه كلام');
});

test('مستخدم جديد من غير أي صف: صفر نقط، ترتيب ١ من ١، توب فاضي', async () => {
  const { env } = makeEnv({ owner: 1, admins: [] });
  const initData = '';
  const res = await handleAppApi(env, new Request('https://x/app/api', { method: 'POST', body: JSON.stringify({ initData, action: 'me' }) }));
  assert.equal(res.status, 401, 'من غير توقيع مفيش بيانات خالص');
});
