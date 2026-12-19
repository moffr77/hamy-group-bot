import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';
import { games } from '../src/games.js';
const OWNER=1; let n=0;
const cb=(c,u,d)=>({update_id:++n,callback_query:{id:'cb'+n,from:{id:u,first_name:'محمد'},data:d,message:{message_id:9,chat:{id:c,type:'supergroup'}}}});
const {env,calls,db}=makeEnv(); env.__calls=calls;
for (const g of ['g:quiz','g:rps','g:ludo']) {
  const chat=uniqueChat(); await registerGroup(env,chat,'ج',OWNER);
  const s=await getSettings(env,chat); s.games={enabled:true}; await saveSettings(env,chat,s);
  await handleUpdate(env,cb(chat,OWNER,g));
  const st=arena.get(chat)||games.get(chat);
  const kb=[...calls].reverse().find(c=>c.body?.reply_markup)?.body.reply_markup.inline_keyboard;
  console.log(g,'state=',JSON.stringify(st,(k,v)=>v instanceof Set?[...v]:v).slice(0,260));
  console.log('   kb=',JSON.stringify(kb).slice(0,220));
}
