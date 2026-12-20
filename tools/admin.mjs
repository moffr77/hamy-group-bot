// أوامر الإدارة على عضو عادي: النتيجة من الداتابيز + من استدعاءات تيليجرام، مش من نص الرسالة.
import { makeEnv, uniqueChat, sent } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21, OTHER = 22;
let n = 0;
const NAMES = { 1: 'محمد', 2: 'أدمن', 21: 'سارة', 22: 'أحمد' };
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: NAMES[u] }, text, ...extra } });
const reply = (c, u, text, target) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: NAMES[target] } } });

const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN] });
env.__calls = calls;
const chat = uniqueChat();
await registerGroup(env, chat, 'احا', OWNER);
const s = await getSettings(env, chat);
s.warn_limit = 3; s.warn_action = 'kick';
await saveSettings(env, chat, s);

const out = [];
async function run(name, update) {
  const b = calls.length;
  let err = null;
  try { await handleUpdate(env, update); } catch (e) { err = e; }
  const made = calls.slice(b);
  const api = made.filter((c) => c.method !== 'sendMessage' && c.method !== 'getChatMember').map((c) => c.method);
  return { name, err: err?.message, api, made };
}
const state = (uid) => db.prepare('SELECT warnings, muted_until, role FROM members WHERE chat_id = ? AND user_id = ?').get(chat, uid) || {};
const check = (name, ok, detail) => out.push({ name, ok, detail });

// أ) أوامر على عضو عادي من الأدمن
let r = await run('كتم', reply(chat, ADMIN, 'كتم', MEMBER));
let mute = db.prepare('SELECT mode FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER);
check('كتم عضو عادي (كتم ناعم: البوت بيمسح رسايله)', mute?.mode === 'delete', JSON.stringify({ api: r.api, mute }));

r = await run('حظر', reply(chat, ADMIN, 'حظر', MEMBER));
check('حظر عضو عادي', r.api.includes('banChatMember'), r.api.join(','));
await run('فك الحظر', reply(chat, ADMIN, 'الغاء حظر', MEMBER));

r = await run('طرد', reply(chat, ADMIN, 'طرد', OTHER));
check('طرد عضو عادي', r.api.includes('banChatMember') && r.api.includes('unbanChatMember'), r.api.join(','));

let warnRows = [];
for (let i = 1; i <= 3; i += 1) {
  r = await run('انذار ' + i, reply(chat, ADMIN, 'انذار', MEMBER));
  const row = db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER);
  warnRows.push(row?.warnings ?? null);
}
check('الإنذارات بتزيد وتوصل للعقوبة', warnRows[0] === 1 && warnRows[1] === 2 && r.api.some((m) => /ChatMember/.test(m)), JSON.stringify(warnRows) + ' · ' + r.api.join(','));

// همسة على عضو
r = await run('همسة', reply(chat, ADMIN, 'همسة إنت محترم', MEMBER));
check('همسة من عضو لأخوه', sent(r.made, 'sendMessage').length > 0, r.api.join(','));

// تاك
r = await run('تاك', msg(chat, ADMIN, 'تاك'));
check('تاك للكل', sent(r.made, 'sendMessage').length > 0, r.api.join(','));

// قفل وفتح شات (قفل الكل)
r = await run('قفل الكل', msg(chat, ADMIN, 'قفل الكل'));
let s2 = await getSettings(env, chat);
const locked = Object.values(s2.locks || {}).filter(Boolean).length;
r = await run('فتح الكل', msg(chat, ADMIN, 'فتح الكل'));
const s3 = await getSettings(env, chat);
const opened = Object.values(s3.locks || {}).filter(Boolean).length;
check('قفل وفتح الشات', locked > 0 && opened === 0, `مقفول ${locked} → مفتوح ${opened}`);

// ب) عضو عادي بيحاول
const before = db.prepare('SELECT * FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER);
for (const cmd of ['كتم', 'حظر', 'انذار']) {
  const rr = await run('عضو عادي: ' + cmd, reply(chat, MEMBER, cmd, OTHER));
  const muted = db.prepare('SELECT mode FROM mutes WHERE chat_id = ? AND user_id = ?').get(chat, OTHER);
  const warned = db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, OTHER);
  const ok = !rr.api.some((m) => /ChatMember/.test(m)) && !muted && !(warned?.warnings > 0);
  check(`عضو عادي ميقدرش: ${cmd}`, ok, (rr.api.join(',') || 'مفيش استدعاء') + ' · mute=' + JSON.stringify(muted) + ' warns=' + (warned?.warnings ?? 0));
}
const locks = await getSettings(env, chat);
check('عضو عادي ميقدرش يقفل الشات', Object.values(locks.locks || {}).filter(Boolean).length === 0, JSON.stringify(locks.locks));

const bad = out.filter((x) => !x.ok);
console.log(`== ${out.length} · ${out.length - bad.length} نجحت · ${bad.length} فشلت`);
for (const x of out) console.log(`${x.ok ? 'PASS' : 'FAIL'} · ${x.name}` + (x.detail ? ' :: ' + String(x.detail).slice(0, 120) : ''));
