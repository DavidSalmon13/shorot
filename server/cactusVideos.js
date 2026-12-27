/**
 * The 🌵 Cactus Seat gag's AI video of the target sitting down on a cactus (see
 * server/gagVideos.js), made in two steps so it looks like them (like server/himVideos.js): an
 * image-edit model builds the opening frame (them about to sit, a small cactus where the stool
 * should be), then the video model has them sit, yelp, leap up and laugh it off.
 *
 * Kept as harmless slapstick (fully dressed, no injury, they laugh). Made once per photo sticker,
 * in the background, the first time that player is hit; until then the drawn gag plays alone.
 */
const { createGagVideos } = require('./gagVideos');

module.exports = createGagVideos({
  kind: 'cactus',
  dir: 'cactusvideos',
  version: 1,
  frame: {
    prompt:
      'Photorealistic photo of the same person as in the input image, keeping their face exactly ' +
      'the same and clearly recognizable, relaxed and smiling, looking at the camera. They are fully ' +
      'dressed in a casual t-shirt and long jeans, full body visible, in a sunny desert garden with ' +
      'terracotta pots. They are just about to sit down, knees slightly bent, and have not noticed ' +
      'that right behind them, where a stool should be, there is a small round green cactus in a ' +
      'pot. Bright daylight, phone photo, wholesome slapstick comedy.',
  },
  prompt:
    'Photorealistic, wholesome, funny slapstick phone video. The person casually sits down on the ' +
    'small round cactus behind them without noticing it. Their eyes go wide, they yelp and spring ' +
    'straight back up into the air, hop around on the spot in exaggerated cartoon-style surprise, ' +
    'then look back at the cactus, realize what happened and burst out laughing. Nobody is hurt. ' +
    'Keep their face exactly the same and clearly recognizable. Natural light, slight handheld ' +
    'camera, natural sound.',
});
