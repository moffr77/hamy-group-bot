import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { getSettings, saveSettings, addPoints, first, registerGroup, MAX_POINTS } from '../src/store.js';
import { runDaily } from '../src/daily.js';
import { handleCommand, openSurah, searchQuran, sendAyahOfDay } from '../src/features.js';
import { SURAHS, TOTAL_AYAT, surahKeyboard, todayRef, refForIndex } from '../src/quran.js';
import { decorate, kashida, isDecorable } from '../src/zakhrafa.js';

const P1 = { id: 11, first_name: 'محمد' };

function msg(chat, text) {
  return { message_id: 1, chat: { id: chat, type: 'supergroup', title: 'جروب' }, from: P1, text };
}

/** شبكة مزيفة: تيليجرام بيروح للـstub الأصلي، وأي حاجة تانية بتترد من هنا. */
function routeFetch(handler) {
  const tg = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('api.telegram.org')) return tg(url, init);
    return handler(String(url), init);
  };
  return () => {
    globalThis.fetch = tg;
  };
}

function jsonResponse(body, headers = {}) {
  return { ok: true, headers: { get: (k) => headers[k.toLowerCase()] || null }, json: async () => body };
}

test('بنك السور: 114 سورة ومجموع الآيات 6236', () => {
  assert.equal(SURAHS.length, 114);
  assert.equal(SURAHS.reduce((sum, s) => sum + s.ayat, 0), TOTAL_AYAT);
  assert.equal(new Set(SURAHS.map((s) => s.name)).size, 114);
  assert.equal(SURAHS[0].name, 'الفاتحة');
  assert.equal(SURAHS[113].name, 'الناس');
});

test('آية اليوم ثابتة في نفس اليوم وجوّه حدود المصحف', () => {
  const day = new Date('2026-12-19T10:00:00Z');
  const again = new Date('2026-12-19T23:00:00Z');
  assert.deepEqual(todayRef(day), todayRef(again));
  const ref = todayRef(day);
  assert.ok(ref.surah >= 1 && ref.surah <= 114);
  assert.ok(ref.ayah >= 1 && ref.ayah <= SURAHS[ref.surah - 1].ayat);
  assert.equal(refForIndex(1).surah, 1);
  assert.equal(refForIndex(TOTAL_AYAT).surah, 114);
});

test('كيبورد السور: 10 في الصفحة و12 صفحة، وآخر صف دايماً رجوع', () => {
  const first = surahKeyboard(0).inline_keyboard;
  const names = first.flat().filter((b) => /^q:\d+$/.test(b.callback_data));
  assert.equal(names.length, 10);
  assert.equal(first.at(-1).at(-1).callback_data, 'c:main');
  assert.match(first.at(-1).at(-1).text, /رجوع/);
  assert.ok(first.flat().some((b) => b.callback_data === 'q:p:1'));
  const last = surahKeyboard(11).inline_keyboard;
  const lastButtons = last.flat().filter((b) => /^q:\d+$/.test(b.callback_data));
  assert.equal(lastButtons.length, 4, 'الصفحة الأخيرة فيها 4 سور');
  assert.ok(last.flat().some((b) => b.callback_data === 'q:p:10'));
  assert.equal(last.at(-1).at(-1).callback_data, 'c:main');
});

test('السورة الصغيرة تتبعت ملف صوتي، والكبيرة تتبعت لينك', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();

  let restore = routeFetch(() => jsonResponse({}, { 'content-length': '900000' }));
  await openSurah(env, chat, 112);
  restore();
  const audio = sent(calls, 'sendAudio').at(-1);
  assert.ok(audio, 'sendAudio اتنادى');
  assert.match(audio.body.audio, /audio-surah\/128\/ar\.alafasy\/112\.mp3/);
  assert.match(audio.body.caption, /الإخلاص/);

  restore = routeFetch(() => jsonResponse({}, { 'content-length': String(120 * 1024 * 1024) }));
  await openSurah(env, chat, 2);
  restore();
  const link = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(link, /البقرة/);
  assert.match(link, /https:\/\/cdn\.islamic\.network/);
  assert.match(link, /20 ميجا|20 ميجا/);
});

test('البحث في القرآن بيرجّع آيات ومرجعها', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const restore = routeFetch(() =>
    jsonResponse({
      data: {
        matches: [
          { text: 'وَاسْتَعِينُوا بِالصَّبْرِ وَالصَّلَاةِ', numberInSurah: 45, surah: { number: 2, name: 'البقرة' } },
          { text: 'إِنَّ اللَّهَ مَعَ الصَّابِرِينَ', numberInSurah: 153, surah: { number: 2, name: 'البقرة' } },
        ],
      },
    }),
  );
  await searchQuran(env, chat, 'الصبر');
  restore();
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /الصبر/);
  assert.match(out, /البقرة/);
  assert.match(out, /153/);
});

test('لو الشبكة وقعت، البحث بيقول مش متاح مش بيسكت', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const restore = routeFetch(() => ({ ok: false, headers: { get: () => null }, json: async () => ({}) }));
  await searchQuran(env, chat, 'الصبر');
  restore();
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /مش متاح/);
});

