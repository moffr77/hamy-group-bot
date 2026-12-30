// 2026-12-31 · قرار محمد: الأمر صيغة كاملة. جملة عادية فيها كلمة أمر = مفيش تنفيذ،
// والإجابات (صح/غلط/لا…) مابتتحسبش غير لو فيه سؤال شغال فعلاً.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings, rememberUser } from '../src/store.js';

const OWNER = 1, ADMIN = 2, MEMBER = 21, TARGET = 7125429383;
let n = 0;
const msg = (c, u, text, extra = {}) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'u' + u }, text, ...extra } });
const reply = (c, u, text, target) => msg(c, u, text, { reply_to_message: { message_id: 900, from: { id: target, first_name: 'u' + target } } });

async function setup() {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  await rememberUser(box.env, { id: TARGET, username: 'ali_vx', first_name: 'علي' }, 'cmd:mute');
  return { ...box, chat };
}

const ACTIONS = ['restrictChatMember', 'banChatMember', 'kickChatMember', 'promoteChatMember', 'deleteMessage'];
const actions = (calls, from) => calls.slice(from).filter((c) => ACTIONS.includes(c.method)).map((c) => c.method);
// كارت العضو بيطلع صورة + كابشن، فبنجمع نص الرسايل والكابشن مع بعض.
const saidText = (calls) => calls.filter((c) => c.method === 'sendMessage' || c.method === 'sendPhoto').map((c) => String(c.body.text || c.body.caption || '')).join(' ');

test('جملة عادية فيها كلمة أمر: مفيش أي تنفيذ', async () => {
  const { env, chat, calls } = await setup();
  const SENTENCES = [
    'كتم النور ليه النهاردة؟',
    'كتم مشرف @ali_vx',
    'طرد عضو 7125429383',
    'حظر مستخدم @ali_vx',
    'مسح الأرض ورا بعضها',
    'خد الكتاب ده',
    'دين الإسلام يسر',
  ];
  for (const text of SENTENCES) {
    const b = calls.length;
    await handleUpdate(env, msg(chat, OWNER, text));
    assert.deepEqual(actions(calls, b), [], `«${text}» نفّذ حاجة وهو كلام عادي`);
  }
});

test('الأمر الحقيقي (أمر + هدف) بينفّذ وبيسيب سطر واضح في الجروب', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, `كتم @ali_vx`));
  assert.ok(actions(calls, b).includes('restrictChatMember'), 'الكتم اتنفّذ');
  const said = saidText(calls.slice(b));
  assert.match(said, /طلبه:/, 'السطر بيقول مين طلبه');
  assert.match(said, /الغاء كتم/, 'السطر فيه كلمة التراجع');
});

test('كتم بالرد على عضو: ينفّذ وبيسيب سطر التراجع', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, reply(chat, ADMIN, 'كتم', MEMBER));
  assert.ok(actions(calls, b).includes('restrictChatMember'));
  const said = saidText(calls.slice(b));
  assert.match(said, /الغاء كتم/);
});

test('«لا» من غير سؤال شغال: مفيش رد ولا حساب إجابة', async () => {
  const { env, chat, calls } = await setup();
  for (const word of ['لا', 'صح', 'غلط', 'نعم', 'أيوه', 'انا']) {
    const b = calls.length;
    await handleUpdate(env, msg(chat, MEMBER, word));
    const out = sent(calls.slice(b), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
    assert.equal(out.length, 0, `«${word}» ردّت من غير سؤال شغال: ${out.map((c) => c.body.text).join(' | ')}`);
  }
});

test('كلمات الانضمام للألعاب صيغة كاملة بس', async () => {
  const { env, chat, calls } = await setup();
  const b = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'خد الكتاب ده من هنا'));
  const out = sent(calls.slice(b), 'sendMessage').map((c) => String(c.body.text || '')).join(' ');
  assert.doesNotMatch(out, /لعبة|جولة|كارت/, 'جملة فيها «خد» مايبدأش لعبة');
});
