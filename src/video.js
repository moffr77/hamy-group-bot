// رفع فيديو على تيليجرام من لينك مباشر: تنزيل البايتات + sendVideo برفع multipart حقيقي.
// ليه؟ تيليجرام بيسمح بـ20 ميجا لو الإرسال بلينك (URL)، و50 ميجا لو البوت رفع الملف بنفسه.
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

/** بينزّل الفيديو ويتأكد إنه فيديو فعلاً وحجمه صح. بيرجع {ok, bytes, content_type, buf} أو {ok:false, step}. */
export async function fetchVideo(url, { expect = 0, timeoutMs = 60000 } = {}) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: { 'user-agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(timeoutMs),
  }).catch(() => null);
  if (!res || !res.ok) return { ok: false, step: 'download', status: res?.status || 0 };
  const ctype = String(res.headers.get('content-type') || '');
  const buf = await res.arrayBuffer();
  const bytes = buf.byteLength;
  if (!/^video\//i.test(ctype)) return { ok: false, step: 'ctype', content_type: ctype, bytes };
  if (expect && bytes !== expect) return { ok: false, step: 'size', bytes, expect };
  if (bytes > VIDEO_MAX_BYTES) return { ok: false, step: 'too_big', bytes };
  return { ok: true, bytes, content_type: ctype, buf };
}

/** بيرفع الفيديو على الشات. الكابشن = نص قصير (اسم السورة مثلاً). */
export async function uploadVideo(env, chatId, url, { caption = '', expect = 0 } = {}) {
  const got = await fetchVideo(url, { expect });
  if (!got.ok) return got;
  const form = new FormData();
  form.append('chat_id', String(chatId));
  form.append('video', new Blob([got.buf], { type: got.content_type || 'video/mp4' }), 'video.mp4');
  if (caption) form.append('caption', String(caption).slice(0, 200));
  form.append('supports_streaming', 'true');
  const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendVideo`, { method: 'POST', body: form })
    .then((r) => r.json())
    .catch((e) => ({ ok: false, description: String(e).slice(0, 160) }));
  return {
    ok: Boolean(res.ok),
    bytes: got.bytes,
    content_type: got.content_type,
    message_id: res.result?.message_id || null,
    file_id: res.result?.video?.file_id || null,
    description: res.description || null,
  };
}
