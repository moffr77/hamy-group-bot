// جروبات مكتومة: البوت ميردش فيها خالص — لا أوامر ولا ألعاب ولا سلام.
// 2026-12-29 · طلب محمد: وقّف الردود في «Out of Office» لحد ما يقول.
// تقدر تقفل/تفتح أي جروب من غير نشر: صف في جدول state بمفتاح mute:<chat_id> وقيمة 1 أو 0.
import { first } from './store.js';

export const MUTED_CHATS = new Set(['-1004289912888']);

export async function isMutedChat(env, chatId) {
  const id = String(chatId ?? '');
  if (!id) return false;
  if (MUTED_CHATS.has(id)) return true;
  const row = await first(env, 'SELECT value FROM state WHERE key = ?', [`mute:${id}`]).catch(() => null);
  return String(row?.value || '') === '1';
}
