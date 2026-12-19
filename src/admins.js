// فحص صلاحية الأدمن في جروب — مستخدم في الواجهة وفي فتح الألعاب.
import { call } from './tg.js';

export async function isChatAdmin(env, chatId, userId) {
  if (!userId) return false;
  if (String(userId) === String(env.OWNER_ID || 0)) return true;
  try {
    const res = await call(env, 'getChatMember', { chat_id: chatId, user_id: userId });
    const status = res?.result?.status;
    return status === 'creator' || status === 'administrator';
  } catch {
    return false;
  }
}
