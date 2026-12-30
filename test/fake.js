// Test harness: a real SQLite database behind a D1-shaped shim, a KV shim,
// and a fetch stub that records every Telegram call instead of sending it.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const schema = fs.readFileSync(fileURLToPath(new URL('../schema.sql', import.meta.url)), 'utf8');

export function makeEnv({ maxGroups = 70, owner = 1, admins = [], channel = null, subscribers = [], channels = null } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);

  const kv = new Map();
  const calls = [];

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    // صور الكروت: ويكيبيديا + الـproxy اللي بيشوّشها. الاختبار مش بينزّل صور حقيقية.
    if (u.includes('wikipedia.org')) {
      return {
        ok: true,
        json: async () => ({
          type: 'standard',
          thumbnail: { source: 'https://upload.wikimedia.org/fake.jpg/330px-fake.jpg' },
          query: { search: [{ title: 'اسم' }] },
        }),
      };
    }
    if (u.includes('wsrv.nl')) return { ok: true, arrayBuffer: async () => new ArrayBuffer(2048), json: async () => ({}) };
    const method = String(url).split('/').pop();
    let body = {};
    if (init.body && typeof init.body.entries === 'function') {
      for (const [key, value] of init.body.entries()) {
        body[key] = typeof value === 'string' ? value : { blob: true, size: value.size, type: value.type };
      }
    } else if (init.body) {
      body = JSON.parse(init.body);
    }
    calls.push({ method, body });

    // حقن خطأ تيليجرام: env.__fail = { method: 'description' }
    const fail = globalThis.__fail && globalThis.__fail[method];
    if (fail) {
      return { ok: true, json: async () => ({ ok: false, error_code: 400, description: fail }) };
    }

    let result = true;
    if (method === 'getChatMember') {
      let status = body.user_id === owner ? 'creator' : admins.includes(body.user_id) ? 'administrator' : 'member';
      // البوت نفسه: أدمن افتراضيًا زي الواقع — الاختبار يقدر يغيّرها بـ globalThis.__botStatus
      if (body.user_id === 42) status = globalThis.__botStatus || 'administrator';
      // قناة الاشتراك: اللي مش في subscribers بيتعامل إنه مشتركش (left)
      if (channel && String(body.chat_id) === String(channel)) {
        status = subscribers.includes(body.user_id) ? 'member' : 'left';
      }
      // أكتر من قناة اشتراك: { '-100...': [user ids subscribed] }
      if (channels && Object.prototype.hasOwnProperty.call(channels, String(body.chat_id))) {
        status = (channels[String(body.chat_id)] || []).includes(body.user_id) ? 'member' : 'left';
      }
      result = { status, can_restrict_members: status === 'creator' || status === 'administrator', can_promote_members: status === 'creator' || status === 'administrator', user: { id: body.user_id, first_name: 'اسم' + body.user_id } };
    } else if (method === 'getChatAdministrators') {
      // 2026-12-29 · المشرفين اللي تيليجرام بيرجّعهم: الاختبار بيحطهم في __chatAdmins.
      result = globalThis.__chatAdmins ?? [
        { status: 'creator', user: { id: owner, first_name: 'u' + owner } },
        { status: 'administrator', can_promote_members: true, can_change_info: true, can_manage_chat: true, user: { id: admins[0] || 2, first_name: 'u' + (admins[0] || 2) } },
      ];
    } else if (method === 'getChatMemberCount') {
      result = 137;
    } else if (method === 'getChat') {
      result = {
        username: channel && String(body.chat_id) === String(channel) ? 'cyborg_source' : undefined,
        id: body.chat_id,
        type: 'supergroup',
        title: 'احا',
        permissions: {
          can_send_messages: true,
          can_send_audios: true,
          can_send_documents: true,
          can_send_photos: true,
          can_send_videos: true,
          can_send_polls: true,
          can_send_other_messages: true,
          can_add_web_page_previews: true,
          can_change_info: false,
          can_invite_users: true,
          can_pin_messages: true,
        },
      };
    } else if (method === 'getUserProfilePhotos') {
      result = globalThis.__noPhoto
        ? { total_count: 0, photos: [] }
        : { total_count: 1, photos: [[{ file_id: 'small-' + body.user_id }, { file_id: 'big-' + body.user_id }]] };
    } else if (method === 'getWebhookInfo') {
      result = {
        url: globalThis.__hookUrl ?? 'https://bot.test/',
        pending_update_count: 0,
        has_custom_certificate: false,
      };
    } else if (method === 'getFile') {
      result = { file_id: body.file_id, file_path: 'photos/file_1.jpg', file_size: 3 };
    } else if (method === 'getMe') {
      result = { id: 42, username: 'HamyGroupBot', is_bot: true };
    } else if (method === 'sendMessage') {
      // 2026-12-30 · محاكاة 429: globalThis.__tg429 = عدد الثواني المطلوب استناؤها.
      if (globalThis.__tg429) {
        return { ok: true, json: async () => ({ ok: false, error_code: 429, description: 'Too Many Requests: retry after ' + globalThis.__tg429, parameters: { retry_after: globalThis.__tg429 } }) };
      }
      result = { message_id: 1000 + calls.length, chat: { id: body.chat_id } };
    } else if (method === 'sendPoll') {
      result = { message_id: 3000 + calls.length, chat: { id: body.chat_id }, poll: { id: 'poll-' + calls.length, question: body.question, options: body.options } };
    } else if (method === 'sendPhoto') {
      result = {
        message_id: 2000 + calls.length,
        chat: { id: body.chat_id },
        photo: [{ file_id: 'small-' + body.chat_id }, { file_id: 'file-' + body.chat_id }],
      };
    }
    // تحميل ملف من تيليجرام (مانع الإباحي بيقرا بايتات الصورة)
    // 2026-12-30 · محاكاة فشل طريقة معيّنة: globalThis.__tgFailMethod + __tgFailReason.
  if (globalThis.__tgFailMethod && method === globalThis.__tgFailMethod) {
    return { ok: true, json: async () => ({ ok: false, error_code: 400, description: globalThis.__tgFailReason || 'Bad Request: CHAT_ADMIN_INVITE_REQUIRED' }) };
  }
  if (method === 'createChatInviteLink' && globalThis.__tgInvite) {
    result = { invite_link: globalThis.__tgInvite };
  }
  const response = { ok: true, json: async () => ({ ok: true, result }) };
    response.arrayBuffer = async () => new Uint8Array([1, 2, 3]).buffer;
    return response;
  };

  const prepare = (sql) => ({
    bind: (...args) => ({
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => {
        const info = db.prepare(sql).run(...args);
        return { success: true, meta: { changes: Number(info.changes) || 0 } };
      },
    }),
  });

  const env = {
    BOT_TOKEN: 'test-token',
    MAX_GROUPS: String(maxGroups),
    DEGRADE_AT: '0.8',
    OWNER_ID: String(owner),
    SETUP_KEY: 'setup-key',
    DB: {
      prepare,
      // زي D1 الحقيقي: مجموعة استعلامات/كتابات في رحلة واحدة، وكل عنصر بيرجع
      // { results: [...] } — نفس شكل رد D1 بالظبط (الاختبارات بتقرا results[0]).
      batch: async (stmts) => Promise.all(stmts.map(async (st) => {
        const out = await st.all();
        return { results: (out && out.results) || [], success: true };
      })),
    },
    SETTINGS: {
      get: async (key, type) => {
        const value = kv.get(key);
        if (value == null) return null;
        return type === 'json' ? JSON.parse(value) : value;
      },
      put: async (key, value) => {
        kv.set(key, value);
      },
    },
  };

  return { env, calls, db, kv };
}

let counter = 0;
export function uniqueChat() {
  counter += 1;
  return -100000 - counter;
}

export function sent(calls, method) {
  return calls.filter((c) => c.method === method);
}

export function textOf(call) {
  return call?.body?.text || '';
}
