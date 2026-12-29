// «الختمة» — ختمة قرآن للجروب: ٣٠ جزء بيتوزعوا على الأعضاء، وكل واحد بيعلّم لما يخلص.
import { sendMessage, answerCallback } from './tg.js';
import { all, first, run, addPoints } from './store.js';
import { displayName, escapeHtml } from './text.js';
import { ar } from './voice.js';

const JUZ = 30;

const rowsOf = (env, chatId) => all(env, 'SELECT * FROM khatma WHERE chat_id = ? ORDER BY juz', [String(chatId)]).catch(() => []);

const progress = (rows) => {
  const taken = rows.filter((r) => Number(r.user_id) > 0).length;
  const done = rows.filter((r) => Number(r.done) === 1).length;
  return { taken, done };
};

export function khatmaCard(rows) {
  const { taken, done } = progress(rows);
  const free = JUZ - taken;
  const lines = [
    '📖 <b>ختمة الجروب</b>',
    '',
    `الأجزاء: ${ar(JUZ)} · اتوزّع: ${ar(taken)} · اتقرأ: ${ar(done)} · فاضل: ${ar(free)}`,
  ];
  if (taken) {
    const list = rows.filter((r) => Number(r.user_id) > 0).map((r) => `${ar(Number(r.juz))} — ${escapeHtml(r.name || 'عضو')}${Number(r.done) === 1 ? ' ✅' : ''}`);
    lines.push('', ...list.slice(0, 30));
  }
  lines.push(
    '',
    '1. اكتب «خد» تاخد جزء من الـ٣٠',
    '2. اقرأ الجزء في وقتك',
    '3. اكتب «خلصت» تعلّمه مقروء',
    '4. لما الـ٣٠ جزء يخلصوا، الجروب ختم القرآن',
  );
  return lines.join('\n');
}

const buttons = () => ({
  inline_keyboard: [[
    { text: '📥 خد جزء', callback_data: 'kh:take' },
    { text: '✅ خلصت', callback_data: 'kh:done' },
  ]],
});

export async function startKhatma(env, chatId, user) {
  const rows = await rowsOf(env, chatId);
  if (rows.length) {
    await sendMessage(env, chatId, khatmaCard(rows), { reply_markup: buttons() });
    return true;
  }
  for (let juz = 1; juz <= JUZ; juz += 1) {
    await run(env, 'INSERT OR REPLACE INTO khatma (chat_id, juz, user_id, name, done, at) VALUES (?, ?, 0, ?, 0, ?)', [
      String(chatId), juz, '', new Date().toISOString(),
    ]).catch(() => false);
  }
  const fresh = await rowsOf(env, chatId);
  await sendMessage(
    env,
    chatId,
    `📖 <b>ختمة جديدة — ${ar(JUZ)} جزء</b>\n\n`
    + `${escapeHtml(displayName(user || {}))} فتح الختمة.\n`
    + 'كل واحد ياخد جزء: اكتب <b>«خد»</b> أو دوس الزرار — ولما تخلص اكتب <b>«خلصت»</b>.\n'
    + 'لما الـ٣٠ جزء يخلصوا، الجروب يبقى ختم القرآن كامل 🎉',
    { reply_markup: buttons() },
  );
  void fresh;
  return true;
}

/** بياخد أول جزء فاضي للعضو (أو يرجّعه لآخر جزء). */
export async function takeJuz(env, chatId, user) {
  const rows = await rowsOf(env, chatId);
  if (!rows.length) return { ok: false, reason: 'no_khatma' };
  const mine = rows.find((r) => Number(r.user_id) === Number(user.id));
  if (mine) return { ok: true, already: Number(mine.juz) };
  const free = rows.find((r) => Number(r.user_id) === 0);
  if (!free) return { ok: false, reason: 'full' };
  await run(env, 'UPDATE khatma SET user_id = ?, name = ?, at = ? WHERE chat_id = ? AND juz = ?', [
    Number(user.id), displayName(user), new Date().toISOString(), String(chatId), Number(free.juz),
  ]).catch(() => false);
  return { ok: true, juz: Number(free.juz) };
}

/** بيعلّم أجزاء العضو مقروءة. */
export async function markDone(env, chatId, user) {
  const rows = await rowsOf(env, chatId);
  const mine = rows.filter((r) => Number(r.user_id) === Number(user.id) && Number(r.done) === 0);
  if (!mine.length) return { ok: false, reason: 'nothing' };
  for (const r of mine) {
    await run(env, 'UPDATE khatma SET done = 1, at = ? WHERE chat_id = ? AND juz = ?', [new Date().toISOString(), String(chatId), Number(r.juz)]).catch(() => false);
    await addPoints(env, chatId, Number(user.id), 3, user.first_name || null).catch(() => null);
  }
  return { ok: true, juz: mine.map((r) => Number(r.juz)) };
}

async function afterChange(env, chatId) {
  const rows = await rowsOf(env, chatId);
  const { taken, done } = progress(rows);
  if (taken === JUZ && done === JUZ) {
    await sendMessage(env, chatId, `🎉 <b>الجروب ختم القرآن!</b>\n\nالـ${ar(JUZ)} جزء اتقرأوا كلهم. ربنا يتقبل 🤲`);
    await run(env, 'DELETE FROM khatma WHERE chat_id = ?', [String(chatId)]).catch(() => false);
    return;
  }
  await sendMessage(env, chatId, khatmaCard(rows), { reply_markup: buttons() });
}

