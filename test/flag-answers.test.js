// باج «قبرص» (محمد 2026-12-29): الإجابة الصح كانت بتترفض، والسبب بيانات مكررة
// (قبرص وقبرص الشمالية بنفس العلم) + مطابقة حرفية. التست ده بيقفل الاتنين.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat, sent } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';
import { COUNTRIES } from '../src/world-data.js';
import { nameMatches } from '../src/arena.js';

const OWNER = 1, MEMBER = 21;
let n = 0;
const msg = (chat, from, text) => ({
  update_id: ++n,
  message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'احا' }, from: { id: from, first_name: 'عضو' + from }, text },
});

async function scene() {
  const box = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(box.env, chat, 'احا', OWNER);
  return { ...box, chat };
}

const norm = (t) => String(t).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

test('بيانات الدول: مفيش اسم أو كود أو عاصمة مكرر (ده اللي خلّى «قبرص» تترفض)', () => {
  const names = COUNTRIES.map((c) => norm(c[0]));
  const codes = COUNTRIES.map((c) => c[2]);
  const caps = COUNTRIES.map((c) => norm(c[1]));
  assert.equal(new Set(names).size, names.length, 'فيه اسم دولة مكرر');
  assert.equal(new Set(codes).size, codes.length, 'فيه كود دولة مكرر (نفس العلم لدولتين)');
  assert.equal(new Set(caps).size, caps.length, 'فيه عاصمة مكررة (التلميح بيبقى ملخبط)');
});

test('المطابقة: الأسماء الرسمية والدارجة وبدون «ال» بتتقبل', () => {
  const cases = [
    ['قبرص', 'قبرص'], ['جمهورية قبرص', 'قبرص'],
    ['مصر', 'مصر'], ['جمهورية مصر العربية', 'مصر'],
    ['اليونان', 'اليونان'], ['الجمهورية اليونانية', 'اليونان'],
    ['إيطاليا', 'إيطاليا'], ['الجمهورية الإيطالية', 'إيطاليا'],
    ['إسبانيا', 'إسبانيا'], ['مملكة إسبانيا', 'إسبانيا'],
    ['تركيا', 'تركيا'], ['الجمهورية التركية', 'تركيا'],
    ['السعودية', 'السعودية'], ['المملكة العربية السعودية', 'السعودية'], ['سعودية', 'السعودية'],
    ['الإمارات', 'الإمارات'], ['الامارات العربية المتحدة', 'الإمارات'], ['امارات', 'الإمارات'],
    ['المغرب', 'المغرب'], ['المملكة المغربية', 'المغرب'],
    ['تونس', 'تونس'], ['الجمهورية التونسية', 'تونس'],
    ['الأردن', 'الأردن'], ['المملكة الأردنية الهاشمية', 'الأردن'], ['اردن', 'الأردن'],
    ['ألمانيا', 'ألمانيا'], ['جمهورية ألمانيا الاتحادية', 'ألمانيا'], ['المانيا', 'ألمانيا'],
  ];
  for (const [said, name] of cases) {
    assert.ok(nameMatches(norm(said), norm(name)), `«${said}» مرفوضة لـ«${name}»`);
  }
  // ومش بنقبل حاجة غلط
  assert.equal(nameMatches(norm('قبرص الشمالية'), norm('قبرص')), false, 'اسم غلط اتقبل');
  assert.equal(nameMatches(norm('فرنسا'), norm('إيطاليا')), false, 'دولة تانية اتقبلت');
});

test('لعب حقيقي: التلميح بيدل على دولة واحدة والإجابة بتتقبل', async () => {
  const { env, calls, chat } = await scene();
  for (let round = 0; round < 6; round += 1) {
    await handleUpdate(env, msg(chat, MEMBER, 'الغاء'));
    const before = calls.length;
    await handleUpdate(env, msg(chat, MEMBER, 'اعلام'));
    const card = sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).at(-1);
    assert.ok(card, 'اللعبة مبدأتش');
    const hint = String(card.body.text).match(/عاصمتها (.+)$/);
    assert.ok(hint, 'مفيش تلميح عاصمة في السؤال');
    const country = COUNTRIES.find((c) => norm(c[1]) === norm(hint[1].trim()));
    assert.ok(country, `عاصمة مش موجودة في الجدول: ${hint[1]}`);
    const after = calls.length;
    await handleUpdate(env, msg(chat, MEMBER, country[0]));
    const reply = sent(calls.slice(after), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).at(-1);
    assert.match(String(reply?.body.text || ''), /عرفها/, `«${country[0]}» اترفضت (تلميح: ${hint[1]})`);
  }
});

// 2026-12-29 · محمد: جروب فيه لعبة ميتنكّدش على الكلام العادي، والتنكيت مرة واحدة بس.
test('لعبة مفتوحة: الكلام العادي صفر رد، والتنكيت مرة كل ٩٠ ثانية', async () => {
  const { env, calls, chat } = await scene();
  await handleUpdate(env, msg(chat, MEMBER, 'اعلام'));
  const before = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'ازيك يا شباب عاملين ايه النهاردة'));
  assert.equal(sent(calls.slice(before), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).length, 0, 'ردّ على كلام عادي');
  const before2 = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'تفاحة'));
  const first = sent(calls.slice(before2), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.equal(first.length, 1, 'مفيش تنكيت على محاولة قصيرة');
  // المحاولة التانية ليها سطر مختلف (مش تنكيت مكرر): «آخر محاولة».
  const before3 = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'برتقانة'));
  const second = sent(calls.slice(before3), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat));
  assert.equal(second.length, 1, 'مفيش سطر للمحاولة التانية');
  assert.match(String(second[0].body.text), /آخر محاولة/);
  // وكلام عادي تاني في نفس الدقيقة ⇒ صفر (التنكيت اتقفل ٩٠ ثانية).
  const before4 = calls.length;
  await handleUpdate(env, msg(chat, MEMBER, 'انا رايح اشرب شاي وراجع'));
  assert.equal(sent(calls.slice(before4), 'sendMessage').filter((c) => Number(c.body.chat_id) === Number(chat)).length, 0, 'تنكّت تاني في نفس الدقيقة');
});
