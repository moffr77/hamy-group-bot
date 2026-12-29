// «يوت» — بحث بره الرانر، وتنزيل على GitHub Actions (مجاني)، والبوت بيبعت الملف.
// المسار: الأمر → بحث (يوتيوب/إنفيديوس/دَك دَك جو) → ملف طلب في الريبو → workflow
// بينزّل ويرفع الصوت على release → البوت بيقرا audio-done/<id>.json ويبعته.
import { all, first, run } from './store.js';
import { sendAudio, sendMessage } from './tg.js';

const REPO = 'moffr77/hamy-group-bot';
const RAW = `https://raw.githubusercontent.com/${REPO}/main`;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122 Safari/537.36';
export const JOB_TIMEOUT_MS = 10 * 60 * 1000;
// أول ما نستنى أكتر من كده، بنطمّن العضو إنها شغالة — بدل ما نسكت ونقوله فشلت.
export const JOB_NOTICE_MS = 60 * 1000;
const SEARCH_TIMEOUT_MS = 8000;

// إنفيديوس: بنجربهم بالترتيب، وأول واحد يرد بنتيجة صح بيكسب. لو كله وقع، فيه بديل بعده.
export const INVIDIOUS = [
  'https://invidious.nerdvpn.de',
  'https://inv.nadeko.net',
  'https://iv.melmac.space',
  'https://invidious.f5.si',
];

const VIDEO_ID = /"videoId":"([A-Za-z0-9_-]{11})"/;

async function fetchText(url, ms = SEARCH_TIMEOUT_MS) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/json' }, signal: AbortSignal.timeout(ms) }).catch(() => null);
  if (!res || !res.ok) return null;
  return res.text().catch(() => null);
}

/** يوتيوب نفسه: صفحة النتائج وفيها أول videoId. */
export async function searchYoutube(query) {
  const html = await fetchText(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=ar`);
  if (!html) return null;
  const hit = html.match(VIDEO_ID);
  return hit ? `https://www.youtube.com/watch?v=${hit[1]}` : null;
}

/** إنفيديوس: JSON فيه أول نتيجة. */
export async function searchInvidious(query, hosts = INVIDIOUS) {
  for (const host of hosts) {
    const body = await fetchText(`${host}/api/v1/search?q=${encodeURIComponent(query)}&type=video`, 6000);
    if (!body) continue;
    try {
      const list = JSON.parse(body);
      const first = Array.isArray(list) ? list.find((v) => v?.videoId) : null;
      if (first) return `https://www.youtube.com/watch?v=${first.videoId}`;
    } catch {
      /* رد مش JSON = نكمل على اللي بعده */
    }
  }
  return null;
}

/** دَك دَك جو html: أول لينك يوتيوب في النتايج. */
export async function searchDuckDuckGo(query) {
  const html = await fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent('site:youtube.com/watch ' + query)}`);
  if (!html) return null;
  const hit = html.match(/youtube\.com%2Fwatch%3Fv%3D([A-Za-z0-9_-]{11})/) || html.match(/youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})/);
  return hit ? `https://www.youtube.com/watch?v=${hit[1]}` : null;
}

/** اسم أو لينك → لينك يوتيوب. بيرجع {url, via} أو null. */
export async function resolveVideo(query) {
  const q = String(query || '').trim();
  if (!q) return null;
  if (/^https?:\/\//i.test(q)) return { url: q, via: 'link' };
  const yt = await searchYoutube(q);
  if (yt) return { url: yt, via: 'youtube' };
  const inv = await searchInvidious(q);
  if (inv) return { url: inv, via: 'invidious' };
  const ddg = await searchDuckDuckGo(q);
  if (ddg) return { url: ddg, via: 'duckduckgo' };
  return null;
}

async function gh(env, path, init = {}) {
  const token = env.GITHUB_DL_TOKEN;
  if (!token) return null;
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'user-agent': UA,
      ...(init.headers || {}),
    },
  }).catch(() => null);
  return res;
}

/** بيكتب ملف الطلب في الريبو — الـpush ده اللي بيشغّل الـworkflow. */
export async function writeRequest(env, id, payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64');
  const res = await gh(env, `/contents/audio-requests/${id}.json`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: `audio: طلب ${id}`, content: body }),
  });
  return Boolean(res?.ok);
}

/** بيقرا نتيجة الـworkflow من raw (الريبو عام، مفيش توكن). */
export async function readDone(id) {
  const res = await fetch(`${RAW}/audio-done/${id}.json?t=${Date.now()}`, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res || !res.ok) return null;
  return res.json().catch(() => null);
}

