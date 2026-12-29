// مراجعة: كل لعبة بترد على الكلام في الجروب زي الخاص.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

async function scene() {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, chat };
}

const say = (env, chat, text, uid = MEMBER, extra = {}) =>
  handleUpdate(env, {
    update_id: ++n,
    message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'u' + uid }, text, ...extra },
  });

const COMMANDS = [
  'المشنقه', 'فزورة', 'لغز', 'معاني', 'التشابه', 'دين', 'مشاهير', 'المربعات',
  'سلم وتعبان', 'المليون', 'كلمه اليوم', 'تحدي المعلومات', 'صح ولا غلط', 'لو خيروك',
  'الالعاب', 'القايمة',
  // دفعة آخر الجلسة (طلب محمد): مذاكرة · ختمة · تسبيح · البنك · الإذاعة
  'ذاكر 50', 'مذاكرتي', 'توب المذاكرة', 'الختمة', 'توب الجروبات',
  'تسبيح', 'تحويل', 'بقشيش', 'ممتلكاتي', 'توب الفلوس',
  'إذاعة القرآن', 'وقف الإذاعة',
];

test('كل لعبة وأمر بيرد في الجروب (مش سكوت)', async () => {
  const results = [];
  for (const cmd of COMMANDS) {
    const { env, calls, chat } = await scene();
    const before = calls.length;
    await say(env, chat, cmd);
    const out = calls.slice(before).filter((c) => c.method === 'sendMessage' || c.method === 'sendPhoto');
    const inChat = out.filter((c) => Number(c.body.chat_id) === Number(chat));
    results.push({ cmd, replies: inChat.length });
    assert.ok(inChat.length >= 1, `الأمر «${cmd}» مردش في الجروب`);
  }
  assert.equal(results.length, COMMANDS.length);
});

test('إجابات الألعاب النصية بتوصل في الجروب', async () => {
  // كلمه اليوم
  {
    const { env, calls, chat } = await scene();
    await say(env, chat, 'كلمه اليوم');
    const before = calls.length;
    await say(env, chat, 'مدرسه');
    const texts = sent(calls.slice(before), 'sendMessage').map((c) => String(c.body.text)).join(' | ');
    assert.ok(texts.length > 0, 'كلمه اليوم مردتش على المحاولة');
  }
  // دين: إجابة مكتوبة
  {
    const { env, calls, chat } = await scene();
    await say(env, chat, 'دين');
    const before = calls.length;
    await say(env, chat, 'الصلاة');
    const texts = sent(calls.slice(before), 'sendMessage').map((c) => String(c.body.text)).join(' | ');
    assert.ok(texts.length > 0, 'دين مردش على الإجابة');
  }
  // مشاهير: إجابة غلط
  {
    const { env, calls, chat } = await scene();
    await say(env, chat, 'مشاهير');
    const before = calls.length;
    await say(env, chat, 'اسم غلط');
    const texts = sent(calls.slice(before), 'sendMessage').map((c) => String(c.body.text)).join(' | ');
    assert.match(texts, /غلط/, 'مشاهير مردش على الاسم الغلط');
  }
});
