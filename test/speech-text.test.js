import test from 'node:test';
import assert from 'node:assert/strict';
import { speakableText, numberToWords } from '../src/speech-text.js';

test('الأرقام بتتقري بكلام مصري', () => {
  assert.equal(numberToWords(2026), 'ألفين وستة وعشرين');
  assert.equal(numberToWords(21), 'واحد وعشرين');
  assert.equal(numberToWords(100), 'مية');
  assert.equal(numberToWords(1000), 'ألف');
  assert.equal(numberToWords(2000), 'ألفين');
  assert.equal(numberToWords(5), 'خمسة');
});

test('كلام الأوامر مبيتقريش', () => {
  assert.equal(speakableText('اقرا لي: الجو النهاردة حلو'), 'الجو النهاردة حلو');
  assert.equal(speakableText('اقرا النص ده بصوت مصري: صباح الخير'), 'صباح الخير');
  assert.equal(speakableText('سمعني من فضلك: النتيجة حلوة'), 'النتيجة حلوة');
});

test('التواريخ والأرقام في النص بتتحول لكلام', () => {
  assert.match(speakableText('النهاردة ٢١ ديسمبر ٢٠٢٦'), /واحد وعشرين ديسمبر/);
  assert.match(speakableText('النهاردة ٢١ ديسمبر ٢٠٢٦'), /ألفين وستة وعشرين/);
  assert.match(speakableText('النهاردة 21/12/2026'), /واحد وعشرين ديسمبر/);
  assert.match(speakableText('عندي 50%'), /خمسين في المية/);
});

test('الرموز والإيموجي بتتشال', () => {
  const out = speakableText('مبروك 🎉🎊 على النجاح!!!');
  assert.equal(out, 'مبروك على النجاح');
});
