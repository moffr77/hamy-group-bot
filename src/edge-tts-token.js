// توكن Sec-MS-GEC (نسخة v2) لخدمة Edge TTS — نفس خوارزمية edge-tts المفتوحة المصدر.
const EDGE_COPYRIGHT = 'Copyright (C) Microsoft Corporation. All rights reserved.';
const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const WIN_EPOCH = 11644473600;
const SWAP_FIRST = { word: 0xEF0569FB, sum: 0x76F50F34, product: 0xC3EFEA97 };
const SWAP_SECOND = { word: 0xC31713DB, sum: 0x1881CE3C, product: 0x35BD1EC9 };
const MIX_FIRST = [0xCF98B111, 0x87085B9F, 0x12CEB96D, 0x257E1D83];
const MIX_SECOND = [0xA27416F5, 0xD38396FF, 0x7C932B89, 0xBFA49F69];

const swapHalves = (v) => ((v << 16) | (v >>> 16)) >>> 0;

function swapTerm(word, key, m) {
  const sum = Math.imul(word, key) + Math.imul(swapHalves(word), m.word);
  const product = Math.imul(swapHalves(sum), m.sum) >>> 0;
  return (Math.imul(swapHalves(product), m.product) + product) >>> 0;
}

function swapAndMultiply(value, multipliers) {
  let v = value;
  for (const m of multipliers) v = Math.imul(swapHalves(v), m) >>> 0;
  return v;
}

function cs64(message, digest) {
  const dv = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
  const firstKey = (dv.getUint32(0, true) | 1) >>> 0;
  const secondKey = (dv.getUint32(4, true) | 1) >>> 0;
  const padded = new Uint8Array(Math.ceil(message.length / 8) * 8);
  padded.set(message);
  const words = new DataView(padded.buffer);
  let swapSum = 0;
  let lastSwap = 0;
  let mix = 0;
  let mixSum = 0;
  for (let offset = 0; offset < padded.length; offset += 8) {
    const first = words.getUint32(offset, true);
    const second = words.getUint32(offset + 4, true);
    lastSwap = swapTerm(second, secondKey, SWAP_SECOND);
    swapSum = (swapSum + swapTerm(first, firstKey, SWAP_FIRST) + lastSwap) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + first, firstKey), MIX_FIRST);
    mixSum = (mixSum + mix) >>> 0;
    mix = swapAndMultiply(Math.imul(mix + second, secondKey), MIX_SECOND);
    mixSum = (mixSum + mix) >>> 0;
  }
  const out = new Uint8Array(8);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, lastSwap ^ mix, true);
  ov.setUint32(4, swapSum ^ mixSum, true);
  return out;
}

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();

/** بيرجع توكن جاهز للاستخدام في رابط Edge TTS. */
export async function secMsGec(nowMs = Date.now()) {
  let ticks = nowMs / 1000 + WIN_EPOCH;
  ticks -= ticks % 300;
  ticks = Math.round(ticks * 1e7);
  const input = `${ticks}${TRUSTED_CLIENT_TOKEN}`;
  const message = new TextEncoder().encode(EDGE_COPYRIGHT + input);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', message));
  return `${toHex(cs64(message, digest))}-${toHex(digest)}`;
}

export const SEC_MS_GEC_VERSION = '2-143.0.3650.75';
export const EDGE_TOKEN = TRUSTED_CLIENT_TOKEN;
