// لعبة «فزورة» — ٩ فزازير من بنك دارك الحقيقي.
// مفيش مؤقت: كل مرة تبعت الكلمة بتجيب فزورة جديدة، وأول إجابة صح تاخد نقطة.
// فرقنا عن دارك: الإجابة الغلط بنقولها «غلط» + الإجابة الصح (دارك كان بيسكت).
import { sendMessage } from './tg.js';
import { first, prefetchedRow, run, addPoints } from './store.js';
import { displayName, escapeHtml, messageText } from './text.js';
import { normAnswer } from './deen.js';

// 2027-01-02 · كان البنك ٩ فزازير بس، وفيه بنك ٥٥ فزورة جاهز في humor-bank
// (بيستخدمه الهزار والسؤال التلقائي). بنضمّه هنا بدل ما نألّف: اللعبة بقت ٦٠+.
// الانضمام في الآخر مش في الأول عشان `VIDEO` (1 · 3 · 5) تفضل على نفس الفزازير.
import { RIDDLES as HUMOR_RIDDLES } from './humor-bank.js';

const OWN_RIDDLES = [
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

export const RIDDLES = [
  ...OWN_RIDDLES,
  ...HUMOR_RIDDLES.filter(([q]) => !OWN_RIDDLES.some(([own]) => normAnswer(own) === normAnswer(q))),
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

// «التشابه»: البوت بيبعت إيموجي واللاعب لازم ينسخه حرفيًا (مش يكتب اسمه زي «معاني»).
// بنخزّنها في نفس الجدول بفرق idx = 300+.
export const SIMILAR = ['🎨', '🎹', '🍐', '🎫', '🍆', '🏆', '🔮', '🚚'];

export async function startSimilar(env, chatId, { rng = Math.random } = {}) {
  await clear(env, chatId);
  const i = Math.floor(rng() * SIMILAR.length) % SIMILAR.length;
  const emoji = SIMILAR[i];
  await sendMessage(env, chatId, `انقل نفس الايموجي 👇\n\n${emoji}\n\nاسرع واحد يبعته ياخد النقطه`);
  await run(
    env,
    'INSERT OR REPLACE INTO riddle_games (chat_id, idx, q, a, at, message_id) VALUES (?, ?, ?, ?, ?, ?)',
    [String(chatId), 300 + i, emoji, emoji, new Date().toISOString(), null],
  ).catch(() => false);
  // 2027-01-01 · الإجابة هنا إيموجي، وفيه فلتر أول بييرمي رسايل الإيموجي في الجروبات.
  // العلم ده بيخلي الفلتر يسيبها تعدّي للعبة (١٥ دقيقة أو لحد ما اللعبة تقفل).
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
    `egame:${chatId}`, JSON.stringify({ a: emoji, exp: Date.now() + 15 * 60 * 1000 }), new Date().toISOString(),
  ]).catch(() => false);
  return { i, emoji };
}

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


// «لغز»: الإجابة لازم تكون رد على رسالة اللغز نفسها (مش أي رسالة).
export const LEGZ = [
  ['شيء تملكه انت ولكن يستخدمه الآخرون اكثر منك؟', 'اسمك'],
  ['اسم حيوان اذا قمت بتغيير اول حرف منه اصبح اهم عضو في جسم الإنسان؟', 'قرد'],
  ['شيء يغلبك دون ان يؤذيك؟', 'النوم'],
  ['ماهو الشئ الموجود في كل شيء؟', 'الاسم'],
  ['شيء يمكن قياسه لكن لايمكن رؤيته؟', 'الوقت'],
  ['شئ قلبه ابيض ويرتدي قبعة خضراء لكن لونه اسود؟', 'الباذنجان'],
  ['ما هي الكلمة الوحيدة التي تلفظ غلط دائمًا؟', 'غلط'],
];

export async function startLegz(env, chatId, { rng = Math.random } = {}) {
  await clear(env, chatId);
  const i = Math.floor(rng() * LEGZ.length) % LEGZ.length;
  const [q, a] = LEGZ[i];
  const sent = await sendMessage(env, chatId, `🧩\n${escapeHtml(q)}\n\nجاوب بالرد على الرساله دي`, {
    reply_markup: { inline_keyboard: [[{ text: '🤫 همسة', callback_data: 'c:whisper' }]] },
  }).catch(() => null);
  const messageId = sent?.result?.message_id ?? null;
  await run(
    env,
    'INSERT OR REPLACE INTO riddle_games (chat_id, idx, q, a, at, message_id) VALUES (?, ?, ?, ?, ?, ?)',
    [String(chatId), 200 + i, q, a, new Date().toISOString(), messageId],
  ).catch(() => false);
  return { i, q, messageId };
}


