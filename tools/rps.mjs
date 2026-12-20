import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';
const OWNER=1; let n=0;
const cb=(c,u,d)=>({update_id:++n,callback_query:{id:'cb'+n,from:{id:u,first_name:'محمد'},data:d,message:{message_id:9,chat:{id:c,type:'supergroup'}}}});
const {env,calls,db}=makeEnv(); env.__calls=calls;
let wins=0, losses=0, pts=0;
for (let g=0; g<12; g++){
  const chat=uniqueChat(); await registerGroup(env,chat,'ج',OWNER);
  const s=await getSettings(env,chat); s.games={enabled:true}; await saveSettings(env,chat,s);
  await handleUpdate(env,cb(chat,OWNER,'g:rps'));
  for (let i=0;i<40;i++){ const st=arena.get(chat); if(!st){break;} await handleUpdate(env,cb(chat,OWNER,['rps:rock','rps:paper','rps:scissors'][i%3])); }
  const row=db.prepare('SELECT points FROM members WHERE chat_id=? AND user_id=?').get(chat,OWNER);
  if (row && row.points>0){ wins++; pts+=row.points; } else losses++;
}
console.log('حجر ورقة مقص: 12 ماتش · كسبت في', wins, '· خسرت في', losses, '· مجموع النقط', pts);