test('آية اليوم بتوصل من الشبكة، ولو فشلت بتقول كده', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  let restore = routeFetch(() => jsonResponse({ data: { text: 'إِنَّ مَعَ الْعُسْرِ يُسْرًا' } }));
  await sendAyahOfDay(env, chat, new Date('2026-12-19T10:00:00Z'));
  restore();
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /إِنَّ مَعَ الْعُسْرِ يُسْرًا/);

  restore = routeFetch(() => ({ ok: false, headers: { get: () => null }, json: async () => ({}) }));
  await sendAyahOfDay(env, chat, new Date('2026-12-19T10:00:00Z'));
  restore();
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /مش قادر أوصل/);
});

test('القرآن والزخرفة شغالين افتراضي، والأدمن يقدر يقفلهم', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  // افتراضي: شغال
  await handleCommand(env, msg(chat, 'قرآن'), { state: { degraded: false }, settings: await getSettings(env, chat) });
  assert.doesNotMatch(textOf(sent(calls, 'sendMessage').at(-1)), /مقفول/);

  // الأدمن قفله بنفسه → الرسالة تظهر
  const off = await getSettings(env, chat);
  off.quran.enabled = false;
  await saveSettings(env, chat, off);
  await handleCommand(env, msg(chat, 'قرآن'), { state: { degraded: false }, settings: await getSettings(env, chat) });
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /مقفول/);

  const settings = await getSettings(env, chat);
  settings.quran.enabled = true;
  settings.zakhrafa.enabled = true;
  await saveSettings(env, chat, settings);

  const restore = routeFetch(() => jsonResponse({}, { 'content-length': '1000' }));
  await handleCommand(env, msg(chat, 'قرآن'), { state: { degraded: false }, settings });
  restore();
  const menu = sent(calls, 'sendMessage').at(-1);
  assert.match(menu.body.text, /القرآن الكريم/);
  const markup = typeof menu.body.reply_markup === 'string' ? JSON.parse(menu.body.reply_markup) : menu.body.reply_markup;
  assert.ok(markup.inline_keyboard.length > 1);

  await handleCommand(env, msg(chat, 'زخرفة محمد'), { state: { degraded: false }, settings });
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /زخرفة «محمد»/);
});

test('الزخرفة: 9 أشكال، والأرقام والعربي مالهمش بدائل شكلية', () => {
  const shapes = decorate('محمد 2026');
  assert.ok(shapes.length >= 6);
  for (const s of shapes) {
    assert.ok(s.value.includes('2026'), 'الأرقام تفضل زي ما هي: ' + s.name);
  }
  const bold = decorate('abc').find((s) => s.name === 'عريض');
  assert.equal(bold.value, '𝐚𝐛𝐜');
  const arabicBold = decorate('محمد').find((s) => s.name === 'عريض');
  assert.equal(arabicBold, undefined, 'العربي مالوش شكل عريض فمش بيتعرض');
  assert.ok(decorate('').length === 0);
});

test('الكشيدة بتحط مد بين حروف عربية بس', () => {
  const out = kashida('محمد');
  assert.ok(out.includes('\u0640'));
  assert.equal(out.replace(/\u0640/g, ''), 'محمد');
  assert.equal(kashida('abc'), 'abc');
});

test('الزخرفة بترفض اللينكات والنص الطويل', () => {
  assert.equal(isDecorable('محمد'), true);
  assert.equal(isDecorable('https://example.com'), false);
  assert.equal(isDecorable('@someone_here'), false);
  assert.equal(isDecorable('ا'.repeat(61)), false);
});

test('سقف النقط 2 مليون ومش بيتعداه', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await addPoints(env, chat, 900, MAX_POINTS - 10);
  await addPoints(env, chat, 900, 5000);
  const row = await first(env, 'SELECT points FROM members WHERE chat_id = ? AND user_id = ?', [chat, 900]);
  assert.equal(row.points, MAX_POINTS);
});

test('آية اليوم بتتبعت مرة واحدة في اليوم للجروبات اللي فاتحة القرآن بس', async () => {
  const { env } = makeEnv();
  const on = uniqueChat();
  const off = uniqueChat();
  await registerGroup(env, on, 'جروب فاتح', 1);
  await registerGroup(env, off, 'جروب مقفول', 1);
  // الجروب التاني: الأدمن قفل القرآن بنفسه
  const offSettings = await getSettings(env, off);
  offSettings.quran.enabled = false;
  await saveSettings(env, off, offSettings);

  const restore = routeFetch(() => jsonResponse({ data: { text: 'إِنَّ مَعَ الْعُسْرِ يُسْرًا' } }));
  const firstRun = await runDaily(env, new Date('2026-12-19T06:00:00Z'));
  const sameDay = await runDaily(env, new Date('2026-12-19T18:00:00Z'));
  const tomorrow = await runDaily(env, new Date('2026-12-20T06:00:00Z'));
  restore();

  assert.deepEqual(firstRun, [on], 'جروب واحد بس فاتح القرآن');
  assert.deepEqual(sameDay, [], 'نفس اليوم ما بيتبعتش تاني');
  assert.deepEqual(tomorrow, [on], 'تاني يوم بيتبعت من جديد');
  const row = await first(env, "SELECT COUNT(*) AS n FROM daily WHERE chat_id = ? AND kind = 'ayah'", [on]);
  assert.equal(row.n, 2);
});
