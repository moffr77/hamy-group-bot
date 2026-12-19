import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';
const OWNER=1, P2=5001; let n=0;
const cb=(c,u,d)=>({update_id:++n,callback_query:{id:'cb'+n,from:{id:u,first_name:'u'+u},data:d,message:{message_id:9,chat:{id:c,type:'supergroup'}}}});
const {env,calls,db}=makeEnv(); env.__calls=calls;
const fire=async(u)=>{const b=calls.length;await handleUpdate(env,u);return calls.slice(b).map(c=>c.method+':'+String(c.body?.text||c.body?.callback_data||'').replace(/<[^>]+>/g,'').replace(/\n/g,' ').slice(0,60));};

let chat=uniqueChat(); await registerGroup(env,chat,'ج',OWNER);
let s=await getSettings(env,chat); s.games={enabled:true}; await saveSettings(env,chat,s);
await fire(cb(chat,P2,'g:ludo'));
await fire(cb(chat,P2,'ld:join')); await fire(cb(chat,OWNER,'ld:join')); await fire(cb(chat,OWNER,'ld:go'));
for (let i=0;i<12;i++){
  const st=arena.get(chat); if(!st){console.log('ludo ended at',i);break;}
  const cur=st.players[st.turn]?.id;
  const kb=[...calls].reverse().find(c=>c.body?.reply_markup)?.body.reply_markup.inline_keyboard;
  console.log(i,'turn',cur,'kb',JSON.stringify(kb).slice(0,120));
  const r=await fire(cb(chat,cur,'ld:roll')); console.log('  →',r.join(' | ').slice(0,120));
}
console.log('points', JSON.stringify(db.prepare('SELECT user_id,points FROM members WHERE chat_id=?').all(chat)));
