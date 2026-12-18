import fs from 'node:fs';
import { CARD, GROUP_WELCOME } from '../src/cards.js';
import { panelText, panelKeyboard, privateKeyboard } from '../src/features.js';
import { defaultSettings } from '../src/store.js';

const settings = defaultSettings();
const panel = {
  caption: panelText(settings, -1005763170680),
  buttons: panelKeyboard(settings).inline_keyboard.map((r) => r.map((b) => b.text)),
};
const out = {
  main: { caption: CARD.main().caption, buttons: CARD.main().buttons.map((r) => r.map((b) => b.text)) },
  group: { caption: GROUP_WELCOME('احا').caption, buttons: GROUP_WELCOME('احا').buttons.map((r) => r.map((b) => b.text)) },
  panel,
  keyboard: privateKeyboard().keyboard.map((r) => r.map((b) => b.text)),
};
fs.writeFileSync('/tmp/captions.json', JSON.stringify(out, null, 1));
console.log('ok', Object.keys(out));
