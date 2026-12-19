import fs from 'node:fs';
import { menuText, surahKeyboard } from '../src/quran.js';
import { decorate } from '../src/zakhrafa.js';
const kb = surahKeyboard(0).inline_keyboard.map((r) => r.map((b) => b.text));
const out = { quran: { caption: menuText(0), buttons: kb }, zakhrafa: decorate('محمد') };
fs.writeFileSync('/tmp/quran-captions.json', JSON.stringify(out, null, 1));
console.log('ok');
