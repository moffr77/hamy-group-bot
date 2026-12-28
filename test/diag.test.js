// /diag: فحص للقراءة بس بمفتاح — مفيش أي رسالة بتطلع منه.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv } from './fake.js';
import { run } from '../src/store.js';

const KEY = 'k7-test-diag';

async function callDiag(env, qs = '') {
  const { default: worker } = await import('../src/index.js');
  const res = await worker.fetch(new Request('https://bot.test/diag' + qs), env, {});
  return { status: res.status, body: res.status === 200 ? await res.json() : await res.text() };
}

test('/diag من غير مفتاح أو بمفتاح غلط = ٤٠٣', async () => {
  const { env } = makeEnv();
  assert.equal((await callDiag(env)).status, 403, 'من غير مفتاح');
  assert.equal((await callDiag(env, '?key=غلط&chat=-100123')).status, 403, 'مفتاح غلط');
});

test('/diag من غير مفتاح متخزن في config = ٤٠٣ حتى لو بعت أي حاجة', async () => {
  const { env } = makeEnv();
  assert.equal((await callDiag(env, '?key=&chat=-100123')).status, 403);
});

test('/diag بالمفتاح الصح بيرجّع حالة البوت في الشات والويب هوك', async () => {
  const { env } = makeEnv();
  await run(env, "INSERT INTO config (key, value) VALUES ('diag:key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [KEY]);
  const { status, body } = await callDiag(env, `?key=${KEY}&chat=-1005890976345`);
  assert.equal(status, 200);
  assert.equal(body.bot, 'HamyGroupBot');
  assert.equal(body.member.status, 'administrator', 'البوت أدمن في القناة');
  assert.ok('webhook' in body, 'حالة الويب هوك موجودة');
  assert.equal(typeof body.webhook.url_set, 'boolean', 'حالة الويب هوك boolean');
  assert.ok('pending_updates' in body.webhook && 'allowed_updates' in body.webhook, 'الحقول كلها موجودة');
});

test('/diag من غير chat مابيطلبش حالة عضوية', async () => {
  const { env } = makeEnv();
  await run(env, "INSERT INTO config (key, value) VALUES ('diag:key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [KEY]);
  const { status, body } = await callDiag(env, `?key=${KEY}`);
  assert.equal(status, 200);
  assert.equal(body.member, null);
});
