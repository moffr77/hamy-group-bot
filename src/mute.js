// جروبات مكتومة: البوت ميردش فيها خالص — لا أوامر ولا ألعاب ولا سلام.
// 2026-12-29 · طلب محمد: وقّف الردود في «Out of Office» لحد ما يقول.
// تقدر تقفل/تفتح أي جروب من غير نشر: صف في جدول state بمفتاح mute:<chat_id> وقيمة 1 أو 0.
import { stateValue } from './store.js';

// 2026-12-29 · محمد طلب فك الكتم عن Out of Office: القايمة فاضية دلوقتي، والآلية موجودة
// (زود الـchat_id هنا أو اكتب mute:<chat_id> = 1 في state لو احتجت تكتم جروب تاني).
export const MUTED_CHATS = new Set();

export async function isMutedChat(env, chatId) {
  const id = String(chatId ?? '');
  if (!id) return false;
  if (MUTED_CHATS.has(id)) return true;
  // 2026-12-30 · من كاش الطلب لو اتجاب في الدفعة الأولى (استعلام واحد للرسالة كلها).
  const value = await stateValue(env, `mute:${id}`).catch(() => null);
  return String(value || '') === '1';
}
