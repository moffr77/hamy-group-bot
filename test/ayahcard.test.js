import test from 'node:test';
import assert from 'node:assert/strict';

import { buildAyahCard } from '../src/ayahcard.js';
import { decodePng, encodePng } from '../src/png.js';

/** صورة آية مصطنعة: مربع أسود على شفاف، 40×20. */
async function fakeAyah() {
  const w = 40;
  const h = 20;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 4; y < 16; y += 1) {
    for (let x = 6; x < 34; x += 1) {
      const i = (y * w + x) * 4;
      rgba[i] = 0;
      rgba[i + 1] = 0;
      rgba[i + 2] = 0;
      rgba[i + 3] = 255;
    }
  }
  return encodePng(w, h, rgba);
}

test('كارت الآية بيتولّد بمقاس على قد المحتوى، ونص الآية ذهبي مش أسود', async () => {
  const card = await buildAyahCard(await fakeAyah(), 16);
  const img = await decodePng(card);
  // عرض الكارت = عرض الآية + هوامش، وارتفاعه أصغر بكتير من عرضه (مفيش فراغ ميت)
  assert.equal(img.width, 28 + 140); // عرض النص نفسه (28) + الهوامش
  assert.ok(img.height < 420, `height=${img.height}`);
  // في بكسلات ذهبية (نص الآية واسم السورة والإطار)
  let gold = 0;
  for (let i = 0; i < img.rgba.length; i += 4) {
    if (img.rgba[i] > 180 && img.rgba[i + 1] > 150 && img.rgba[i + 2] < 200) gold += 1;
  }
  assert.ok(gold > 200, `gold=${gold}`);
  // الخلفية غامقة
  const mid = ((img.height >> 1) * img.width + 5) * 4;
  assert.ok(img.rgba[mid] < 40, 'background should be dark');
});

test('اسم السورة بيختلف من سورة لسورة', async () => {
  const a = await decodePng(await buildAyahCard(await fakeAyah(), 0));
  const b = await decodePng(await buildAyahCard(await fakeAyah(), 17));
  const band = (img) => {
    let n = 0;
    const y0 = img.height - 44 - 70 - 40;
    for (let y = y0; y < img.height - 90; y += 1) {
      for (let x = 0; x < img.width; x += 1) if (img.rgba[(y * img.width + x) * 4 + 3] && img.rgba[(y * img.width + x) * 4] > 150) n += 1;
    }
    return n;
  };
  assert.notEqual(band(a), band(b));
});
