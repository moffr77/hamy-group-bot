// اختبارات بالطريقة اللي الناس بتكتب بيها فعلاً: شدّة، همزة، نقطتين، علامة استفهام.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';

const OWNER = 1;
const MEMBER = 5150;

async function group() {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [999] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  const send = (uid, text) =>
    handleUpdate(env, {
      update_id: Math.floor(Math.random() * 1e9),
      message: { message_id: Math.floor(Math.random() * 1e6), date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: uid, first_name: 'عضو' }, text },
    });
  return { env, calls, chat, send };
}

test('لعبة الإيموجي بتشتغل بكل طرق الكتابة', async () => {
  for (const text of ['خمّن الإيموجي', 'خمن الايموجي', 'خمّن الايموجي؟', 'احزر الايموجي', 'خمن الايموجي!']) {
    const { calls, send } = await group();
    const before = calls.length;
    await send(MEMBER, text);
    const m = sent(calls, 'sendMessage').slice(before).at(-1);
    assert.ok(m, `«${text}» لازم يرد بسؤال`);
    assert.match(m.body.text, /خمّن الإيموجي/, `«${text}» رد بسؤال`);
    const kb = typeof m.body.reply_markup === 'string' ? JSON.parse(m.body.reply_markup) : m.body.reply_markup;
    assert.equal(kb.inline_keyboard.flat().length, 4, `«${text}» ٤ اختيارات`);
  }
});

test('«اقرا لي» بالنقطتين وبدونهم بيرد بصوت', async () => {
  for (const text of ['اقرا لي: الجو حلو', 'اقرأ لي الجو حلو', 'اقرالي الجو حلو']) {
    const { calls, send } = await group();
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (String(url).includes('translate_tts')) {
        const mp3 = new Uint8Array(5000);
        mp3[0] = 0xff; mp3[1] = 0xfb; mp3[2] = 0x90; mp3[3] = 0x00;
        return { ok: true, arrayBuffer: async () => mp3.buffer };
      }
      return realFetch(url, init);
    };
    try {
      await send(MEMBER, text);
    } finally {
      globalThis.fetch = realFetch;
    }
    const audio = sent(calls, 'sendAudio').at(-1);
    assert.ok(audio, `«${text}» لازم يبعت صوت`);
    assert.ok(Number(audio.body.duration) > 0, `«${text}» المدة متسجلة`);
    // النص اللي بيتقرأ مفيهوش نقطتين في أوله
    const tts = calls.find((c) => String(c.body?.url || c.url || '').includes('translate_tts'));
    if (tts) assert.ok(!/q=%3A/.test(String(tts.url || tts.body?.url)), 'مفيش نقطتين في أول النص');
  }
});

test('قايمة الألعاب فيها خمّن الإيموجي', async () => {
  const { env, calls, chat } = await group();
  await handleUpdate(env, {
    update_id: 77,
    callback_query: { id: 'cbg', from: { id: MEMBER, first_name: 'عضو' }, data: 'c:games', message: { message_id: 12, chat: { id: chat, type: 'supergroup' }, text: 'x' } },
  });
  const all = calls.flatMap((c) => {
    const kb = c.body?.reply_markup;
    if (!kb) return [];
    const parsed = typeof kb === 'string' ? JSON.parse(kb) : kb;
    return (parsed.inline_keyboard || []).flat().map((b) => `${b.text}|${b.callback_data}`);
  });
  assert.ok(all.some((b) => b.includes('g:emoji')), 'زرار اللعبة موجود');
});

test('كارت «كل المميزات» بيذكر المواقيت والأذكار والحديث', async () => {
  const { env, calls, chat } = await group();
  await handleUpdate(env, {
    update_id: 78,
    callback_query: { id: 'cba', from: { id: MEMBER, first_name: 'عضو' }, data: 'c:all', message: { message_id: 13, chat: { id: chat, type: 'supergroup' }, text: 'x' } },
  });
  const texts = calls.map((c) => c.body?.caption || c.body?.text || '').join('\n');
  assert.match(texts, /مواقيت الصلاة/);
  assert.match(texts, /أذكار/);
  assert.match(texts, /حديث اليوم/);
});

test('«اقرا لي» في الخاص (DM) بكل الصيغ — دي اللي كانت مكسورة في الإنتاج', async () => {
  const { makeEnv: mk, sent: s } = await import('./fake.js');
  const variants = ['اقرا لي: النص ده', 'اقرا لي النص ده', 'اقرأ لي الجو حلو', 'اقرالي حاجة', 'سمعني الجو حلو'];
  for (const text of variants) {
    const { env, calls } = mk({ owner: 1 });
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (String(url).includes('translate_tts')) {
        const mp3 = new Uint8Array(5000);
        mp3[0] = 0xff; mp3[1] = 0xfb; mp3[2] = 0x90; mp3[3] = 0x00;
        return { ok: true, arrayBuffer: async () => mp3.buffer };
      }
      return realFetch(url, init);
    };
    try {
      await handleUpdate(env, {
        update_id: 501,
        message: { message_id: 1, date: 1, chat: { id: 777001, type: 'private' }, from: { id: 777001, first_name: 'محمد' }, text },
      });
    } finally {
      globalThis.fetch = realFetch;
    }
    const audio = s(calls, 'sendAudio').at(-1);
    assert.ok(audio, `«${text}» في الخاص لازم يبعت صوت`);
    assert.ok(Number(audio.body.duration) > 0, `«${text}» المدة متسجلة`);
    assert.equal(s(calls, 'sendMessage').filter((c) => /قايمة|الأزرار/.test(c.body.text || '')).length, 0, 'مفيش قايمة أزرار بدل الصوت');
  }
});

