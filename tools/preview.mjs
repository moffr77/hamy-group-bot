// معاينة محلية: نفس HTML الإنتاج، بس fetch بيترد عليه بملف بيانات حقيقي.
// الاستخدام: node tools/preview.mjs data.json out.html
import fs from 'node:fs';
import { MINI_HTML } from '../src/miniapp.js';

const [dataPath, outPath] = process.argv.slice(2);
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const stub = `<script>
window.onerror = (m) => { document.title = 'ERR ' + m; };
window.addEventListener('unhandledrejection', (e) => { document.title = 'REJ ' + (e.reason && e.reason.message || e.reason); });
window.__preview = ${JSON.stringify(data)};
window.fetch = async (url, init) => {
  const body = JSON.parse(init.body || '{}');
  const key = body.action + (body.chatId ? ':' + body.chatId : '');
  const payload = window.__preview[key] || { ok: false, error: 'no_preview_data' };
  return { json: async () => payload };
};
</script>`;
const nav = `<script>
window.addEventListener('load', async () => {
  const steps = ${JSON.stringify(data.__nav || [])};
  for (const sel of steps) {
    await new Promise((r) => setTimeout(r, 250));
    const node = document.querySelector(sel);
    if (node) node.click();
  }
});
</script>`;
fs.writeFileSync(outPath, MINI_HTML.replace('<body>', '<body>' + stub).replace('</body>', nav + '</body>'));
console.log('preview →', outPath);
