// صحة التخزين: /health بيقول حالة الداتابيز، والمساعدات بترجّع نفس القيم القديمة
// حتى لما الداتابيز تقع — بس دلوقتي الخطأ بيتسجل بدل ما يختفي.
import test from 'node:test';
import assert from 'node:assert/strict';

import { all, dbStatus, defaultSettings, first, getSettings, run } from '../src/store.js';
import { makeEnv, uniqueChat } from './fake.js';

test('/health بيرجّع حالة التوكن والتخزين وصحة الداتابيز', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const res = await worker.fetch(new Request('https://bot.test/health'), env, {});
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.bot, 'HamyGroupBot');
  assert.equal(body.storage, true);
  assert.equal(body.db.ok, true, 'داتابيز سليمة = مفيش أخطاء');
  assert.equal(body.db.errors, 0);
  assert.ok(body.db.ops > 0, 'الفحص نفسه بيعدّ عملياته');
});

test('داتابيز واقعة: نفس القيم الفاضية القديمة، والخطأ بيتسجل بدل ما يختفي', async () => {
  const { env } = makeEnv();
  const before = dbStatus().errors;
  env.DB = {
    prepare() {
      throw new Error('D1_ERROR: network unavailable');
    },
  };
  assert.equal(await first(env, 'SELECT 1'), null);
  assert.deepEqual(await all(env, 'SELECT 1'), []);
  assert.equal(await run(env, 'UPDATE members SET points = 0'), false);

  const after = dbStatus();
  assert.ok(after.errors > before, 'كل فشل بيتحسب');
  assert.match(after.last_error, /network unavailable/);
  assert.match(after.last_op, /^run: UPDATE members/);
});

test('الجروب بيفضل شغال على الإعدادات الافتراضية لو الداتابيز وقعت', async () => {
  const { env } = makeEnv();
  env.DB = {
    prepare() {
      throw new Error('D1_ERROR: timeout');
    },
  };
  const settings = await getSettings(env, uniqueChat());
  assert.deepEqual(settings.locks, defaultSettings().locks);
  assert.equal(settings.games.enabled, true);
});

// ---------- /health بيقول كمان: الكرون لسه بيشتغل؟ وتيليجرام لسه بيوصّل هنا؟ ----------

test('/health بيقول نبض الكرون وحالة الـwebhook من غير ما يقلب الدنيا', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.cron.ok, null, 'لسه مفيش نبض مسجّل = مش بنحكم');
  assert.equal(body.cron.last_at, null);
  assert.equal(body.webhook.ok, true);
  assert.equal(body.webhook.matches, true, 'العنوان المسجّل هو نفس عنوان الوركر');
  assert.deepEqual(body.warn, [], 'كله تمام = مفيش تحذيرات');
  assert.equal(body.ok, true, 'الحقل القديم زي ما هو');
});

test('كرون واقف من ٤٠ دقيقة وويب هوك على عنوان تاني: /health بيحذّر', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const old = new Date(Date.now() - 40 * 60 * 1000).toISOString();
  await run(env, "INSERT INTO config (key, value) VALUES ('cron:last', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [old]);
  globalThis.__hookUrl = 'https://elsewhere.test/';
  try {
    const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
    assert.equal(body.cron.ok, false);
    assert.ok(body.cron.age_seconds >= 2400, 'العمر بالثواني');
    assert.equal(body.webhook.matches, false);
    assert.ok(body.warn.includes('cron_stale'));
    assert.ok(body.warn.includes('webhook_url'));
  } finally {
    delete globalThis.__hookUrl;
  }
});

test('الكرون بيسجّل نبضه في D1 كل دورة', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  // الوقت الثابت هنا مقصود: الاختبار بيقارن النبض بالوقت اللي الدورة اتندهت بيه
  const waited = [];
  await worker.scheduled({ scheduledTime: Date.parse('2026-12-25T12:00:00Z'), cron: '*/10 * * * *' }, env, {
    waitUntil: (p) => waited.push(p),
  });
  await Promise.allSettled(waited);
  const row = await first(env, "SELECT value FROM config WHERE key = 'cron:last'");
  assert.equal(row.value, '2026-12-25T12:00:00.000Z', 'النبض مكتوب في D1 مش في الذاكرة');
});

