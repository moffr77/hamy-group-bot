// يطلّع رسايل حقيقية من الهاندلرز نفسها (مش نص مكتوب بإيدي) عشان شاشة المعاينة ترسمها.
import fs from 'node:fs';
import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { CARD, PRIVATE_QUICK } from '../src/cards.js';
import { privateKeyboard } from '../src/features.js';
import { arena } from '../src/arena.js';

let n = 0;
const msg = (c, u, text) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'احا' }, from: { id: u, first_name: 'محمد' }, text } });
const cb = (c, u, data) => ({ update_id: ++n, callback_query: { id: 'cb' + n, from: { id: u, first_name: 'محمد' }, data, message: { message_id: 9, chat: { id: c, type: 'supergroup' } } } });
const texts = (calls, from) => calls.slice(from).filter((c) => c.method === 'sendMessage' && c.body.text).map((c) => ({ side: 'bot', text: c.body.text, buttons: (c.body.reply_markup?.inline_keyboard || []).map((r) => r.map((b) => b.text)) }));

const out = {};

// 1) بعد «الغاء»: مفيش رسايل زيادة ومفيش «فيه لعبة شغالة»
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

// 2) سؤال ثقافي من فئة «ألغاز»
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
  const editCall = calls.slice(b2).filter((c) => c.method === 'editMessageText').at(-1);
  const edited = editCall?.body.text;
  const editButtons = (editCall?.body.reply_markup?.inline_keyboard || []).map((r) => r.map((b) => b.text));
  out.quizAnswer = { title: 'احا', sub: 'اختبار', messages: [{ side: 'user', text: '🧩 ألغاز' }, q, { side: 'bot', text: edited, buttons: editButtons }] };
  out.quizQ = q?.text?.slice(0, 120);
}

// 3) قايمة أنواع الأسئلة
const games = CARD.games();
out.games = { title: 'Cyborg', sub: 'بوت', messages: [{ side: 'bot', text: games.caption, buttons: games.buttons.map((r) => r.map((b) => b.text)) }] };

// 3.5) أعلام وعواصم
{
  const { env, calls } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const st = await getSettings(env, chat); st.games = { enabled: true }; await saveSettings(env, chat, st);
  let b = calls.length;
  await handleUpdate(env, msg(chat, 1, 'أعلام'));
  const flagMsg = texts(calls, b).at(-1);
  const g = arena.get(chat);
  b = calls.length;
  await handleUpdate(env, msg(chat, 1, g.name));
  const flagDone = texts(calls, b).at(-1);
  out.flag = { title: 'احا', sub: 'اختبار', messages: [{ side: 'user', text: 'أعلام' }, flagMsg, { side: 'user', text: g.name }, flagDone] };

  b = calls.length;
  await handleUpdate(env, msg(chat, 1, 'عواصم'));
  const capMsg = texts(calls, b).at(-1);
  const g2 = arena.get(chat);
  b = calls.length;
  await handleUpdate(env, msg(chat, 1, g2.capital));
  const capDone = texts(calls, b).at(-1);
  out.capital = { title: 'احا', sub: 'اختبار', messages: [{ side: 'user', text: 'عواصم' }, capMsg, { side: 'user', text: g2.capital }, capDone] };
}

// 3.7) ترحيب + كتم بالرد
{
  const { env, calls } = makeEnv({ owner: 1, admins: [2] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const st = await getSettings(env, chat);
  st.welcome = { enabled: true }; st.games = { enabled: true };
  await saveSettings(env, chat, st);
  let b = calls.length;
  await handleUpdate(env, { update_id: 9001, message: { message_id: 901, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 21, first_name: 'سارة' }, new_chat_members: [{ id: 8222029829, first_name: 'سارة', username: 'sara_eg' }] } });
  const wel = calls.slice(b).filter((c) => c.method === 'sendPhoto').at(-1);
  out.welcome = { title: 'احا', sub: '4 أعضاء', messages: [{ side: 'bot', text: wel?.body?.caption || '', photo: true }] };

  b = calls.length;
  await handleUpdate(env, { update_id: 9002, message: { message_id: 902, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 2, first_name: 'أدمن' }, text: 'اكتم', reply_to_message: { message_id: 903, from: { id: 8222029829, first_name: 'سارة', username: 'sara_eg' } } } });
  const mut = calls.slice(b).filter((c) => c.method === 'sendPhoto').at(-1);
  out.mute = { title: 'احا', sub: '4 أعضاء', messages: [{ side: 'user', text: 'اكتم' }, { side: 'bot', text: mut?.body?.caption || '', photo: true }] };
}

