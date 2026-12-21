import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { getSettings, first, registerGroup, saveSettings } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import {
  MENU,
  drainTagQueue,
  handlePrivate,
  handleWhisperDm,
  handleCallback,
  handleCommand,
  onNewMembers,
  openWhisper,
  passGate,
  startWhisper,
  tagAll,
  welcomeText,
} from '../src/features.js';
import { isMuted, mute, punish } from '../src/protect.js';

const OWNER = 1;
const ADMIN_ID = 4242;
const MEMBER = 77;

function msg(chatId, userId, text, extra = {}) {
  return {
    message_id: 5,
    chat: { id: chatId, type: 'supergroup', title: 'جروب المذاكرة' },
    from: { id: userId, first_name: 'محمد', username: 'moffr' },
    text,
    ...extra,
  };
}

test('whisper works in a fresh group with no setup, and an admin can still close it', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  // جروب جديد من غير أي تفعيل: «همسه» بترد على طول
  await startWhisper(env, msg(chat, OWNER, 'همسه', { reply_to_message: { from: { id: 900 } } }), await getSettings(env, chat));
  assert.doesNotMatch(textOf(sent(calls, 'sendMessage').at(-1)), /مقفولة/);
  // والأدمن لو قفلها بنفسه، الرسالة بتظهر
  const settings = await getSettings(env, chat);
  settings.whisper.enabled = false;
  await startWhisper(env, msg(chat, OWNER, 'همسه', { reply_to_message: { from: { id: 900 } } }), settings);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /مقفولة/);
});

test('a whisper asks in the DM, never in the group, and never takes the replied text', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  settings.whisper.enabled = true;
  await startWhisper(
    env,
    msg(chat, OWNER, 'همسه', { reply_to_message: { from: { id: 900, first_name: 'سارة' }, text: 'كلام مش بتاعي' } }),
    settings,
  );
  // مفيش ولا رسالة في الجروب
  assert.equal(sent(calls, 'sendMessage').filter((m) => m.body?.chat_id === chat).length, 0);
  const dm = sent(calls, 'sendMessage').at(-1);
  assert.equal(dm.body.chat_id, OWNER);
  assert.match(textOf(dm), /اكتب نص الهمسة/);
  // النص بييجي من رسالة العضو في الخاص
  await handleWhisperDm(env, { message_id: 5, chat: { id: OWNER, type: 'private' }, from: { id: OWNER }, text: 'نصي أنا' });
  const row = await first(env, 'SELECT * FROM whispers WHERE from_id = ? ORDER BY created_at DESC LIMIT 1', [OWNER]);
  assert.equal(row.body, 'نصي أنا');
  assert.equal(row.to_id, 900);
  // والكارت نزل في الجروب بعد النص بس
  const card = sent(calls, 'sendMessage').filter((m) => m.body?.chat_id === chat).at(-1);
  assert.match(textOf(card), /همسة لـ/);
  assert.doesNotMatch(textOf(card), /نصي أنا/); // نص الهمسة مش بيظهر في الكارت
  assert.doesNotMatch(textOf(card), /بقرا النص/);
});

test('an admin locks links by typing the Arabic command', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  await handleCommand(env, msg(chat, OWNER, 'قفل الروابط'), {});
  const settings = await getSettings(env, chat);
  assert.equal(settings.locks.links, true);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /قفلت الروابط/);
});

test('a member cannot change the locks', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  await handleCommand(env, msg(chat, MEMBER, 'قفل الروابط'), {});
  assert.equal((await getSettings(env, chat)).locks.links, false);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /للأدمن/);
});

test('the penalty rides along with the lock command', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await handleCommand(env, msg(chat, OWNER, 'قفل الروابط بالكتم'), {});
  const settings = await getSettings(env, chat);
  assert.equal(settings.locks.links, true);
  assert.equal(settings.penalty, 'mute');
});

test('opening a lock clears it again', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await handleCommand(env, msg(chat, OWNER, 'قفل السب'), {});
  assert.equal((await getSettings(env, chat)).locks.words, true);
  await handleCommand(env, msg(chat, OWNER, 'فتح السب'), {});
  assert.equal((await getSettings(env, chat)).locks.words, false);
});

