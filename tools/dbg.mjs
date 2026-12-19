import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';
const OWNER=1, P2=5001; let n=0;
const cb=(c,u,d)=>({update_id:++n,callback_query:{id:'cb'+n,from:{id:u,first_name:'u'+u},data:d,message:{message_id:9,chat:{id:c,type:'supergroup'}}}});
const {env,calls,db}=makeEnv(); env.__calls=calls;
const fire=async(u)=>{const b=calls.length;await handleUpdate(env,u);return calls.slice(b).map(c=>c.method+':'+String(c.body?.text||c.body?.callback_query_id||'').replace(/<[^>]+>/g,'').slice(0,50));};

// لودو
let chat=uniqueChat(); await registerGroup(env,chat,'ج',OWNER);
let s=await getSettings(env,chat); s.games={enabled:true}; await saveSettings(env,chat,s);
console.log('ludo start', await fire(cb(chat,OWNER,'g:ludo')), JSON.stringify(arena.get(chat)?.players));
console.log('join P2', await fire(cb(chat,P2,'ld:join')), JSON.stringify(arena.get(chat)?.players));
console.log('join OWNER', await fire(cb(chat,OWNER,'ld:join')), JSON.stringify(arena.get(chat)?.players));
console.log('go', await fire(cb(chat,OWNER,'ld:go')), JSON.stringify(arena.get(chat)).slice(0,120));

// حجر ورقة مقص
chat=uniqueChat(); await registerGroup(env,chat,'ج',OWNER); s=await getSettings(env,chat); s.games={enabled:true}; await saveSettings(env,chat,s);
await fire(cb(chat,OWNER,'g:rps'));
for (let i=0;i<8;i++){ const st=arena.get(chat); if(!st){console.log('rps ended at',i);break;} const r=await fire(cb(chat,OWNER,'rps:rock')); console.log('rps',i,st.score+'-'+st.bot, r.join(' | ').slice(0,70)); }
