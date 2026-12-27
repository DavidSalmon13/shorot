// AI videos for the Cactus Seat and Chicken Chase gags (server/cactusVideos.js,
// server/chickenVideos.js on server/gagVideos.js): first an opening frame from the sticker (image
// edit), then the video from that frame. fal.ai is mocked via global.fetch; the cache goes to a
// throwaway DATA_DIR.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'shorot-cactuschicken-'));
const { stickerFiles } = require('../server/stickers');
const { getItem } = require('../server/store/catalog');

const STICKER = stickerFiles().find((f) => f.endsWith('.webp'));
const GIF = stickerFiles().find((f) => f.endsWith('.gif'));
const FRAME_URL = 'https://v3b.fal.media/files/frame.jpg';

/** A fake fal queue: each submitted job completes on the first poll. Returns the submitted jobs. */
function mockFal(t, { failVideo = false } = {}) {
  const submits = [];
  t.mock.method(global, 'fetch', async (url, opts = {}) => {
    const json = (data) => ({ ok: true, json: async () => data });
    if (opts.method === 'POST') {
      const job = url.includes('edit') ? 'frame' : 'video';
      submits.push({ job, body: JSON.parse(opts.body) });
      if (job === 'video' && failVideo) return { ok: false, status: 422, text: async () => 'content_policy_violation' };
      return json({ status_url: `https://queue.fal.run/job/${job}/status`, response_url: `https://queue.fal.run/job/${job}` });
    }
    if (url.endsWith('/status')) return json({ status: 'COMPLETED' });
    if (url.endsWith('/job/frame')) return json({ images: [{ url: FRAME_URL }] });
    if (url.endsWith('/job/video')) return json({ video: { url: 'https://v3b.fal.media/files/out.mp4' } });
    if (url.endsWith('/out.mp4')) return { ok: true, arrayBuffer: async () => Buffer.from('mp4-bytes') };
    throw new Error(`unexpected fetch ${url}`);
  });
  return submits;
}

for (const kind of ['cactus', 'chicken']) {
  const videos = require(`../server/${kind}Videos`);
  const reset = () => {
    videos._reset();
    videos._setPollMs(1);
    fs.rmSync(videos.VIDEOS_DIR, { recursive: true, force: true });
    process.env.FAL_KEY = 'test-key';
  };

  test(`${kind}: sold in the store as a gag on another player`, () => {
    const item = getItem(kind);
    assert.equal(item.type, 'consumable');
    assert.equal(item.target, 'other');
    assert.ok(item.price > 0);
  });

  test(`${kind}: makes a frame from the sticker, animates it, and caches the clip`, async (t) => {
    reset();
    const submits = mockFal(t);
    videos.ensureVideo(STICKER);
    await videos._idle();
    assert.deepEqual(submits.map((s) => s.job), ['frame', 'video']);
    assert.match(submits[0].body.image_urls[0], /^data:image\/png;base64,/);
    assert.match(submits[0].body.prompt, new RegExp(kind));
    assert.equal(submits[1].body.image_url, FRAME_URL);
    assert.match(submits[1].body.prompt, new RegExp(kind));

    const url = videos.videoFor(STICKER);
    assert.match(url, new RegExp(`^/${kind}videos/.+/${kind}\\.v\\d+\\.mp4$`));
    const [, , folder, file] = url.split('/');
    assert.equal(fs.readFileSync(path.join(videos.VIDEOS_DIR, decodeURIComponent(folder), file), 'utf8'), 'mp4-bytes');

    videos.ensureVideo(STICKER);
    await videos._idle();
    assert.equal(submits.length, 2, 'cached: no new jobs');
  });

  test(`${kind}: a refused clip leaves the drawn gag; no key or no photo sends nothing`, async (t) => {
    reset();
    const submits = mockFal(t, { failVideo: true });
    videos.ensureVideo(GIF, null, 'not-a-sticker.webp');
    delete process.env.FAL_KEY;
    videos.ensureVideo(STICKER);
    await videos._idle();
    assert.equal(submits.length, 0);

    process.env.FAL_KEY = 'test-key';
    videos.ensureVideo(STICKER);
    await videos._idle();
    assert.equal(submits.length, 2);
    assert.equal(videos.videoFor(STICKER), null);
  });
}