// «لغز»: الإجابة لازم تكون رد على رسالة اللغز نفسها (مش أي رسالة).
const active = (env, chatId) => {
  const cached = prefetchedRow(env, 'riddle');
  return cached !== undefined ? Promise.resolve(cached) : first(env, 'SELECT * FROM riddle_games WHERE chat_id = ?', [String(chatId)]).catch(() => null);
};
const clear = (env, chatId) => Promise.all([
  run(env, 'DELETE FROM riddle_games WHERE chat_id = ?', [String(chatId)]).catch(() => false),
  // 2027-01-01 · علم لعبة «التشابه» بيتشال مع اللعبة — عليه بيعتمد إن الإيموجي يعدّي الفلتر.
  run(env, 'DELETE FROM state WHERE key = ?', [`egame:${chatId}`]).catch(() => false),
]).then(() => true);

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
  // 2027-01-01 · لعبة «التشابه» إجابتها إيموجي، ورسالة إيموجي بس بتتشال من الفلتر الأول.
  // بنسجل إن اللعبة دي مفتوحة (١٥ دقيقة) عشان الفلتر يسيب الإيموجي يعدّي للعبة.
  if (idx >= 300) {
    await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
      `egame:${chatId}`, JSON.stringify({ a: String(a), exp: Date.now() + 15 * 60 * 1000 }), new Date().toISOString(),
    ]).catch(() => false);
  }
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
  // 2026-12-31 · «الغاء» بتقفل اللعبة زي ما البوت بيقول، مش تتقرا إجابة غلط.
  if (normAnswer(text) === 'الغاء') {
    await clear(env, chatId);
    await sendMessage(env, chatId, 'تمام، قفلت اللعبة.');
    return true;
  }
  // التشابه: لازم يبعت نفس الإيموجي حرفيًا.
  if (Number(row.idx) >= 300) {
    const sent = [...text].filter((ch) => /\p{Extended_Pictographic}/u.test(ch)).join('');
    if (!sent.includes(row.a)) {
      await sendMessage(env, chatId, 'لا، مش نفسه — انقل نفس الايموجي زي ما هو 🙂');
      return true;
    }
    await clear(env, chatId);
    await addPoints(env, chatId, user.id, 1, user.first_name || null).catch(() => null);
    await sendMessage(env, chatId, `مبروك! كسبت نقطه — عشان تلعب تاني ابعت » اموشنات , التشابه`);
    return true;
  }

  if (Number(row.idx) >= 200) {
    const replied = message?.reply_to_message?.message_id;
    if (!replied || Number(replied) !== Number(row.message_id)) return false;
    if (['استسلم', 'استسلام'].includes(normAnswer(text))) {
      await clear(env, chatId);
      await sendMessage(env, chatId, `الإجابة كانت: <b>${escapeHtml(row.a)}</b>\nعشان تلعب تاني ابعت » لغز`);
      return true;
    }
    if (normAnswer(text) !== normAnswer(row.a)) {
      await sendMessage(env, chatId, 'لا، مش دي — جرّب تاني — او رد بـ«استسلم»');
      return true;
    }
    await clear(env, chatId);
    await addPoints(env, chatId, user.id, 1, user.first_name || null).catch(() => null);
    await sendMessage(env, chatId, `🎉 مبروك يا ${escapeHtml(displayName(user))}! كسبت نقطه\nعشان تلعب تاني ابعت » لغز`);
    return true;
  }

  if (Number(row.idx) >= 200) {
    const replied = message?.reply_to_message?.message_id;
    if (!replied || Number(replied) !== Number(row.message_id)) return false;
    if (['استسلم', 'استسلام'].includes(normAnswer(text))) {
      await clear(env, chatId);
      await sendMessage(env, chatId, `الإجابة كانت: <b>${escapeHtml(row.a)}</b>\nعشان تلعب تاني ابعت » لغز`);
      return true;
    }
    if (normAnswer(text) !== normAnswer(row.a)) {
      await sendMessage(env, chatId, 'لا، مش دي — جرّب تاني — او رد بـ«استسلم»');
      return true;
    }
    await clear(env, chatId);
    await addPoints(env, chatId, user.id, 1, user.first_name || null).catch(() => null);
    await sendMessage(env, chatId, `🎉 مبروك يا ${escapeHtml(displayName(user))}! كسبت نقطه\nعشان تلعب تاني ابعت » لغز`);
    return true;
  }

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
  if (['لغز', 'اللغز', 'الغاز', 'ألغاز'].includes(raw)) {
    await startLegz(env, chatId);
    return true;
  }
  if (['لغز', 'اللغز', 'الغاز', 'ألغاز'].includes(raw)) {
    await startLegz(env, chatId);
    return true;
  }
  if (['معاني', 'المعاني', 'معنى'].includes(raw)) {
    await startMeaning(env, chatId);
    return true;
  }
  // التشابه: بالـ«ال» ومن غيرها، ومعاها صيغة «اموشنات , التشابه» اللي دارك بيكتبها.
  if (['تشابه', 'التشابه', 'اموشنات , التشابه', 'اموشنات التشابه', 'ايموجيات'].includes(raw)) {
    await startSimilar(env, chatId);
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
