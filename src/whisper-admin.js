// شاشة الهمسات للمشرفين (طلب محمد 2026-12-29): عرض · صفحات · مسح المقروء.
// الحماية في مكانين: الزرار مبيظهرش لغير المشرفين، والـcallback نفسه بيتحقق تاني.
import { first, all, run, getSettings } from './store.js';
import { sendMessage, answerCallback, editMessage, pinMessage } from './tg.js';
import { escapeHtml } from './text.js';

const PAGE = 20;
const KEEP_DAYS = 30;
const KEEP_ROWS = 500;

export function whisperListButton() {
  return { text: '📜 عرض الهمسات', callback_data: 'wa:0' };
}

/** 2026-12-30 · محمد: زرار في الجروب نفسه يفتح الهمسات بدوسة واحدة، من غير أي أمر. */
export function whisperButtonRow() {
  return [{ text: '📜 الهمسات', callback_data: 'wa:0' }];
}

/**
 * رسالة واحدة ثابتة في الجروب فيها زرار الهمسات، لأول مرة قارئ همسات يستخدم أي أمر همسة.
 * بتتثبّت من غير إشعار، ومش بتتبعت تاني في نفس الجروب (state: whisperbtn:<chat>).
 */
export async function ensureWhisperButton(env, chatId, userId) {
  const { canReadWhispers } = await import('./owner.js');
  if (!canReadWhispers(env, userId)) return false;
  const key = `whisperbtn:${chatId}`;
  const seen = await first(env, 'SELECT value FROM state WHERE key = ?', [key]).catch(() => null);
  if (seen) return false;
  const sent = await sendMessage(env, chatId, '📜 <b>الهمسات</b>\n\nدوس على الزرار ده عشان تشوف همسات الجروب — من غير ما تكتب أي أمر.', {
    reply_markup: { inline_keyboard: [whisperButtonRow()] },
  }).catch(() => null);
  const mid = sent?.result?.message_id;
  const pin = mid ? await pinMessage(env, chatId, mid, false).catch((e) => ({ ok: false, error: String(e).slice(0, 80) })) : null;
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [
    key, String(mid || 1), new Date().toISOString(),
  ]).catch(() => {});
  return { ok: Boolean(mid), message_id: mid || null, pinned: Boolean(pin?.ok), pin_error: pin?.error || pin?.description || null };
}

function whenLabel(iso) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `قبل ${hrs} ساعة`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'امبارح' : `قبل ${days} يوم`;
}

/** آخر همسات الجروب في صفحة واحدة + أزرار التنقل والمسح. */
export async function whisperScreen(env, chatId, page = 0) {
  const total = Number((await first(env, 'SELECT COUNT(*) AS n FROM whispers WHERE chat_id = ?', [chatId]).catch(() => null))?.n || 0);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const p = Math.min(Math.max(0, Number(page) || 0), pages - 1);
  const rows = await all(
    env,
    'SELECT id, from_id, to_id, body, to_name, created_at, opened_at FROM whispers WHERE chat_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
    [chatId, PAGE, p * PAGE],
  ).catch(() => []);
  const head = `<b>📜 همسات الجروب</b> — ${total} همسة${pages > 1 ? ` · صفحة ${p + 1} من ${pages}` : ''}`;
  const lines = rows.length
    ? rows.map((r, i) => {
      const n = p * PAGE + i + 1;
      const open = r.opened_at ? '📖' : '🕯';
      return `${n}. ${open} من <code>${r.from_id}</code> لـ <b>${escapeHtml(r.to_name || String(r.to_id))}</b> · ${whenLabel(r.created_at)}\n   «${escapeHtml(String(r.body || '').slice(0, 120))}»`;
    }).join('\n')
    : 'مفيش همسات متسجلة في الجروب ده.';
  const kb = [];
  const nav = [];
  if (p > 0) nav.push({ text: '⬅️ الأحدث', callback_data: `wa:${p - 1}` });
  if (p < pages - 1) nav.push({ text: 'الأقدم ➡️', callback_data: `wa:${p + 1}` });
  if (nav.length) kb.push(nav);
  kb.push([{ text: '🧹 مسح المقروء', callback_data: 'wa:clear' }]);
  return { text: `${head}\n\n${lines}`, keyboard: { inline_keyboard: kb } };
}

/** يقص الهمسات القديمة: أقدم من ٣٠ يوم أو بعد أول ٥٠٠ في الجروب. */
export async function trimWhispers(env, chatId) {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await run(env, 'DELETE FROM whispers WHERE chat_id = ? AND created_at < ?', [chatId, cutoff]).catch(() => null);
  await run(
    env,
    'DELETE FROM whispers WHERE chat_id = ? AND id NOT IN (SELECT id FROM whispers WHERE chat_id = ? ORDER BY created_at DESC LIMIT ?)',
    [chatId, chatId, KEEP_ROWS],
  ).catch(() => null);
}

