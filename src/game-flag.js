// 2026-12-29 · مفتاح واحد: «فيه لعبة مفتوحة في الجروب ده؟» — عشان منسألش كل لعبة
// عن حالتها في كل رسالة (كان ٢٧ استعلام D1 للرسالة العادية في جروب كبير).
import { first, forgetState, prefetchedRow, run, stateValue } from './store.js';

const TTL_MS = 30 * 60 * 1000;
const key = (chatId) => `gameopen:${chatId}`;

export async function markGameOpen(env, chatId, ttl = TTL_MS) {
  if (!chatId) return false;
  forgetState(env, key(chatId)); // القيمة اتغيرت — الكاش القديم مايتقراش
  const until = String(Date.now() + ttl);
  return run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [key(chatId), until, new Date().toISOString()]).catch(() => false);
}

export async function clearGameOpen(env, chatId) {
  if (!chatId) return false;
  forgetState(env, key(chatId));
  return run(env, 'DELETE FROM state WHERE key = ?', [key(chatId)]).catch(() => false);
}

export async function gameOpen(env, chatId) {
  if (!chatId) return false;
  const value = await stateValue(env, key(chatId)).catch(() => null);
  return Number(value || 0) > Date.now();
}

/**
 * 2026-12-29 · استعلام واحد بدل أربعة: هل فيه أي حالة لعبة/كارت شغالة في الجروب؟
 * (celeb · riddle · deen · card_drops) — الرسالة العادية بقت تدفع استعلام واحد بدل ٤.
 */
export async function anyChatState(env, chatId) {
  if (!chatId) return 0;
  const cached = prefetchedRow(env, 'games');
  const row = cached !== undefined ? cached : await first(
    env,
    `SELECT (SELECT COUNT(*) FROM celeb_games WHERE chat_id = ?)
          + (SELECT COUNT(*) FROM riddle_games WHERE chat_id = ?)
          + (SELECT COUNT(*) FROM deen_games WHERE chat_id = ?)
          + (SELECT COUNT(*) FROM card_drops WHERE chat_id = ? AND closed_at IS NULL AND expires_at > ?) AS n`,
    [String(chatId), String(chatId), String(chatId), String(chatId), new Date().toISOString()],
  ).catch(() => null);
  if (!row) return 1; // الاستعلام فشل ⇒ نكمّل زي الأول، مش نسكت
  return Number(row.n || 0);
}
