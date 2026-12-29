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
env.DB = {
  prepare: (sql) => {
    const stack = new Error().stack.split('\n').slice(2, 5).map((l) => l.trim().replace(/\(.*\/src\//, '(').replace(/:\d+\)$/, ')')).join(' < ');
    list.push([sql.replace(/\s+/g, ' ').slice(0, 60), stack]);
    return db.prepare(sql);
  },
  exec: (q) => db.exec(q),
  batch: (st) => db.batch(st),
};
await handleUpdate(env, msg(700, 'انا'));
list.forEach(([sql, st], i) => console.log(String(i + 1).padStart(2), sql, '|', st));
