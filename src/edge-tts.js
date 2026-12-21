// عميل Edge TTS: صوت مصري طبيعي (ar-EG-ShakirNeural / SalmaNeural) عبر WebSocket.
import { secMsGec, SEC_MS_GEC_VERSION, EDGE_TOKEN } from './edge-tts-token.js';

const HOST = 'speech.platform.bing.com';
const PATH = '/consumer/speech/synthesize/readaloud/edge/v1';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0';

export const EG_VOICES = { male: 'ar-EG-ShakirNeural', female: 'ar-EG-SalmaNeural' };

function uuid() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  a[6] = (a[6] & 15) | 64;
  a[8] = (a[8] & 63) | 128;
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

const escapeXml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * بيرجع بايتات MP3 بصوت مصري، أو null لو الخدمة مش راضية.
 * بيستخدم WebSocket عبر fetch (الطريقة المدعومة في Cloudflare Workers).
 */
export async function edgeTtsMp3(text, { voice = EG_VOICES.male, rate = '-8%', pitch = '-2Hz', timeoutMs = 15000, tries = 3 } = {}) {
  let last = null;
  for (let i = 0; i < tries; i += 1) {
    last = await once(text, { voice, rate, pitch, timeoutMs });
    if (last) return last;
  }
  return null;
}

async function once(text, { voice, rate, pitch, timeoutMs }) {
  const clean = String(text || '').trim();
  if (!clean) return null;
  const token = await secMsGec();
  const url = `https://${HOST}${PATH}?TrustedClientToken=${EDGE_TOKEN}`
    + `&ConnectionId=${uuid()}&Sec-MS-GEC=${token}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;
  const muid = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const res = await fetch(url, {
    headers: {
      Upgrade: 'websocket',
      Cookie: `MUID=${muid};`,
      'Sec-WebSocket-Extensions': 'permessage-deflate; client_max_window_bits',
      Pragma: 'no-cache',
      'Cache-Control': 'no-cache',
      Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
      'User-Agent': UA,
      'Accept-Encoding': 'gzip, deflate, br, zstd',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  }).catch(() => null);
  const ws = res?.webSocket;
  globalThis.__diag = { status: res?.status, hasWs: Boolean(ws), headers: res ? Object.fromEntries(res.headers) : null };
  if (!ws) return null;
  ws.accept();

  const chunks = [];
  const finished = new Promise((resolve) => {
    let done = false;
    const finish = (why) => { if (!done) { done = true; resolve(why); } };
    setTimeout(() => finish('timeout'), timeoutMs);
    ws.addEventListener('message', (ev) => {
      const data = ev.data;
      globalThis.__msgs = (globalThis.__msgs || 0) + 1;
      if (typeof data === 'string') {
        if (data.includes('Path:turn.end')) finish('end');
        return;
      }
      const buf = new Uint8Array(data);
      if (buf.length < 2) return;
      const headLen = (buf[0] << 8) | buf[1];
      if (buf.length < 2 + headLen) return;
      const head = new TextDecoder().decode(buf.slice(2, 2 + headLen));
      if (head.includes('Path:audio')) chunks.push(buf.slice(2 + headLen));
    });
    ws.addEventListener('close', (e) => { globalThis.__close = { code: e.code, reason: e.reason }; finish('closed'); });
    ws.addEventListener('error', () => finish('error'));
  });

  const stamp = new Date().toISOString();
  ws.send(
    `X-Timestamp:${stamp}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n`
    + '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},'
    + '"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n',
  );
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='ar-EG'>`
    + `<voice name='${voice}'><prosody pitch='${pitch}' rate='${rate}' volume='+0%'>${escapeXml(clean)}</prosody></voice></speak>`;
  ws.send(
    `X-RequestId:${uuid()}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${stamp}\r\nPath:ssml\r\n\r\n${ssml}`,
  );

  const why = await finished;
  globalThis.__diag = { ...(globalThis.__diag || {}), why, chunks: chunks.length, close: globalThis.__close, msgs: globalThis.__msgs };
  try { ws.close(); } catch { /* خلاص بيقفل */ }
  if (!chunks.length) return null;
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out.length > 2000 ? out : null;
}