// 2026-12-29 · محمد: شاشة الهمسات لصاحب البوت بس — مش لكل المشرفين.
// 2026-12-30 · بقى فيه صلاحية قراءة همسات منفصلة (whisper_reader) لآيديهات محددة،
// من غير ما حد منهم يبقى أدمن.
async function isAdminHere(env, chatId, userId) {
  const { canReadWhispers } = await import('./owner.js');
  return canReadWhispers(env, userId);
}

/**
 * 2026-12-30 · محمد: الشاشة في الجروب كانت بتسرّب همسات ناس تانية (زرار مثبّت في جروب ١٥٩٤ عضو).
 * القاعدة: قارئ في جروب ⇒ الشاشة في خاصه، والجروب مفيش فيه أي رسالة.
 * لو الخاص مقفول: رسالة واحدة قصيرة في الجروب من غير أي همسة.
 */
export async function deliverToReader(env, chatId, userId, screen, isGroup) {
  if (!isGroup) {
    return sendMessage(env, chatId, screen.text, { reply_markup: screen.keyboard }).catch(() => null);
  }
  const dm = await sendMessage(env, userId, screen.text, { reply_markup: screen.keyboard }).catch(() => null);
  if (dm?.ok) return dm;
  return sendMessage(env, chatId, 'ابعتلي رسالة في الخاص الأول عشان أقدر أبعتلك الهمسات.', {}).catch(() => null);
}

/** كل ضغطات wa:* — التحقق من المشرف هنا، مش في الزرار بس. */
export async function handleWhisperAdmin(env, cb, arg) {
  const chatId = cb.message?.chat?.id;
  const user = cb.from || {};
  if (!chatId) return { ok: true };
  const isGroup = cb.message?.chat?.type !== 'private';
  if (!(await isAdminHere(env, chatId, user.id))) {
    await answerCallback(env, cb.id, 'مش متاح');
    return { ok: true };
  }
  if (arg === 'clear') {
    const before = Number((await first(env, "SELECT COUNT(*) AS n FROM whispers WHERE chat_id = ? AND opened_at IS NOT NULL", [chatId]).catch(() => null))?.n || 0);
    await run(env, 'DELETE FROM whispers WHERE chat_id = ? AND opened_at IS NOT NULL', [chatId]).catch(() => null);
    await answerCallback(env, cb.id, before ? `اتمسح ${before} همسة مقروءة` : 'مفيش همسات مقروءة');
    const screen = await whisperScreen(env, chatId, 0);
    const mid = cb.message?.message_id;
    if (isGroup) {
      await deliverToReader(env, chatId, user.id, screen, true);
      return { ok: true };
    }
    if (mid) await editMessage(env, chatId, mid, screen.text, { reply_markup: screen.keyboard }).catch(() => null);
    return { ok: true };
  }
  if (arg.startsWith('one:')) {
    const row = await first(env, 'SELECT * FROM whispers WHERE id = ? AND chat_id = ?', [arg.slice(4), chatId]).catch(() => null);
    if (!row) return answerCallback(env, cb.id, 'الهمسة مش موجودة').then(() => ({ ok: true }));
    const one = `🤫 <b>همسة</b> من <code>${row.from_id}</code> لـ <b>${escapeHtml(row.to_name || String(row.to_id))}</b> · ${whenLabel(row.created_at)}\n\n«${escapeHtml(String(row.body || ''))}»`;
    if (isGroup) {
      const dm = await sendMessage(env, user.id, one).catch(() => null);
      if (!dm?.ok) await sendMessage(env, chatId, 'ابعتلي رسالة في الخاص الأول عشان أقدر أبعتلك الهمسات.', {}).catch(() => null);
      return answerCallback(env, cb.id, 'في الخاص').then(() => ({ ok: true }));
    }
    await sendMessage(env, chatId, one);
    return answerCallback(env, cb.id, 'اتفضل').then(() => ({ ok: true }));
  }
  const screen = await whisperScreen(env, chatId, Number(arg) || 0);
  const mid = cb.message?.message_id;
  if (isGroup) {
    await deliverToReader(env, chatId, user.id, screen, true);
    await answerCallback(env, cb.id, 'في الخاص');
    return { ok: true };
  }
  if (mid) await editMessage(env, chatId, mid, screen.text, { reply_markup: screen.keyboard }).catch(() => null);
  else await sendMessage(env, chatId, screen.text, { reply_markup: screen.keyboard });
  await answerCallback(env, cb.id, '');
  return { ok: true };
}

export async function whispersEnabled(env, chatId) {
  const s = await getSettings(env, chatId).catch(() => null);
  return Boolean(s?.whisper?.enabled);
}
