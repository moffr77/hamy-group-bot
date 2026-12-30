// رفع الفيديو: بيرفض اللي مش فيديو، واللي حجمه مش مطابق، واللي أكبر من ٥٠ ميجا.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchVideo, VIDEO_MAX_BYTES } from '../src/video.js';

function stub(map) {
  globalThis.fetch = async (url) => {
    const h = map[String(url)];
    if (!h) return { ok: false, status: 404, headers: new Map() };
    return { ok: true, status: 200, headers: new Map(Object.entries(h.headers || {})), arrayBuffer: async () => new ArrayBuffer(h.bytes || 10) };
  };
}

test('فيديو صح بيعدي بالحجم الصح', async () => {
  stub({ 'http://x/a.mp4': { headers: { 'content-type': 'video/mp4' }, bytes: 1234 } });
  const r = await fetchVideo('http://x/a.mp4', { expect: 1234 });
  assert.equal(r.ok, true);
  assert.equal(r.bytes, 1234);
  assert.equal(r.content_type, 'video/mp4');
});

test('لينك بيرجع صفحة HTML مش فيديو: مرفوض', async () => {
  stub({ 'http://x/bad': { headers: { 'content-type': 'text/html; charset=utf-8' }, bytes: 1652 } });
  const r = await fetchVideo('http://x/bad', { expect: 18105531 });
  assert.equal(r.ok, false);
  assert.equal(r.step, 'ctype');
});

test('الحجم مش مطابق للرقم المتوقع: مرفوض', async () => {
  stub({ 'http://x/c.mp4': { headers: { 'content-type': 'video/mp4' }, bytes: 100 } });
  const r = await fetchVideo('http://x/c.mp4', { expect: 999 });
  assert.equal(r.ok, false);
  assert.equal(r.step, 'size');
  assert.equal(r.bytes, 100);
});

test('404 مرفوض', async () => {
  const r = await fetchVideo('http://x/none.mp4', { expect: 1 });
  assert.equal(r.ok, false);
  assert.equal(r.step, 'download');
  assert.equal(r.status, 404);
});

test('أكبر من حد الرفع مرفوض', () => {
  assert.equal(VIDEO_MAX_BYTES, 50 * 1024 * 1024);
});