test('the settings panel toggles a lock through a button', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  const cb = {
    id: 'cb1',
    from: { id: OWNER, first_name: 'محمد' },
    message: { chat: { id: chat, type: 'supergroup' }, message_id: 9 },
    data: 'l:links',
  };
  await handleCallback(env, cb, {});
  assert.equal((await getSettings(env, chat)).locks.links, true);
});

test('welcome text fills the name and the group', () => {
  const settings = { welcome: { enabled: true, text: 'أهلًا {NAME} في {GROUP}' } };
  assert.equal(welcomeText(settings, { title: 'جروب المذاكرة' }, { first_name: 'سارة' }), 'أهلًا سارة في جروب المذاكرة');
});

test('with the gate on, a new member is restricted and gets a button', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  settings.gate.enabled = true;
  await onNewMembers(env, { chat: { id: chat, title: 'جروب' }, new_chat_members: [{ id: 500, first_name: 'سارة' }] }, settings);
  assert.equal(sent(calls, 'restrictChatMember').length, 1);
  const card = sent(calls, 'sendMessage').at(-1);
  assert.match(card.body.reply_markup.inline_keyboard[0][0].callback_data, /^gate:500$/);
});

test('only the named member can pass the gate', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const wrong = await passGate(env, { id: 'c', from: { id: 999 }, message: { chat: { id: chat } } }, 500);
  assert.equal(sent(calls, 'restrictChatMember').length, 0);
  await passGate(env, { id: 'c', from: { id: 500, first_name: 'سارة' }, message: { chat: { id: chat } } }, 500);
  assert.equal(sent(calls, 'restrictChatMember').length, 1);
});

test('tag all refuses a member and queues chunks of eight for an admin', async () => {
  const { env, calls, db } = makeEnv();
  const chat = uniqueChat();
  for (let i = 0; i < 20; i += 1) {
    db.prepare('INSERT INTO members (chat_id, user_id, first_name, last_seen) VALUES (?, ?, ?, ?)').run(chat, 100 + i, `عضو${i}`, '2026-12-19T00:00:00Z');
  }
  await tagAll(env, msg(chat, MEMBER, 'تاك للكل'), await getSettings(env, chat), false);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /للأدمن/);

  await tagAll(env, msg(chat, OWNER, 'تاك للكل'), await getSettings(env, chat), true);
  const rows = db.prepare('SELECT * FROM tag_queue WHERE chat_id = ?').all(chat);
  assert.equal(rows.length, 3, '20 members at 8 per message is three messages');
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /3 رسالة/);
});

test('the tag queue drains and clears itself', async () => {
  const { env, calls, db } = makeEnv();
  const chat = uniqueChat();
  db.prepare('INSERT INTO members (chat_id, user_id, first_name, last_seen) VALUES (?, ?, ?, ?)').run(chat, 100, 'عضو', '2026-12-19T00:00:00Z');
  await tagAll(env, msg(chat, OWNER, 'تاك للكل'), await getSettings(env, chat), true);
  const before = sent(calls, 'sendMessage').length;
  const drained = await drainTagQueue(env);
  assert.equal(drained, 1);
  assert.equal(sent(calls, 'sendMessage').length, before + 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tag_queue').get().n, 0);
});

test('a whisper needs a reply, then only the named member can open it', async () => {
  const { env, calls, db } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  settings.whisper.enabled = true;

  await startWhisper(env, msg(chat, OWNER, 'همسه'), settings);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /رد على رسالة/);

  const card = await startWhisper(
    env,
    msg(chat, OWNER, 'همسه كلام سري', { reply_to_message: { from: { id: 900, first_name: 'سارة' } } }),
    settings,
  );
  assert.equal(card.ok, true);
  const row = db.prepare('SELECT * FROM whispers').get();
  assert.equal(row.to_id, 900);
  assert.equal(row.body, 'كلام سري');

  const intruder = await openWhisper(env, { id: 'x', from: { id: 901 }, data: `wh:${row.id}` }, row.id);
  assert.equal(intruder.ok, true);
  assert.equal(sent(calls, 'sendMessage').filter((c) => c.body.chat_id === 900).length, 0);

  await openWhisper(env, { id: 'y', from: { id: 900 }, data: `wh:${row.id}` }, row.id);
  assert.equal(sent(calls, 'sendMessage').filter((c) => c.body.chat_id === 900).length, 1);
  assert.ok(db.prepare('SELECT opened_at FROM whispers WHERE id = ?').get(row.id).opened_at);
});

