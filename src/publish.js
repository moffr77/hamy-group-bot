// النشر المجدول على القناة: طابور في D1، والكرون بيبعت اللي ميعاده جه.
// القرار من السجل مش من الذاكرة — إعادة تشغيل الوركر مش بتنشر حاجة مرتين.
import { sendMessage, call } from './tg.js';
import { uploadVideo } from './video.js';
import { all, first, run } from './store.js';

const CHANNEL = '-1005890976345'; // حبر على ورق
const MAX_ATTEMPTS = 3;

/** بيضيف بوست للطابور. dueAt = ISO، أو Date. */
export async function enqueuePost(env, text, dueAt, { chatId = CHANNEL, key = null, videoUrl = null, caption = null } = {}) {
  const due = dueAt instanceof Date ? dueAt.toISOString() : String(dueAt);
  const at = new Date(due);
  if (Number.isNaN(at.getTime())) return { ok: false, error: 'تاريخ غير مفهوم' };
  if (key) {
    const seen = await first(env, 'SELECT id FROM posts WHERE key = ?', [key]);
    if (seen) return { ok: true, duplicate: true, id: seen.id };
  }
  await run(
    env,
    'INSERT INTO posts (chat_id, body, key, due_at, created_at, video_url, caption) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [String(chatId), String(text || ''), key, due, new Date().toISOString(), videoUrl, caption],
  );
  const row = await first(env, 'SELECT id FROM posts WHERE chat_id = ? AND due_at = ? ORDER BY id DESC LIMIT 1', [String(chatId), due]);
  return { ok: true, id: row?.id || null };
}

/** البوستات اللي ميعادها جه ولسه ما اتبعتتش. */
export async function duePosts(env, now = new Date()) {
  return all(
    env,
    `SELECT id, chat_id, body, due_at, video_url, caption, file_id FROM posts
      WHERE sent_at IS NULL AND error IS NULL AND due_at <= ?
      ORDER BY due_at ASC LIMIT 10`,
    [now.toISOString()],
  );
}

// 2027-01-02 · بوست اتأخر ساعات مايتنشرش متأخر. في ١ يناير القراءة اتقفلت ٧:٥٦م
// وبوست ٩:٣٠م فضل في الطابور، وأول ما القراءة ترجع كان هيطلع ٢ص — بوست قرآن
// الساعة ٢ الفجر على قناة ميعادها ٧:٣٠ و٩:٣٠. الحد من `post_max_late_minutes`
// في config (افتراضي ٦٠ دقيقة)؛ اللي يعديه بيتقفل بسبب ظاهر في /health، مش يتنشر.
const LATE_LIMIT_MINUTES = 60;

async function lateLimitMinutes(env) {
  const row = await first(env, "SELECT value FROM config WHERE key = 'post_max_late_minutes'").catch(() => null);
  const n = Number(row?.value);
  return Number.isFinite(n) && n > 0 ? n : LATE_LIMIT_MINUTES;
}

