// جولة الميزات: همسة، صارحني، الـ9 أقفال، النقط.
import { makeEnv, uniqueChat, sent, textOf } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1, A = 21, B = 22, C = 23;
let n = 0;
const NAMES = { 1: 'محمد', 21: 'سارة', 22: 'أحمد', 23: 'منة' };
const mk = (chat, uid, extra) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: NAMES[uid] }, ...extra } });
const cb = (chat, uid, data) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: uid, first_name: NAMES[uid] }, data, message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } } });
const out = [];

async function run(name, env, update) {
  const before = env.__calls.length;
  let err = null;
  try { await handleUpdate(env, update); } catch (e) { err = e; }
  const made = env.__calls.slice(before);
  return { name, err: err?.message, made, texts: made.filter((c) => c.body?.text).map((c) => String(c.body.text).replace(/<[^>]+>/g, '').replace(/\n/g, ' ⏎ ')) };
}

const { env, calls, db } = makeEnv({ owner: OWNER });
env.__calls = calls;
const chat = uniqueChat();
await registerGroup(env, chat, 'ج', OWNER);
const st = await getSettings(env, chat);
st.whisper = { enabled: true };
await saveSettings(env, chat, st);

// 1) همسة
let r = await run('همسة: سارة تهمس لأحمد', env, mk(chat, A, { text: 'همسه إنت وحش', reply_to_message: { message_id: 5, from: { id: B, first_name: 'أحمد' } } }));
const card = r.made.find((c) => c.body?.reply_markup?.inline_keyboard?.flat().some((b) => String(b.callback_data).startsWith('wh:')));
out.push({ name: 'همسة: الكارت بيطلع بزرار «افتح الهمسة»', ok: !!card, detail: r.texts.join(' | ') });
const whId = card?.body.reply_markup.inline_keyboard.flat()[0].callback_data;
let r2 = await run('همسة: أحمد يفتحها', env, cb(chat, B, whId));
out.push({ name: 'همسة: صاحبها يفتحها ويشوف النص', ok: r2.texts.join(' ').includes('إنت وحش'), detail: r2.texts.join(' | ') });
let r3 = await run('همسة: منة تحاول تفتحها', env, cb(chat, C, whId));
out.push({ name: 'همسة: حد تاني ميقدرش يفتحها', ok: !r3.texts.join(' ').includes('إنت وحش'), detail: r3.texts.join(' | ') });

// 2) صارحني
let c1 = await run('صارحني: سارة ترد على أحمد', env, mk(chat, A, { text: 'صارحني', reply_to_message: { message_id: 5, from: { id: B, first_name: 'أحمد' } } }));
const dm = c1.made.find((c) => c.body?.chat_id === A);
out.push({ name: 'صارحني: البوت بيفتح خاص مع الكاتب', ok: !!dm, detail: c1.texts.join(' | ') });
const c2 = await run('صارحني: سارة تكتب رسالتها في الخاص', env, { update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: A, type: 'private' }, from: { id: A, first_name: 'سارة' }, text: 'إنت شخص محترم' } });
const delivered = c2.made.find((c) => c.body?.chat_id === B);
out.push({ name: 'صارحني: الرسالة توصل لأحمد', ok: !!delivered && String(delivered.body.text).includes('إنت شخص محترم'), detail: c2.texts.join(' | ') });

// 3) الأقفال
const CASES = [
  ['links', { text: 'شوف https://example.com' }],
  ['forwards', { text: 'رسالة محولة', forward_from: { id: 999, first_name: 'حد' } }],
  ['mentions', { text: 'يا @someone' , entities: [{ type: 'mention', offset: 3, length: 9 }] }],
  ['words', { text: 'يا حمار' }],
  ['media', { text: '', photo: [{ file_id: 'p' }] }],
  ['stickers', { text: '', sticker: { file_id: 's' } }],
  ['gifs', { text: '', animation: { file_id: 'a' } }],
];
const only = (key) => {
  const s = { ...st, locks: Object.fromEntries(['links', 'forwards', 'mentions', 'words', 'flood', 'media', 'stickers', 'gifs', 'edited'].map((k) => [k, k === key])) };
  return s;
};
for (const [key, extra] of CASES) {
  await saveSettings(env, chat, only(key));
  const res = await run('قفل ' + key, env, mk(chat, A, extra));
  const deleted = res.made.some((c) => c.method === 'deleteMessage');
  out.push({ name: `قفل ${key}: بيمنع الرسالة`, ok: deleted, detail: res.made.map((c) => c.method).join(',') });
}
// التكرار: 6 رسايل ورا بعض
await saveSettings(env, chat, only('flood'));
let floodDeleted = false;
for (let i = 0; i < 6; i += 1) {
  const res = await run('flood ' + i, env, mk(chat, A, { text: 'نفس الرسالة بالظبط' }));
  if (res.made.some((c) => c.method === 'deleteMessage')) floodDeleted = true;
}
out.push({ name: 'قفل flood: بيمنع التكرار', ok: floodDeleted, detail: floodDeleted ? 'اتمسحت' : 'مفيش مسح' });

// تعديل الرسالة
await saveSettings(env, chat, only('edited'));
const ed = await run('قفل edited', env, { update_id: ++n, edited_message: { message_id: 77, date: 1, chat: { id: chat, type: 'supergroup' }, from: { id: A, first_name: 'سارة' }, text: 'نص معدّل' } });
out.push({ name: 'قفل edited: بيمنع التعديل', ok: ed.made.some((c) => c.method === 'deleteMessage'), detail: ed.made.map((c) => c.method).join(',') });
// الكلام العادي مش بيتمنع
await saveSettings(env, chat, only('links'));
const normal = await run('كلام عادي مع قفل الروابط', env, mk(chat, A, { text: 'السلام عليكم ورحمة الله' }));
out.push({ name: 'الكلام العادي مش بيتمنع', ok: !normal.made.some((c) => c.method === 'deleteMessage'), detail: normal.made.map((c) => c.method).join(',') });

// 4) النقط
await saveSettings(env, chat, st);
const p0 = db.prepare('SELECT points, reputation FROM members WHERE chat_id=? AND user_id=?').get(chat, B)?.points || 0;
for (let i = 0; i < 5; i += 1) await run('رسالة عادية ' + i, env, mk(chat, B, { text: 'كلام ' + i }));
const p1 = db.prepare('SELECT points FROM members WHERE chat_id=? AND user_id=?').get(chat, B)?.points || 0;
out.push({ name: 'النقط مش بتزيد بالكلام العادي', ok: p1 === p0, detail: `قبل ${p0} بعد ${p1}` });
await run('شكرا في رد', env, mk(chat, A, { text: 'شكرا', reply_to_message: { message_id: 5, from: { id: B, first_name: 'أحمد' } } }));
const p2 = db.prepare('SELECT points, reputation FROM members WHERE chat_id=? AND user_id=?').get(chat, B);
out.push({ name: '«شكرا» في رد بتدي نقطة وسمعة', ok: p2.points === p1 + 1 && p2.reputation >= 1, detail: JSON.stringify(p2) });

const bad = out.filter((x) => !x.ok);
console.log(`== ${out.length} حالة · ${out.length - bad.length} نجحت · ${bad.length} فشلت`);
for (const x of out) console.log(`${x.ok ? 'PASS' : 'FAIL'} · ${x.name}` + (x.detail ? '\n     ' + x.detail.slice(0, 160) : ''));
