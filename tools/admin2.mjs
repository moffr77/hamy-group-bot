// أوامر الإدارة الخمسة: كتم · طرد · رفع مشرف · تنزيل مشرف · تثبيت.
// كل حالة: استدعاء تيليجرام الصح + نص التأكيد + الحالات اللي بتفشل عادةً.
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21;
const NAMES = { 1: 'محمد', 2: 'أدمن', 21: 'سارة' };
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: NAMES[u] }, text, ...extra } });
const reply = (c, u, text, target = MEMBER) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: NAMES[target] } } });

const out = [];
const check = (name, ok, detail = '') => out.push({ name, ok, detail });

async function scene() {
  const { env, calls, db } = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const s = await getSettings(env, chat); s.games = { enabled: true }; await saveSettings(env, chat, s);
  return { env, calls, db, chat };
}

async function fire(ctx, update) {
  const b = ctx.calls.length;
  await handleUpdate(ctx.env, update);
  const made = ctx.calls.slice(b);
  const api = made.filter((c) => !['sendMessage', 'getChatMember', 'editMessageText'].includes(c.method)).map((c) => c.method);
  const texts = made.filter((c) => c.method === 'sendMessage' || c.method === 'sendPhoto').map((c) => c.body.text || c.body.caption || '');
  return { api, texts, last: texts.at(-1) || '', made };
}

// ——— كتم ———
{
  const ctx = await scene();
  let r = await fire(ctx, reply(ctx.chat, ADMIN, 'كتم'));
  const mute = ctx.db.prepare('SELECT mode FROM mutes WHERE chat_id = ? AND user_id = ?').get(ctx.chat, MEMBER);
  check('كتم: استدعاء restrictChatMember', r.api.includes('restrictChatMember'), r.api.join(','));
  check('كتم: تأكيد واضح فيه الاسم', /كتم/.test(r.last) && /سارة/.test(r.last), r.last.replace(/\n/g, ' | ').slice(0, 60));
  check('كتم: متسجل في الداتابيز', mute?.mode === 'delete', JSON.stringify(mute));

  globalThis.__fail = { restrictChatMember: 'Bad Request: not enough rights to restrict/unrestrict chat member' };
  r = await fire(ctx, reply(ctx.chat, ADMIN, 'كتم'));
  globalThis.__fail = null;
  check('كتم: البوت مش أدمن → رسالة سبب مفهومة', /البوت نفسه مش أدمن/.test(r.last), r.last.slice(0, 80));
}

// ——— طرد ———
{
  const ctx = await scene();
  let r = await fire(ctx, reply(ctx.chat, ADMIN, 'طرد'));
  check('طرد: ban ثم unban', r.api.includes('banChatMember') && r.api.includes('unbanChatMember'), r.api.join(','));
  check('طرد: تأكيد واضح فيه الاسم', /طرد/.test(r.last) && /سارة/.test(r.last), r.last.replace(/\n/g, ' | ').slice(0, 60));

  globalThis.__fail = { banChatMember: 'Bad Request: user is an administrator of the chat' };
  r = await fire(ctx, reply(ctx.chat, ADMIN, 'طرد'));
  globalThis.__fail = null;
  check('طرد: الهدف أدمن → سبب مفهوم', /ده أدمن/.test(r.last), r.last.slice(0, 80));
}

// ——— رفع مشرف ———
{
  const ctx = await scene();
  let r = await fire(ctx, reply(ctx.chat, ADMIN, 'ارفع مشرف'));
  const call = ctx.calls.filter((c) => c.method === 'promoteChatMember').at(-1);
  check('رفع مشرف: استدعاء promoteChatMember', r.api.includes('promoteChatMember'), r.api.join(','));
  check('رفع مشرف: بيدّي صلاحيات محددة', call?.body.can_restrict_members === true && call?.body.can_pin_messages === true && call?.body.can_promote_members === false, JSON.stringify({ restrict: call?.body.can_restrict_members, pin: call?.body.can_pin_messages, promote: call?.body.can_promote_members }));
  check('رفع مشرف: تأكيد فيه الاسم والحالة', /رفع مشرف/.test(r.last) && /سارة/.test(r.last), r.last.replace(/\n/g, ' | ').slice(0, 60));

  globalThis.__fail = { promoteChatMember: 'Bad Request: not enough rights to add chat member administrator' };
  r = await fire(ctx, reply(ctx.chat, ADMIN, 'ارفع مشرف'));
  globalThis.__fail = null;
  check('رفع مشرف: البوت مش أدمن كفاية → سبب مفهوم', /البوت نفسه مش أدمن/.test(r.last), r.last.slice(0, 80));
}

