// بوابة بنك الأسئلة بتشتغل من جوه السويت كمان، مش في الـCI بس.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('بوابات بنك الأسئلة كلها بتعدي', () => {
  const script = fileURLToPath(new URL('../scripts/bank-gates.mjs', import.meta.url));
  const out = execFileSync(process.execPath, [script], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /بوابات بنك الأسئلة عدّت/);
});
