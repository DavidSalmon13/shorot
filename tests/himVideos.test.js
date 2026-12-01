// AI video for the I Am Him gag (server/himVideos.js on server/gagVideos.js): first an opening
// frame from the sticker (image edit), then the video from that frame (shades drop, cocky smirk).
// fal.ai is mocked via global.fetch; the cache goes to a throwaway DATA_DIR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'shorot-himvideos-'));
const himVideos = require('../server/himVideos');
const { stickerFiles } = require('../server/stickers');

const STICKER = stickerFiles().find((f) => f.endsWith('.webp'));
const GIF = stickerFiles().find((f) => f.endsWith('.gif'));
const FRAME_URL = 'https://v3b.fal.media/files/frame.jpg';

/** A fake fal queue: each submit -> one IN_PROGRESS poll -> COMPLETED -> result; then the mp4. */
function mockFal(t, { failVideo = false } = {}) {
  const calls = [];
  const polls = {};
  t.mock.method(global, 'fetch', async (url, opts = {}) => {
    calls.push({ url, method: opts.method || 'GET', body: opts.body });
    const json = (data) => ({ ok: true, json: async () => data });
    const m = url.match(/^https:\/\/queue\.fal\.run\/(.+)$/);
    if (m && opts.method === 'POST') {
      const job = m[1].includes('edit') ? 'frame' : 'video';
      if (job === 'video' && failVideo) return { ok: false, status: 422, text: async () => 'content_policy_violation' };
      return json({ status_url: `https://queue.fal.run/job/${job}/status`, response_url: `https://queue.fal.run/job/${job}` });
    }
    const st = url.match(/^https:\/\/queue\.fal\.run\/job\/(\w+)\/status$/);
    if (st) return json({ status: polls[st[1]]++ ? 'COMPLETED' : ((polls[st[1]] = 1), 'IN_PROGRESS') });
    if (url === 'https://queue.fal.run/job/frame') return json({ images: [{ url: FRAME_URL }] });
    if (url === 'https://queue.fal.run/job/video') return json({ video: { url: 'https://v3b.fal.media/files/out.mp4' } });
    if (url === 'https://v3b.fal.media/files/out.mp4') return { ok: true, arrayBuffer: async () => Buffer.from('mp4-bytes') };
    throw new Error(`unexpected fetch ${url}`);
  });
  return calls;
}

test.beforeEach(() => {
  himVideos._reset();
  himVideos._setPollMs(1);
  fs.rmSync(himVideos.VIDEOS_DIR, { recursive: true, force: true });
  process.env.FAL_KEY = 'test-key';
});

test('nothing is ready before generation, and nothing runs without FAL_KEY', async (t) => {
  delete process.env.FAL_KEY;
  const calls = mockFal(t);
  assert.equal(himVideos.videoFor(STICKER), null);
  himVideos.ensureVideo(STICKER);
  await himVideos._idle();
  assert.equal(calls.length, 0);
});

test('makes an opening frame from the sticker, then animates that frame, and caches the video', async (t) => {
  const calls = mockFal(t);
  himVideos.ensureVideo(STICKER);
  await himVideos._idle();

  const submits = calls.filter((c) => c.method === 'POST');
  assert.equal(submits.length, 2);
  assert.match(submits[0].url, /seedream\/v4\/edit$/);
  const frame = JSON.parse(submits[0].body);
  assert.match(frame.image_urls[0], /^data:image\/webp;base64,/);
  assert.match(frame.prompt, /arms crossed/);
  assert.match(submits[1].url, /image-to-video$/);
  const vid = JSON.parse(submits[1].body);
  assert.equal(vid.image_url, FRAME_URL);
  assert.match(vid.prompt, /sunglasses/);

  const url = himVideos.videoFor(STICKER);
  assert.match(url, /^\/himvideos\/.+\/him\.v\d+\.mp4$/);
  const file = path.join(himVideos.VIDEOS_DIR, decodeURIComponent(url.split('/')[2]), url.split('/')[3]);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mp4-bytes');

  // Cached: asking again makes no new calls.
  const before = calls.length;
  himVideos.ensureVideo(STICKER);
  await himVideos._idle();
  assert.equal(calls.length, before);
});

test('a refused video is recorded as failed, with no clip', async (t) => {
  mockFal(t, { failVideo: true });
  himVideos.ensureVideo(STICKER);
  await himVideos._idle();
  assert.equal(himVideos.videoFor(STICKER), null);
});

test('only still photo stickers are sent (no GIFs, no unknown ids)', async (t) => {
  const calls = mockFal(t);
  himVideos.ensureVideo('not-a-sticker.webp', GIF, null);
  await himVideos._idle();
  assert.equal(calls.length, 0);
});
