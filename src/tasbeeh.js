// «تسبيح» — عدّاد ذكر بسيط: كل دوسة بتزود، والرقم بيبان في نفس الرسالة.
import { sendMessage, editMessage, answerCallback } from './tg.js';
import { all, first, run } from './store.js';
import { displayName, escapeHtml } from './text.js';
import { ar } from './voice.js';

const DHIKR = [
  ['سبحان الله', 'subhan'],
  ['الحمد لله', 'hamd'],
  ['الله أكبر', 'akbar'],
  ['أستغفر الله', 'ghufran'],
];

const total = async (env, chatId, userId) => {
  const row = await first(env, 'SELECT COALESCE(SUM(n),0) AS t FROM tasbeeh WHERE chat_id = ? AND user_id = ?', [String(chatId), Number(userId)]).catch(() => null);
  return Number(row?.t || 0);
};

export async function tasbeehCard(env, chatId, user) {
  const mine = await total(env, chatId, user.id);
  const rows = await all(env, 'SELECT kind, SUM(n) AS n FROM tasbeeh WHERE chat_id = ? AND user_id = ? GROUP BY kind', [String(chatId), Number(user.id)]).catch(() => []);
  const per = new Map((rows || []).map((r) => [String(r.kind), Number(r.n)]));
  const lines = [
    `📿 <b>تسبيح — ${escapeHtml(displayName(user || {}))}</b>`,
    '',
    `المجموع: <b>${ar(mine)}</b>`,
    ...DHIKR.map(([label, key]) => `${label}: ${ar(per.get(key) || 0)}`),
    '',
    'دوس على أي ذكر يزيد واحد، والعدّاد بيتحفظ في رصيدك.',
  ];
  const kb = {
    inline_keyboard: [
      DHIKR.slice(0, 2).map(([label, key]) => ({ text: `${label} +1`, callback_data: `ts:${key}` })),
      DHIKR.slice(2).map(([label, key]) => ({ text: `${label} +1`, callback_data: `ts:${key}` })),
    ],
  };
  return { text: lines.join('\n'), kb };
}

export async function openTasbeeh(env, chatId, user) {
  const card = await tasbeehCard(env, chatId, user);
  return sendMessage(env, chatId, card.text, { reply_markup: card.kb });
}

export async function tasbeehCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('ts:')) return false;
  const chatId = cq.message?.chat?.id;
  const messageId = cq.message?.message_id;
  if (!chatId || !messageId) return false;
  const kind = data.slice(3);
  const label = DHIKR.find(([, k]) => k === kind)?.[0] || 'ذكر';
  await run(env, 'INSERT INTO tasbeeh (chat_id, user_id, kind, n, at) VALUES (?, ?, ?, 1, ?) ON CONFLICT(chat_id, user_id, kind) DO UPDATE SET n = n + 1, at = excluded.at', [
    String(chatId), Number(cq.from?.id || 0), kind, new Date().toISOString(),
  ]).catch(() => false);
  const card = await tasbeehCard(env, chatId, cq.from || {});
  await editMessage(env, chatId, messageId, card.text, { reply_markup: card.kb }).catch(() => null);
  await answerCallback(env, cq.id, `${label} +1 ✅`);
  return true;
}

export async function tasbeehTop(env, message) {
  const chatId = message?.chat?.id;
  if (!chatId) return false;
  const rows = await all(env, 'SELECT user_id, SUM(n) AS t FROM tasbeeh WHERE chat_id = ? GROUP BY user_id ORDER BY t DESC LIMIT 10', [String(chatId)]).catch(() => []);
  if (!rows?.length) {
    await sendMessage(env, chatId, 'مفيش تسبيح متسجل لسه — اكتب «تسبيح» وابدأ.');
    return true;
  }
  const names = await all(env, 'SELECT user_id, first_name FROM members WHERE chat_id = ?', [String(chatId)]).catch(() => []);
  const byId = new Map((names || []).map((m) => [Number(m.user_id), m.first_name]));
  const body = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(byId.get(Number(r.user_id)) || 'عضو')} — ${ar(Number(r.t))}`).join('\n');
  await sendMessage(env, chatId, `📿 <b>توب التسبيح</b>\n\n${body}`);
  return true;
}

export async function handleTasbeeh(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['تسبيح', 'التسبيح', 'سبح'].includes(raw)) {
    await openTasbeeh(env, chatId, message.from);
    return true;
  }
  if (['تسبيحي', 'عدادي'].includes(raw)) {
    const card = await tasbeehCard(env, chatId, message.from);
    await sendMessage(env, chatId, card.text, { reply_markup: card.kb });
    return true;
  }
  if (['توب التسبيح', 'توب التسبيح'].includes(raw)) return tasbeehTop(env, message);
  return false;
}
