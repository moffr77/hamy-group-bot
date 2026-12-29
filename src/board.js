// محرك ألعاب اللوحة: اللوحة أزرار، وكل نقلة بتعدّل نفس الرسالة (مش رسالة جديدة).
// الحالة كلها في callback_data (stateless) — مفيش كتابة داتابيز ولا أقفال، فمفيش تعارض بين الجروبات.
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';
import { addPoints } from './store.js';
import { startDots, dotsCallback } from './dots.js';

const rnd = (n) => Math.floor(Math.random() * n);
const dice = () => 1 + rnd(6);

// سلالم وتعبان — السلالم بتطلع والتعبان بتنزل.
const LADDERS = { 3: 22, 8: 30, 20: 41, 28: 55, 36: 63, 50: 69, 71: 92, 88: 99 };
const SNAKES = { 17: 4, 32: 10, 48: 26, 62: 18, 74: 53, 85: 58, 95: 75, 98: 79 };

/** حركة اللاعب على اللوحة: لازم رقم مظبوط للـ١٠٠، والسلالم بتطلع والتعبان بتنزل. */
export function snakeStep(pos, roll, who = 'player') {
  const from = Number(pos) || 0;
  const target = from + Number(roll);
  if (target > 100) return { pos: from, note: who === 'bot' ? `🤖 البوت رمى ${ar(roll)} — محتاج رقم مظبوط عشان يخلص` : `🎲 رميت ${ar(roll)} — محتاج رقم مظبوط للـ١٠٠` };
  if (LADDERS[target]) {
    return { pos: LADDERS[target], note: who === 'bot' ? `🪜 البوت طلع سلم ${ar(target)} → ${ar(LADDERS[target])}` : `🪜 سلم! ${ar(target)} → ${ar(LADDERS[target])}` };
  }
  if (SNAKES[target]) {
    return { pos: SNAKES[target], note: who === 'bot' ? `🐍 البوت وقع في تعبان ${ar(target)} → ${ar(SNAKES[target])}` : `🐍 تعبان! ${ar(target)} → ${ar(SNAKES[target])}` };
  }
  return { pos: target, note: who === 'bot' ? `🤖 البوت رمى ${ar(roll)}` : `🎲 رميت ${ar(roll)}` };
}

function track(p1, p2) {
  const cells = [];
  for (let i = 0; i < 10; i += 1) {
    const row = [];
    for (let j = 1; j <= 10; j += 1) {
      const n = i * 10 + j;
      let mark = '·';
      if (LADDERS[n]) mark = '🪜';
      else if (SNAKES[n]) mark = '🐍';
      if (n === p1 && n === p2) mark = '🟪';
      else if (n === p1) mark = '🟦';
      else if (n === p2) mark = '🟥';
      row.push(mark);
    }
    cells.push(row.join(' '));
  }
  return cells.join('\n');
}

function snakeView(p1, p2, note, name) {
  const lines = [
    '🎲 <b>سلم وتعبان</b>',
    RULE,
    `🟦 ${name || 'إنت'}: خانة <b>${ar(p1)}</b> · 🟥 البوت: خانة <b>${ar(p2)}</b>`,
  ];
  if (note) lines.push(note);
  lines.push('', `<code>${track(p1, p2)}</code>`);
  return lines.join('\n');
}

const snakeButtons = (p1, p2, uid) => ({
  inline_keyboard: [[{ text: '🎲 ارمي', callback_data: `bd:s:${p1}:${p2}:${uid}` }]],
});

export async function startSnakes(env, chatId, user = {}) {
  const uid = Number(user.id) || 0;
  const name = String(user.first_name || 'إنت');
  return sendMessage(env, chatId, `${snakeView(0, 0, 'دوس «ارمي» — كل ضغطة بتحرّكك إنت والبوت.', name)}\n\n<i>اللي يوصل ١٠٠ الأول ياخد ١٠ نقط.</i>`, { reply_markup: snakeButtons(0, 0, uid) });
}

/** أزرار ألعاب اللوحة — بترجّع true لو اتعاملت مع الضغطة. */
export async function boardCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('bd:')) return false;
  // المربعات (٦×٦ نقط) ليها محركها في dots.js — حالة في D1 وتايمر من الكرون.
  if (data.startsWith('bd:q:')) return dotsCallback(env, cq);
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;
  if (!chatId || !messageId) return false;
  const parts = data.split(':');

  // ---- سلالم وتعبان ----
  if (parts[1] === 's') {
    let p1 = Number(parts[2]) || 0;
    let p2 = Number(parts[3]) || 0;
    const owner = Number(parts[4]) || 0;
    const presser = Number(cq.from?.id) || 0;
    // 2026-12-29 · محمد: اللعبة لصاحبها — حد تاني يضغط مبيحركش حاجة.
    if (owner && presser !== owner) {
      await answerCallback(env, cq.id, 'اللعبة دي مش بتاعتك — اكتب «سلم وتعبان» وابدأ واحدة لنفسك.').catch(() => null);
      return true;
    }
    const name = String(cq.from?.first_name || 'اللاعب');
    const mine = snakeStep(p1, dice(), 'player');
    p1 = mine.pos;
    if (p1 >= 100) {
      const pts = await addPoints(env, chatId, owner || presser, 10).catch(() => null);
      await editMessage(env, chatId, messageId, `${snakeView(p1, p2, mine.note, name)}\n\n🏆 <b>${name} وصل ١٠٠ وكسب!</b> +${ar(10)} نقط`, {
        reply_markup: { inline_keyboard: [[{ text: '🔁 لعبة جديدة', callback_data: `bd:s:0:0:${owner || presser}` }]] },
      }).catch(() => null);
      await answerCallback(env, cq.id, 'كسبت 🏆 +١٠ نقط').catch(() => null);
      void pts;
      return true;
    }
    // 2026-12-29 · محمد: ضغطة واحدة بتحرّك الاتنين — مش «دوّر البوت» ضغطة تانية.
    const bot = snakeStep(p2, dice(), 'bot');
    p2 = bot.pos;
    if (p2 >= 100) {
      await editMessage(env, chatId, messageId, `${snakeView(p1, p2, `${mine.note}\n${bot.note}`, name)}\n\n😅 البوت وصل ١٠٠ قبلك.`, {
        reply_markup: { inline_keyboard: [[{ text: '🔁 لعبة جديدة', callback_data: `bd:s:0:0:${owner || presser}` }]] },
      }).catch(() => null);
      await answerCallback(env, cq.id, 'خسرت 😅').catch(() => null);
      return true;
    }
    await editMessage(env, chatId, messageId, snakeView(p1, p2, `${mine.note}\n${bot.note}`, name), { reply_markup: snakeButtons(p1, p2, owner || presser) }).catch(() => null);
    await answerCallback(env, cq.id, mine.note.slice(0, 60)).catch(() => null);
    return true;
  }

  return false;
}

export async function handleBoardGames(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['سلم وتعبان', 'سلم وتعابين', 'السلم والتعبان'].includes(raw)) {
    await startSnakes(env, chatId, message.from || {});
    return true;
  }
  if (['المربعات', 'مربعات'].includes(raw)) {
    await startDots(env, chatId, message.from);
    return true;
  }
  return false;
}
