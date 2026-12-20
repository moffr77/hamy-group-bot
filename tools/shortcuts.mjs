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

// ١) «ه» رد على عضو والميزة شغالة → همسة، ومفيش أي رسالة في الجروب
{
  const ctx = await scene(true);
  const r = await fire(ctx, msg(ctx.chat, A, 'ه', replyTo()));
  const inGroup = r.made.filter((c) => c.method === 'sendMessage' && c.body.chat_id === ctx.chat);
  const dm = r.made.filter((c) => c.method === 'sendMessage' && c.body.chat_id === A).at(-1);
  check('«ه» كرد → صفر رسايل في الجروب', inGroup.length === 0, inGroup.map((c) => c.body.text).join(' | '));
  check('«ه» كرد → البوت بيسأل المُرسل في الخاص', /اكتب نص الهمسة/.test(dm?.body?.text || ''), (dm?.body?.text || '').slice(0, 50));
  const draft = ctx.db.prepare('SELECT * FROM whispers').get();
  check('«ه» كرد → مسودة من غير نص لسه مستنية', draft?.body === '' && draft?.to_id === B, JSON.stringify({ body: draft?.body, to: draft?.to_id }));
  // وبعد ما يكتب النص في الخاص
  const r2 = await fire(ctx, msg(A, A, 'كلامي السر', { chatType: 'private' }));
  const row2 = ctx.db.prepare('SELECT * FROM whispers').get();
  check('بعد النص في الخاص → الهمسة اتخزنت للعضو الصح', row2?.to_id === B && row2?.body === 'كلامي السر', JSON.stringify({ to: row2?.to_id, body: row2?.body }));
  const card = r2.made.filter((c) => c.method === 'sendMessage' && c.body.chat_id === ctx.chat).at(-1);
  check('والكارت نزل في الجروب بعد النص بس', /همسة لـ/.test(card?.body?.text || ''), (card?.body?.text || '').slice(0, 45));
}

// ١.ب) نص الرسالة المردود عليها مبيستخدمش كهمسة
{
  const ctx = await scene(true);
  await fire(ctx, msg(ctx.chat, A, 'همسه', { reply_to_message: { message_id: 77, from: { id: B, first_name: 'u2' }, text: 'كلام حد تاني' } }));
  const draft = ctx.db.prepare('SELECT * FROM whispers').get();
  check('«همسه» كرد → نص الرسالة المردود عليها مش بيتخزن', draft?.body === '', JSON.stringify({ body: draft?.body }));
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

// ٦) جروب جديد من غير أي تفعيل → الهمسة شغالة على طول
{
  const { env, calls } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب جديد', 1); // مفيش أي saveSettings
  const b = calls.length;
  await handleUpdate(env, { update_id: 990100, message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'جروب جديد' }, from: { id: A, first_name: 'u1' }, text: 'همسه', reply_to_message: { message_id: 2, from: { id: B, first_name: 'u2' } } } });
  const made = calls.slice(b).filter((c) => c.method === 'sendMessage');
  const inGroup = made.filter((c) => c.body.chat_id === chat);
  const dm = made.filter((c) => c.body.chat_id === A).at(-1);
  check('جروب جديد من غير تفعيل → «همسه» شغالة فورًا', /اكتب نص الهمسة/.test(dm?.body?.text || ''), (dm?.body?.text || '').slice(0, 45));
  check('جروب جديد من غير تفعيل → صفر رسايل في الجروب', inGroup.length === 0, inGroup.map((c) => c.body.text).join(' | '));
}

// ٧) الميزة مقفولة: ٣ أوامر ورا بعض → رسالة واحدة بس
{
  const ctx = await scene(false);
  let sends = 0;
  for (let i = 0; i < 3; i += 1) {
    const r = await fire(ctx, msg(ctx.chat, A, 'همسه', replyTo()));
    sends += r.made.filter((c) => c.method === 'sendMessage' && c.body.chat_id === ctx.chat).length;
  }
  check('٣ «همسه» والميزة مقفولة → رد واحد بس', sends === 1, String(sends));
}

let pass = 0;
for (const x of out) { if (x.ok) pass += 1; console.log(`${x.ok ? '✔' : '✘'} ${x.name}${x.detail ? ' — ' + String(x.detail).slice(0, 70) : ''}`); }
console.log(`\n== ${out.length} فحص · ${pass} نجح · ${out.length - pass} فشل`);
process.exit(pass === out.length ? 0 : 1);
