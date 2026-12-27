/**
 * The 🐔 Chicken Chase gag's AI video of the target running after a chicken (see
 * server/gagVideos.js), made in two steps so it looks like them (like server/himVideos.js): an
 * image-edit model builds the opening frame (them in a farmyard, reaching for a chicken), then the
 * video model runs the chase. The chicken always gets away.
 *
 * Made once per photo sticker, in the background, the first time that player is hit; until then
 * the drawn chase plays alone.
 */
const { createGagVideos } = require('./gagVideos');

module.exports = createGagVideos({
  kind: 'chicken',
  dir: 'chickenvideos',
  version: 1,
  frame: {
    prompt:
      'Photorealistic photo of the same person as in the input image, keeping their face exactly ' +
      'the same and clearly recognizable, with a determined, excited expression. They are fully ' +
      'dressed in a casual t-shirt, jeans and rubber boots, full body visible, facing the camera in ' +
      'a sunny farmyard with hay bales and a wooden fence. They are leaning forward mid-run with ' +
      'both arms stretched out toward a brown chicken running on the ground just in front of them. ' +
      'Bright daylight, phone photo, wholesome comedy.',
  },
  prompt:
    'Photorealistic, wholesome, funny phone video. The person runs toward the camera across the ' +
    'farmyard, chasing the brown chicken with both arms stretched out. The chicken clucks, flaps ' +
    'and zigzags, always just out of reach. They lunge for it and miss, stumble, keep running, and ' +
    'laugh out of breath as the chicken gets away unharmed. Keep their face exactly the same and ' +
    'clearly recognizable. Natural light, slight handheld camera following the chase, natural sound.',
});