export async function newJob(env, { chatId, userId, query }) {
  const id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const at = new Date().toISOString();
  await run(env, 'INSERT INTO audio_jobs (id, chat_id, user_id, query, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [id, String(chatId), userId ?? null, String(query).slice(0, 120), 'pending', at, at]);
  return id;
}

/** بيدوّر على الطلبات الجاهزة ويبعت الأغاني، وبيقفل اللي عدّى ٣ دقايق. */
export async function pollAudioJobs(env, now = new Date()) {
  const rows = await all(env, "SELECT id, chat_id, user_id, query, created_at, status FROM audio_jobs WHERE status IN ('pending', 'working') ORDER BY created_at ASC LIMIT 10").catch(() => []);
  const out = [];
  for (const job of rows || []) {
    const age = now.getTime() - new Date(job.created_at).getTime();
    const done = await readDone(job.id);
    if (done?.ok && done.url) {
      const sent = await sendAudio(env, job.chat_id, done.url, `🎧 ${job.query}`);
      await run(env, "UPDATE audio_jobs SET status = 'done', url = ?, updated_at = ? WHERE id = ?", [done.url, new Date().toISOString(), job.id]);
      gh(env, `/contents/audio-done/${job.id}.json`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: `audio: تنظيف ${job.id}`, sha: await shaOf(env, `audio-done/${job.id}.json`) }) }).catch(() => null);
      out.push({ id: job.id, ok: Boolean(sent?.ok), url: done.url, size: done.size });
      continue;
    }
    if (done && done.ok === false) {
      const err = String(done.error || '').slice(0, 180);
      await run(env, "UPDATE audio_jobs SET status = 'failed', error = ?, updated_at = ? WHERE id = ?", [err, new Date().toISOString(), job.id]);
      // الخدمة واقفة ≠ «مش لاقي»: لو الكوكيز باظت، الوركر ميقولش للعضو إن الأغنية مش موجودة.
      const msg = err === 'audio_service_down'
        ? 'خدمة الصوت مش شغالة دلوقتي 🙃 جرّب تاني بعد شوية — المشكلة مش في اسم الأغنية.'
        : 'مقدرتش أجيب الأغنية دي 🙃 جرّب اسم تاني أو ابعت اللينك على طول.';
      await sendMessage(env, job.chat_id, msg);
      out.push({ id: job.id, ok: false, error: err });
      continue;
    }
    if (age > JOB_TIMEOUT_MS) {
      await run(env, "UPDATE audio_jobs SET status = 'timeout', updated_at = ? WHERE id = ?", [new Date().toISOString(), job.id]);
      await sendMessage(env, job.chat_id, 'مقدرتش أجهّزها المرة دي 🙃 جرّب تاني بعد شوية أو ابعت اللينك على طول.');
      out.push({ id: job.id, ok: false, error: 'timeout' });
    } else if (job.status === 'pending' && age > JOB_NOTICE_MS) {
      // طمأنة مبكرة: التنزيل بياخد دقيقة-دقيقتين على الأقل، والسكوت بيقلق العضو.
      await run(env, "UPDATE audio_jobs SET status = 'working', updated_at = ? WHERE id = ?", [new Date().toISOString(), job.id]);
      await sendMessage(env, job.chat_id, 'بجهّزها 🎧 هتاخد كام دقيقة، هبعتهالك أول ما تخلص.');
      out.push({ id: job.id, ok: false, error: 'working' });
    }
  }
  return out;
}

// 2026-12-29 · المسار السريع: خدمة دائمة على Railway بتنزّل الأغنية وتبعتها تيليجرام بنفسها.
// الوركر بيستنى ردها في الخلفية (waitUntil) — مش في رد الـwebhook، عشان تيليجرام
// بيعيد إرسال التحديث لو الرد اتأخر، وساعتها الأغنية تتبعت مرتين.
export const SERVICE_TIMEOUT_MS = 120 * 1000;

export async function serviceDownload(env, { query, url, chatId, replyToMessageId, attempts = 2 }) {
  const base = String(env.AUDIO_SERVICE_URL || '').replace(/\/+$/, '');
  if (!base) return null;
  // محاولة تانية سريعة: إعادة نشر الخدمة بتعمل وقفة ثواني، ووقفة ثانية مش سبب
  // إن العضو يستنى GitHub Actions دقيقتين.
  let last = null;
  for (let i = 0; i < Math.max(1, attempts); i += 1) {
    last = await once(env, base, { query, url, chatId, replyToMessageId });
    if (last && last.ok) return last;
    if (last && !['unreachable', 'timeout'].includes(last.error) && !String(last.error).startsWith('http_5')) return last;
    if (i + 1 < attempts) await new Promise((r) => setTimeout(r, 3000));
  }
  return last;
}

async function once(env, base, { query, url, chatId, replyToMessageId }) {
  try {
    const res = await fetch(`${base}/download`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-auth': String(env.AUDIO_SHARED_SECRET || ''),
        // توكن البوت سر في Cloudflare ومش مقروء من بره، فالوركر هو اللي بيبعته للخدمة.
        'x-telegram-token': String(env.BOT_TOKEN || ''),
      },
      body: JSON.stringify({ query, url: url || null, chatId: String(chatId), replyToMessageId: replyToMessageId ?? null }),
      signal: AbortSignal.timeout(SERVICE_TIMEOUT_MS),
    });
    const body = await res.json().catch(() => null);
    if (res.ok && body && body.ok) return body;
    return { ok: false, error: (body && body.error) || `http_${res.status}` };
  } catch (e) {
    return { ok: false, error: e && e.name === 'TimeoutError' ? 'timeout' : 'unreachable' };
  }
}

async function shaOf(env, path) {
  const res = await gh(env, `/contents/${path}`);
  const body = await res?.json().catch(() => null);
  return body?.sha || null;
}
