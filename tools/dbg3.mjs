import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';
const OWNER=1, P2=5001; let n=0;
const cb=(c,u,d)=>({update_id:++n,callback_query:{id:'cb'+n,from:{id:u,first_name:'u'+u},data:d,message:{message_id:9,chat:{id:c,type:'supergroup'}}}});
const {env,calls,db}=makeEnv(); env.__calls=calls;
const fire=async(u)=>{const b=calls.length;await handleUpdate(env,u);return calls.slice(b);};
const txt=(m)=>m.filter(c=>c.body?.text).map(c=>String(c.body.text).replace(/<[^>]+>/g,'').replace(/\n/g,' ')).join(' | ');

// لودو لحد الفوز
let chat=uniqueChat(); await registerGroup(env,chat,'ج',OWNER);
let s=await getSettings(env,chat); s.games={enabled:true}; await saveSettings(env,chat,s);
await fire(cb(chat,OWNER,'g:ludo')); await fire(cb(chat,P2,'ld:join')); await fire(cb(chat,OWNER,'ld:join')); await fire(cb(chat,OWNER,'ld:go'));
let res='';
for (let i=0;i<80;i++){ const st=arena.get(chat); if(!st){res='ended@'+i;break;} const cur=st.players[st.turn]?.id; const m=await fire(cb(chat,cur,'ld:roll')); const t=txt(m); if(/كسب|خلص|فاز/.test(t)) res='win@'+i+' '+t.slice(0,60); }
console.log('لودو:', res || 'لسه شغالة', '· نقط:', JSON.stringify(db.prepare('SELECT user_id,points FROM members WHERE chat_id=?').all(chat)));

// رص لحد الفوز
chat=uniqueChat(); await registerGroup(env,chat,'ج',OWNER); s=await getSettings(env,chat); s.games={enabled:true}; await saveSettings(env,chat,s);
await fire(cb(chat,OWNER,'g:rps'));
let rr='';
const moves=['rps:rock','rps:paper','rps:scissors'];
for (let i=0;i<40;i++){ const st=arena.get(chat); if(!st){rr='ended@'+i;break;} const m=await fire(cb(chat,OWNER,moves[i%3])); const t=txt(m); if(/كسب|خسر/.test(t)&&/اللعبة|خلصت|مبروك/.test(t)) rr='win@'+i+' '+t.slice(-60); }
console.log('حجر ورقة مقص:', rr || 'لسه شغالة', '· نقط:', JSON.stringify(db.prepare('SELECT user_id,points FROM members WHERE chat_id=?').all(chat)));
