/**
 * Bluff: the end-of-round slap. The round's winner swings an open hand across the loser's face, big
 * on every phone, using the players' own stickers (or emoji). Purely visual and never blocks taps.
 * SLAP_MS matches BF_SLAP_MS in server/games/bluff.js; the timeline is in style.css (.bf-slap).
 */
import { sfx } from '../fx.js';
import { iconForName } from '../shared/playerIcon.js';
import { ICON } from '../shared/icons.js';

const SLAP_MS = 2400;
const HIT_MS = 900; // when the hand lands (style.css --hit)

let timers = [];
let stage = null;
let endsAt = 0;

function span(className, text) {
  const el = document.createElement('span');
  el.className = className;
  if (text) el.textContent = text;
  return el;
}

function face(seat) {
  const el = span('bf-slap-face');
  if (seat.sticker) {
    const img = document.createElement('img');
    img.src = `images/stickers/${seat.sticker}`;
    img.alt = '';
    el.append(img);
  } else {
    el.textContent = iconForName(seat.name);
  }
  return el;
}

function play({ winner, loser, iLost }) {
  stage = document.createElement('div');
  stage.className = 'bf-slap';
  stage.setAttribute('aria-hidden', 'true');

  const scene = span('bf-slap-scene');
  const left = span('bf-slap-winner');
  const arm = span('bf-slap-arm');
  arm.append(span('bf-slap-hand', ICON.hand));
  left.append(face(winner), arm);
  const right = span('bf-slap-loser');
  const head = span('bf-slap-head');
  head.append(face(loser), span('bf-slap-print', ICON.handprint));
  right.append(head, span('bf-slap-dizzy', `${ICON.dizzy}${ICON.star}${ICON.dizzy}`));
  scene.append(left, right, span('bf-slap-word', 'SLAP!'));

  stage.append(scene, span('bf-slap-caption', `${winner.name} slapped ${loser.name}!`));
  document.body.append(stage);
  sfx.slap(HIT_MS / 1000);
  if (navigator.vibrate) navigator.vibrate([0, HIT_MS, iLost ? 250 : 60]);
}

/** Plays the slap after `delay` ms. winner/loser are Bluff seats ({ name, sticker }). */
export function scheduleSlap({ winner, loser, iLost, delay }) {
  cancelSlap();
  endsAt = Date.now() + delay + SLAP_MS;
  timers = [
    setTimeout(() => play({ winner, loser, iLost }), delay),
    setTimeout(cancelSlap, delay + SLAP_MS),
  ];
}

/** How long until a scheduled or playing slap is over (0 = none). */
export function slapRemainingMs() {
  return Math.max(0, endsAt - Date.now());
}

export function cancelSlap() {
  timers.forEach(clearTimeout);
  timers = [];
  endsAt = 0;
  if (stage) stage.remove();
  stage = null;
}
