// ترتيب المعالجات: الأوامر الأول، وردود اللعبة بعدها.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, uniqueChat } from './fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup } from '../src/store.js';

const OWNER = 1, MEMBER = 21;
let n = 0;

const say = (env, chat, uid, text) =>
  handleUpdate(env, {
    update_id: ++n,
    message: { message_id: ++n, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'u' + uid }, text },
  });

async function scene() {
  const { env, calls } = makeEnv({ owner: OWNER, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  return { env, calls, chat };
}

const textsSince = (calls, from) =>
  calls.slice(from).map((c) => String(c.body.caption || c.body.text || '')).join(' | ');

test('القايمة بترد في الجروب بكارت فيه زرار الهمسة', async () => {
  const { env, calls, chat } = await scene();
  const before = calls.length;
  await say(env, chat, MEMBER, 'القايمة');
  assert.match(textsSince(calls, before), /الرئيسية|بوت جروبات/, 'كارت القايمة نزل في الجروب');
  const kb = JSON.stringify(calls.slice(before).map((c) => c.body.reply_markup || {}));
  assert.ok(kb.includes('همسة'), 'زرار الهمسة موجود');
});

test('القايمة بتعدي حتى لو فيه لعبة مفتوحة', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, MEMBER, 'المشنقه');
  const before = calls.length;
  await say(env, chat, MEMBER, 'القايمة');
  const out = textsSince(calls, before);
  assert.match(out, /الرئيسية|بوت جروبات/, 'الأمر وصل قبل رد اللعبة');
  assert.doesNotMatch(out, /مش فاهم/, 'مش رد اللعبة');
});

test('المربعات بتفتح بالكتابة حتى لو فيه لعبة مفتوحة', async () => {
  const { env, calls, chat } = await scene();
  await say(env, chat, MEMBER, 'المشنقه');
  const before = calls.length;
  await say(env, chat, MEMBER, 'المربعات');
  assert.match(textsSince(calls, before), /٢٥ مربع/, 'المربعات فتحت');
});
