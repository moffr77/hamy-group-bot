// سجل رسايل البوت نفسه: عشان نقدر نمسحها بأمر إداري (طلب محمد 2026-12-29).
// التخزين في جدول state بمفتاح botmsgs:<chat_id> — JSON لآخر ٣٠٠ رسالة (id + وقت).
const CAP = 300;
const TTL_MS = 48 * 60 * 60 * 1000;

const key = (chatId) => `botmsgs:${chatId}`;

async function readList(env, chatId) {
  const row = await env.DB.prepare('SELECT value FROM state WHERE key = ?').bind(key(chatId)).first().catch(() => null);
  if (!row?.value) return [];
  try {
    const arr = JSON.parse(row.value);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function writeList(env, chatId, list) {
  const now = new Date().toISOString();
  await env.DB.prepare('INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(key(chatId), JSON.stringify(list.slice(-CAP)), now)
    .run()
    .catch(() => false);
}

// 2026-12-30 · محمد: كل رسالة بوت كانت بتدفع قراءة + كتابة لقايمة JSON واحدة
// (رحلتين شبكة لكل رد). بقى سطر واحد لكل رسالة بمفتاحها = كتابة واحدة بس.
const one = (chatId, messageId) => `botmsg:${chatId}:${messageId}`;

/** بيتنادى بعد أي رسالة بوت في جروب — كتابة واحدة، من غير قراءة. */
export async function logBotMessage(env, chatId, messageId, text = '') {
  if (!chatId || !messageId || Number(chatId) > 0) return false;
  const clean = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  const body = JSON.stringify({ id: Number(messageId), at: Date.now(), t: clean });
  return env.DB.prepare('INSERT OR REPLACE INTO state (key, value, updated_at) VALUES (?, ?, ?)')
    .bind(one(chatId, messageId), body, new Date().toISOString())
    .run()
    .then(() => true)
    .catch(() => false);
}

/** رسايل البوت في الجروب ده خلال آخر `hours` ساعة. */
export async function botMessages(env, chatId, hours = 48) {
  const cutoff = Date.now() - hours * 60 * 60 * 1000;
  // الشكل القديم (قايمة واحدة) لسه بيتقرا، عشان اللي متسجل قبل التغيير مايضيعش.
  const legacy = await readList(env, chatId);
  const rows = await env.DB.prepare('SELECT value FROM state WHERE key LIKE ?')
    .bind(`botmsg:${chatId}:%`)
    .all()
    .then((r) => r?.results || [])
    .catch(() => []);
  const list = [...legacy];
  for (const row of rows) {
    try {
      const item = JSON.parse(row.value);
      if (item && Number(item.id) > 0) list.push(item);
    } catch {
      // سطر بايظ مايوقفش القراءة
    }
  }
  return list.filter((x) => Number(x.at) >= cutoff && Number(x.id) > 0).sort((a, b) => a.id - b.id);
}

/** بيمسح رسايل البوت في الجروب. بيرجع { tried, deleted }. */
export async function deleteBotMessages(env, chatId, hours = 48) {
  const { deleteMessage } = await import('./tg.js');
  const list = await botMessages(env, chatId, hours);
  let deleted = 0;
  for (const item of list) {
    const res = await deleteMessage(env, chatId, item.id).catch(() => ({ ok: false }));
    if (res?.ok) deleted += 1;
  }
  // اللي فشل (أقدم من ٤٨ ساعة أو اتمسح قبل كده) بيتشال من السجل برضه
  await writeList(env, chatId, []);
  // 2026-12-30 · السجل بقى سطر لكل رسالة — بنمسح سطوره كمان.
  await env.DB.prepare('DELETE FROM state WHERE key LIKE ?').bind(`botmsg:${chatId}:%`).run().catch(() => false);
  return { tried: list.length, deleted };
}

export const BOT_LOG_TTL_MS = TTL_MS;