/** بيبعت اللي ميعاده جه. بيرجع [{id, ok, message_id, error}]. */
export async function sendDue(env, now = new Date()) {
  const rows = await duePosts(env, now);
  const out = [];
  const nowIso = now.toISOString();
  const lateLimit = rows.length ? await lateLimitMinutes(env) : LATE_LIMIT_MINUTES;
  for (const row of rows) {
    // متأخر أوي = فات وقته. يتقفل بسببه، ومايتنشرش في وقت غلط.
    const lateMin = Math.round((now.getTime() - Date.parse(row.due_at)) / 60000);
    if (Number.isFinite(lateMin) && lateMin > lateLimit) {
      const reason = `late: ${lateMin} min (حد ${lateLimit})`;
      await run(env, 'UPDATE posts SET error = ? WHERE id = ? AND sent_at IS NULL AND error IS NULL', [reason, row.id]);
      out.push({ id: row.id, ok: false, error: reason, skipped: true });
      continue;
    }
    // استلام ذري: أول عملية بس هي اللي بتغيّر due_at، فلو الكرون اشتغل مرتين في نفس
    // الدقيقة (تريجر الدقيقة + تريجر العشر دقايق) البوست مش بيتبعت مرتين.
    const claimUntil = new Date(now.getTime() + 5 * 60 * 1000).toISOString();
    const claim = await run(
      env,
      'UPDATE posts SET due_at = ? WHERE id = ? AND sent_at IS NULL AND error IS NULL AND due_at <= ?',
      [claimUntil, row.id, nowIso],
    );
    const won = claim === true || (claim && claim.meta && claim.meta.changes === 1);
    if (!won) continue;
    // فيديو = رفع multipart حقيقي (حد ٥٠ ميجا)؛ نص = sendMessage عادي.
    let res;
    if (row.file_id) {
      // الفيديو متخزّن عند تيليجرام نفسها (file_id) — مفيش تنزيل من نت ولا لينك يقع.
      res = await call(env, 'sendVideo', {
        chat_id: row.chat_id,
        video: row.file_id,
        ...(row.caption ? { caption: row.caption } : {}),
        supports_streaming: true,
      });
    } else if (row.video_url) {
      const up = await uploadVideo(env, row.chat_id, row.video_url, { caption: row.caption || '' });
      res = up.ok
        ? { ok: true, result: { message_id: up.message_id } }
        : { ok: false, error: `video_${up.step || 'upload'}${up.description ? `: ${up.description}` : ''}` };
    } else {
      res = await sendMessage(env, row.chat_id, row.body, {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });
    }
    if (res?.ok) {
      // due_at بيرجع لميعاده الأصلي بعد النجاح: الحجز المؤقت بتاع الاستلام الذري
      // ميفضلش في السجل، فيبان في الطابور إن البوست اتبعت في وقته بالظبط.
      await run(env, 'UPDATE posts SET sent_at = ?, message_id = ?, due_at = ? WHERE id = ?', [
        new Date().toISOString(), res.result?.message_id || null, row.due_at, row.id,
      ]);
      out.push({ id: row.id, ok: true, message_id: res.result?.message_id || null });
    } else {
      // فشل: ٣ محاولات وبعدين يتقفل — مش محاولة للأبد ومش مرة واحدة كمان.
      const reason = String(res?.error || 'unknown').slice(0, 200);
      await run(env, 'UPDATE posts SET attempts = attempts + 1 WHERE id = ?', [row.id]);
      const row2 = await first(env, 'SELECT attempts FROM posts WHERE id = ?', [row.id]);
      const tries = Number(row2?.attempts || 1);
      if (tries >= MAX_ATTEMPTS) {
        await run(env, 'UPDATE posts SET error = ? WHERE id = ?', [reason, row.id]);
        out.push({ id: row.id, ok: false, error: reason, attempts: tries, closed: true });
      } else {
        // محاولة تانية بعد دقيقتين، والتالتة بعد ٤ — مش كل دقيقة على نفس البوست.
        const next = new Date(Date.now() + tries * 2 * 60 * 1000).toISOString();
        await run(env, 'UPDATE posts SET due_at = ? WHERE id = ?', [next, row.id]);
        out.push({ id: row.id, ok: false, error: reason, attempts: tries, retry_at: next });
      }
    }
  }
  return out;
}

/**
 * تغذية يومية اختيارية من URL. المفتاح `daily_feed_url` في config:
 * فاضي أو مش موجود = المهمة معطّلة تمامًا.
 * شكل الـJSON: { "id": "...", "body": "...", "at": "2026-12-27T07:30:00+02:00" }
 * أو مصفوفة من نفس الشكل.
 */
export async function feedTask(env) {
  const cfg = await first(env, "SELECT value FROM config WHERE key = 'daily_feed_url'").catch(() => null);
  const url = String(cfg?.value || '').trim();
  if (!/^https?:\/\//i.test(url)) return { ok: true, skipped: 'off' };
  const res = await fetch(url, { headers: { accept: 'application/json' } }).catch(() => null);
  if (!res || !res.ok) return { ok: false, error: `feed_${res ? res.status : 'network'}` };
  let data;
  try { data = await res.json(); } catch { return { ok: false, error: 'feed_bad_json' }; }
  const list = Array.isArray(data) ? data : [data];
  let added = 0;
  for (const item of list) {
    if (!item?.body) continue;
    const key = String(item.id || `${item.body.slice(0, 40)}@${item.at || ''}`);
    const r = await enqueuePost(env, item.body, item.at || new Date().toISOString(), { key });
    if (r.ok && !r.duplicate) added += 1;
  }
  return { ok: true, added };
}

/** جدولة باكدج جاهز: [{text, at}] */
export async function enqueuePackage(env, items, { chatId = CHANNEL } = {}) {
  const out = [];
  for (const item of items || []) {
    const r = await enqueuePost(env, item.text, item.at, { chatId, key: item.key || null });
    out.push({ ...r, at: item.at });
  }
  return out;
}