test('punish deletes the message and counts a warning', async () => {
  const { env, calls, db } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  settings.penalty = 'warn';
  const message = msg(chat, MEMBER, 'https://example.com');
  const steps = await punish(env, message, settings, { type: 'links', reason: 'لينك' });
  assert.equal(sent(calls, 'deleteMessage').length, 1);
  assert.deepEqual(steps, ['delete', 'warn:1']);
  assert.equal(db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER).warnings, 1);
});

test('the warning limit applies the penalty and resets the counter', async () => {
  const { env, calls, db } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  settings.penalty = 'warn';
  settings.warn_limit = 2;
  settings.warn_action = 'kick';
  db.prepare('INSERT INTO members (chat_id, user_id, warnings) VALUES (?, ?, 1)').run(chat, MEMBER);
  const steps = await punish(env, msg(chat, MEMBER, 'سبام'), settings, { type: 'links', reason: 'لينك' });
  assert.deepEqual(steps, ['delete', 'warn-limit:kick']);
  assert.ok(sent(calls, 'banChatMember').length >= 1, 'kick bans then unbans');
  assert.equal(db.prepare('SELECT warnings FROM members WHERE chat_id = ? AND user_id = ?').get(chat, MEMBER).warnings, 0);
});

test('a muted member is recorded and recognised', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  await mute(env, chat, MEMBER, 'delete');
  const row = await isMuted(env, chat, MEMBER);
  assert.equal(row.mode, 'delete');
  assert.equal(await isMuted(env, chat, 12345), null);
});

test('replying «شكرا» gives the other member a point and reputation', async () => {
  const { env, db } = makeEnv();
  const chat = uniqueChat();
  await handleCommand(env, msg(chat, MEMBER, 'شكرا', { reply_to_message: { from: { id: 900, first_name: 'سارة' } } }), {});
  const row = db.prepare('SELECT points, reputation FROM members WHERE chat_id = ? AND user_id = ?').get(chat, 900);
  assert.equal(row.points, 1);
  assert.equal(row.reputation, 1);
});

test('adding the bot past the cap makes it say so and leave', async () => {
  const { env, calls } = makeEnv({ maxGroups: 1 });
  const firstChat = uniqueChat();
  await handleUpdate(env, {
    my_chat_member: {
      chat: { id: firstChat, type: 'supergroup', title: 'أ' },
      from: { id: OWNER },
      new_chat_member: { status: 'administrator' },
    },
  });
  const secondChat = uniqueChat();
  await handleUpdate(env, {
    my_chat_member: {
      chat: { id: secondChat, type: 'supergroup', title: 'ب' },
      from: { id: OWNER },
      new_chat_member: { status: 'administrator' },
    },
  });
  assert.equal(sent(calls, 'leaveChat').length, 1);
  assert.equal(sent(calls, 'leaveChat')[0].body.chat_id, secondChat);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /لحدّي/);
});

test('a group message that breaks a lock is deleted end to end', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  await handleUpdate(env, {
    my_chat_member: {
      chat: { id: chat, type: 'supergroup', title: 'جروب' },
      from: { id: OWNER },
      new_chat_member: { status: 'administrator' },
    },
  });
  const settings = await getSettings(env, chat);
  settings.locks.links = true;
  const { saveSettings } = await import('../src/store.js');
  await saveSettings(env, chat, settings);

  await handleUpdate(env, { message: msg(chat, MEMBER, 'خدوا اللينك https://example.com') });
  assert.equal(sent(calls, 'deleteMessage').length, 1);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /محمد/);
});

