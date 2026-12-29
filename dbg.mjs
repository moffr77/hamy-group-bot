import { makeEnv, uniqueChat } from './test/fake.js';
import { registerGroup } from './src/store.js';
import { startCup } from './src/cup.js';

const { env, calls } = makeEnv({ owner: 1, admins: [] });
const chat = uniqueChat();
await registerGroup(env, chat, 'احا', 1);
const ok = await startCup(env, chat);
console.log('started', ok);
console.log(JSON.stringify(calls.map((c) => ({ m: c.method, t: String(c.body.text || '').slice(0, 70), kb: Boolean(c.body.reply_markup) }))));
