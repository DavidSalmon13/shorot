// Sticker preparation for fal's image models (server/videoInput.js): small photos are upscaled.
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { prepareVideoInput, MIN_SIDE } = require('../server/videoInput');

const image = (width, height) =>
  sharp({ create: { width, height, channels: 3, background: '#c33' } }).webp().toBuffer();

test('a small sticker is upscaled so its shorter side is MIN_SIDE, keeping the aspect ratio', async () => {
  const out = await prepareVideoInput(await image(200, 100), 'image/webp');
  assert.equal(out.upscaled, true);
  assert.equal(out.type, 'image/png');
  const meta = await sharp(out.buffer).metadata();
  assert.equal(meta.height, MIN_SIDE);
  assert.equal(meta.width, MIN_SIDE * 2);
});

test('a big enough photo is sent untouched', async () => {
  const buf = await image(MIN_SIDE, MIN_SIDE + 100);
  const out = await prepareVideoInput(buf, 'image/webp');
  assert.equal(out.upscaled, false);
  assert.equal(out.buffer, buf);
  assert.equal(out.type, 'image/webp');
});

test('an unreadable file is sent as-is instead of failing', async () => {
  const buf = Buffer.from('not an image');
  const out = await prepareVideoInput(buf, 'image/jpeg');
  assert.deepEqual(out, { buffer: buf, type: 'image/jpeg', upscaled: false });
});
