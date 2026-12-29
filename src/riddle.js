// لعبة «فزورة» — ٩ فزازير من بنك دارك الحقيقي.
// مفيش مؤقت: كل مرة تبعت الكلمة بتجيب فزورة جديدة، وأول إجابة صح تاخد نقطة.
// فرقنا عن دارك: الإجابة الغلط بنقولها «غلط» + الإجابة الصح (دارك كان بيسكت).
import { sendMessage } from './tg.js';
import { first, run, addPoints } from './store.js';
import { displayName, escapeHtml, messageText } from './text.js';
import { normAnswer } from './deen.js';

export const RIDDLES = [
  ['ايه الحاجه اللي كل ما تطول تقصر؟', 'الشمعة'],
  ['ايه الطير اللي بيرضّع صغاره؟', 'الخفاش'],
  ['ايه الحاجه اللي ليها ورق ومالهاش جدور؟', 'الكتاب'],
  ['ايه الحاجه اللي بتشيلها وهي اللي شايلاك؟', 'الجزمة'],
  ['مين اللي بيصحّي البيت كله من غير منبّه؟', 'الديك'],
  ['عقربين الساعه بيركبوا على بعض كام مره في اليوم؟', '22'],
  ['اخين جيران عمرهم ما شافوا بعض؟', 'العينين'],
  ['ايه اللي في جسمك ومتقدرش تشوفه من غير مرايه؟', 'الوجه'],
  ['ايه الحاجه اللي في وسط مصر؟', 'حرف الصاد'],
];

// فزازير ليها شرح فيديو عند دارك — بنعرض الزرار ونقول إن الشرح مش متاح عندنا.
const VIDEO = new Set([1, 3, 5]);


// «معاني»: إيموجي والإجابة اسمه — نفس محرك الفزورة، بس بنك تاني وتعليق هزار بعد الصح.
// بنخزّنها في نفس الجدول وبنفرّق بالـidx (١٠٠+ = معاني).
export const MEANINGS = [
  ['🌶️', 'فلفل', 'حار! 🔥'],
  ['🐐', 'ماعز', 'جامد يا وحش 🐐'],
  ['🐒', 'قرد', 'قرد ابن قرد 😂'],
  ['☀️', 'شمس', 'حاسب من الشمس 🕶'],
  ['📱', 'موبايل', 'الشاشه اتكسرت ولا لسه؟ 📵'],
  ['🍌', 'موز', 'الموز غالي اليومين دول 🍌'],
  ['🐥', 'كتكوت', 'كتكوت لسه 🐣'],
  ['🍋', 'ليمون', 'حامي أوي 🍋'],
];

export async function startMeaning(env, chatId, { rng = Math.random } = {}) {
  await clear(env, chatId);
  const i = Math.floor(rng() * MEANINGS.length) % MEANINGS.length;
  const [emoji, answer] = MEANINGS[i];
  await run(
    env,
    'INSERT OR REPLACE INTO riddle_games (chat_id, idx, q, a, at) VALUES (?, ?, ?, ?, ?)',
    [String(chatId), 100 + i, emoji, answer, new Date().toISOString()],
  ).catch(() => false);
  await sendMessage(env, chatId, `${emoji}\n\nاسرع واحد يقول اسم الاموشن`);
  return { i, emoji, answer };
}

const active = (env, chatId) => first(env, 'SELECT * FROM riddle_games WHERE chat_id = ?', [String(chatId)]).catch(() => null);
const clear = (env, chatId) => run(env, 'DELETE FROM riddle_games WHERE chat_id = ?', [String(chatId)]).catch(() => false);

export async function startRiddle(env, chatId, { rng = Math.random } = {}) {
  await clear(env, chatId);
  const idx = Math.floor(rng() * RIDDLES.length) % RIDDLES.length;
  const [q, a] = RIDDLES[idx];
  await run(
    env,
    'INSERT OR REPLACE INTO riddle_games (chat_id, idx, q, a, at) VALUES (?, ?, ?, ?, ?)',
    [String(chatId), idx, q, a, new Date().toISOString()],
  ).catch(() => false);
  const kb = VIDEO.has(idx)
    ? { inline_keyboard: [[{ text: 'الشرح بالفيديو', callback_data: `rd:v:${idx}` }]] }
    : undefined;
  await sendMessage(env, chatId, `اسرع واحد يحل الفزوره » ${escapeHtml(q)}`, kb ? { reply_markup: kb } : {});
  return { idx, q };
}

/** بيتنادى مع كل رسالة: بيسجّل الإجابة الصح أو يقول غلط. بيرجّع true لو اتعامل. */
export async function handleRiddle(env, message) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  const text = String(messageText(message) || '').trim();
  if (!chatId || !user || user.is_bot || !text) return false;
  const row = await active(env, chatId);
  if (!row) return false;
  const isMeaning = Number(row.idx) >= 100;
  const again = isMeaning ? 'المعاني' : 'الفزوره';
  if (normAnswer(text) !== normAnswer(row.a)) {
    await sendMessage(env, chatId, `غلط — الإجابة الصح: <b>${escapeHtml(row.a)}</b>\nعشان تلعب تاني ابعت » ${again}`);
    await clear(env, chatId);
    return true;
  }
  await clear(env, chatId);
  await addPoints(env, chatId, user.id, 1, user.first_name || null).catch(() => null);
  const comment = isMeaning ? MEANINGS[Number(row.idx) - 100]?.[2] : '';
  await sendMessage(
    env,
    chatId,
    `🎉 مبروك يا ${escapeHtml(displayName(user))}! كسبت نقطه${comment ? `\n${comment}` : ''}\nعشان تلعب تاني ابعت » ${again}`,
  );
  return true;
}

export async function handleRiddleCommand(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  // بنقبل الأربعة أشكال (بالتاء والهاء، بـ«ال» ومن غيرها) — دارك بيقبل واحد بس.
  if (['فزورة', 'فزوره', 'الفزورة', 'الفزوره'].includes(raw)) {
    await startRiddle(env, chatId);
    return true;
  }
  if (['معاني', 'المعاني', 'معنى'].includes(raw)) {
    await startMeaning(env, chatId);
    return true;
  }
  return false;
}

export async function riddleCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('rd:v:')) return false;
  const chatId = cq.message?.chat?.id;
  if (chatId) await sendMessage(env, chatId, 'الشرح بالفيديو مش متاح عندنا لسه — الإجابة في الفزورة نفسها.');
  return true;
}