test('«اقرا لي» لوحدها في الخاص بتطلب النص مش قايمة أزرار', async () => {
  const { env, calls } = await group();
  await handleUpdate(env, {
    update_id: 502,
    message: { message_id: 1, date: 1, chat: { id: 777002, type: 'private' }, from: { id: 777002, first_name: 'محمد' }, text: 'اقرا لي' },
  });
  const m = sent(calls, 'sendMessage').at(-1);
  assert.match(m.body.text, /ابعت النص/);
});

test('«اقرا لي» بالرد على رسالة بتقرأ الرسالة نفسها (خاص وجروب)', async () => {
  for (const type of ['private', 'supergroup']) {
    const { env, calls } = makeEnv({ owner: 1 });
    const chat = type === 'private' ? 777003 : uniqueChat();
    if (type === 'supergroup') await registerGroup(env, chat, 'احا', 1);
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (String(url).includes('translate_tts')) {
        const mp3 = new Uint8Array(5000);
        mp3[0] = 0xff; mp3[1] = 0xfb; mp3[2] = 0x90; mp3[3] = 0x00;
        return { ok: true, arrayBuffer: async () => mp3.buffer };
      }
      return realFetch(url, init);
    };
    try {
      await handleUpdate(env, {
        update_id: 503,
        message: {
          message_id: 2, date: 1, chat: { id: chat, type }, from: { id: 777003, first_name: 'محمد' }, text: 'اقرا لي',
          reply_to_message: { message_id: 1, date: 1, chat: { id: chat, type }, from: { id: 777004, first_name: 'سارة' }, text: 'الجو النهاردة حلو' },
        },
      });
    } finally {
      globalThis.fetch = realFetch;
    }
    const audio = sent(calls, 'sendAudio').at(-1);
    assert.ok(audio, `بالرد في ${type} لازم يبعت صوت`);
    assert.ok(Number(audio.body.duration) > 0, 'المدة متسجلة');
  }
});

test('علامات الترقيم في آخر الأمر مش بتكسره', async () => {
  const cases = [
    ['الاعدادات؟', 'الاعدادات'],
    ['احصائيات!', 'احصائيات'],
    ['سؤال؟', 'سؤال'],
    ['توب الاسبوع.', 'توب الاسبوع'],
    ['اقتبس!', 'اقتبس'],
  ];
  for (const [variant] of cases) {
    const { env, calls } = makeEnv({ owner: 1, admins: [4242] });
    const chat = uniqueChat();
    await registerGroup(env, chat, 'احا', 1);
    const before = calls.length;
    await handleUpdate(env, {
      update_id: 91,
      message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 4242, first_name: 'أحمد' }, text: variant },
    });
    const got = calls.slice(before).filter((c) => ['sendMessage', 'sendPhoto', 'editMessageText'].includes(c.method));
    assert.ok(got.length > 0, `«${variant}» لازم يرد`);
  }
});

test('اختصارات الجروب: التوب · المتجر · قوانين · الحماية · اسأل', async () => {
  for (const word of ['التوب', 'المتجر', 'قوانين', 'الحمايه', 'اسأل', 'السؤال التالي']) {
    const { env, calls } = makeEnv({ owner: 1, admins: [4242] });
    const chat = uniqueChat();
    await registerGroup(env, chat, 'احا', 1);
    const before = calls.length;
    await handleUpdate(env, {
      update_id: 92,
      message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: 4242, first_name: 'أحمد' }, text: word },
    });
    const got = calls.slice(before).filter((c) => ['sendMessage', 'sendPhoto', 'editMessageText'].includes(c.method));
    assert.ok(got.length > 0, `«${word}» لازم يرد`);
  }
});

test('أمر تغيير الصوت بيتحفظ وبيغيّر الصوت فعلاً', async () => {
  const { env, calls } = makeEnv({ owner: 8368500979 });
  const U = { id: 8368500979, first_name: 'محمد' };
  const send = (text) => handleUpdate(env, { update_id: Math.floor(Math.random()*1e9), message: { message_id: 1, date: 1, chat: { id: U.id, type: 'private' }, from: U, text } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('translate_tts')) {
      const mp3 = new Uint8Array(5000);
      mp3[0] = 0xff; mp3[1] = 0xfb; mp3[2] = 0x90; mp3[3] = 0x00;
      return { ok: true, arrayBuffer: async () => mp3.buffer };
    }
    return realFetch(url, init);
  };
  try {
    await send('اقرا بصوت بنت');
  } finally {
    globalThis.fetch = realFetch;
  }
  const reply = sent(calls, 'sendMessage').at(-1);
  assert.match(reply.body.text, /بصوت بنت/);
  const { getSettings } = await import('../src/store.js');
  assert.equal((await getSettings(env, U.id)).voice, 'female');
});
