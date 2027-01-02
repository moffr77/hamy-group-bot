// 2026-12-30 · «منشن الكل»: للمشرفين بس، ١٠٠ منشن في الرسالة، دفعات عبر الكرون، وتقدم برسالة واحدة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup, all, first } from '../src/store.js';
import { handleUpdate } from '../src/index.js';
import { drainTagQueue } from '../src/features.js';

const OWNER = 8368500979, ADMIN = 77, MEMBER = 21;
let n = 0;
const msg = (c, u, t) => ({ update_id: ++n, message: { message_id: ++n, date: 1, chat: { id: c, type: 'supergroup', title: 'ج' }, from: { id: u, first_name: 'u' + u }, text: t } });

async function seeded(count) {
  const box = makeEnv({ owner: OWNER, admins: [ADMIN] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'ج', OWNER);
  for (let i = 0; i < count; i++) {
    box.db.prepare('INSERT INTO members (chat_id, user_id, first_name, last_seen) VALUES (?,?,?,?)')
      .run(chat, 500000 + i, 'عضو' + i, new Date().toISOString());
  }
  return { ...box, chat };
}

test('منشن الكل: عضو عادي بيترفض', async () => {
  const { env, chat, calls } = await seeded(5);
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'منشن الكل'));
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text));
  assert.ok(out.some((t) => /للمشرفين/.test(t)), 'العضو العادي مردش عليه برفض: ' + JSON.stringify(out));
  assert.equal((await all(env, 'SELECT id FROM tag_queue', [])).length, 0, 'العضو العادي قدر يجهّز منشن');
});

test('منشن الكل: ٢٥٠ عضو = ٣ رسايل، كل واحدة ١٠٠ منشن بالآيدي', async () => {
  const { env, chat, calls } = await seeded(250);
  const before = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'منشن الكل'));
  const rows = await all(env, 'SELECT text FROM tag_queue WHERE chat_id = ? ORDER BY id', [chat]);
  const total = Number((await first(env, 'SELECT COUNT(*) AS n FROM members WHERE chat_id = ?', [chat]))?.n || 0);
  const counts = rows.map((r) => (r.text.match(/tg:\/\/user\?id=/g) || []).length);
  assert.equal(rows.length, Math.ceil(total / 100), `عدد الرسايل ${rows.length} لـ${total} عضو`);
  assert.equal(counts.reduce((a, b) => a + b, 0), total, 'مجموع المنشن مش قد الأعضاء: ' + JSON.stringify(counts));
  for (const c of counts.slice(0, -1)) assert.equal(c, 100, 'رسالة فيها ' + c + ' منشن بدل ١٠٠');
  // تيليجرام بيعدّ النص الظاهر بعد فك الماركب — مش طول الـHTML.
  for (const r of rows) {
    const visible = r.text.replace(/<[^>]+>/g, '');
    assert.ok(visible.length <= 4096, 'النص الظاهر أطول من ٤٠٩٦: ' + visible.length);
  }
  const job = JSON.parse((await first(env, 'SELECT value FROM state WHERE key = ?', [`tagjob:${chat}`]))?.value || '{}');
  assert.equal(job.total, total, 'إجمالي المهمة مش قد الأعضاء');
  const progress = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text));
  assert.ok(progress.some((t) => /اتعمل منشن لـ٠ من/.test(t)), 'مفيش رسالة تقدم: ' + JSON.stringify(progress));
});

test('منشن الكل: مفيش تشغيلين ورا بعض', async () => {
  const { env, chat, calls } = await seeded(30);
  await handleUpdate(env, msg(chat, ADMIN, 'منشن الكل'));
  const before = calls.length;
  await handleUpdate(env, msg(chat, ADMIN, 'منشن الكل'));
  const out = calls.slice(before).filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text));
  assert.ok(out.some((t) => /فيه منشن شغال/.test(t)), 'التشغيل التاني ماترفضش: ' + JSON.stringify(out));
});

