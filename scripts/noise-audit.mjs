// كلام عادي في جروب فيه لعبة مفتوحة: لازم صفر ردود (طلب محمد 2026-12-29).
import { makeEnv, uniqueChat } from '../test/fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
const NOISE = 'ههههههههههههههه 😂😂😂';
const STARTS = ['كلمه اليوم', 'خمن الرقم', 'تحدي سريع', 'سلسلة الكلمات', 'كلمة السر', 'اوصف وخمن', 'المليون', 'تحدي المعلومات', 'مشاهير'];
let n = 0;
for (const start of STARTS) {
  const { env, calls } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: 21, first_name: 'عضو' }, text: start } });
  const before = calls.length;
  await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: 22, first_name: 'تاني' }, text: NOISE } });
  const out = calls.slice(before).filter((c) => ['sendMessage', 'sendPhoto'].includes(c.method)).map((c) => String(c.body.text || c.body.caption || '').slice(0, 45));
  console.log(`${start} -> ${out.length ? out.join(' | ') : 'سكوت ✓'}`);
}