test('an unregistered group still gets protection once settings exist', async () => {
  const { env } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  assert.equal(settings.locks.links, false);
  assert.ok(await first(env, 'SELECT COUNT(*) AS n FROM groups'));
});


test('the private chat answers with a banner card and a menu that stays under the message', async () => {
  const { env, calls } = makeEnv();
  const dm = 555;
  await handlePrivate(env, { chat: { id: dm, type: 'private' }, from: { id: dm, first_name: 'محمد' }, text: '/start' });
  const card = sent(calls, 'sendPhoto').at(-1);
  assert.match(card.body.caption, /الرئيسية/);
  assert.doesNotMatch(card.body.caption, /Cyborg/);
  assert.equal(card.body.parse_mode, 'HTML');
  assert.ok(card.body.photo.blob || typeof card.body.photo === 'string', 'the banner goes out as a photo or its file_id');
  const inline = JSON.parse(card.body.reply_markup).inline_keyboard.flat().map((b) => b.text);
  assert.ok(inline.includes('⚙️ جروباتي'));
  assert.ok(inline.some((t) => t.includes('ضيفني لجروبك')));

  const msg = sent(calls, 'sendMessage').at(-1);
  // مفيش كيبورد تحت الشات خلاص: بنطلب من تيليجرام يمسحه
  const markup = typeof msg.body.reply_markup === 'string' ? JSON.parse(msg.body.reply_markup) : msg.body.reply_markup;
  assert.equal(markup.remove_keyboard, true);
  assert.ok(!msg.body.text.trim().startsWith('/'), 'the intro does not tell people to type a slash');
});

test('جروباتي says plainly when there is no group yet', async () => {
  const { env, calls } = makeEnv();
  const dm = 556;
  await handlePrivate(env, { chat: { id: dm, type: 'private' }, from: { id: dm, first_name: 'محمد' }, text: 'جروباتي' });
  const card = sent(calls, 'sendPhoto').at(-1);
  assert.match(card.body.caption, /مش في جروب/);
  const markup = JSON.parse(card.body.reply_markup);
  assert.match(markup.inline_keyboard.at(-1)[0].text, /رجوع/);
});

test('ضيفني لجروبك gives the add link as a button, not a promise of cash', async () => {
  const { env, calls } = makeEnv();
  const dm = 557;
  await handlePrivate(env, { chat: { id: dm, type: 'private' }, from: { id: dm, first_name: 'محمد' }, text: MENU.add });
  const card = sent(calls, 'sendPhoto').at(-1);
  assert.match(card.body.caption, /مش فلوس/);
  const markup = JSON.parse(card.body.reply_markup);
  assert.match(markup.inline_keyboard[0][0].url, /startgroup=true/);
});

test('every button in the menu opens its own card, emoji or not', async () => {
  const { env, calls } = makeEnv();
  const dm = 558;
  const from = { id: dm, first_name: 'محمد' };
  for (const [label, needle] of [
    [MENU.games, /الألعاب/],
    [MENU.whisper, /همسة/],
    [MENU.confess, /صارحني/],
    [MENU.protect, /الحماية/],
    [MENU.points, /النقط/],
    [MENU.all, /كل المميزات/],
  ]) {
    const before = calls.length;
    await handlePrivate(env, { chat: { id: dm, type: 'private' }, from, text: label });
    const card = sent(calls.slice(before), 'sendPhoto').at(-1);
    assert.ok(card, 'a card goes out for ' + label);
    assert.match(card.body.caption, needle);
  }
});

test('الألعاب تشتغل في الخاص حتى لو الألعاب مقفولة في الجروبات', async () => {
  const { env, calls } = makeEnv();
  const dm = 559;
  await handleUpdate(env, {
    callback_query: {
      id: 'cb-game',
      from: { id: dm, first_name: 'محمد' },
      message: { message_id: 9, chat: { id: dm, type: 'private' } },
      data: 'g:guess',
    },
  });
  const msg = sent(calls, 'sendMessage').at(-1);
  assert.match(msg.body.text, /خمّن الرقم|رقم/);
});