// ---------- مهام الكرون: الدورة بتشتغل، بس كل مهمة جواها ليها نتيجتها ----------

test('كرون الدقيقة بيسجّل مهمة المنشن', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const waited = [];
  await worker.scheduled({ scheduledTime: Date.now(), cron: '* * * * *' }, env, { waitUntil: (p) => waited.push(p) });
  await Promise.allSettled(waited);
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.cron.tasks.tags?.ok, true, 'مهمة المنشن مش مسجلة في كرون الدقيقة');
});

test('بعد دورة كرون، /health بيبان فيه نتيجة كل مهمة', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  // ٢٠٢٦-١٢-٢٩ · البوستات التلقائية مقفولة افتراضيًا — الاختبار بيفتحها عشان يقيس المهام.
  await run(env, "INSERT OR REPLACE INTO config (key, value) VALUES ('autopost:paused', '0')", []);
  // وقت قريب من دلوقتي (دقيقة من مضاعفات العشرة) عشان النبض ما يبانش قديم في الاختبار
  const t = new Date();
  t.setUTCMinutes(t.getUTCMinutes() - (t.getUTCMinutes() % 10), 0, 0);
  const waited = [];
  await worker.scheduled({ scheduledTime: t.getTime(), cron: '*/10 * * * *' }, env, {
    waitUntil: (p) => waited.push(p),
  });
  await Promise.allSettled(waited);
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  // 2026-12-30 · «tags» (منشن الكل) اتنقل لكرون الدقيقة عشان السرعة — بيتقاس في الاختبار اللي تحت.
  for (const name of ['reminders', 'ai_usage', 'cleanup', 'downloads', 'daily', 'games', 'game_log', 'salah', 'autoquiz']) {
    assert.equal(body.cron.tasks[name]?.ok, true, `المهمة ${name} اتسجلت ناجحة`);
  }
  assert.deepEqual(body.warn, [], 'مفيش مهمة واقعة = مفيش تحذير');
});

test('مهمة كرون واقعة: /health بيسمّيها في warn', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  await run(env, "INSERT INTO config (key, value) VALUES ('cron:task:daily', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [
    JSON.stringify({ ok: false, at: new Date().toISOString(), error: 'D1_ERROR: boom' }),
  ]);
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.cron.tasks.daily.ok, false);
  assert.equal(body.cron.tasks.daily.error, 'D1_ERROR: boom');
  assert.ok(body.warn.includes('cron_task:daily'), 'التحذير بيقول اسم المهمة');
});

test('مهمة فشلت مرة وبعدين نجحت: التحذير بيروح', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  await run(env, "INSERT INTO config (key, value) VALUES ('cron:task:daily', ?)", [JSON.stringify({ ok: false, at: '2026-12-25T00:00:00.000Z', error: 'x' })]);
  // المهمة لازم تشتغل عشان التحذير يروح — والبوستات مقفولة افتراضيًا.
  await run(env, "INSERT OR REPLACE INTO config (key, value) VALUES ('autopost:paused', '0')", []);
  // وقت قريب من دلوقتي (دقيقة من مضاعفات العشرة) عشان النبض ما يبانش قديم في الاختبار
  const t = new Date();
  t.setUTCMinutes(t.getUTCMinutes() - (t.getUTCMinutes() % 10), 0, 0);
  const waited = [];
  await worker.scheduled({ scheduledTime: t.getTime(), cron: '*/10 * * * *' }, env, {
    waitUntil: (p) => waited.push(p),
  });
  await Promise.allSettled(waited);
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.cron.tasks.daily.ok, true);
  assert.deepEqual(body.warn, []);
});

// ---------- استثناءات معالجة التحديثات: مش بتتبلع في صمت ----------

