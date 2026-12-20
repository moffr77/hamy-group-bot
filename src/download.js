// تنزيل من يوتيوب عبر instances cobalt المجانية (مفتوحة المصدر)، وبعدين توصيل الملف
// للمستخدم: ≤20 ميجا تيليجرام بيجيبه بنفسه من اللينك، 20–50 البوت يرفعه، أكبر من كده
// يترفع على release في GitHub ويتبعت اللينك. مفيش أي مفتاح مدفوع ولا كارت.
import { sendMessage } from './tg.js';
import { ar } from './voice.js';
import { humanSize, DOWNLOAD_LIMIT, UPLOAD_LIMIT } from './files.js';

// كل الـinstances دي عامة ومجانية. الترتيب ثابت، وأول واحد يرد بنتيجة صح بيكسب.
export const INSTANCES = [
  'https://cobalt-api.meowing.de',
  'https://capi.3kh0.net',
  'https://cobalt-backend.canine.tools',
  'https://downloadapi.stuff.solutions',
  'https://kityune.imput.net',
  'https://nachos.imput.net',
  'https://blossom.imput.net',
  'https://sunny.imput.net',
];

const UA = 'Mozilla/5.0 (compatible; CyborgBot/1.0; +https://t.me/HamyGroupBot)';

function normaliseCobalt(body) {
  if (!body || typeof body !== 'object') return null;
  if (body.status === 'error') return { error: body.error?.code || 'error' };
  if (body.status === 'picker') {
    const first = body.picker?.[0];
    if (first?.url) return { url: first.url, filename: body.audio?.[0]?.filename || body.filename || null };
    return { error: 'picker' };
  }
  const direct = body.url || (Array.isArray(body.tunnel) ? body.tunnel[0]?.url : null);
  if (direct) return { url: direct, filename: body.filename || null };
  return { error: body.status || 'unknown' };
}

