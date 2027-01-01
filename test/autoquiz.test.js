import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings, run, first } from '../src/store.js';
import { gameTimeout } from '../src/gamestate.js';
import { pickQuestion, questionCard } from '../src/autoquiz.js';

const OWNER = 1;

async function makeActive(env, chat) {
  const { run } = await import('../src/store.js');
  await run(env, 'INSERT INTO msg_log (chat_id, message_id, user_id, at) VALUES (?, ?, ?, ?)', [String(chat), 1, 4242, new Date().toISOString()]);
}


test('اختيار السؤال: ٤ اختيارات مختلفة والصح واحد منهم', () => {
  for (let seed = 0; seed < 25; seed += 1) {
    const q = pickQuestion(seed);
    assert.ok(q, 'فيه سؤال');
    assert.equal(q.options.length, 4, '٤ اختيارات');
    assert.equal(new Set(q.options).size, 4, 'مفيش تكرار');
    assert.ok(q.correct >= 0 && q.correct < 4, 'مؤشر الصح في المدى');
  }
});

test('كارت السؤال: ٤ أزرار وكل زرار شايل الاختيار الصح', () => {
  const q = { q: 'حاجة كده', options: ['أ', 'ب', 'ج', 'د'], correct: 2 };
  const card = questionCard(q, { auto: true });
  const buttons = card.reply_markup.inline_keyboard.flat();
  assert.equal(buttons.length, 4);
  assert.match(card.text, /سؤال الوقت/);
  assert.deepEqual(buttons.map((b) => b.callback_data), ['aq:0:2', 'aq:1:2', 'aq:2:2', 'aq:3:2']);
});

test('أمر «سؤال» بيبعت فزورة بأزرار', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await handleUpdate(env, {
    update_id: 1,
    message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 4242, first_name: 'سارة' }, text: 'سؤال' },
  });
  const m = sent(calls, 'sendMessage').at(-1);
  assert.ok(m, 'فيه رسالة');
  const kb = typeof m.body.reply_markup === 'string' ? JSON.parse(m.body.reply_markup) : m.body.reply_markup;
  assert.equal(kb.inline_keyboard.flat().length, 4, '٤ أزرار');
});

test('الزرار الصح بيرد «صح» والغلط «غلط»', async () => {
  // صح: شات نضيف
  {
    const { env, calls } = makeEnv({ owner: OWNER });
    const chat = uniqueChat();
    await registerGroup(env, chat, 'احا', OWNER);
    await handleUpdate(env, {
      update_id: 2,
      callback_query: { id: 'c1', from: { id: 4242, first_name: 'سارة' }, data: 'aq:2:2', message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } },
    });
    assert.match(sent(calls, 'answerCallbackQuery').at(-1).body.text, /صح/);
  }
  // غلط: شات تاني — إجابة غلط مابتقفلش السؤال
  {
    const { env, calls } = makeEnv({ owner: OWNER });
    const chat = uniqueChat();
    await registerGroup(env, chat, 'احا', OWNER);
    await handleUpdate(env, {
      update_id: 3,
      callback_query: { id: 'c2', from: { id: 4242, first_name: 'سارة' }, data: 'aq:0:2', message: { message_id: 9, chat: { id: chat, type: 'supergroup' } } },
    });
    assert.match(sent(calls, 'answerCallbackQuery').at(-1).body.text, /غلط/);
    assert.match(sent(calls, 'sendMessage').at(-1).body.text, /لسه مفتوح/);
  }
});

test('السؤال التلقائي: بيتبعت للجروب النشط ومبيتبعتش لو مقفول', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await makeActive(env, chat);
  const { runAutoQuiz, toggleAutoQuiz } = await import('../src/autoquiz.js');
  const before = sent(calls, 'sendMessage').length;
  await runAutoQuiz(env);
  assert.ok(sent(calls, 'sendMessage').length > before, 'اتبعت سؤال للجروب النشط');
  const on = await toggleAutoQuiz(env, chat);
  assert.equal(on, false, 'اتقفل');
  const afterOff = sent(calls, 'sendMessage').length;
  await runAutoQuiz(env);
  assert.equal(sent(calls, 'sendMessage').length, afterOff, 'مفيش سؤال بعد القفل');
});

test('«اقرا لي» بيبعت صوت للنص', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('translate_tts')) {
      const mp3 = new Uint8Array(5000);
      mp3[0] = 0xff; mp3[1] = 0xfb; mp3[2] = 0x90; mp3[3] = 0x00; // هيدر MP3 صحيح عشان المدة تتحسب
      return { ok: true, arrayBuffer: async () => mp3.buffer };
    }
    return realFetch(url, init);
  };
  try {
    await handleUpdate(env, {
      update_id: 4,
      message: { message_id: 2, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 4242, first_name: 'سارة' }, text: 'اقرا لي الجو النهاردة حلو' },
    });
  } finally {
    globalThis.fetch = realFetch;
  }
  const audio = sent(calls, 'sendAudio').at(-1);
  assert.ok(audio, 'اتبعت رسالة صوتية');
  assert.ok(Number(audio.body.duration) > 0, 'المدة متسجلة');
});

