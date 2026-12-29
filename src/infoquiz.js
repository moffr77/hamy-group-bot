// «تحدي المعلومات» — ١٠ أسئلة بالترتيب، صعوبة متزايدة، والصح بيظهر في كارت السؤال اللي بعده.
// الحالة في D1 (info_games) عشان تستحمل إعادة تشغيل الوركر.
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { first, run, addPoints } from './store.js';
import { escapeHtml, messageText, normalise } from './text.js';
import { displayName } from './text.js';
import { ar } from './voice.js';

// بنك دارك الحرفي — ١٠ أسئلة.
export const QUIZ = [
  ['ما الشهر الهجري الذي يأتي بعد رمضان؟', 'شوال', ['شوال', 'شعبان', 'ذو الحجة', 'محرم']],
  ['ما ناتج 7 × 8؟', '56', ['56', '54', '64', '48']],
  ['عند كم درجة مئوية يتجمد الماء؟', 'صفر', ['صفر', '100', '-10', '32']],
  ['ما عاصمة ماليزيا؟', 'كوالالمبور', ['كوالالمبور', 'جاكرتا', 'بانكوك', 'مانيلا']],
  ['ما عاصمة الهند؟', 'نيودلهي', ['نيودلهي', 'مومباي', 'كلكتا', 'كراتشي']],
  ['كم لاعباً لكل فريق داخل ملعب الكرة الطائرة؟', '6', ['6', '5', '7', '11']],
  ['من مؤلف كتاب «القانون في الطب»؟', 'ابن سينا', ['ابن سينا', 'ابن خلدون', 'الرازي', 'ابن الهيثم']],
  ['ما المعدن الأكثر توصيلاً للكهرباء؟', 'الفضة', ['الفضة', 'الذهب', 'النحاس', 'الحديد']],
  ['ما اسم أقرب مجرة كبيرة إلى مجرة درب التبانة؟', 'المرأة المسلسلة', ['المرأة المسلسلة', 'أندروميدا الصغرى', 'المثلث', 'السديم الحلقي']],
  ['من مؤلف مسلسل «ليالي الحلمية»؟', 'أسامة أنور عكاشة', ['أسامة أنور عكاشة', 'توفيق الحكيم', 'يوسف السباعي', 'صلاح جاهين']],
];

const LABEL = (i) => ['١', '٢', '٣', '٤'][i] || String(i + 1);

export function difficulty(i) {
  if (i < 3) return '🟢 سهل';
  if (i < 6) return '🟡 متوسط';
  if (i < 8) return '🟠 صعب';
  return '🔴 صعب جدا';
}

export function questionCard(i, score, note = '') {
  const [q, , options] = QUIZ[i];
  const lines = [
    `🎯 تحدي المعلومات · ${ar(i + 1)} من ${ar(QUIZ.length)} · ${difficulty(i)}`,
    '',
    escapeHtml(q),
  ];
  if (note) lines.push('', note);
  lines.push('', ...options.map((opt, k) => `${LABEL(k)} — ${escapeHtml(opt)}`));
  return lines.join('\n');
}

const buttons = (i) => ({
  inline_keyboard: [
    QUIZ[i][2].map((_, k) => ({ text: LABEL(k), callback_data: `iq:${i}:${k}` })),
  ],
});

const active = (env, chatId) => first(env, 'SELECT * FROM info_games WHERE chat_id = ?', [String(chatId)]).catch(() => null);
const clear = (env, chatId) => run(env, 'DELETE FROM info_games WHERE chat_id = ?', [String(chatId)]).catch(() => false);

export async function startInfoQuiz(env, chatId, user) {
  // 2026-12-29 · مفتاح «فيه لعبة مفتوحة» عشان منسألش كل لعبة في كل رسالة.
  await import('./game-flag.js').then((m) => m.markGameOpen(env, chatId)).catch(() => null);
  await clear(env, chatId);
  await run(
    env,
    'INSERT OR REPLACE INTO info_games (chat_id, idx, score, user_id, at) VALUES (?, 0, 0, ?, ?)',
    [String(chatId), Number(user?.id || 0), new Date().toISOString()],
  ).catch(() => false);
  // 2026-12-29 · طلب محمد: القواعد قايمة مرقّمة تحت رسالة اللعبة.
  const rules = [
    '1. ١٠ أسئلة ورا بعض، كل سؤال ٤ اختيارات',
    '2. دوس على الاختيار الصح من الأزرار',
    '3. كل إجابة صح = نقطة، والغلط مبيوقفش اللعبة',
    '4. في الآخر بتشوف نتيجتك وأحسن نتيجة في الجروب',
  ].join('\n');
  return sendMessage(env, chatId, `${questionCard(0, 0)}\n\n${rules}`, { reply_markup: buttons(0) });
}