test('زر نقاطي في كارت النقط بيرد بإجمالي النقط', async () => {
  const { env, calls } = makeEnv();
  const dm = 560;
  await handleUpdate(env, {
    callback_query: {
      id: 'cb-points',
      from: { id: dm, first_name: 'محمد' },
      message: { message_id: 9, chat: { id: dm, type: 'private' }, photo: [{ file_id: 'x' }] },
      data: 'c:points:me',
    },
  });
  const msg = sent(calls, 'sendMessage').at(-1);
  assert.match(msg.body.text, /نقاطك/);
});

test('درع الجروب بيكتم الانضمام المتتابع لما يتفتح', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  settings.locks.raid = true;
  for (let i = 0; i < 6; i += 1) {
    await onNewMembers(env, { chat: { id: chat, type: 'supergroup', title: 'احا' }, new_chat_members: [{ id: 900 + i, first_name: 'عضو' + i }] }, settings);
  }
  assert.ok(sent(calls, 'restrictChatMember').length >= 1, 'فيه كتم للجداد');
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /هجوم انضمام/);
});

test('كشف التنكر بيكتم اسم بيقوله أدمن', async () => {
  const { env, calls, kv } = makeEnv();
  const chat = uniqueChat();
  const settings = await getSettings(env, chat);
  settings.locks.fake = true;
  kv.set(`admins:${chat}`, JSON.stringify(['ميسي']));
  await onNewMembers(env, { chat: { id: chat, type: 'supergroup', title: 'احا' }, new_chat_members: [{ id: 777, first_name: 'ميسي' }] }, settings);
  assert.ok(sent(calls, 'restrictChatMember').length >= 1);
  assert.match(textOf(sent(calls, 'sendMessage').at(-1)), /الاسم ده مش ليك/);
});

test('جروباتي بتعرض الجروبات اللي هو مشرف فيها وبتفتح لوحة كل واحد', async () => {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [ADMIN_ID] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'جروب المذاكرة', OWNER);
  await handlePrivate(env, { chat: { id: ADMIN_ID, type: 'private' }, from: { id: ADMIN_ID, first_name: 'محمد' }, text: 'جروباتي' });
  const card = sent(calls, 'sendPhoto').at(-1);
  assert.match(card.body.caption, /شايفك مشرف في 1 جروب/, 'العدد بأرقام عربي-هندي');
  const buttons = JSON.parse(card.body.reply_markup).inline_keyboard.flat();
  const mine = buttons.find((b) => b.callback_data === 'dg:' + chat);
  assert.ok(mine, 'كل جروب ليه زرار يفتح لوحته');
  assert.match(mine.text, /جروب المذاكرة/);
});

// ---------------- مواقيت الصلاة / أذكار / حديث ----------------

test('مواقيت الصلاة: بتقرا من API وترجع المواقيت بالعربي', async () => {
  const { prayerTimes } = await import('../src/islamic.js');
  const fake = async () => ({
    ok: true,
    json: async () => ({ data: { timings: { Fajr: '05:14', Sunrise: '06:47', Dhuhr: '11:53', Asr: '14:41', Maghrib: '16:59', Isha: '18:22' }, date: { hijri: { date: '01-01-1448' } } } }),
  });
  const res = await prayerTimes('الاسكندريه', fake, new Date('2026-12-21T10:00:00Z'));
  assert.equal(res.ok, true);
  assert.match(res.lines.join(' '), /الفجر/);
  assert.match(res.lines.join(' '), /05:14/);
  // لو الـAPI وقع: مفيش استثناء
  const bad = await prayerTimes('القاهرة', async () => ({ ok: false, status: 500 }), new Date());
  assert.equal(bad.ok, false);
});

test('أذكار وحديث اليوم: ثابتين في نفس اليوم ومتغيرين', async () => {
  const { athkarOfDay, hadithOfDay, ATHKAR_MORNING, ATHKAR_EVENING, HADITHS } = await import('../src/islamic.js');
  const d1 = new Date('2026-12-21T10:00:00Z');
  assert.equal(athkarOfDay('morning', d1), athkarOfDay('morning', d1));
  assert.ok(ATHKAR_MORNING.includes(athkarOfDay('morning', d1)));
  assert.ok(ATHKAR_EVENING.includes(athkarOfDay('evening', d1)));
  const [text, src] = hadithOfDay(d1);
  assert.ok(HADITHS.some(([t]) => t === text));
  assert.ok(src.length > 3);
});

