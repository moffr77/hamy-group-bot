import { makeEnv, uniqueChat } from '../test/fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
let n = 0;
const CASES = ['مسح 5', 'مسح', 'ضبط', 'ضبط 10', 'ترحيب', 'ترحيب شغل', 'نقاط', 'نقاط 55 10', 'المكتومين', 'الطرد', 'التحذيرات', 'التحذيرات 55'];
for (const cmd of CASES) {
  const out = [];
  for (const uid of [2, 21]) {
    const { env, calls } = makeEnv({ owner: 1, admins: [2] });
    const chat = uniqueChat();
    await registerGroup(env, chat, 'احا', 1);
    const before = calls.length;
    await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'u' + uid }, text: cmd, reply_to_message: { message_id: 900, from: { id: 55, first_name: 'هدف' }, text: 'كلام' } } });
    const r = calls.slice(before).filter((c) => c.method !== 'getChatMember').map((c) => `${c.method}:${String(c.body.text || c.body.caption || '').replace(/\s+/g, ' ').slice(0, 45)}`);
    out.push(`${uid === 2 ? 'أدمن' : 'عضو'}=${r.join('|') || 'سكوت'}`);
  }
  console.log(`${cmd} :: ${out.join('  ||  ')}`);
}
