// فحص صلاحية الأدمن في جروب — مستخدم في الواجهة وفي فتح الألعاب.
import { call } from './tg.js';

const ADMIN_TTL_MS = 5 * 60 * 1000; // أدمن مؤكد: ٥ دقايق
const NOT_ADMIN_TTL_MS = 60 * 1000; // مش أدمن: دقيقة، عشان اللي بيترقّى يشتغل بسرعة

function cacheKey(chatId, userId) {
  return `admin:${chatId}:${userId}`;
}

export async function isChatAdmin(env, chatId, userId) {
  if (!userId) return false;
  if (String(userId) === String(env.OWNER_ID || 0)) return true;
  const kv = env.SETTINGS;
  const key = cacheKey(chatId, userId);
  // كاش قصير في KV: كل أمر إداري كان بيسأل تليجرام من الأول.
  if (kv?.get) {
    try {
      const raw = await kv.get(key);
      if (raw) {
        const hit = JSON.parse(raw);
        const ttl = hit.ok ? ADMIN_TTL_MS : NOT_ADMIN_TTL_MS;
        if (hit && typeof hit.at === 'number' && Date.now() - hit.at < ttl) return Boolean(hit.ok);
      }
    } catch {
      /* كاش بايظ = نسأل تليجرام زي الأول */
    }
  }
  let ok = false;
  try {
    const res = await call(env, 'getChatMember', { chat_id: chatId, user_id: userId });
    const status = res?.result?.status;
    ok = status === 'creator' || status === 'administrator';
  } catch {
    return false; // فشل شبكة: مانخزّنش حاجة، ومانفتحش صلاحية
  }
  if (kv?.put) await kv.put(key, JSON.stringify({ ok, at: Date.now() })).catch(() => {});
  return ok;
}