// ——— تنزيل مشرف ———
{
  const ctx = await scene();
  let r = await fire(ctx, reply(ctx.chat, ADMIN, 'نزل مشرف'));
  const call = ctx.calls.filter((c) => c.method === 'promoteChatMember').at(-1);
  const allFalse = call && ['can_delete_messages', 'can_restrict_members', 'can_pin_messages', 'can_promote_members', 'can_invite_users', 'can_change_info'].every((k) => call.body[k] === false);
  check('تنزيل مشرف: promoteChatMember بكل الصلاحيات false', r.api.includes('promoteChatMember') && allFalse, JSON.stringify(call?.body).slice(0, 90));
  check('تنزيل مشرف: تأكيد واضح', /تنزيل مشرف/.test(r.last) && /سارة/.test(r.last), r.last.replace(/\n/g, ' | ').slice(0, 60));

  globalThis.__fail = { promoteChatMember: 'Bad Request: user is an administrator of the chat' };
  r = await fire(ctx, reply(ctx.chat, ADMIN, 'نزل مشرف'));
  globalThis.__fail = null;
  check('تنزيل مشرف: فشل → سبب مفهوم', /ده أدمن|فشل/.test(r.last), r.last.slice(0, 80));
}

// ——— تثبيت ———
{
  const ctx = await scene();
  let r = await fire(ctx, reply(ctx.chat, ADMIN, 'ثبت'));
  const pin = ctx.calls.filter((c) => c.method === 'pinChatMessage').at(-1);
  check('تثبيت: pinChatMessage على الرسالة اللي اترد عليها', r.api.includes('pinChatMessage') && pin?.body.message_id === 900, JSON.stringify(pin?.body));
  check('تثبيت: تأكيد', /ثبتّها/.test(r.last), r.last.slice(0, 30));

  r = await fire(ctx, reply(ctx.chat, ADMIN, 'شيل التثبيت'));
  check('شيل التثبيت: unpinChatMessage', r.api.includes('unpinChatMessage'), r.api.join(','));

  globalThis.__fail = { pinChatMessage: 'Bad Request: message to pin not found' };
  r = await fire(ctx, reply(ctx.chat, ADMIN, 'ثبت'));
  globalThis.__fail = null;
  check('تثبيت: رسالة مش موجودة → سبب مفهوم', /مش موجودة/.test(r.last), r.last.slice(0, 80));
}

// ——— الحمايات ———
{
  const ctx = await scene();
  for (const cmd of ['كتم', 'طرد', 'ارفع مشرف', 'نزل مشرف', 'ثبت']) {
    const r = await fire(ctx, reply(ctx.chat, MEMBER, cmd, OWNER));
    check(`عضو عادي ميقدرش: ${cmd}`, !r.api.length && /للأدمن/.test(r.last), (r.api.join(',') || 'مفيش استدعاء') + ' · ' + r.last.slice(0, 30));
  }
  let r = await fire(ctx, msg(ctx.chat, ADMIN, 'ارفع مشرف'));
  check('رفع مشرف من غير رد → بيطلب الرد', /ردّ على رسالة/.test(r.last), r.last.slice(0, 40));
  r = await fire(ctx, msg(ctx.chat, ADMIN, 'ثبت'));
  check('تثبيت من غير رد → بيطلب الرد', /ردّ على الرسالة/.test(r.last), r.last.slice(0, 40));
  r = await fire(ctx, msg(ctx.chat, ADMIN, 'ارفع مشرف', { reply_to_message: { message_id: 5, from: { id: 77, first_name: 'بوت', is_bot: true } } }));
  check('رفع بوت مشرف → مرفوض بوضوح', /البوتات|مش بتترفع/.test(r.last), r.last.slice(0, 60));
}

let pass = 0;
for (const x of out) {
  if (x.ok) pass += 1;
  console.log(`${x.ok ? '✔' : '✘'} ${x.name}${x.detail ? ' — ' + String(x.detail).slice(0, 90) : ''}`);
}
console.log(`\n== ${out.length} فحص · ${pass} نجح · ${out.length - pass} فشل`);
process.exit(pass === out.length ? 0 : 1);
