// فهم أوامر الإدارة بالمعنى: كل مترادف بيتجرب فعليًا، ورد الرد فيه صورة واسم ويوزر وآيدي.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { matchAdminCommand } from '../src/admin-words.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21;
const NAMES = { 1: 'محمد', 2: 'أدمن', 21: 'سارة' };
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: NAMES[u] }, text, ...extra } });
const reply = (c, u, text, target = MEMBER, extra = {}) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: NAMES[target], username: 'sara_' + target } }, ...extra });

const out = [];
const check = (name, ok, detail = '') => out.push({ name, ok, detail });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const s = await getSettings(env, chat); s.games = { enabled: true }; s.welcome = { enabled: true }; await saveSettings(env, chat, s);
  return { env, calls, db, chat };
}
async function fire(ctx, update) {
  const b = ctx.calls.length;
  await handleUpdate(ctx.env, update);
  const made = ctx.calls.slice(b);
  const api = made.filter((c) => !['sendMessage', 'getChatMember', 'editMessageText', 'getUserProfilePhotos'].includes(c.method)).map((c) => c.method);
  const texts = made.filter((c) => c.method === 'sendMessage').map((c) => c.body.text || '');
  const photo = made.filter((c) => c.method === 'sendPhoto').at(-1);
  return { api, texts, last: texts.at(-1) || '', photo };
}

// ١) المطابقة نفسها
const map = {
  pin: ['تثبيت', 'ثبت', 'اثبت', 'ثبّت', 'pin', 'ثبتها'],
  mute: ['كتم', 'اكتم', 'اسكت', 'mute', 'منع الكلام', 'اسكته'],
  kick: ['اطرد', 'طرد', 'اخرجه', 'شيله من الجروب'],
  ban: ['حظر', 'احظره', 'ban'],
  promote: ['رفع مشرف', 'ارفع ادمن', 'اعمله ادمن', 'خليه ادمن', 'promote', 'رفعه مشرف'],
  demote: ['نزل مشرف', 'تنزيل ادمن', 'شيل الادمن', 'demote'],
  lock: ['قفل', 'اقفل', 'close'],
  unlock: ['فتح', 'افتح', 'open'],
  unmute: ['الغاء كتم', 'فك الكتم', 'unmute'],
  unban: ['الغاء حظر', 'فك الحظر'],
  unpin: ['شيل التثبيت', 'الغاء التثبيت'],
};
for (const [expected, words] of Object.entries(map)) {
  const bad = words.filter((w) => matchAdminCommand(w) !== expected);
  check(`فهم «${expected}»: ${words.join(' · ')}`, bad.length === 0, bad.length ? 'فشل: ' + bad.join(', ') : '');
}

// ٢) تنفيذ فعلي لكل صيغة تثبيت
{
  const ctx = await scene();
  for (const w of ['تثبيت', 'ثبت', 'اثبت', 'ثبّت']) {
    const r = await fire(ctx, reply(ctx.chat, ADMIN, w));
    check(`تنفيذ «${w}» → pinChatMessage`, r.api.includes('pinChatMessage'), r.api.join(',') || 'مفيش استدعاء');
  }
}

// ٣) كتم بالرد: الرد فيه صورة واسم ويوزر وآيدي
{
  const ctx = await scene();
  const r = await fire(ctx, reply(ctx.chat, ADMIN, 'اكتم'));
  check('كتم: استدعاء restrictChatMember', r.api.includes('restrictChatMember'), r.api.join(','));
  check('كتم: الرد بصورة العضو', Boolean(r.photo), r.photo ? 'file_id ' + r.photo.body.photo : 'مفيش صورة');
  const cap = r.photo?.body?.caption || r.last;
  check('كتم: الرد فيه الاسم واليوزر والآيدي', /سارة/.test(cap) && /@sara_21/.test(cap) && /21/.test(cap), cap.replace(/\n/g, ' | ').slice(0, 90));

  // عضو من غير صورة ومن غير يوزر
  globalThis.__noPhoto = true;
  const r2 = await fire(ctx, reply(ctx.chat, ADMIN, 'كتم', MEMBER, {}));
  globalThis.__noPhoto = false;
  check('من غير صورة: بيقول «مفيش صورة» بدل ما يفشل', /مفيش صورة/.test(r2.last), r2.last.replace(/\n/g, ' | ').slice(0, 80));
}

// ٤) ترحيب بعضو جديد: صورة + آيدي + يوزر
{
  const ctx = await scene();
  const b = ctx.calls.length;
  await handleUpdate(ctx.env, msg(ctx.chat, MEMBER, '', { new_chat_members: [{ id: MEMBER, first_name: 'سارة', username: 'sara_21' }] }));
  const made = ctx.calls.slice(b);
  const photo = made.filter((c) => c.method === 'sendPhoto').at(-1);
  const cap = photo?.body?.caption || '';
  check('ترحيب: بيتبعت بصورة العضو', photo?.body?.photo === 'big-21', String(photo?.body?.photo));
  check('ترحيب: فيه الاسم واليوزر والآيدي', /سارة/.test(cap) && /@sara_21/.test(cap) && /21/.test(cap), cap.replace(/\n/g, ' | ').slice(0, 100));
}

// ٥) كلمة مزدوجة المعنى لوحدها → سؤال، ومفيش تنفيذ
{
  const ctx = await scene();
  const r = await fire(ctx, msg(ctx.chat, OWNER, 'رفع', { reply_to_message: { message_id: 5, from: { id: MEMBER, first_name: 'سارة' } } }));
  check('«رفع» لوحدها → سؤال واضح', /مش واضحة/.test(r.last), r.last.slice(0, 80));
  check('«رفع» لوحدها → مفيش أي تنفيذ', r.api.length === 0, r.api.join(','));
  const r2 = await fire(ctx, msg(ctx.chat, OWNER, 'شيل', { reply_to_message: { message_id: 5, from: { id: MEMBER, first_name: 'سارة' } } }));
  check('«شيل» لوحدها → سؤال ومفيش تنفيذ', /مش واضحة/.test(r2.last) && r2.api.length === 0, r2.api.join(',') + ' | ' + r2.last.slice(0, 50));
  const r3 = await fire(ctx, msg(ctx.chat, MEMBER, 'رفع'));
  check('«رفع» من عضو عادي → كلام عادي، مفيش رد', r3.texts.length === 0, r3.texts.join(' | ').slice(0, 60));
  const r4 = await fire(ctx, msg(ctx.chat, OWNER, 'رفع ادمن', { reply_to_message: { message_id: 5, from: { id: MEMBER, first_name: 'سارة' } } }));
  check('«رفع ادمن» كاملة لسه بتنفّذ', r4.api.some((m) => /promote/i.test(m)), r4.api.join(','));
}

let pass = 0;
for (const x of out) { if (x.ok) pass += 1; console.log(`${x.ok ? '✔' : '✘'} ${x.name}${x.detail ? ' — ' + String(x.detail).slice(0, 80) : ''}`); }
console.log(`\n== ${out.length} فحص · ${pass} نجح · ${out.length - pass} فشل`);
process.exit(pass === out.length ? 0 : 1);