// 3.8) اختصارات «ه» و«ص»
{
  const { env, calls } = makeEnv({ owner: 1 });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const st = await getSettings(env, chat); st.whisper = { enabled: true }; await saveSettings(env, chat, st);
  let b = calls.length;
  await handleUpdate(env, { update_id: 9101, message: { message_id: 911, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 2, first_name: 'أحمد' }, text: 'انا مش فاهم حاجة' } });
  await handleUpdate(env, { update_id: 9102, message: { message_id: 912, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 1, first_name: 'محمد' }, text: 'ه', reply_to_message: { message_id: 911, from: { id: 2, first_name: 'أحمد' } } } });
  const preparing = texts(calls, b).filter((m) => /بيجهّز همسة/.test(m.text)).at(-1);
  const askDm = texts(calls, b).filter((m) => /اكتب نص الهمسة/.test(m.text)).at(-1);
  await handleUpdate(env, { update_id: 9102.5, message: { message_id: 9125, date: 1, chat: { id: 1, type: 'private' }, from: { id: 1, first_name: 'محمد' }, text: 'انا مش قادر أقولها قدام الناس' } });
  const whisperCard = texts(calls, b).filter((m) => /همسة لـ/.test(m.text)).at(-1);
  out.shortWhisper = { title: 'احا', sub: '4 أعضاء', messages: [{ side: 'user', text: 'انا مش فاهم حاجة' }, { side: 'user', text: 'ه' }, { side: 'bot', text: preparing?.text || '' }, { side: 'bot', text: whisperCard?.text || '', buttons: (whisperCard?.buttons || []) }] };
  out.shortWhisperDm = { title: 'محمد', sub: 'خاص', messages: [{ side: 'user', text: 'ه' }, { side: 'bot', text: askDm?.text || '' }, { side: 'user', text: 'انا مش قادر أقولها قدام الناس' }, { side: 'bot', text: '✅ الهمسة جاهزة، بعتّ الكارت في الجروب — هو بس اللي يقدر يفتحها.' }] };

  b = calls.length;
  await handleUpdate(env, { update_id: 9103, message: { message_id: 913, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 1, first_name: 'محمد' }, text: 'ص', reply_to_message: { message_id: 911, from: { id: 2, first_name: 'أحمد' } } } });
  const confess = texts(calls, b).filter((m) => /بيجهّز كلام/.test(m.text)).at(-1);
  out.shortConfess = { title: 'احا', sub: '4 أعضاء', messages: [{ side: 'user', text: 'انا مش فاهم حاجة' }, { side: 'user', text: 'ص' }, { side: 'bot', text: confess?.text || '' }] };
}

// 4) القايمة الرئيسية بالأزرار الجديدة (كارت لوحده) + كيبورد تحت (شاشة لوحده)
const main = CARD.main();
out.main = {
  title: 'Cyborg',
  sub: 'بوت',
  messages: [{ side: 'bot', text: main.caption, buttons: main.buttons.filter((r) => r[0].callback_data || r[0].web_app).map((r) => r.map((b) => b.text)) }],
};
// مفيش كيبورد تحت الشات خلاص (remove_keyboard)

fs.writeFileSync(process.argv[2] || '/tmp/chat.json', JSON.stringify(out, null, 1));
console.log('cancel extra:', JSON.stringify(out.cancelExtra));
console.log('quiz:', out.quizQ);
