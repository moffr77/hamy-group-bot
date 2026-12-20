// يطلّع رسايل حقيقية من الهاندلرز نفسها (مش نص مكتوب بإيدي) عشان شاشة المعاينة ترسمها.
import fs from 'node:fs';
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { CARD, PRIVATE_QUICK } from '../src/cards.js';
import { privateKeyboard } from '../src/features.js';
import { QUIZ_MENU } from '../src/features.js';
import { arena } from '../src/arena.js';

let n = 0;
const msg = (c, u, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'محمد' }, text } });
const cb = (c, u, data) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: u, first_name: 'محمد' }, data, message: { message_id: 9, chat: { id: c, type: 'supergroup' } } } });
const texts = (calls, from) => calls.slice(from).filter((c) => c.method === 'sendMessage' && c.body.text).map((c) => ({ side: 'bot', text: c.body.text, buttons: (c.body.reply_markup?.inline_keyboard || []).map((r) => r.map((b) => b.text)) }));

const out = {};

// ١) بعد «الغاء»: مفيش رسايل زيادة ومفيش «فيه لعبة شغالة»
{
  const { env, calls } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
  await handleUpdate(env, msg(chat, 1, 'المشنقة'));
  let b = calls.length;
  await handleUpdate(env, msg(chat, 1, 'الغاء'));
  const afterCancel = texts(calls, b);
  b = calls.length;
  await handleUpdate(env, msg(chat, 1, 'السلام عليكم'));
  const afterMsg = texts(calls, b);
  out.cancel = {
    title: 'احا',
    sub: 'اختبار',
    messages: [
      { side: 'user', text: 'الغاء' },
      ...afterCancel.map((m) => ({ side: 'bot', text: m.text })),
      { side: 'user', text: 'السلام عليكم' },
      ...afterMsg.map((m) => ({ side: 'bot', text: m.text })),
    ],
  };
  out.cancelExtra = { afterCancel: afterCancel.length, afterMsg: afterMsg.length, busy: [...afterCancel, ...afterMsg].filter((m) => /لعبة شغالة/.test(m.text)).length };
}

// ٢) سؤال ثقافي من فئة «ألغاز»
{
  const { env, calls } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
  const b = calls.length;
  await handleUpdate(env, cb(chat, 1, 'g:quiz:ألغاز'));
  const q = texts(calls, b).at(-1);
  out.quiz = { title: 'احا', sub: 'اختبار', messages: [{ side: 'user', text: '🧩 ألغاز' }, q] };
  // بعد ما حد يجاوب صح
  const state = arena.get(chat);
  const b2 = calls.length;
  await handleUpdate(env, cb(chat, 1, `qa:${state.id}:${state.q.answer}`));
  const edited = calls.slice(b2).filter((c) => c.method === 'editMessageText').map((c) => c.body.text).at(-1);
  out.quizAnswer = { title: 'احا', sub: 'اختبار', messages: [{ side: 'user', text: '🧩 ألغاز' }, q, { side: 'bot', text: edited }] };
  out.quizQ = q?.text?.slice(0, 120);
}

// ٣) قايمة أنواع الأسئلة
out.quizMenu = { title: 'احا', sub: 'اختبار', messages: [{ side: 'user', text: 'أسئلة' }, { side: 'bot', text: QUIZ_MENU.caption, buttons: QUIZ_MENU.keyboard.inline_keyboard.map((r) => r.map((b) => b.text)) }] };

// ٤) القايمة الرئيسية بالأزرار الجديدة (كارت لوحده) + كيبورد تحت (شاشة لوحده)
const main = CARD.main();
out.main = {
  title: 'Cyborg',
  sub: 'بوت',
  messages: [{ side: 'bot', text: main.caption, buttons: main.buttons.filter((r) => r[0].callback_data || r[0].web_app).map((r) => r.map((b) => b.text)) }],
};
out.keyboard = {
  title: 'Cyborg',
  sub: 'بوت',
  messages: [{ side: 'bot', text: PRIVATE_QUICK.caption }],
  replyKeyboard: privateKeyboard().keyboard.map((r) => r.map((b) => b.text)),
};

fs.writeFileSync(process.argv[2] || '/tmp/chat.json', JSON.stringify(out, null, 1));
console.log('cancel extra:', JSON.stringify(out.cancelExtra));
console.log('quiz:', out.quizQ);
