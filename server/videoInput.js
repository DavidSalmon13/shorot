/**
 * Prepares a sticker photo for fal's image models (server/gagVideos.js). Stickers are uploaded at
 * 256px at most (public/js/main.js), often less, and fal's image-to-video / image-edit models reject
 * images under a minimum size. A photo whose shorter side is under MIN_SIDE is upscaled (Lanczos)
 * so that side is MIN_SIDE; bigger photos go through untouched.
 *
 * Uses `sharp`; if it can't be loaded or can't read the file, the original bytes are sent as before.
 */
let sharp = null;
try {
  sharp = require('sharp');
} catch (err) {
  console.warn(`[videoInput] sharp unavailable on Node ${process.version}, small stickers are sent as-is (fal will reject them):`, err.message);
}

const MIN_SIDE = 720; // matches the 720p clips we ask for

/**
 * @param {Buffer} buffer the sticker file
 * @param {string} type its MIME type
 * @returns {Promise<{ buffer: Buffer, type: string, upscaled: boolean }>}
 */
async function prepareVideoInput(buffer, type) {
  if (!sharp) return { buffer, type, upscaled: false };
  try {
    const { width, height } = await sharp(buffer).metadata();
    if (!width || !height || Math.min(width, height) >= MIN_SIDE) return { buffer, type, upscaled: false };
    // Size only the shorter side; sharp keeps the aspect ratio.
    const side = width <= height ? { width: MIN_SIDE } : { height: MIN_SIDE };
    const out = await sharp(buffer)
      .resize({ ...side, kernel: 'lanczos3' })
      .png()
      .toBuffer();
    return { buffer: out, type: 'image/png', upscaled: true };
  } catch (err) {
    console.warn('[videoInput] could not upscale the sticker, sending it as-is:', err.message);
    return { buffer, type, upscaled: false };
  }
}

module.exports = { prepareVideoInput, MIN_SIDE };
