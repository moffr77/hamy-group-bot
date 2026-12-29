// فحص صلاحية الأدمن في جروب — مستخدم في الواجهة وفي فتح الألعاب.
import { call } from './tg.js';
import { isOwner } from './owner.js';
import { first } from './store.js';

const ADMIN_TTL_MS = 5 * 60 * 1000; // أدمن مؤكد: ٥ دقايق
const NOT_ADMIN_TTL_MS = 60 * 1000; // مش أدمن: دقيقة، عشان اللي بيترقّى يشتغل بسرعة

function cacheKey(chatId, userId) {
  return `admin:${chatId}:${userId}`;
}

// مالك البوت من D1 (config.owner:id) — يتغيّر من غير نشر، وكاش دقيقة.
let cfgOwner = { id: null, at: 0 };
async function ownerFromConfig(env) {
  if (Date.now() - cfgOwner.at < 60 * 1000) return cfgOwner.id;
  try {
    const row = await first(env, "SELECT value FROM config WHERE key = 'owner:id'");
    cfgOwner = { id: row?.value ? String(row.value) : null, at: Date.now() };
  } catch {
    cfgOwner = { id: cfgOwner.id, at: Date.now() };
  }
  return cfgOwner.id;
}

export async function isChatAdmin(env, chatId, userId) {
  if (!userId) return false;
  if (isOwner(env, userId)) return true;
  // ٢٠٢٦-١٢-٢٩ · صاحب البوت فوق كل الصلاحيات في أي جروب، حتى لو مش أدمن.
  const cfgId = await ownerFromConfig(env);
  if (cfgId && cfgId === String(userId)) return true;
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

/**
 * ترقية صاحب البوت تلقائيًا لما يدخل جروب البوت فيه أدمن.
 * 2026-12-27 · بيرجع {ok, reason} — ولو فشل بيتبعت السبب له في الخاص.
 */
export async function autoPromoteOwner(env, chatId, user) {
  const me = await call(env, 'getMe', {}).catch(() => null);
  const botId = me?.result?.id;
  if (!botId) return { ok: false, reason: 'مش عارف آيدي نفسي' };
  const self = await call(env, 'getChatMember', { chat_id: chatId, user_id: botId }).catch(() => null);
  const st = self?.result;
  if (!st || (st.status !== 'administrator' && st.status !== 'creator')) {
    return { ok: false, reason: 'أنا مش أدمن في الجروب ده، فمش قادر أرقّي حد' };
  }
  if (st.status !== 'creator' && st.can_promote_members === false) {
    return { ok: false, reason: 'مش عندي صلاحية «إضافة مشرفين» في الجروب ده' };
  }
  const rights = {
    can_change_info: true,
    can_delete_messages: true,
    can_ban_users: true,
    can_invite_users: true,
    can_pin_messages: true,
    can_promote_members: true,
    can_manage_video_chats: true,
    can_manage_topics: true,
    can_restrict_members: true,
    can_manage_chat: true,
  };
  const res = await call(env, 'promoteChatMember', { chat_id: chatId, user_id: user.id, ...rights }).catch((e) => ({ ok: false, description: String(e?.message || e) }));
  if (res?.ok === false) return { ok: false, reason: String(res.description || 'تيليجرام رفض الترقية') };
  return { ok: true };
}
