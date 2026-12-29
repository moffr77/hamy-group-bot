// محرك ألعاب اللوحة: اللوحة أزرار، وكل نقلة بتعدّل نفس الرسالة (مش رسالة جديدة).
// الحالة كلها في callback_data (stateless) — مفيش كتابة داتابيز ولا أقفال، فمفيش تعارض بين الجروبات.
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { ar } from './voice.js';
import { RULE } from './theme.js';
import { startDots, dotsCallback } from './dots.js';

const rnd = (n) => Math.floor(Math.random() * n);
const dice = () => 1 + rnd(6);

// سلالم وتعبان — السلالم بتطلع والتعبان بتنزل.
const LADDERS = { 3: 22, 8: 30, 20: 41, 28: 55, 36: 63, 50: 69, 71: 92, 88: 99 };
const SNAKES = { 17: 4, 32: 10, 48: 26, 62: 18, 74: 53, 85: 58, 95: 75, 98: 79 };

function track(pos) {
  const cells = [];
  for (let i = 0; i < 10; i += 1) {
    const row = [];
    for (let j = 1; j <= 10; j += 1) {
      const n = i * 10 + j;
      row.push(n === pos ? '🔵' : LADDERS[n] ? '🪜' : SNAKES[n] ? '🐍' : '·');
    }
    cells.push(row.join(' '));
  }
  return cells.join('\n');
}

function snakeView(p1, p2, turn) {
  return [
    '🎲 <b>سلم وتعبان</b>',
    RULE,
    `🔵 إنت: خانة <b>${ar(p1)}</b> · 🤖 البوت: خانة <b>${ar(p2)}</b>`,
    turn ? 'الدور عليك — دوس ارمي.' : 'دور البوت...',
    '',
    `<code>${track(turn ? p1 : p2)}</code>`,
  ].join('\n');
}

const snakeButtons = (p1, p2, turn) => ({
  inline_keyboard: [[{ text: turn ? '🎲 ارمي' : '🤖 دوّر البوت', callback_data: `bd:s:${p1}:${p2}:${turn ? 1 : 0}` }]],
});

export async function startSnakes(env, chatId) {
  return sendMessage(env, chatId, snakeView(0, 0, 1), { reply_markup: snakeButtons(0, 0, 1) });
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
  const who = cq.from?.first_name || 'لاعب';

  // ---- سلالم وتعبان ----
  if (parts[1] === 's') {
    let p1 = Number(parts[2]) || 0;
    let p2 = Number(parts[3]) || 0;
    let turn = parts[4] === '1';
    let note = '';
    if (turn) {
      const d = dice();
      p1 = Math.min(100, p1 + d);
      if (LADDERS[p1]) { note = `🪜 سلم! ${ar(p1)} → ${ar(LADDERS[p1])}`; p1 = LADDERS[p1]; }
      else if (SNAKES[p1]) { note = `🐍 تعبان! ${ar(p1)} → ${ar(SNAKES[p1])}`; p1 = SNAKES[p1]; }
      else note = `🎲 رميت ${ar(d)}`;
      turn = false;
    } else {
      const d = dice();
      p2 = Math.min(100, p2 + d);
      if (LADDERS[p2]) { note = `🪜 البوت طلع سلم ${ar(p2)} → ${ar(LADDERS[p2])}`; p2 = LADDERS[p2]; }
      else if (SNAKES[p2]) { note = `🐍 البوت وقع في تعبان ${ar(p2)} → ${ar(SNAKES[p2])}`; p2 = SNAKES[p2]; }
      else note = `🤖 البوت رمى ${ar(d)}`;
      turn = true;
    }
    if (p1 >= 100 || p2 >= 100) {
      const won = p1 >= 100;
      await editMessage(env, chatId, messageId, `${snakeView(p1, p2, false)}\n\n${note}\n\n${won ? `🏆 ${who} وصل ١٠٠ وكسب!` : '😅 البوت وصل ١٠٠ قبلك.'}`, {
        reply_markup: { inline_keyboard: [[{ text: '🔁 لعبة جديدة', callback_data: 'bd:s:0:0:1' }]] },
      }).catch(() => null);
      await answerCallback(env, cq.id, won ? 'كسبت 🏆' : 'خسرت 😅').catch(() => null);
      return true;
    }
    await editMessage(env, chatId, messageId, `${snakeView(p1, p2, turn)}\n\n${note}`, { reply_markup: snakeButtons(p1, p2, turn) }).catch(() => null);
    await answerCallback(env, cq.id, note.slice(0, 60)).catch(() => null);
    return true;
  }

  return false;
}

export async function handleBoardGames(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['سلم وتعبان', 'سلم وتعابين', 'السلم والتعبان'].includes(raw)) {
    await startSnakes(env, chatId);
    return true;
  }
  if (['المربعات', 'مربعات'].includes(raw)) {
    await startDots(env, chatId, message.from);
    return true;
  }
  return false;
}