/** بيسأل instance واحد. بيرجع {url, filename} أو {error}. */
async function askInstance(instance, url, { audio }) {
  const started = Date.now();
  const payload = {
    url,
    videoQuality: '1080',
    audioFormat: 'mp3',
    downloadMode: audio ? 'audio' : 'auto',
    filenameStyle: 'basic',
    disableMetadata: false,
  };
  let res;
  try {
    res = await fetch(`${instance}/`, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': UA },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    return { instance, error: `fetch:${String(e).slice(0, 60)}`, ms: Date.now() - started };
  }
  const text = await res.text().catch(() => '');
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  const got = normaliseCobalt(body);
  return {
    instance,
    status: res.status,
    ms: Date.now() - started,
    ...(got?.url ? { url: got.url, filename: got.filename } : { error: got?.error || text.slice(0, 80) || `http:${res.status}` }),
  };
}

/** بيلف على الـinstances بالترتيب لحد ما واحد ينجح. */
export async function resolve(env, url, { audio = false } = {}) {
  const tried = [];
  for (const instance of INSTANCES) {
    const got = await askInstance(instance, url, { audio });
    tried.push(got);
    if (got.url) return { ok: true, ...got, tried };
  }
  return { ok: false, tried };
}

/** حجم الملف من غير تنزيله: HEAD، ولو مش مدعوم Range. */
export async function sizeOf(url) {
  try {
    const head = await fetch(url, { method: 'HEAD', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
    const len = Number(head.headers.get('content-length') || 0);
    if (len) return len;
  } catch {
    // نجرب Range تحت
  }
  try {
    const part = await fetch(url, { headers: { range: 'bytes=0-0', 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
    const range = part.headers.get('content-range') || '';
    const total = Number(range.split('/')[1] || 0);
    if (total) return total;
  } catch {
    return 0;
  }
  return 0;
}

// ---------------- حد الاستخدام ----------------

export const PER_HOUR = 3;

/** 3 تنزيلات في الساعة لكل مستخدم، عشان الـinstances المجانية ما تتقفلش. */
export async function takeQuota(env, userId) {
  const key = `dl:${userId}`;
  const now = Date.now();
  const raw = await env.SETTINGS.get(key);
  const list = (raw ? JSON.parse(raw) : []).filter((t) => now - t < 60 * 60 * 1000);
  if (list.length >= PER_HOUR) {
    return { ok: false, used: list.length, retryIn: Math.ceil((60 * 60 * 1000 - (now - list[0])) / 60000) };
  }
  list.push(now);
  await env.SETTINGS.put(key, JSON.stringify(list));
  return { ok: true, used: list.length, left: PER_HOUR - list.length };
}

// ---------------- التوصيل ----------------

const AUDIO_EXT = /\.(mp3|m4a|opus|ogg|aac)$/i;
const VIDEO_EXT = /\.(mp4|webm|mkv|mov)$/i;

function kindOf(filename, fallbackAudio) {
  if (AUDIO_EXT.test(filename || '')) return 'audio';
  if (VIDEO_EXT.test(filename || '')) return 'video';
  return fallbackAudio ? 'audio' : 'document';
}

/**
 * توصيل الملف: تيليجرام يجيبه من اللينك لو ≤20 ميجا، البوت يرفعه لو ≤50،
 * وأكبر من كده يروح release على GitHub وتبعت لينكه.
 */
export async function deliver(env, chatId, resolved, { replyTo = null } = {}) {
  const started = Date.now();
  const filename = (resolved.filename || 'file').replace(/[^\w.\-]+/g, '_').slice(0, 80) || 'file';
  const kind = kindOf(resolved.filename, false);
  const size = await sizeOf(resolved.url);
  const notes = { filename, size, instance: resolved.instance, kind };

  const extra = replyTo ? { reply_to_message_id: replyTo } : {};

  // 1) صغير: تيليجرام ينزّله بنفسه من اللينك.
  if (size && size <= DOWNLOAD_LIMIT) {
    const method = kind === 'audio' ? 'sendAudio' : kind === 'video' ? 'sendVideo' : 'sendDocument';
    const payload = { chat_id: chatId, [kind === 'audio' ? 'audio' : kind === 'video' ? 'video' : 'document']: resolved.url, ...extra };
    if (kind === 'audio') payload.title = filename;
    if (kind !== 'audio') payload.caption = `${filename} — ${humanSize(size)}`;
    const res = await tg(env, method, payload);
    return { ...notes, message_id: res.result?.message_id || null, path: res.ok ? 'telegram-url' : 'telegram-url-failed', error: res.ok ? null : res.description, ms: Date.now() - started };
  }

  // 2) متوسط: البوت بيرفعه بنفسه (حد التيليجرام للرفع 50 ميجا).
  if (size && size <= UPLOAD_LIMIT) {
    const file = await fetch(resolved.url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (!file || !file.ok) return { ...notes, path: 'download-failed', ms: Date.now() - started };
    const bytes = await file.arrayBuffer();
    const form = new FormData();
    form.append('chat_id', String(chatId));
    const field = kind === 'audio' ? 'audio' : kind === 'video' ? 'video' : 'document';
    form.append(field, new Blob([bytes]), filename);
    if (kind !== 'audio') form.append('caption', `${filename} — ${humanSize(size)}`);
    if (replyTo) form.append('reply_to_message_id', String(replyTo));
    const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${kind === 'audio' ? 'sendAudio' : kind === 'video' ? 'sendVideo' : 'sendDocument'}`, {
      method: 'POST',
      body: form,
    }).then((r) => r.json()).catch((e) => ({ ok: false, description: String(e) }));
    return { ...notes, message_id: res.result?.message_id || null, path: res.ok ? 'telegram-upload' : 'telegram-upload-failed', error: res.ok ? null : res.description, ms: Date.now() - started };
  }

  // 3) كبير: GitHub releases.
  const uploaded = await uploadToGithub(env, resolved, filename);
  if (!uploaded.ok) return { ...notes, path: 'github-failed', error: uploaded.error, ms: Date.now() - started };
  const body =
    `الملف جاهز يا صاحبي 📦\n${filename}\nالحجم: ${humanSize(size || uploaded.size)}\n` +
    `تيليجرام بيديني 50 ميجا بس، فرفعته على لينك مباشر:\n${uploaded.url}`;
  await sendMessage(env, chatId, body, extra);
  return { ...notes, path: 'github-link', link: uploaded.url, ms: Date.now() - started };
}

async function tg(env, method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  }).then((r) => r.json()).catch((e) => ({ ok: false, description: String(e) }));
  return res;
}

/**
 * رفع على release في ريبو التحميلات (حد الملف 2 جيجا). بيستخدم توكن GitHub
 * من السر GITHUB_DL_TOKEN، وميعملش أي حاجة لو السر مش موجود.
 */
export async function uploadToGithub(env, resolved, filename) {
  const token = env.GITHUB_DL_TOKEN;
  const repo = env.GITHUB_DL_REPO || 'moffr77/hamy-downloads';
  if (!token) return { ok: false, error: 'no token' };
  const tag = env.GITHUB_DL_TAG || 'downloads';

  const api = `https://api.github.com/repos/${repo}`;
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': UA };

  // الـrelease بيتعمل مرة واحدة.
  let rel = await fetch(`${api}/releases/tags/${tag}`, { headers }).then((r) => (r.ok ? r.json() : null));
  if (!rel) {
    rel = await fetch(`${api}/releases`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ tag_name: tag, name: 'Cyborg downloads', body: 'ملفات نزّلها Cyborg — بتتمسح بعد 7 أيام.', draft: false, prerelease: false }),
    }).then((r) => r.json());
    if (!rel?.id) return { ok: false, error: `release: ${rel?.message || 'failed'}` };
  }

  const file = await fetch(resolved.url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60000) }).catch(() => null);
  if (!file || !file.ok) return { ok: false, error: 'download failed' };
  const bytes = await file.arrayBuffer();

  const name = `${Date.now()}-${filename}`;
  const up = await fetch(`https://uploads.github.com/repos/${repo}/releases/${rel.id}/assets?name=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/octet-stream' },
    body: bytes,
  }).then((r) => r.json()).catch((e) => ({ message: String(e) }));
  if (!up?.browser_download_url) return { ok: false, error: `upload: ${up?.message || 'failed'}` };
  return { ok: true, url: up.browser_download_url, size: up.size };
}

/**
 * تنضيف التحميلات القديمة: أي أصل على release التحميلات عدّى عليه 7 أيام بيتمسح،
 * عشان الريبو ما يتقلش. بيتنادى من الـcron اليومي.
 */
export async function cleanupDownloads(env, days = 7) {
  const token = env.GITHUB_DL_TOKEN;
  const repo = env.GITHUB_DL_REPO || 'moffr77/hamy-downloads';
  const tag = env.GITHUB_DL_TAG || 'downloads';
  if (!token) return { ok: false, error: 'no token' };
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': UA };
  const rel = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, { headers }).then((r) => (r.ok ? r.json() : null));
  if (!rel?.assets) return { ok: false, error: 'no release' };
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const removed = [];
  for (const asset of rel.assets) {
    const created = new Date(asset.created_at || asset.updated_at || 0).getTime();
    if (!created || created >= cutoff) continue;
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/assets/${asset.id}`, { method: 'DELETE', headers });
    if (res.status === 204) removed.push(asset.name);
  }
  return { ok: true, removed: removed.length, names: removed.slice(0, 10) };
}
