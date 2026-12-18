import fs from 'node:fs';
import { GROUP_WELCOME } from '../src/cards.js';
import { G, V, violationNote, pick } from '../src/voice.js';
import { greeting } from '../src/voice.js';

const welcome = GROUP_WELCOME('احا');
const out = {
  welcome: { caption: welcome.caption, buttons: welcome.buttons.map((r) => r.map((b) => b.text)) },
  game: {
    start: G.guessStart('بنرتاح فيها', 'ا'),
    win: G.win('محمد', 'اجازه', 2),
  },
  warning: violationNote({ type: 'links', reason: 'لينك' }, 'محمد', ''),
  whisper: G.whisperCard('ميسي'),
  lockReply: V.lockChanged('الروابط', true),
  greeting: greeting(),
};
fs.writeFileSync('/tmp/voice_captions.json', JSON.stringify(out, null, 1));
console.log(out.game.start);
console.log(out.game.win);
console.log(out.warning);
