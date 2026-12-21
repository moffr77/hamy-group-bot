// Gemini TTS (2.5 flash) — صوت طبيعي جدًا. بيرجع PCM خام، بنغلّفه WAV.
const MODEL = 'gemini-2.5-flash-preview-tts';
const DEFAULT_VOICE = 'Orus';

/** مفاتيح جوجل من السر (مفصولة بفاصلة) — بنلف عليهم لو واحد خلصت حصته. */
export function ttsKeys(env) {
  const raw = String(env.GEMINI_TTS_KEYS || '').split(/[,\s]+/).filter(Boolean);
  if (raw.length) return raw;
  return [env.GEMINI_API_KEY, env.GEMINI_API_KEY_2, env.GEMINI_API_KEY_3, env.GEMINI_API_KEY_4].filter(Boolean);
}

let keyIndex = 0;

/** PCM خام 24kHz 16-bit mono → WAV جاهز. */
export function pcmToWav(pcm, sampleRate = 24000) {
  const data = pcm instanceof Uint8Array ? pcm : new Uint8Array(pcm);
  const out = new Uint8Array(44 + data.length);
  const dv = new DataView(out.buffer);
  const writeStr = (off, str) => { for (let i = 0; i < str.length; i += 1) out[off + i] = str.charCodeAt(i); };
  writeStr(0, 'RIFF');
  dv.setUint32(4, 36 + data.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  writeStr(36, 'data');
  dv.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}

const b64ToBytes = (b64) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
};

/**
 * بيرجع { wav, seconds } أو null.
 * النص بيتبعت لوحده من غير أي تعليمات — عشان مفيش حاجة تتقري غير الكلام نفسه.
 */
export async function geminiTts(env, text, { voice = DEFAULT_VOICE, timeoutMs = 20000 } = {}) {
  const clean = String(text || '').trim();
  const keys = ttsKeys(env);
  if (!clean || !keys.length) return null;
  const body = JSON.stringify({
    contents: [{ parts: [{ text: clean }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
      temperature: 1,
    },
  });
  for (let attempt = 0; attempt < Math.min(keys.length, 4); attempt += 1) {
    const key = keys[(keyIndex + attempt) % keys.length];
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(() => null);
    if (!res) continue;
    if (res.status === 429 || res.status === 403) continue; // الحصة خلصت — نجرب مفتاح تاني
    if (!res.ok) continue;
    const data = await res.json().catch(() => null);
    const part = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!part?.data) continue;
    const pcm = b64ToBytes(part.data);
    if (pcm.length < 4000) continue;
    const rate = Number((part.mimeType || '').match(/rate=(\d+)/)?.[1] || 24000);
    keyIndex = (keyIndex + attempt) % keys.length;
    return { wav: pcmToWav(pcm, rate), seconds: Math.round((pcm.length / (rate * 2)) * 10) / 10, voice };
  }
  return null;
}
