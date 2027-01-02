// أداة الاختيار: بتقرا بوستات القناة (JSON من D1) وتقول السور المستخدمة،
// والمكررة، والجاي من غير تكرار.
//
//   node scripts/quran-plan.mjs --posts dump.json
//   node scripts/quran-plan.mjs --posts dump.json --next 2
//
// dump.json = [{ "id": 11, "body": "﴿…﴾" }, …] لصفوف جدول posts بتاع القناة.
import fs from 'node:fs';
import { auditPosts, planSurahs, surahName } from '../src/quran-plan.js';

const args = process.argv.slice(2);
const get = (flag, def = null) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const file = get('--posts');
if (!file) {
  console.error('محتاج --posts dump.json (صفوف posts: id و body)');
  process.exit(2);
}

const posts = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!Array.isArray(posts)) {
  console.error('الملف لازم يكون مصفوفة من {id, body}');
  process.exit(2);
}

// البوست اللي عليه error (فات وقته أو فشل) مش هينشر — مش بيتحسب «اتنشر».
const live = posts.filter((p) => !p.error);
const skipped = posts.length - live.length;

const { used, dupes, unknown } = auditPosts(live);
console.log(`البوستات: ${live.length}${skipped ? ` (+${skipped} ملغي)` : ''} · سور معروفة: ${used.length} · مش معروفة: ${unknown.length}`);
console.log(`السور المستخدمة: ${[...new Set(used)].sort((a, b) => a - b).map((n) => `${n} ${surahName(n)}`).join(' · ')}`);
if (dupes.length) {
  console.log(`⚠️ مكررة: ${[...new Set(dupes)].map((n) => `${n} ${surahName(n)}`).join(' · ')}`);
} else {
  console.log('✔ مفيش تكرار في الطابور');
}
if (unknown.length) console.log(`⚠️ بوستات مش عارف سورتها (id): ${unknown.join(', ')}`);

const next = Number(get('--next', '0'));
if (next > 0) {
  const picks = planSurahs(used, next);
  if (picks.length < next) console.log('⚠️ خلصت السور المسموحة');
  console.log(`الجاي (من غير تكرار): ${picks.map((n) => `${n} ${surahName(n)}`).join(' · ')}`);
}
if (dupes.length) process.exit(1);
