import { makeEnv, uniqueChat } from '/workspace/hamy-group-bot/test/fake.js';
import { registerGroup } from '/workspace/hamy-group-bot/src/store.js';
import { handleUpdate } from '/workspace/hamy-group-bot/src/index.js';

const { env } = makeEnv({ owner: 1, admins: [] });
const chat = uniqueChat();
await registerGroup(env, chat, 'احا', 1);
const msg = (uid, text) => ({ update_id: Math.random(), message: { message_id: Math.floor(Math.random() * 1e6), date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: uid, first_name: 'u' + uid }, text } });

await handleUpdate(env, msg(1, 'احكام'));

const db = env.DB;
const list = [];
env.DB = { prepare: (sql) => { list.push(sql.replace(/\s+/g, ' ').slice(0, 100)); return db.prepare(sql); }, exec: (q) => db.exec(q), batch: (st) => db.batch(st) };
await handleUpdate(env, msg(700, 'انا'));
console.log('ops for «انا» =', list.length);
list.forEach((s, i) => console.log(i + 1, s));
