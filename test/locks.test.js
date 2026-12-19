// حارس: أي قفل معروض للمستخدم لازم يكون متقرا فعلاً في كود الحماية — مفيش مفتاح بيلف في الفراغ.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOCK_LABELS } from '../src/panel.js';

test('كل قفل في اللوحة بيتقرا في كود الحماية', () => {
  const src = ['protect.js', 'index.js', 'features.js']
    .map((f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'))
    .join('\n');
  for (const key of Object.keys(LOCK_LABELS)) {
    assert.ok(new RegExp('locks\\??\\.' + key + '\\b').test(src), 'قفل ميت مالوش كود: ' + key);
  }
});
