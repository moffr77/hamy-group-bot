// بوابة قبل أي نشر: لو فيه راوت تجريبي في الملف اللي هينشر، النشر بيتوقف.
import fs from 'node:fs';

const FILES = ['src/index.js'];
const BAD = [
  { re: /pathname\s*===\s*'\/sim'/, why: 'راوت /sim التجريبي' },
  { re: /pathname\s*===\s*'\/del'/, why: 'راوت /del التجريبي' },
  { re: /TEST ONLY/, why: 'علامة TEST ONLY' },
  { re: /SIMK7Q2|DELK7Q2/, why: 'مفتاح اختبار متسرب' },
];

let bad = 0;
for (const file of FILES) {
  const text = fs.readFileSync(file, 'utf8');
  for (const { re, why } of BAD) {
    if (re.test(text)) {
      console.error(`✖ ${file}: لقيت ${why} — النشر موقوف.`);
      bad += 1;
    }
  }
  // أي راوت مش معروف لازم يكون متسجل في القايمة المسموحة
  const routes = [...text.matchAll(/url\.pathname\s*===\s*'([^']+)'/g)].map((m) => m[1]);
  // /ai-probe: راوت مؤقت اتوافق عليه من main (POST · مفتاح من الداتابيز · جروب الاختبار من
  // config · سقف ٥٠/يوم · مش بيبعت تيليجرام) — يتشال في نفس اليوم بعد مقارنة الـprompt.
  const allowed = new Set(['/app', '/app/', '/app/api', '/health', '/status', '/diag', '/setup', '/ai-probe', '/']);
  for (const route of routes) {
    if (!allowed.has(route)) {
      console.error(`✖ ${file}: راوت غير متوقع «${route}» — راجعه قبل النشر.`);
      bad += 1;
    }
  }
  console.log(`✔ ${file}: الراوتات ${[...new Set(routes)].join(' · ') || '(مفيش)'}`);
}
if (bad) process.exit(1);
console.log('✔ مفيش راوت تجريبي — النشر مسموح.');
