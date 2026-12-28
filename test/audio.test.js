// «يوت»: البحث بره الرانر بالترتيب، والطلب بيتسجل، والفشل/المهلة بيتقفلوا.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { resolveVideo, searchYoutube, searchInvidious, searchDuckDuckGo, newJob, pollAudioJobs, JOB_TIMEOUT_MS } from '../src/audio.js';
import { all } from '../src/store.js';

const realFetch = globalThis.fetch;
function stubFetch(map) {
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    for (const [needle, reply] of Object.entries(map)) {
      if (u.includes(needle)) return reply(u, init);
    }
    return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
  };
}
const html = (body) => ({ ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) });

test('resolveVideo: اللينك بيعدي زي ما هو', async () => {
  const r = await resolveVideo('https://youtu.be/abc12345678');
  assert.equal(r.via, 'link');
});

test('resolveVideo: يوتيوب الأول لو رجّع نتيجة', async () => {
  stubFetch({ 'youtube.com/results': () => html('xx"videoId":"dQw4w9WgXcQ"yy') });
  try {
    const r = await resolveVideo('عمر دياب');
    assert.equal(r.via, 'youtube');
    assert.match(r.url, /dQw4w9WgXcQ/);
  } finally { globalThis.fetch = realFetch; }
});

test('resolveVideo: لو يوتيوب فشل، إنفيديوس بيلقطها', async () => {
  stubFetch({ 'invidious.nerdvpn.de/api/v1/search': () => html(JSON.stringify([{ videoId: 'AAAAAAAAAAA' }])) });
  try {
    const r = await resolveVideo('اغنية');
    assert.equal(r.via, 'invidious');
    assert.match(r.url, /AAAAAAAAAAA/);
  } finally { globalThis.fetch = realFetch; }
});

test('resolveVideo: لو الاتنين فشلوا، دَك دَك جو آخر أمل', async () => {
  stubFetch({ 'duckduckgo.com/html': () => html('<a href="https://www.youtube.com/watch?v=ZZZZZZZZZZZ">x</a>') });
  try {
    const r = await resolveVideo('حاجة');
    assert.equal(r.via, 'duckduckgo');
  } finally { globalThis.fetch = realFetch; }
});

test('resolveVideo: كله وقع = null (مش تخمين)', async () => {
  stubFetch({});
  try {
    assert.equal(await resolveVideo('حاجة مش موجودة'), null);
  } finally { globalThis.fetch = realFetch; }
});

test('pollAudioJobs: الطلب اللي عدّى ٣ دقايق بيتقفل بفشل وبيتبعتله رسالة', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const id = await newJob(env, { chatId: -100, userId: 5, query: 'اغنية' });
  const later = new Date(Date.now() + JOB_TIMEOUT_MS + 5000);
  // من غير stub: الهارنس بيرد على أي نداء، وملف النتيجة مش موجود = لسه مجهزة
  const res = await pollAudioJobs(env, later);
  assert.equal(res[0].error, 'timeout');
  const row = (await all(env, 'SELECT status FROM audio_jobs WHERE id = ?', [id]))[0];
  assert.equal(row.status, 'timeout');
  assert.ok(calls.filter((c) => c.method === 'sendMessage').length >= 1, 'العضو اتبعتله إنها فشلت');
});

test('pollAudioJobs: لما النتيجة تبقى جاهزة بيبعت الأغنية', async () => {
  const { env, calls } = makeEnv({ owner: 1 });
  const id = await newJob(env, { chatId: -100, userId: 5, query: 'اغنية' });
  const inner = globalThis.fetch; // هارنس التيست: بيسجل كل نداء
  globalThis.fetch = async (url, init) => {
    if (String(url).includes(`audio-done/${id}.json`)) {
      return { ok: true, status: 200, json: async () => ({ id, ok: true, url: 'https://example.test/a.m4a', size: 123 }) };
    }
    return inner(url, init);
  };
  try {
    const res = await pollAudioJobs(env);
    assert.equal(res[0].ok, true);
  } finally { globalThis.fetch = realFetch; }
  const audio = calls.filter((c) => c.method === 'sendAudio');
  assert.ok(audio.length >= 1, 'الأغنية اتبعتت');
  assert.equal(audio[0].body.audio, 'https://example.test/a.m4a');
  const row = (await all(env, 'SELECT status FROM audio_jobs WHERE id = ?', [id]))[0];
  assert.equal(row.status, 'done');
});
