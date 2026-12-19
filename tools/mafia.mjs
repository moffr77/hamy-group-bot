import { makeEnv, uniqueChat } from '../test/fake.js';
import { handleUpdate } from '../src/index.js';
import { registerGroup, getSettings, saveSettings } from '../src/store.js';
import { arena } from '../src/arena.js';
const OWNER=1; const PS=[5001,5002,5003]; let n=0;
const cb=(c,u,d,priv=false)=>({update_id:++n,callback_query:{id:'cb'+n,from:{id:u,first_name:'u'+u},data:d,message:{message_id:9,chat:{id:c,type:priv?'private':'supergroup'}}}});
const {env,calls,db}=makeEnv(); env.__calls=calls;
const fire=async(u)=>{const b=calls.length;await handleUpdate(env,u);return calls.slice(b);};
const chat=uniqueChat(); await registerGroup(env,chat,'ج',OWNER);
const s=await getSettings(env,chat); s.games={enabled:true}; await saveSettings(env,chat,s);
await fire(cb(chat,OWNER,'g:mafia'));
for (const p of PS) await fire(cb(chat,p,'mf:join'));
await fire(cb(chat,OWNER,'mf:join'));
await fire(cb(chat,OWNER,'mf:go'));
const st=arena.get(chat);
console.log('phase', st?.phase, 'players', st?.players?.length, 'roles', JSON.stringify(st?.players?.map(p=>[p.id,p.role])));
// اضغط أزرار الليل لكل واحد في الخاص
for (let round=0; round<6; round++){
  const state=arena.get(chat); if(!state){console.log('انتهت عند',round);break;}
  if (state.phase==='night') {
    for (const p of state.players) {
      const dm=[...calls].reverse().find(c=>c.method==='sendMessage' && c.body?.chat_id===p.id && c.body?.reply_markup);
      if (!dm) continue;
      const btn=dm.body.reply_markup.inline_keyboard.flat()[0];
      if (btn) await fire(cb(p.id,p.id,btn.callback_data,true));
    }
  } else if (state.phase==='day' || state.phase==='vote') {
    const kb=[...calls].reverse().find(c=>c.body?.reply_markup && c.body?.chat_id===chat)?.body.reply_markup.inline_keyboard;
    const v=kb?.flat().find(b=>/mf:vote:/.test(b.callback_data));
    if (v) for (const p of state.players.filter(x=>x.alive)) await fire(cb(chat,p.id,v.callback_data));
  }
  console.log('round',round,'phase',arena.get(chat)?.phase, 'alive', arena.get(chat)?.players?.filter(p=>p.alive).length);
}
console.log('نقط', JSON.stringify(db.prepare('SELECT user_id,points FROM members WHERE chat_id=?').all(chat)));