test('استثناء في معالجة تحديث بيتسجل ويبان في /health', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  env.WEBHOOK_SECRET = 's3cret';
  // تحديث بايظ (من غير chat) بيخلّي المعالجة ترمي — تيليجرام ما بيبعتهوش، بس بيثبت المسار
  const res = await worker.fetch(
    new Request('https://bot.test/', {
      method: 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': 's3cret', 'content-type': 'application/json' },
      body: JSON.stringify({ update_id: 1, message: { message_id: 2, text: 'هاي' } }),
    }),
    env,
    { waitUntil: (p) => p },
  );
  assert.equal(res.status, 200, 'الرد لتيليجرام بيفضل 200');
  await new Promise((r) => setTimeout(r, 50));
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.ok(body.handlers.errors >= 1, 'العدّاد زاد');
  assert.match(body.handlers.last_error, /update:/);
  assert.ok(body.warn.includes('handler_error'), 'التحذير ظاهر');
});

test('noteHandlerError بيسجّل في D1 وبيعدّ', async () => {
  const { noteHandlerError } = await import('../src/store.js');
  const { env } = makeEnv();
  assert.equal(await noteHandlerError(env, 'update', new Error('boom')), true);
  assert.equal(await noteHandlerError(env, 'update', new Error('boom2')), true);
  const count = await first(env, "SELECT value FROM config WHERE key = 'handler_error_count'");
  assert.equal(Number(count.value), 2);
  const last = await first(env, "SELECT value FROM config WHERE key = 'handler_last_error'");
  assert.match(last.value, /boom2/);
});

test('/health بينبّه على بوستات معادها عدّى ولسه ما اتبعتتش', async () => {
  const { default: worker } = await import('../src/index.js');
  const { enqueuePost } = await import('../src/publish.js');
  const { env } = makeEnv();
  const past = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
  await enqueuePost(env, 'بوست قديم', past);
  const res = await worker.fetch(new Request('https://bot.test/health'), env, {});
  const body = await res.json();
  assert.equal(body.posts.due, 1, 'صف واحد مستحق');
  assert.ok(body.warn.includes('posts_due:1'), 'الوقفة الصامتة بانت في التحذير');
  assert.ok(body.posts.oldest, 'أقدم ميعاد متسجل');
});

test('/health من غير طابور: مفيش تحذير', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const res = await worker.fetch(new Request('https://bot.test/health'), env, {});
  const body = await res.json();
  assert.equal(body.posts.due, 0);
  assert.equal(body.warn.filter((w) => w.startsWith('posts_due')).length, 0);
});

test('/health بيعدّ البوستات اللي فشلت واتقفلت', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  await run(env, "INSERT INTO posts (chat_id, body, key, due_at, created_at, error) VALUES ('-1005890976345','', 'x-fail', ?, ?, 'video_download: 404')", [new Date(Date.now() - 3600000).toISOString(), new Date().toISOString()]);
  const res = await worker.fetch(new Request('https://bot.test/health'), env, {});
  const body = await res.json();
  assert.equal(body.posts.failed, 1);
  assert.ok(body.warn.includes('posts_failed:1'), 'البوست الفاشل باين في التحذير');
});

test('/health بيطلّع عدّادات مسار الرد (موديل/هوية/بديل)', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  await run(env, "INSERT INTO state (key, value, updated_at) VALUES ('aipath:model','7',?)", [new Date().toISOString()]);
  await run(env, "INSERT INTO state (key, value, updated_at) VALUES ('aipath:identity','2',?)", [new Date().toISOString()]);
  const res = await worker.fetch(new Request('https://bot.test/health'), env, {});
  const body = await res.json();
  assert.equal(body.ai_paths.model, 7);
  assert.equal(body.ai_paths.identity, 2);
  assert.equal(body.ai_paths.fallback, 0);
});

test('/health بيقول ميعاد البوست الجاي', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const later = new Date(Date.now() + 3600 * 1000).toISOString();
  await run(env, "INSERT INTO posts (chat_id, body, key, due_at, created_at) VALUES ('-1005890976345','','next-1',?,?)", [later, new Date().toISOString()]);
  const res = await worker.fetch(new Request('https://bot.test/health'), env, {});
  const body = await res.json();
  assert.equal(body.posts.next, later, 'ميعاد البوست الجاي ظاهر');
});