test('لعبة الإيموجي: ٤ اختيارات والزرار الصح بيرد «صح»', async () => {
  const { env, calls } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const { pickEmoji } = await import('../src/emoji-game.js');
  const p = pickEmoji(5);
  assert.equal(p.options.length, 4);
  assert.equal(new Set(p.options).size, 4);
  await handleUpdate(env, {
    update_id: 10,
    message: { message_id: 3, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 4242, first_name: 'سارة' }, text: 'خمن الايموجي' },
  });
  const m = sent(calls, 'sendMessage').at(-1);
  const kb = typeof m.body.reply_markup === 'string' ? JSON.parse(m.body.reply_markup) : m.body.reply_markup;
  assert.equal(kb.inline_keyboard.flat().length, 4);
  const correct = Number(kb.inline_keyboard.flat()[0].callback_data.split(':')[2]);
  await handleUpdate(env, {
    update_id: 11,
    callback_query: { id: 'e1', from: { id: 4242, first_name: 'سارة' }, data: `eg:${correct}:${correct}`, message: { message_id: 4, chat: { id: chat, type: 'supergroup' } } },
  });
  assert.match(sent(calls, 'answerCallbackQuery').at(-1).body.text, /صح/);
});

test('إجابة الكويز مش سبام: ٣ طلبة بيجاوبوا ورا بعض بسرعة محدش بيتكتم', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [OWNER] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  // قفل التكرار مفتوح
  const st = await getSettings(env, chat);
  await saveSettings(env, chat, { ...st, locks: { ...st.locks, flood: true }, flood: { max: 3, window: 10, action: 'mute' } });
  // سؤال شغال
  await handleUpdate(env, {
    update_id: 1,
    message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: OWNER, first_name: 'محمد' }, text: 'سؤال' },
  });
  const before = calls.length;
  // ٣ طلبة × ٣ رسايل إجابة سريعة
  let n = 100;
  for (const student of [7001, 7002, 7003]) {
    for (let i = 0; i < 3; i += 1) {
      n += 1;
      await handleUpdate(env, {
        update_id: n,
        message: { message_id: n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: student, first_name: 'طالب' }, text: 'أ' },
      });
    }
  }
  const mutes = calls.slice(before).filter((c) => ['restrictChatMember', 'banChatMember', 'kickChatMember'].includes(c.method));
  assert.equal(mutes.length, 0, 'ولا واحد اتكتم — إجابة الكويز مش سبام');
});

test('ضابط: نفس السرعة من غير كويز = كتم (يعني الاستثناء شغال مش العدّاد واقف)', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [OWNER] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const st = await getSettings(env, chat);
  await saveSettings(env, chat, { ...st, locks: { ...st.locks, flood: true }, flood: { max: 3, window: 10, action: 'mute' } });
  const before = calls.length;
  let n = 500;
  for (let i = 0; i < 6; i += 1) {
    n += 1;
    await handleUpdate(env, {
      update_id: n,
      message: { message_id: n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 7009, first_name: 'سبامر' }, text: 'نفس الرسالة' },
    });
  }
  const mutes = calls.slice(before).filter((c) => ['restrictChatMember', 'banChatMember', 'kickChatMember'].includes(c.method));
  assert.ok(mutes.length > 0, 'التكرار من غير كويز لازم يتعاقب');
});

test('تايمر اللعبة: السؤال اللي وقته خلص بيتقفل والإجابة الصح بتتكتب', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [OWNER] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const state = {
    type: 'quiz',
    id: 'x1',
    q: { cat: 'ثقافة', q: 'عاصمة مصر؟', options: ['القاهرة', 'أسوان', 'جدة', 'الرياض'], answer: 0 },
    asked: Date.now() - 60_000,
    deadline: Date.now() - 1_000,
  };
  await run(env, 'INSERT INTO game_state (chat_id, game, json, updated_at) VALUES (?, ?, ?, ?)', [
    chat, 'quiz', JSON.stringify(state), new Date().toISOString(),
  ]);
  const before = calls.length;
  const closed = await gameTimeout(env);
  assert.equal(closed, 1);
  const text = sent(calls.slice(before), 'sendMessage').at(-1).body.text;
  assert.match(text, /الوقت خلص/);
  assert.match(text, /القاهرة/);
  const left = await first(env, 'SELECT chat_id FROM game_state WHERE chat_id = ?', [chat]);
  assert.equal(left, null, 'اللعبة اتشالت بعد الإغلاق');
});