test('الكرون بينفّذ الدفعات وبيكمّل الباقي بعدها', async () => {
  const { env, chat } = await seeded(250);
  await handleUpdate(env, msg(chat, ADMIN, 'منشن الكل'));
  const firstTick = await drainTagQueue(env);
  assert.ok(firstTick >= 1 && firstTick <= 20, 'دورة واحدة بعتت ' + firstTick);
  const left = await first(env, 'SELECT COUNT(*) AS n FROM tag_queue', []);
  assert.equal(Number(left.n), 0, 'فضل رسايل في الطابور');
});

test('429: بيرجع خطوة، بيستنى retry_after، وبيكمّل من نفس المكان', async () => {
  const { env, chat } = await seeded(250);
  await handleUpdate(env, msg(chat, ADMIN, 'منشن الكل'));
  const before = (await all(env, 'SELECT id FROM tag_queue WHERE chat_id = ?', [chat])).length;
  globalThis.__tg429 = 1;
  await drainTagQueue(env);
  globalThis.__tg429 = 0;
  const job = JSON.parse((await first(env, 'SELECT value FROM state WHERE key = ?', [`tagjob:${chat}`]))?.value || '{}');
  assert.equal(job.rate, 4, 'المعدل مااتنصّفش للحد الأدنى: ' + job.rate);
  assert.ok(Number(job.next_at) > Date.now(), 'مفيش استناه لـretry_after');
  const still = (await all(env, 'SELECT id FROM tag_queue WHERE chat_id = ?', [chat])).length;
  assert.equal(still, before, 'الطابور اتمسح بدل ما يفضل');
  // بعد ما الوقت يعدي، بيكمّل من نفس المكان
  await new Promise((r) => setTimeout(r, 1100));
  const after = await drainTagQueue(env);
  assert.ok(after > 0, 'ماكملش بعد الاستناه');
});

// 2026-12-30 · القفل: يمسح كل حاجة ما عدا رسايل صاحب البوت بحسابه.
test('القفل بيمسح رسايل الأعضاء ووضع الإخفاء، ويسيب المشرفين وصاحب البوت', async () => {
  const { makeEnv: mk, uniqueChat: uc } = await import('./fake.js');
  const { registerGroup: reg, getSettings: gs, saveSettings: ss } = await import('../src/store.js');
  const { handleUpdate: hu } = await import('../src/index.js');
  const OWNER = 8368500979, ADMIN = 4242, ANON = 1087968824;
  const box = mk({ owner: OWNER, admins: [ADMIN] });
  const chat = uc();
  await reg(box.env, chat, 'ج', OWNER);
  const st = await gs(box.env, chat);
  st.locked = true;
  await ss(box.env, chat, st);
  const send = async (uid, text) => {
    const before = box.calls.length;
    await hu(box.env, { update_id: Date.now() + uid, message: { message_id: Math.floor(Date.now() / 1000), date: 1, chat: { id: chat, type: 'supergroup', title: 'ج' }, from: { id: uid, first_name: 'u' + uid }, text } });
    return box.calls.slice(before).filter((c) => c.method === 'deleteMessage').length;
  };
  // 2027-01-02 · القفل بيمنع الكلام مش الأوامر: «عضو عادي» فيها كلمة أمر مسجّلة
  // («عضو») فبتعدي. الكلام العادي هو اللي بيتمسح.
  assert.equal(await send(555, 'ازيك يا شباب عاملين ايه النهاردة'), 1, 'رسالة العضو ماتمسحتش');
  assert.equal(await send(ADMIN, 'كلام مشرف'), 0, 'رسالة المشرف اتمسحت');
  assert.equal(await send(ANON, 'كلام بوضع الاخفاء'), 1, 'رسالة وضع الإخفاء ماتمسحتش');
  assert.equal(await send(OWNER, 'كلام محمد'), 0, 'رسالة صاحب البوت اتمسحت');
});