// ---------- ٢ يناير: «مش قادر أقرا» ≠ «كله تمام» ----------
// الداتابيز بترفض القراية (حد القراءات اليومي) — و/health كان بيرجّع ok:true وwarn:[]
// لأن كل قراية فاشلة بترجع null بهدوء، والكرون بيبان ok:null مش false.
test('الداتابيز بترفض القراية: /health مش بيقول تمام', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  env.DB = {
    prepare() {
      throw new Error("D1_ERROR: Your account has exceeded D1's free tier daily row read limit.");
    },
  };
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.ok, false, 'قراية مرفوضة = الفحص مش سليم');
  assert.ok(body.warn.includes('db_read'), 'التحذير بيقول إن القراية هي المشكلة');
  assert.ok(body.db.read_errors > 0, 'عدد القرايات الفاشلة ظاهر');
  assert.match(body.db.last_error, /row read limit/);
});

test('داتابيز سليمة: مفيش تحذير قراية وread_errors صفر', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.ok, true);
  assert.equal(body.db.read_errors, 0);
  assert.ok(!body.warn.includes('db_read'));
  assert.ok(body.db.ops > 3, 'الفحص بيعدّ كل عملياته مش أول واحدة بس');
});

// ---------- تحذير بدري قبل حد قراءات D1 ----------
// ١ يناير وصلنا ٥.٨ مليون من ٥ مليون ومحدش عرف غير لما القراية اتقفلت.
test('قراءات النهاردة عدّت ٩٠٪: /health بيحذّر قبل ما الحد يقفل الداتابيز', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const key = `dbrows:${new Date().toISOString().slice(0, 10)}`;
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [key, '4700000', new Date().toISOString()]);
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.db.rows_pct, 94);
  assert.ok(body.warn.includes('rows_pct:94'), 'التحذير ظاهر في warn');
});

test('قراءات عادية: مفيش تحذير قراءات', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const key = `dbrows:${new Date().toISOString().slice(0, 10)}`;
  await run(env, 'INSERT INTO state (key, value, updated_at) VALUES (?, ?, ?)', [key, '1200000', new Date().toISOString()]);
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.db.rows_pct, 24);
  assert.ok(!body.warn.some((w) => String(w).startsWith('rows_pct')));
});

// ٢ يناير: «بوستات فاشلة: ١» لوحده مش كفاية — لازم السبب.
test('/health بيقول آخر بوست فشل وسببه', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  await run(env, "INSERT INTO posts (chat_id, body, key, due_at, created_at, error) VALUES ('-1005890976345','','lf-1',?,?,'late: 271 min (حد 60)')", [new Date(Date.now() - 86400000).toISOString(), new Date().toISOString()]);
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.posts.skipped, 1, 'اللي فات وقته بيتحسب «متخطّى» مش «فاشل»');
  assert.equal(body.posts.failed, 0);
  assert.equal(body.posts.last_skipped.error, 'late: 271 min (حد 60)');
  assert.ok(body.posts.last_skipped.id);
  assert.ok(!body.warn.includes('posts_failed:1'), 'الفوات المتعمد مش تحذير');
});

test('/health من غير فشل: last_failed فاضي', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.posts.last_failed, null);
});

test('بوست فشل فشل حقيقي: بيتحسب failed وبيحذّر', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = makeEnv();
  await run(env, "INSERT INTO posts (chat_id, body, key, due_at, created_at, error) VALUES ('-1005890976345','','rf-1',?,?,'video_download: 404')", [new Date(Date.now() - 3600000).toISOString(), new Date().toISOString()]);
  const body = await (await worker.fetch(new Request('https://bot.test/health'), env, {})).json();
  assert.equal(body.posts.failed, 1);
  assert.equal(body.posts.skipped, 0);
  assert.equal(body.posts.last_failed.error, 'video_download: 404');
  assert.ok(body.warn.includes('posts_failed:1'));
});