test('أوامر الصلاة/الأذكار/الحديث بترد في الخاص وفي الجروب', async () => {
  const { env, calls } = makeEnv();
  const user = 5150;
  const { handleUpdate } = await import('../src/index.js');
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('aladhan.com')) {
      return {
        ok: true,
        json: async () => ({ data: { timings: { Fajr: '05:14', Sunrise: '06:47', Dhuhr: '11:53', Asr: '14:41', Maghrib: '16:59', Isha: '18:22' }, date: { hijri: { date: '01-01-1448' } } } }),
      };
    }
    return realFetch(url, init);
  };
  let seq = 0;
  const dm = (text) => { seq += 1; return { update_id: seq, message: { message_id: 900 + seq, date: 1, chat: { id: user, type: 'private' }, from: { id: user, first_name: 'محمد' }, text } }; };
  await handleUpdate(env, dm('مواقيت الصلاة'));
  const salah = calls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(salah.body.text, /مواقيت الصلاة/);
  assert.match(salah.body.text, /الفجر/);
  // الأذكار والحديث بقوا كروت صور (كابشن) — النص لسه بديل لو الصورة مش رضيت تتبعت
  await handleUpdate(env, dm('اذكار الصباح'));
  assert.match(calls.filter((c) => c.method === 'sendPhoto').at(-1).body.caption, /أذكار الصباح/);
  assert.match(String(calls.filter((c) => c.method === 'sendPhoto').at(-1).body.photo), /athkar_m\.png/);
  await handleUpdate(env, dm('حديث اليوم'));
  assert.match(calls.filter((c) => c.method === 'sendPhoto').at(-1).body.caption, /حديث اليوم/);
  assert.match(String(calls.filter((c) => c.method === 'sendPhoto').at(-1).body.photo), /hadith_\d+\.png/);
});

test('قايمة الشتيمة: بتمسك السباب الحقيقي ومبتلمسش الكلام العادي', async () => {
  const { containsBadWord } = await import('../src/text.js');
  assert.ok(containsBadWord('انت كسمك'));
  assert.ok(containsBadWord('يا شرموط'));
  assert.ok(containsBadWord('خول'));
  // كلام عادي ميتقفلش
  assert.equal(containsBadWord('انت غبي بس مضحك'), null);
  assert.equal(containsBadWord('الجو حر النهاردة'), null);
  assert.equal(containsBadWord('حمار في المذاكرة'), null);
});

test('إحصائيات الجروب: بترد بكارت فيه أكتر الأعضاء نشاطًا', async () => {
  const { env, calls } = makeEnv({ owner: 1, admins: [1] });
  const { handleUpdate } = await import('../src/index.js');
  const { registerGroup } = await import('../src/store.js');
  const chat = -1007778889999;
  await registerGroup(env, chat, 'جروب تست', 1);
  let seq = 0;
  const send = (from, text) => handleUpdate(env, { update_id: ++seq, message: { message_id: 500 + seq, date: 1, chat: { id: chat, type: 'supergroup', title: 'جروب تست' }, from: { id: from, first_name: 'عضو' + from }, text } });
  await send(11, 'السلام عليكم');
  await send(12, 'ازيكم');
  await send(11, 'عاملين ايه');
  const before = calls.length;
  await send(11, 'احصائيات');
  const after = calls.slice(before);
  const out = after.filter((c) => c.method === 'sendMessage' || c.method === 'sendPhoto').map((c) => JSON.stringify(c.body)).join(' ');
  assert.ok(after.length > 0, 'مفيش رد على احصائيات: ' + JSON.stringify(after.map((c) => c.method)) + ' || ' + JSON.stringify(calls.slice(-3).map((c) => c.method)));
  assert.match(out, /[اإ]حصائيات|الأعضاء|رسايل|نشاط|نقط/i, 'الرد: ' + out.slice(0, 200));
});
