// اختصارات حرف واحد: «ه» = همسة و«ص» = صارحني — رد على عضو بس، ومش في الكلام العادي.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const A = 1, B = 2;
let n = 0;
const msg = (c, u, t, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: extra.chatType || 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text: t, ...extra } });
const replyTo = (id = B) => ({ reply_to_message: { message_id: 77, from: { id, first_name: 'u' + id } } });
const out = [];
const check = (name, ok, detail = '') => out.push({ name, ok, detail });

async function scene(enabled) {
  const { env, calls, db } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const st = await getSettings(env, chat);
  st.whisper = { enabled }; st.games = { enabled: true };
  await saveSettings(env, chat, st);
  return { env, calls, db, chat };
}
async function fire(ctx, update) {
  const b = ctx.calls.length;
  await handleUpdate(ctx.env, update);
  const made = ctx.calls.slice(b);
  return {
    made,
    texts: made.filter((c) => c.method === 'sendMessage').map((c) => c.body.text || ''),
    last: made.filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '').at(-1) || '',
  };
}

// ١) «ه» رد على عضو والميزة شغالة → همسة
{
  const ctx = await scene(true);
  const r = await fire(ctx, msg(ctx.chat, A, 'ه', replyTo()));
  const row = ctx.db.prepare('SELECT * FROM whispers').get();
  check('«ه» كرد → بيسأل المُرسل عن النص في الخاص', /اكتب نص الهمسة/.test(r.made.filter((c) => c.method === 'sendMessage' && c.body.chat_id === A).at(-1)?.body?.text || ''), '');
  check('«ه» كرد → الجروب بيشوف «بيجهّز همسة»', /بيجهّز همسة/.test(r.last), r.last.slice(0, 50));
  // وبعد ما يكتب النص في الخاص
  const b2 = ctx.calls.length;
  await handleUpdate(ctx.env, msg(A, A, 'كلامي السر', { chatType: 'private' }));
  const row2 = ctx.db.prepare('SELECT * FROM whispers').get();
  check('بعد كتابة النص في الخاص → الهمسة اتخزنت للعضو الصح', Boolean(row2) && row2.to_id === B && row2.body === 'كلامي السر', JSON.stringify({ to: row2?.to_id, body: row2?.body }));
}

// ٢) «ص» رد على عضو والميزة شغالة → صارحني
{
  const ctx = await scene(true);
  const r = await fire(ctx, msg(ctx.chat, A, 'ص', replyTo()));
  const dm = r.made.filter((c) => c.method === 'sendMessage' && c.body.chat_id === A).at(-1);
  check('«ص» كرد → البوت بيسأل المُرسل في الخاص', /اكتب اللي في نفسك/.test(dm?.body?.text || ''), (dm?.body?.text || '').slice(0, 50));
  check('«ص» كرد → الجروب بيشوف «بيجهّز كلام»', /بيجهّز كلام/.test(r.last), r.last.slice(0, 50));
}

// ٣) حرف لوحده من غير رد → كلام عادي
{
  const ctx = await scene(true);
  const r = await fire(ctx, msg(ctx.chat, A, 'ه'));
  check('«ه» من غير رد → مش أمر', r.texts.length === 0, r.texts.join(' | ').slice(0, 60));
  const r2 = await fire(ctx, msg(ctx.chat, A, 'ص'));
  check('«ص» من غير رد → مش أمر', r2.texts.length === 0, r2.texts.join(' | ').slice(0, 60));
}

// ٤) الميزة مقفولة → رسالة «مقفولة هنا»
{
  const ctx = await scene(false);
  const r = await fire(ctx, msg(ctx.chat, A, 'ه', replyTo()));
  check('«ه» والميزة مقفولة → رسالة مقفولة', /مقفولة هنا/.test(r.last), r.last.slice(0, 60));
  const r2 = await fire(ctx, msg(ctx.chat, A, 'ص', replyTo()));
  check('«ص» والميزة مقفولة → رسالة مقفولة', /مقفولة هنا/.test(r2.last), r2.last.slice(0, 60));
}

// ٥) الصيغة الكاملة لسه شغالة
{
  const ctx = await scene(true);
  const r = await fire(ctx, msg(ctx.chat, A, 'همسة كلام سري', replyTo()));
  const row = ctx.db.prepare('SELECT * FROM whispers').get();
  check('«همسة النص» لسه شغالة والنص نضيف', row?.body === 'كلام سري', row?.body);
  const r2 = await fire(ctx, msg(ctx.chat, A, 'صارحني', replyTo()));
  check('«صارحني» لسه شغالة', /بيجهّز كلام|اكتب اللي في نفسك/.test(r2.made.map((c) => c.body.text || '').join(' ')), '');
}

let pass = 0;
for (const x of out) { if (x.ok) pass += 1; console.log(`${x.ok ? '✔' : '✘'} ${x.name}${x.detail ? ' — ' + String(x.detail).slice(0, 70) : ''}`); }
console.log(`\n== ${out.length} فحص · ${pass} نجح · ${out.length - pass} فشل`);
process.exit(pass === out.length ? 0 : 1);
