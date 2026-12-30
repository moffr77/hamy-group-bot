// لعبة «دين» — بنك أسئلة دارك الحقيقي (١٨ سؤال من اللعب الفعلي) بنفس شكل رسايله.
// كل جولة رسالة جديدة، أول إجابة صح تاخد نقطة، والمؤقت ٥ دقايق بيتقفل أول رسالة جديدة في الجروب.
import { sendMessage } from './tg.js';
import { all, first, prefetchedRow, run, addPoints } from './store.js';
import { displayName, escapeHtml, menuKey, messageText } from './text.js';
import { ar } from './voice.js';

export const WINDOW_MS = 5 * 60 * 1000;

// البنك: السؤال ← الإجابة. كلها من جولات دارك الحقيقية.
export const DEEN_BANK = [
  ['ما اسم العيد الذي يكون في العاشر من ذي الحجة؟', 'عيد الأضحى'],
  ['ما اسم السجود عند حصول نعمة أو اندفاع بلاء؟', 'سجود الشكر'],
  ['ما السورة التي تبدأ بـ«لا أقسم بيوم القيامة»؟', 'القيامة'],
  ['من الملك الذي نزل بالوحي على النبي ﷺ في غار حراء؟', 'جبريل'],
  ['أكمل الآية: «اهدنا الصراط ...»؟', 'المستقيم'],
  ['ما الصلح الذي نزلت بعده سورة الفتح؟', 'صلح الحديبية'],
  ['أكمل الآية: «وقل جاء الحق وزهق ...»؟', 'الباطل'],
  ['من ابنتا النبي ﷺ اللتان تزوجهما عثمان بن عفان؟', 'رقية وأم كلثوم'],
  ['ما السورة التي سُمّيت باسم النبي محمد ﷺ؟', 'محمد'],
  ['ما اسم السجود الذي يكون لجبر الخطأ في الصلاة؟', 'سجود السهو'],
  ['كم عينًا انفجرت حين ضرب موسى الحجر بعصاه؟', '12'],
  ['من الخليفة الذي جمع الناس على مصحف واحد ونسخه للأمصار؟', 'عثمان بن عفان'],
  ['ما آخر سورة في ترتيب المصحف؟', 'الناس'],
  ['ما كنية امرأة أبي لهب «حمّالة الحطب»؟', 'أم جميل'],
  ['من أي شيء خلق الله آدم؟', 'الطين'],
  ['كم عدد آيات سورة البقرة في مصحف حفص؟', '286'],
  ['كم تكبيرة في صلاة الجنازة؟', '4'],
  ['ما اسم الدار التي كان النبي ﷺ يجتمع فيها بأصحابه سرًّا في مكة؟', 'دار الأرقم'],
  ['من الخليفة الذي بدأ التأريخ بالهجرة؟', 'عمر بن الخطاب'],
  ['ما السورة التي تنشق السماء فيها؟', 'الانشقاق'],
];

const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };

/** تطبيع الإجابة: أرقام عربي/إنجليزي، «سورة» الزيادة، ال التعريف، والهمزات. */
export function normAnswer(text) {
  let t = String(text || '')
    .replace(/[٠-٩]/g, (d) => AR_DIGITS[d] || d)
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    // 2026-12-29: تطبيع موحد لكل الألعاب — نشيل التشكيل والنقط والمسافات الزيادة.
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي')
    .replace(/[«»"'()\[\]{}.,،؛:؟?!…\-–—_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  t = t.replace(/^سوره /, '').replace(/^سورة /, '');
  return menuKey(t);
}

const questionOf = (row) => ({ q: row?.question, a: row?.answer });

async function active(env, chatId) {
  const cached = prefetchedRow(env, 'deen');
  if (cached !== undefined) return cached;
  return first(env, 'SELECT * FROM deen_games WHERE chat_id = ?', [String(chatId)]).catch(() => null);
}

async function clear(env, chatId) {
  return run(env, 'DELETE FROM deen_games WHERE chat_id = ?', [String(chatId)]).catch(() => false);
}

export async function startDeen(env, chatId, { rng = Math.random } = {}) {
  const open = await active(env, chatId);
  if (open) {
    await sendMessage(env, chatId, 'فيه لعبه «سؤال ديني» شغاله دلوقتي');
    return { started: false };
  }
  const [question, answer] = DEEN_BANK[Math.floor(rng() * DEEN_BANK.length) % DEEN_BANK.length];
  await run(
    env,
    'INSERT OR REPLACE INTO deen_games (chat_id, question, answer, at) VALUES (?, ?, ?, ?)',
    [String(chatId), question, answer, new Date().toISOString()],
  ).catch(() => false);
  await sendMessage(env, chatId, `لعبه سؤال ديني\n\n${escapeHtml(question)}\n\n٥ دقايق · اول اجابه صح ليها نقطه`, {
    reply_markup: { inline_keyboard: [[{ text: 'ايقاف اللعبه', callback_data: `dn:stop:${chatId}` }]] },
  });
  return { started: true, question };
}

/** بيتنادى مع كل رسالة: يقفل الوقت اللي خلص، أو يسجّل إجابة صح. بيرجّع true لو اتعامل. */
export async function handleDeen(env, message, { now = Date.now() } = {}) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  const text = String(messageText(message) || '').trim();
  if (!chatId || !user || user.is_bot || !text) return false;

  const row = await active(env, chatId);
  if (!row) return false;

  // الوقت خلص: بنقفل ونقول الإجابة (رد على رسالة جديدة، مش بوست تلقائي).
  if (now - Date.parse(row.at) > WINDOW_MS) {
    await clear(env, chatId);
    await sendMessage(env, chatId, `الوقت خلص ومحدش عرفها\n\nالاجابه كانت: ${escapeHtml(row.answer)}\nاللعبه: سؤال ديني\nجوله تانيه؟ اكتب «دين»`);
    return true;
  }

  if (normAnswer(text) !== normAnswer(row.answer)) return false;

  await clear(env, chatId);
  await addPoints(env, chatId, user.id, 1, user.first_name || null).catch(() => null);
  await sendMessage(
    env,
    chatId,
    `اجابه صح\n\nالاجابه: ${escapeHtml(row.answer)}\nالفايز: ${escapeHtml(displayName(user))}\nاللعبه: سؤال ديني\nاتزودت نقطه في رصيدك`,
  );
  return true;
}

/** أوامر اللعبة. */
export async function handleDeenCommand(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['دين', 'سؤال ديني', 'لعبه دين', 'لعبة دين'].includes(raw)) {
    await startDeen(env, chatId);
    return true;
  }
  return false;
}

/** زرار «ايقاف اللعبه». */
export async function deenCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('dn:stop')) return false;
  const chatId = Number(data.split(':')[2]) || cq.message?.chat?.id;
  if (!chatId) return false;
  const row = await active(env, chatId);
  if (!row) return false;
  await clear(env, chatId);
  await sendMessage(env, chatId, `اتوقفت اللعبه.\n\nالاجابه كانت: ${escapeHtml(row.answer)}`);
  return true;
}
