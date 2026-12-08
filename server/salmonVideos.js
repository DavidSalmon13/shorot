/**
 * The 🐟 Salmon Slap gag's AI video of the target catching a flying salmon (see
 * server/gagVideos.js). Same flow as the Tomato clip: made once per photo sticker, in the
 * background, the first time that player is hit; until then the drawn salmon slap plays alone.
 *
 * Written as a friendly fish-market moment (the fish lands on their chest and they catch it, laugh)
 * rather than a fish to the face: fal's content check refused the Tomato's face-hit version.
 */
const { createGagVideos } = require('./gagVideos');

module.exports = createGagVideos({
  kind: 'salmon',
  dir: 'salmonvideos',
  version: 1,
  prompt:
    'Photorealistic, wholesome, funny phone video. The person from the photo is standing at a lively, ' +
    'sunny seaside fish market. A cheerful fishmonger off camera tosses them a big, shiny, whole ' +
    'raw salmon; it flies in and lands with a wet slap against their chest, splashing a little ' +
    'harmless water. They fumble and hug the slippery fish with both arms as it wiggles, make a ' +
    'grossed-out face, then burst out laughing and hold the salmon up proudly to the camera like a ' +
    'trophy. Keep their face exactly the same. Natural light, slight handheld camera, natural sound.',
});
