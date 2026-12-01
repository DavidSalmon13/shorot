/**
 * The 😎 I Am Him gag's AI video of the player (see server/gagVideos.js), made in two steps so it
 * looks like them: an image-edit model first builds the opening frame (them standing with arms
 * crossed, shown from the knees up, in front of a wall of crossed-out rival photos, natural face,
 * no shades yet), then the video model drops black sunglasses down onto their face and they break
 * into a cocky smirk.
 *
 * The five rivals on the wall are generic made-up people, not the actual room - the clip is cached
 * once per sticker with no knowledge of who else is playing (like every other gag video).
 *
 * Made once per photo sticker, in the background, the first time that player uses I Am Him; until
 * then (or with no FAL_KEY, or a non-photo sticker) the drawn "I AM HIM." animation plays.
 */
const { createGagVideos } = require('./gagVideos');

module.exports = createGagVideos({
  kind: 'him',
  dir: 'himvideos',
  version: 1,
  frame: {
    prompt:
      'Photorealistic photo of the same person as in the input image, keeping their face exactly ' +
      'the same and clearly recognizable, with a calm, confident, neutral expression and no ' +
      'sunglasses. They stand facing the camera with their arms crossed over their chest, looking ' +
      'cool and self-assured, shown from the knees up (about three quarters of their body visible). ' +
      'Behind them is a plain wall holding five separate framed photos of five different random ' +
      'people; each of those five photos has a big bold red X crossed over it, like defeated rivals ' +
      'on a leaderboard. Even indoor lighting, phone photo, comedy.',
  },
  prompt:
    'Photorealistic phone video. The person stands still facing the camera with their arms crossed, ' +
    'confident and composed. A pair of sleek black sunglasses slowly drops straight down from above ' +
    'and lands perfectly onto their face. The instant the sunglasses settle, they break into a slow, ' +
    'cocky, self-satisfied smirk. Keep their face exactly the same and clearly recognizable. The five ' +
    'crossed-out photos stay on the wall behind them. Natural light, slight handheld camera, natural sound.',
});
