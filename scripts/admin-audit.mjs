import fs from 'node:fs';
import { makeEnv, uniqueChat } from '/workspace/hamy-group-bot/test/fake.js';
import { registerGroup } from '/workspace/hamy-group-bot/src/store.js';
import { handleUpdate } from '/workspace/hamy-group-bot/src/index.js';

const src = fs.readFileSync('/workspace/hamy-group-bot/src/features.js', 'utf8');
const cands = new Set();
for (const m of src.matchAll(/raw\s*===\s*'([^']{2,30})'/g)) cands.add(m[1]);
for (const m of src.matchAll(/\[\s*((?:'[^']{2,30}'\s*,\s*){1,8})'[^']{2,30}'\s*\]\.includes\(raw/g)) {
  for (const q of m[1].matchAll(/'([^']{2,30})'/g)) cands.add(q[1]);
}
const ADMIN_HINT = /مشرف|ادمن|أدمن|admin/i;
// أوامر الإدارة الأساسية (من قايمة الأوامر المعروضة) — بتتضاف للقايمة المستخرجة من الكود.
const MANUAL = new Set(['طرد', 'حظر', 'كتم', 'انذار', 'مسح', 'تثبيت', 'قوانين', 'ضبط', 'ترحيب', 'نقاط', 'الاعدادات', 'المكتومين', 'الطرد', 'التحذيرات']);
for (const c of ['طرد', 'حظر', 'كتم', 'انذار', 'مسح', 'تثبيت', 'قوانين', 'ضبط', 'ترحيب', 'نقاط', 'الاعدادات', 'المكتومين', 'الطرد', 'التحذيرات']) cands.add(c);
let n = 0;
const rows = [];
for (const cmd of [...cands].slice(0, 200)) {
  const run = async (uid) => {
    const { env, calls } = makeEnv({ owner: 1, admins: [2] });
    const chat = uniqueChat();
    await registerGroup(env, chat, 'احا', 1);
    const before = calls.length;
    await handleUpdate(env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'u' + uid }, text: cmd, reply_to_message: { message_id: 900, from: { id: 55, first_name: 'هدف' }, text: 'كلام' } } });
    const out = calls.slice(before).filter((c) => ['sendMessage', 'sendPhoto', 'restrictChatMember', 'banChatMember', 'deleteMessage', 'deleteMessages', 'pinChatMessage'].includes(c.method));
    return out.map((c) => `${c.method}:${String(c.body.text || c.body.caption || '').replace(/\s+/g, ' ').slice(0, 55)}`);
  };
  const member = await run(21);
  if (!member.some((l) => ADMIN_HINT.test(l)) && !MANUAL.has(cmd)) continue;
  const admin = await run(2);
  rows.push({ cmd, member: member.join(' | '), admin: admin.join(' | ') });
}
for (const r of rows) console.log(`${r.cmd}\t${r.admin}\t${r.member}`);
console.log('TOTAL_ADMIN', rows.length, 'CANDIDATES', cands.size);
