// قياس: كام استعلام D1 بيروح على رسالة عادية في جروب (طلب محمد 2026-12-29).
import { makeEnv, uniqueChat } from '../test/fake.js';
import { registerGroup } from '../src/store.js';
import { handleUpdate } from '../src/index.js';

function counted(env) {
  const db = env.DB;
  const stats = { prepare: 0, run: 0, first: 0, all: 0 };
  const wrapStmt = (stmt) => ({
    bind: (...a) => wrapStmt(stmt.bind(...a)),
    run: (...a) => { stats.run += 1; return stmt.run(...a); },
    first: (...a) => { stats.first += 1; return stmt.first(...a); },
    all: (...a) => { stats.all += 1; return stmt.all(...a); },
  });
  env.DB = { prepare: (sql) => { stats.prepare += 1; return wrapStmt(db.prepare(sql)); }, exec: (q) => db.exec(q) };
  return stats;
}

const CASES = ['ههههههههههههههه 😂', 'ازيك يا شباب', 'كلام عادي خالص مش أمر'];
for (const text of CASES) {
  const { env } = makeEnv({ owner: 1, admins: [] });
  const chat = uniqueChat();
  await registerGroup(env, chat, 'احا', 1);
  const stats = counted(env);
  await handleUpdate(env, { update_id: 1, message: { message_id: 1, date: 1, chat: { id: chat, type: 'supergroup', title: 'x' }, from: { id: 21, first_name: 'عضو' }, text } });
  console.log(`«${text}» → prepare ${stats.prepare} · first ${stats.first} · all ${stats.all} · run ${stats.run}`);
}