/** ضغطة على اختيار: بنقارن، وبنبعت كارت السؤال اللي بعده (أو نتيجة النهاية). */
export async function infoQuizCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('iq:')) return false;
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;
  if (!chatId || !messageId) return false;
  const [, idxRaw, pickRaw] = data.split(':');
  if (idxRaw === 'new') {
    await answerCallback(env, cq.id, 'يلا بينا 🎯');
    return infoQuizNew(env, cq);
  }
  const idx = Number(idxRaw);
  const pick = Number(pickRaw);
  const row = await active(env, chatId);
  if (!row) {
    await answerCallback(env, cq.id, 'التحدي ده خلص — اكتب «تحدي المعلومات» تبدأ من جديد.');
    return true;
  }
  if (Number(row.idx) !== idx) {
    await answerCallback(env, cq.id, 'السؤال ده عدّى — جاوب على اللي في الكارت.');
    return true;
  }
  const [q, answer, options] = QUIZ[idx];
  const chosen = options[pick];
  const right = normalise(String(chosen || '')) === normalise(answer);
  const score = Number(row.score || 0) + (right ? 1 : 0);
  const next = idx + 1;
  const verdict = right ? `صح! · ${ar(score)}/${ar(idx + 1)}` : `غلط — الصح: ${escapeHtml(answer)} · ${ar(score)}/${ar(idx + 1)}`;
  void q;

  if (next >= QUIZ.length) {
    await clear(env, chatId);
    await run(env, 'INSERT OR REPLACE INTO info_games (chat_id, idx, score, user_id, at) VALUES (?, ?, ?, ?, ?)', [String(chatId), -1, score, Number(row.user_id || 0), new Date().toISOString()]).catch(() => false);
    const best = await first(env, 'SELECT best FROM info_best WHERE user_id = ?', [Number(row.user_id || 0)]).catch(() => null);
    const isRecord = score > Number(best?.best || 0);
    if (isRecord) {
      await run(env, 'INSERT INTO info_best (user_id, best) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET best = excluded.best', [Number(row.user_id || 0), score]).catch(() => false);
    }
    const rank = score >= 10 ? 'عبقري رسمي 🔥' : score >= 8 ? 'محترف 👏' : score >= 6 ? 'كويس 🙂' : score >= 4 ? 'محتاج تمرين 💪' : 'يلا نجرب تاني 😅';
    const who = displayName(cq.from || {}) || 'لاعب';
    const text = [
      'خلص التحدي!',
      `${right ? '✅' : '❌'} ${verdict}`,
      '',
      `نتيجتك: ${ar(score)} من ${ar(QUIZ.length)} — ${rank}`,
      isRecord ? '\n🏆 رقم قياسي جديد ليك!' : '',
      '',
      `<i>${escapeHtml(who)}</i>`,
    ].filter(Boolean).join('\n');
    await editMessage(env, chatId, messageId, text, {
      reply_markup: {
        inline_keyboard: [
          [{ text: 'تاني', callback_data: 'iq:new' }],
          [{ text: 'ضيفني لجروبك واكسب لحد 2 مليون', url: 'https://t.me/HamyGroupBot?startgroup=true' }],
        ],
      },
    }).catch(() => null);
    if (score > 0) await addPoints(env, chatId, Number(row.user_id || cq.from?.id || 0), Math.min(score, 10), cq.from?.first_name || null).catch(() => null);
    await answerCallback(env, cq.id, right ? 'صح ✅' : 'غلط ❌');
    return true;
  }

  await run(env, 'UPDATE info_games SET idx = ?, score = ?, at = ? WHERE chat_id = ?', [next, score, new Date().toISOString(), String(chatId)]).catch(() => false);
  await editMessage(env, chatId, messageId, questionCard(next, score, `${right ? '✅' : '❌'} ${verdict}`), { reply_markup: buttons(next) }).catch(() => null);
  await answerCallback(env, cq.id, right ? 'صح ✅' : 'غلط ❌');
  return true;
}

export async function handleInfoQuiz(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['تحدي المعلومات', 'التحدي', 'تحدى المعلومات'].includes(raw)) {
    await startInfoQuiz(env, chatId, message.from);
    return true;
  }
  return false;
}

/** إعادة اللعب من زرار «تاني». */
export async function infoQuizNew(env, cq) {
  const chatId = cq.message?.chat?.id;
  if (!chatId) return true;
  await startInfoQuiz(env, chatId, cq.from);
  await answerCallback(env, cq.id, 'يلا بينا 🎯');
  return true;
}

export const __test = { messageText, normalise };