export async function khatmaCallback(env, cq) {
  const data = String(cq?.data || '');
  if (!data.startsWith('kh:')) return false;
  const chatId = cq.message?.chat?.id;
  if (!chatId) return false;
  await answerCallback(env, cq.id, '');
  if (data === 'kh:take') {
    const res = await takeJuz(env, chatId, cq.from);
    if (!res.ok) {
      await answerCallback(env, cq.id, res.reason === 'no_khatma' ? 'مفيش ختمة — اكتب «الختمة»' : 'كل الأجزاء اتوزعت خلاص');
      return true;
    }
    await answerCallback(env, cq.id, res.already ? `انت واخد الجزء ${res.already}` : `خدت الجزء ${res.juz} 📖`);
    await afterChange(env, chatId);
    return true;
  }
  if (data === 'kh:done') {
    const res = await markDone(env, chatId, cq.from);
    await answerCallback(env, cq.id, res.ok ? 'ربنا يتقبل 🤲 +٣ نقط' : 'مفيش جزء متسجل باسمك');
    await afterChange(env, chatId);
    return true;
  }
  return true;
}

export async function handleKhatma(env, message, ctx = {}) {
  const chatId = message?.chat?.id;
  const user = message?.from;
  const raw = String(ctx.raw || '').trim();
  if (!chatId) return false;
  if (['الختمه', 'الختمة', 'ختمه الجروب', 'ختمة الجروب', 'ختمه', 'ختمة'].includes(raw)) {
    return startKhatma(env, chatId, user);
  }
  if (['خد', 'خد جزء', 'هات جزء'].includes(raw)) {
    const res = await takeJuz(env, chatId, user);
    if (!res.ok) {
      // 2026-12-29 · محمد: «خد» من غير ختمة مفتوحة كانت بتسكت — بقت تقول السبب.
      if (res.reason === 'no_khatma') {
        await sendMessage(env, chatId, 'مفيش ختمة مفتوحة دلوقتي — اكتب «الختمه» وابدأ واحدة.');
        return true;
      }
      await sendMessage(env, chatId, 'كل الأجزاء اتوزعت خلاص — استنى حد يخلص جزئه.');
      return true;
    }
    await sendMessage(env, chatId, res.already ? `انت واخد الجزء <b>${ar(res.already)}</b> خلاص.` : `📖 خدت الجزء <b>${ar(res.juz)}</b> — ربنا يوفقك.`);
    await afterChange(env, chatId);
    return true;
  }
  if (['خلصت', 'خلصت جزئي', 'قريت'].includes(raw)) {
    const res = await markDone(env, chatId, user);
    if (!res.ok) {
      // 2026-12-29 · «خلصت» من غير جزء مسجل كانت بتسكت.
      if (res.reason === 'nothing') {
        await sendMessage(env, chatId, 'مفيش جزء متسجل باسمك — اكتب «خد» تاخد جزء الأول.');
        return true;
      }
      if (res.reason === 'no_khatma') {
        await sendMessage(env, chatId, 'مفيش ختمة مفتوحة دلوقتي — اكتب «الختمه» وابدأ واحدة.');
        return true;
      }
      return false;
    }
    await sendMessage(env, chatId, `ربنا يتقبل 🤲 — الجزء ${res.juz.map((j) => ar(j)).join(' · ')} اتسجل مقروء (+٣ نقط).`);
    await afterChange(env, chatId);
    return true;
  }
  if (['ختمتي', 'جزئي'].includes(raw)) {
    const rows = await rowsOf(env, chatId);
    const mine = rows.filter((r) => Number(r.user_id) === Number(user.id));
    if (!mine.length) {
      await sendMessage(env, chatId, 'مفيش جزء متسجل باسمك — اكتب «خد» تاخد جزء في الختمة.');
      return true;
    }
    await sendMessage(env, chatId, `📖 أجزاءك: ${mine.map((r) => `${ar(Number(r.juz))}${Number(r.done) === 1 ? ' ✅' : ''}`).join(' · ')}`);
    return true;
  }
  return false;
}

/** توب الجروبات — ترتيب الجروبات بمجموع نقاط أعضائها. */
export async function groupsTop(env, message) {
  const chatId = message?.chat?.id;
  if (!chatId) return false;
  const rows = await all(
    env,
    'SELECT g.chat_id, g.title, COALESCE(SUM(m.points),0) AS pts, COUNT(m.user_id) AS members FROM groups g LEFT JOIN members m ON m.chat_id = g.chat_id WHERE g.active = 1 GROUP BY g.chat_id ORDER BY pts DESC LIMIT 10',
    [],
  ).catch(() => []);
  if (!rows?.length) {
    await sendMessage(env, chatId, 'مفيش جروبات متسجلة لسه.');
    return true;
  }
  const body = rows.map((r, i) => `${ar(i + 1)}. ${escapeHtml(r.title || 'جروب')} — ${ar(Number(r.pts))} نقطه · ${ar(Number(r.members))} عضو`).join('\n');
  const me = rows.findIndex((r) => String(r.chat_id) === String(chatId));
  const tail = me >= 0 ? `\n\n↳ ترتيب جروبكم: #${ar(me + 1)}` : '\n\n↳ جروبكم مش في العشرة الأوائل لسه.';
  await sendMessage(env, chatId, `🏆 <b>توب الجروبات</b>\n\n${body}${tail}`);
  return true;
}
