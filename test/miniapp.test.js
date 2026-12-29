import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

import { makeEnv, uniqueChat } from './fake.js';
import { registerGroup, addPoints } from '../src/store.js';
import { handleAppApi, verifyInitData } from '../src/miniapp.js';

const OWNER = 1;

/** initData حقيقي موقّع بنفس توكن البوت المستخدم في الاختبار. */
function signedInitData(token, user, authDate = Math.floor(Date.now() / 1000)) {
  const params = new URLSearchParams();
  params.set('auth_date', String(authDate));
  params.set('user', JSON.stringify(user));
  const checkString = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  params.set('hash', createHmac('sha256', secret).update(checkString).digest('hex'));
  return params.toString();
}

const post = (body) => new Request('https://x/app/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('initData مزيف = مرفوض', async () => {
  assert.equal(await verifyInitData('test-token', 'user=%7B%22id%22%3A1%7D&hash=deadbeef'), null);
  assert.equal(await verifyInitData('test-token', ''), null);
});

test('initData صحيح = مقبول، والقديم أكتر من يوم مرفوض', async () => {
  const fresh = signedInitData('test-token', { id: 77, first_name: 'محمد' });
  assert.equal((await verifyInitData('test-token', fresh)).id, 77);
  const old = signedInitData('test-token', { id: 77 }, Math.floor(Date.now() / 1000) - 90000);
  assert.equal(await verifyInitData('test-token', old), null);
});

test('من غير initData: 401 — ومفيش بيانات', async () => {
  const { env } = makeEnv({ owner: OWNER });
  const res = await handleAppApi(env, post({ action: 'cards' }));
  assert.equal(res.status, 401);
});

test('user_id في الـbody مش بيفتح حاجة', async () => {
  const { env } = makeEnv({ owner: OWNER });
  const res = await handleAppApi(env, post({ action: 'top', user_id: OWNER }));
  assert.equal(res.status, 401);
});

test('الشاشات الأربعة بترجّع بيانات حقيقية للمستخدم المتحقق', async () => {
  const { env } = makeEnv({ owner: OWNER });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', OWNER);
  await addPoints(env, chat, 55, 40, 'عضو55');
  const initData = signedInitData('test-token', { id: 55, first_name: 'عضو55' });

  const cards = await (await handleAppApi(env, post({ action: 'cards', initData }))).json();
  assert.equal(cards.ok, true);
  assert.equal(typeof cards.unique, 'number');
  assert.ok(Array.isArray(cards.cards));

  const top = await (await handleAppApi(env, post({ action: 'top', initData }))).json();
  assert.equal(top.ok, true);
  assert.equal(top.me.points, 40);
  assert.equal(top.top[0].me, true);

  const stats = await (await handleAppApi(env, post({ action: 'stats', initData }))).json();
  assert.equal(stats.ok, true);
  assert.equal(stats.points, 40);

  const titles = await (await handleAppApi(env, post({ action: 'titles', initData }))).json();
  assert.equal(titles.ok, true);
  assert.ok(Array.isArray(titles.titles));
});
