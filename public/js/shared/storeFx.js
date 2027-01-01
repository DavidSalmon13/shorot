/**
 * The visual + audio show for Store consumables (🥊 🍅 👑 😂 🎺 💣 🧽 ...), played on every phone
 * by storeActions.js when the server broadcasts a `storeAction`. Each gag is a few seconds
 * long and built from several parts: an entrance, an impact (flash, burst, particles), a
 * lingering mark on the target's avatar (a splat, dizzy stars, a crown...), and a caption
 * saying who did what to whom.
 *
 * Everything renders into #store-fx-layer (fixed, pointer-events: none), so a gag never
 * blocks a tap. The "stage" follows the target's avatar (`[data-player]`) while it plays,
 * even if the screen re-renders underneath; if the target isn't on screen the gag plays
 * center-stage instead. Purely cosmetic. Styles: public/style.css ("Store gags").
 */

import { sfx, haptic, isMuted } from '../fx.js';
import { iconForName } from './playerIcon.js';
import { ICON } from './icons.js';

const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const CONFETTI_COLORS = ['#c6ff4a', '#a78bfa', '#ff6b9a', '#ffd84a', '#4ad9ff', '#ff9f4a'];

// Per item: how long the whole show lasts, the avatar's mood class while it plays,
// the caption, and the builder that adds the parts.
const GAGS = {
  taunt: {
    ms: 3200,
    avatarClass: 'store-av-shake',
    caption: (from, to) => `${ICON.laugh} ${from} is laughing at ${to}`,
    sound: () => sfx.laugh(),
    haptic: [20, 60, 20, 60, 20],
    build: buildTaunt,
  },
  fanfare: {
    ms: 3800,
    avatarClass: 'store-av-sad',
    caption: (from, to) => `${ICON.trumpet} ${from}: womp womp, ${to}`,
    sound: () => sfx.sadTrombone(),
    haptic: [120, 80, 120, 80, 300],
    build: buildFanfare,
  },
  confetti_bomb: {
    ms: 4200,
    avatarClass: 'store-av-glow',
    caption: (from) => `${ICON.bomb} ${from} set off a confetti bomb!`,
    sound: () => sfx.explosion(),
    haptic: [30, 120, 30, 120, 30, 120, 250],
    build: buildBomb,
  },
  tomato: {
    // With the target's AI video (server/tomatoVideos.js) the clip pops up after the splat lands.
    ms: (a) => (a.video ? TOMATO_T0 + 5600 : 4800),
    avatarClass: 'store-av-shake',
    caption: (from, to) => `${ICON.tomato} ${from} splatted ${to}!`,
    sound: () => sfx.splat(),
    haptic: [0, 450, 140],
    build: buildTomato,
  },
  salmon: {
    // With the target's AI video (server/salmonVideos.js) the clip pops up after the slap lands.
    ms: (a) => (a.video ? SALMON_T0 + 5600 : 4800),
    avatarClass: 'store-av-dizzy',
    caption: (from, to) => `${ICON.salmon} ${from} salmon-slapped ${to}!`,
    sound: () => sfx.fishSlap(),
    haptic: [0, 520, 160, 120, 60, 120, 60],
    build: buildSalmon,
  },
  cactus: {
    // With the target's AI video (server/cactusVideos.js) the clip pops up once they've jumped.
    ms: (a) => (a.video ? CACTUS_T0 + 5600 : 4900),
    avatarClass: null,
    caption: (from, to) => `${ICON.cactus} ${from} sat ${to} on a cactus!`,
    sound: (a) => sfx.cactus({ video: !!a.video }),
    haptic: [0, 1000, 60, 30, 60, 30, 250],
    build: buildCactus,
  },
  chicken: {
    // With the target's AI video (server/chickenVideos.js) the clip pops up once they've run off.
    ms: (a) => (a.video ? CHICKEN_T0 + 5600 : 5900),
    avatarClass: null,
    caption: (from, to) => `${ICON.chicken} ${from} sent ${to} chasing a chicken!`,
    sound: (a) => sfx.chicken({ video: !!a.video }),
    haptic: (a) => (a.video ? [0, 300, 30, 120, 30, 120, 30, 120, 30] : [0, 300, 30, 120, 30, 120, 30, 120, 30, 3300, 200]),
    build: buildChicken,
  },
  glove: {
    ms: 4500,
    avatarClass: 'store-av-dizzy',
    caption: (from, to) => `${ICON.glove} ${from} punched ${to}!`,
    sound: () => sfx.punch(),
    haptic: [0, 300, 220],
    build: buildGlove,
  },
  water_balloon: {
    ms: 4600,
    avatarClass: 'store-av-drenched',
    caption: (from, to) => `${ICON.splash} ${from} soaked ${to}!`,
    sound: () => sfx.waterBalloon(),
    haptic: [0, 500, 160, 60, 40],
    build: buildWaterBalloon,
  },
  pie: {
    ms: 4800,
    avatarClass: 'store-av-shake',
    caption: (from, to) => `${ICON.pie} ${from} pied ${to}!`,
    sound: () => sfx.pie(),
    haptic: [0, 380, 200],
    build: buildPie,
  },
  spank: {
    // With the target's AI video (server/spankVideos.js) the sender walks over, then the clip
    // plays (SPANK_T0 + 5s) instead of the drawn smacks.
    ms: (a) => (a.video ? SPANK_T0 + 5600 : 5600),
    avatarClass: null,
    caption: (from, to) => `${ICON.peach} ${from} spanked ${to}!`,
    sound: (a) => sfx.spank({ video: !!a.video, hitAt: (SPANK_T0 + SPANK_HIT) / 1000 }),
    haptic: (a) =>
      a.video
        ? [0, 350, 40, 200, 40, 200, 40, 200, 40, SPANK_T0 + SPANK_HIT - 1110, 120]
        : [0, 2900, 70, 430, 70, 430, 120],
    build: buildSpank,
  },
  dishes: {
    ms: 8400,
    avatarClass: null,
    caption: (from, to) => `${ICON.soap} ${from} to ${to}: go do the dishes!!!`,
    sound: (a) => sfx.dishes({ video: !!a.video }),
    haptic: [40, 210, 40, 210, 40, 210, 40, 210, 40, 210, 40, 210, 40, 200, 300, 2400, 30, 220, 30, 220, 30, 220, 30, 220, 30],
    build: buildDishes,
  },
  lightning: {
    ms: 4600,
    avatarClass: 'store-av-charred',
    caption: (from, to) => `${ICON.bolt} ${from} struck ${to} with lightning!`,
    sound: () => sfx.lightning(),
    haptic: [0, 700, 60, 40, 60, 40, 300],
    build: buildLightning,
  },
  him: {
    // With the player's AI video (server/himVideos.js) the clip replaces the whole drawn show.
    ms: (a) => (a.video ? HIM_VIDEO_T0 + 5600 : HIM_MS), // HIM_* declared further down
    avatarClass: 'store-av-him',
    caption: (from) => `${ICON.shades} ${from} is HIM.`,
    sound: (a) => sfx.him({ video: !!a.video, dropAt: (HIM_VIDEO_T0 + HIM_SHADES) / 1000 }),
    // Drawn: silent while the lights go down, then a thump on "I", "AM", and a long one on "HIM."
    // Video: one buzz when the shades land on their face.
    haptic: (a) => (a.video ? [HIM_VIDEO_T0 + HIM_SHADES, 120] : [0, 2000, 70, 380, 70, 480, 450]),
    build: buildHim,
  },
  aura: {
    ms: () => AURA_MS, // a function: AURA_MS is declared further down
    avatarClass: 'store-av-aura',
    caption: (from) => `${ICON.galaxy} ${from} is farming aura.`,
    sound: () => sfx.aura({ drop: AURA_DROP / 1000, bpm: AURA_BPM }),
    haptic: () => auraHaptics(),
    build: buildAura,
  },
  crown: {
    ms: 5200,
    avatarClass: 'store-av-glow',
    caption: (from, to) => `${ICON.crown} ${from} crowned ${to}!`,
    sound: () => sfx.royal(),
    haptic: [20, 40, 20, 40, 120],
    build: buildCrown,
  },
};

function part(stage, className, text, style) {
  const el = document.createElement('span');
  el.className = `sfx-part ${className}`;
  if (text) el.textContent = text;
  // Custom properties (--nx, --at, ...) need setProperty; Object.assign silently drops them.
  if (style) for (const [k, v] of Object.entries(style)) k.startsWith('--') ? el.style.setProperty(k, v) : (el.style[k] = v);
  stage.appendChild(el);
  return el;
}

/** Particles flung out from the stage center: `count` copies of a glyph (or a colored chip). */
function burst(stage, { count, glyphs, colors, spread = 140, className = 'sfx-particle', delay = 0 }) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
    const dist = spread * (0.6 + Math.random() * 0.6);
    const el = part(stage, className, glyphs ? glyphs[i % glyphs.length] : '', {
      '--dx': `${Math.cos(angle) * dist}px`,
      '--dy': `${Math.sin(angle) * dist}px`,
      '--rot': `${Math.round(Math.random() * 720 - 360)}deg`,
      animationDelay: `${delay + Math.random() * 120}ms`,
    });
    if (colors) el.style.background = colors[i % colors.length];
  }
}

function buildTaunt(stage) {
  part(stage, 'sfx-taunt-face', ICON.laugh);
  burst(stage, { count: 12, glyphs: [ICON.laugh], spread: 150, delay: 150 });
  const ha = part(stage, 'sfx-taunt-ha');
  ['H', 'A', ' ', 'H', 'A', ' ', 'H', 'A', '!'].forEach((ch, i) => {
    const s = document.createElement('span');
    s.textContent = ch;
    s.style.animationDelay = `${300 + i * 70}ms`;
    ha.appendChild(s);
  });
}

function buildFanfare(stage) {
  part(stage, 'sfx-trumpet', ICON.trumpet);
  part(stage, 'sfx-cloud', ICON.rainCloud);
  [ICON.note, ICON.notes, ICON.note, ICON.notes].forEach((note, i) => {
    part(stage, 'sfx-sad-note', note, { animationDelay: `${300 + i * 450}ms`, '--nx': `${-30 + i * 22}px` });
  });
  for (let i = 0; i < 6; i++) {
    part(stage, 'sfx-drop', ICON.drop, { animationDelay: `${700 + i * 350}ms`, '--nx': `${-24 + (i % 3) * 24}px` });
  }
}

function buildBomb(stage) {
  part(stage, 'sfx-bomb', ICON.bomb);
  part(stage, 'sfx-fuse', ICON.sparkle);
  part(stage, 'sfx-shockwave');
  part(stage, 'sfx-boom', ICON.boom);
  burst(stage, { count: 60, colors: CONFETTI_COLORS, spread: Math.min(window.innerWidth, 520) * 0.6, className: 'sfx-confetti', delay: 900 });
  burst(stage, { count: 8, glyphs: [ICON.party, ICON.star], spread: 170, delay: 950 });
}

const TOMATO_T0 = 1400; // with an AI video, when the clip pops up, in ms (after the splat lands)

function buildTomato(stage, { targetName, video }) {
  part(stage, 'sfx-tomato', ICON.tomato);
  part(stage, 'sfx-splat');
  for (let i = 0; i < 4; i++) {
    part(stage, 'sfx-drip', '', { animationDelay: `${700 + i * 260}ms`, '--nx': `${-22 + i * 15}px` });
  }
  burst(stage, { count: 10, colors: ['#e0321e', '#ff5a3c', '#b81c10'], spread: 90, className: 'sfx-juice', delay: 520 });
  if (video) {
    // Added last so the dimmed screen and the clip cover the drawn splat.
    stage.style.setProperty('--t0', `${TOMATO_T0}ms`);
    const target = centerOf(targetName) || { x: window.innerWidth / 2, y: window.innerHeight * 0.45 };
    const later = (ms, fn) => setTimeout(() => stage.isConnected && fn(), ms);
    playGagVideo(stage, target, video, later, TOMATO_T0);
  }
}

const SALMON_T0 = 1500; // with an AI video, when the clip pops up, in ms (after the slap lands)

function buildSalmon(stage, { targetName, video }) {
  part(stage, 'sfx-salmon', ICON.salmon);
  part(stage, 'sfx-impact-flash');
  part(stage, 'sfx-slap', 'SLAP!');
  part(stage, 'sfx-salmon-flop', ICON.salmon);
  burst(stage, { count: 14, colors: ['#9fd8ff', '#d6f0ff', '#6cb8e6'], spread: 110, className: 'sfx-juice', delay: 560 });
  burst(stage, { count: 5, glyphs: [ICON.splash, ICON.drop], spread: 120, delay: 580 });
  for (let i = 0; i < 3; i++) {
    part(stage, 'sfx-stink', ICON.stink, { animationDelay: `${1300 + i * 380}ms`, '--nx': `${-24 + i * 24}px` });
  }
  if (video) {
    // Added last so the dimmed screen and the clip cover the drawn slap.
    stage.style.setProperty('--t0', `${SALMON_T0}ms`);
    const target = centerOf(targetName) || { x: window.innerWidth / 2, y: window.innerHeight * 0.45 };
    const later = (ms, fn) => setTimeout(() => stage.isConnected && fn(), ms);
    playGagVideo(stage, target, video, later, SALMON_T0);
  }
}

function buildGlove(stage) {
  part(stage, 'sfx-glove', ICON.glove);
  part(stage, 'sfx-pow', 'POW!');
  part(stage, 'sfx-impact-flash');
  part(stage, 'sfx-bandage', ICON.bandage);
  const orbit = part(stage, 'sfx-orbit');
  [ICON.dizzy, ICON.star, ICON.dizzy].forEach((g, i) => {
    const s = document.createElement('span');
    s.textContent = g;
    s.style.setProperty('--a', `${i * 120}deg`);
    orbit.appendChild(s);
  });
}

function buildCrown(stage) {
  part(stage, 'sfx-halo');
  part(stage, 'sfx-crown', ICON.crown);
  burst(stage, { count: 14, glyphs: [ICON.sparkle, ICON.star, ICON.sparkle], spread: 120, delay: 700 });
  for (let i = 0; i < 6; i++) {
    part(stage, 'sfx-sparkle', ICON.sparkle, {
      animationDelay: `${1300 + i * 420}ms`,
      '--nx': `${Math.round(Math.random() * 90 - 45)}px`,
      '--ny': `${Math.round(Math.random() * 70 - 35)}px`,
    });
  }
}

function buildWaterBalloon(stage) {
  part(stage, 'sfx-balloon');
  part(stage, 'sfx-splash-ring');
  burst(stage, { count: 18, colors: ['#4ad9ff', '#8ee8ff', '#2aa8e0'], spread: 120, className: 'sfx-droplet', delay: 520 });
  burst(stage, { count: 6, glyphs: [ICON.splash, ICON.drop], spread: 110, delay: 540 });
  part(stage, 'sfx-wet-sheen');
  part(stage, 'sfx-puddle');
  for (let i = 0; i < 7; i++) {
    part(stage, 'sfx-wet-drip', '', { animationDelay: `${900 + i * 420}ms`, '--nx': `${-26 + (i % 4) * 17}px` });
  }
}

function buildPie(stage) {
  part(stage, 'sfx-pie', ICON.pie);
  part(stage, 'sfx-cream');
  for (let i = 0; i < 3; i++) {
    part(stage, 'sfx-cream-drip', '', { animationDelay: `${900 + i * 500}ms`, '--nx': `${-18 + i * 18}px` });
  }
  part(stage, 'sfx-cherry', ICON.cherry);
  burst(stage, { count: 14, colors: ['#fffaf0', '#ffe9c7', '#fff'], spread: 100, className: 'sfx-cream-blob', delay: 480 });
}

function buildLightning(stage) {
  part(stage, 'sfx-screen-flash');
  part(stage, 'sfx-storm', ICON.storm);
  const bolt = part(stage, 'sfx-bolt');
  bolt.innerHTML = '<svg viewBox="0 0 40 120" preserveAspectRatio="none" aria-hidden="true"><polygon points="24,0 6,58 20,58 10,120 36,46 21,46 32,0" /></svg>';
  part(stage, 'sfx-zap', 'ZAP!');
  burst(stage, { count: 10, glyphs: [ICON.bolt, ICON.sparkle], spread: 110, delay: 450 });
  for (let i = 0; i < 6; i++) {
    part(stage, 'sfx-smoke', ICON.puff, { animationDelay: `${1000 + i * 450}ms`, '--nx': `${-22 + (i % 3) * 22}px` });
  }
}

/**
 * 😎 I Am Him: the lights go down on everyone but you (every other icon greys out and
 * shrinks), a stage spotlight clanks on, a purple-and-gold aura spins up with rising embers,
 * shades drop onto your face with a glint, then "I" ... "AM" ... "HIM." slam onto the
 * screen one word at a time, the last with a shockwave, a gold flash and a screen shake.
 */
const HIM_MS = 6600;
const HIM_WORDS_AT = [2000, 2450, 3000]; // when "I", "AM" and "HIM." land, in ms
const HIM_VIDEO_T0 = 400; // with an AI video, when the clip pops up, in ms
const HIM_SHADES = 2800; // with an AI video, roughly when the shades land on their face, in ms after t0

function buildHim(stage, { targetName, video }) {
  const later = (ms, fn) => setTimeout(() => stage.isConnected && fn(), ms);
  if (video) {
    // The player's own AI clip (shades drop onto their face, cocky smirk) replaces the whole drawn
    // "I AM HIM." show: the screen dims and the 4:5 card plays it over their icon.
    const target = centerOf(targetName) || { x: window.innerWidth / 2, y: window.innerHeight * 0.45 };
    stage.style.setProperty('--t0', `${HIM_VIDEO_T0}ms`);
    playGagVideo(stage, target, video, later, HIM_VIDEO_T0);
    return;
  }
  part(stage, 'sfx-him-dim');
  part(stage, 'sfx-him-beam');
  part(stage, 'sfx-him-aura');
  part(stage, 'sfx-him-aura sfx-him-aura-2');
  const emberColors = ['#ffd84a', '#ff9f4a', '#a78bfa', '#c6ff4a'];
  for (let i = 0; i < 18; i++) {
    const el = part(stage, 'sfx-him-ember', '', {
      '--k': (Math.random() * 1.1 - 0.55).toFixed(2),
      '--rise': `${Math.round(90 + Math.random() * 90)}px`,
      animationDelay: `${600 + Math.random() * 4200}ms`,
    });
    el.style.background = emberColors[i % emberColors.length];
  }
  part(stage, 'sfx-him-shades', ICON.shades);
  part(stage, 'sfx-him-glint');

  // The words go wherever there's room: below the icon if it sits high, else above it.
  const at = centerOf(targetName);
  const words = part(stage, 'sfx-him-words');
  words.style.setProperty('--wy', at && at.y < window.innerHeight * 0.5 ? '70vh' : '30vh');
  const line1 = document.createElement('span');
  line1.className = 'sfx-him-line';
  [['I', 0], ['AM', 1]].forEach(([w, i]) => {
    const s = document.createElement('span');
    s.className = 'sfx-him-word';
    s.textContent = w;
    s.style.animationDelay = `${HIM_WORDS_AT[i]}ms`;
    line1.appendChild(s);
  });
  const him = document.createElement('span');
  him.className = 'sfx-him-word sfx-him-big';
  him.textContent = 'HIM.';
  him.style.animationDelay = `${HIM_WORDS_AT[2]}ms, ${HIM_WORDS_AT[2] + 500}ms`;
  words.append(line1, him);

  part(stage, 'sfx-him-flash');
  part(stage, 'sfx-him-ring');
  part(stage, 'sfx-him-ring sfx-him-ring-2');
  burst(stage, { count: 26, colors: ['#ffd84a', '#fff3b0', '#ffb84a'], spread: Math.min(window.innerWidth, 520) * 0.45, className: 'sfx-him-spark', delay: HIM_WORDS_AT[2] });
  [ICON.goat, ICON.star, ICON.fire, ICON.crown, ICON.goat, ICON.fire].forEach((g, i) => {
    part(stage, 'sfx-him-float', g, {
      '--k': ((i % 2 ? 1 : -1) * (0.6 + (i % 3) * 0.2)).toFixed(2),
      animationDelay: `${HIM_WORDS_AT[2] + 300 + i * 330}ms`,
    });
  });

  // Everyone else fades into the background while you're HIM (re-applied once in case the
  // screen re-rendered), and the whole app jolts on each word.
  const dimOthers = () => {
    for (const el of document.querySelectorAll('[data-player]')) {
      if (el.getAttribute('data-player') !== targetName) el.classList.add('store-av-not-him');
    }
  };
  later(250, dimOthers);
  later(1800, dimOthers);
  setTimeout(() => {
    for (const el of document.querySelectorAll('.store-av-not-him')) el.classList.remove('store-av-not-him');
  }, HIM_MS - 500);
  const app = document.querySelector('.app-main');
  if (app && app.animate) {
    HIM_WORDS_AT.forEach((t, i) => {
      const k = i === 2 ? 14 : 6;
      later(t, () =>
        app.animate(
          [
            { transform: 'translate(0, 0)' },
            { transform: `translate(${-k}px, ${k / 2}px)` },
            { transform: `translate(${k}px, ${-k / 2}px)` },
            { transform: `translate(${-k / 2}px, ${k / 3}px)` },
            { transform: 'translate(0, 0)' },
          ],
          { duration: i === 2 ? 520 : 260, easing: 'ease-out' },
        ),
      );
    });
  }
}

/**
 * 🌌 Aura Farming: a phone-sized "aura edit". The screen goes black-and-white behind cinema
 * bars while your icon slowly zooms in and a heartbeat and riser build up; on the drop
 * (AURA_DROP, synced to sfx.aura's beat) there's a white flash and the screen shakes, purple
 * flames roar up around you, light rays spin, lightning crackles, a glitching "AURA" slams in
 * and a "+AURA" counter races up. The whole app pulses on every kick until a final hit
 * stamps "+∞ AURA" and 🗿 rises.
 */
const AURA_MS = 8000;
const AURA_DROP = 1600;
const AURA_BPM = 140;
const AURA_STEP = 60000 / AURA_BPM / 4; // one 16th note, in ms
const AURA_END = AURA_DROP + 48 * AURA_STEP; // the final hit, after three bars
// When the kick lands, in ms: steps 0 and 10 of each of the three bars after the drop.
const AURA_KICKS = [0, 1, 2].flatMap((bar) => [0, 10].map((s) => AURA_DROP + (bar * 16 + s) * AURA_STEP));

/** A vibration pattern that thumps with the heartbeat, the drop, every kick and the last hit. */
function auraHaptics() {
  const hits = [[150, 40], [360, 30], [750, 40], [960, 30], [AURA_DROP, 380]];
  AURA_KICKS.slice(1).forEach((t) => hits.push([t, 70]));
  hits.push([AURA_END, 600]);
  const pattern = [];
  let now = 0;
  hits.forEach(([t, len]) => {
    pattern.push(Math.max(0, Math.round(t - now)), len);
    now = t + len;
  });
  return pattern;
}

/** A jagged lightning bolt as an inline SVG pointing up; CSS sizes it to the icon. */
function boltSvg() {
  const pts = [[20, 100]];
  for (let i = 1; i <= 6; i++) pts.push([20 + (Math.random() - 0.5) * 28, 100 - (100 * i) / 6]);
  const d = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const line = (color, width, op) =>
    `<polyline points="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-opacity="${op}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  return `<svg viewBox="0 0 40 100" preserveAspectRatio="none">${line('#a855f7', 9, 0.45)}${line('#f5edff', 3, 1)}</svg>`;
}

function buildAura(stage, { targetName }) {
  const later = (ms, fn) => setTimeout(() => stage.isConnected && fn(), ms);

  // The "edit" look: everything goes black-and-white behind cinema bars.
  part(stage, 'sfx-aura-mono');
  part(stage, 'sfx-aura-dim');
  part(stage, 'sfx-aura-bar sfx-aura-bar-top');
  part(stage, 'sfx-aura-bar sfx-aura-bar-bottom');

  // Build-up: a faint glow breathing in, and "aura check..." whispered on screen.
  part(stage, 'sfx-aura-pre-glow');
  const at = centerOf(targetName);
  const high = at && at.y < window.innerHeight * 0.5;
  const pre = part(stage, 'sfx-aura-pre', 'aura check…');
  pre.style.setProperty('--wy', high ? '72vh' : '26vh');

  // The drop: rays, a pulsing core, roaring flames, sparks and lightning.
  part(stage, 'sfx-aura-rays');
  part(stage, 'sfx-aura-core');
  const fire = part(stage, 'sfx-aura-fire');
  for (let i = 0; i < 16; i++) {
    const k = (i / 15) * 2 - 1; // -1 .. 1 across the icon
    part(fire, 'sfx-aura-flame', '', {
      '--x': (k * 0.62).toFixed(2),
      '--r': `${Math.round(k * 22)}deg`,
      '--h': (1.15 + Math.random() * 0.9 - Math.abs(k) * 0.45).toFixed(2),
      animationDuration: `${Math.round(380 + Math.random() * 320)}ms`,
      animationDelay: `${-Math.round(Math.random() * 600)}ms`,
    });
  }
  for (let i = 0; i < 26; i++) {
    part(stage, 'sfx-aura-spark', '', {
      '--k': (Math.random() * 1.6 - 0.8).toFixed(2),
      '--rise': `${Math.round(110 + Math.random() * 160)}px`,
      animationDelay: `${Math.round(AURA_DROP + Math.random() * (AURA_END - AURA_DROP + 400))}ms`,
    });
  }
  const boltTimes = AURA_KICKS.concat([AURA_DROP + 60, AURA_DROP + 4 * AURA_STEP, AURA_END, AURA_END + 120]);
  boltTimes.forEach((t) => {
    const b = part(stage, 'sfx-aura-bolt', '', {
      '--r': `${Math.round(Math.random() * 360)}deg`,
      '--len': (1.1 + Math.random() * 0.7).toFixed(2),
      animationDelay: `${Math.round(t)}ms`,
    });
    b.innerHTML = boltSvg();
  });

  part(stage, 'sfx-aura-flash');
  part(stage, 'sfx-aura-ring');
  part(stage, 'sfx-aura-ring sfx-aura-ring-2');
  part(stage, 'sfx-aura-flash sfx-aura-flash-end');
  part(stage, 'sfx-aura-ring sfx-aura-ring-end');

  // "AURA" (glitching, with red/cyan split copies) and the counter, above or below the icon.
  const words = part(stage, 'sfx-aura-words');
  words.style.setProperty('--wy', high ? '68vh' : '28vh');
  const title = document.createElement('span');
  title.className = 'sfx-aura-title';
  title.textContent = 'AURA';
  title.setAttribute('data-text', 'AURA');
  const counter = document.createElement('span');
  counter.className = 'sfx-aura-count';
  words.append(title, counter);

  const span = AURA_END - AURA_DROP - 300;
  later(AURA_DROP + 300, () => {
    const start = performance.now();
    const tick = setInterval(() => {
      if (!stage.isConnected) return clearInterval(tick);
      const f = Math.min(1, (performance.now() - start) / span);
      if (f >= 1) {
        clearInterval(tick);
        counter.textContent = '+∞ AURA';
        counter.classList.add('sfx-aura-count-inf');
        return;
      }
      const v = Math.round(100 * Math.pow(10000, f) + Math.random() * 37);
      counter.textContent = `+${v.toLocaleString('en-US')} AURA`;
    }, 55);
  });

  [ICON.moai, ICON.bolt, ICON.purpleHeart, ICON.moai, ICON.fire, ICON.bolt].forEach((g, i) => {
    part(stage, 'sfx-aura-float', g, {
      '--k': ((i % 2 ? 1 : -1) * (0.7 + (i % 3) * 0.25)).toFixed(2),
      animationDelay: `${Math.round(AURA_END + 100 + i * 140)}ms`,
    });
  });

  const app = document.querySelector('.app-main');
  // The whole app punches on the drop, bumps on every kick, and slams on the final hit.
  if (app && app.animate) {
    const shake = (k, ms) =>
      app.animate(
        [
          { transform: 'translate(0, 0) scale(1.04)' },
          { transform: `translate(${-k}px, ${k / 2}px) scale(1.03)` },
          { transform: `translate(${k}px, ${-k / 2}px) scale(1.02)` },
          { transform: `translate(${-k / 2}px, ${k / 3}px) scale(1.01)` },
          { transform: 'translate(0, 0) scale(1)' },
        ],
        { duration: ms, easing: 'ease-out' },
      );
    later(AURA_DROP, () => shake(16, 600));
    AURA_KICKS.slice(1).forEach((t) =>
      later(t, () => app.animate([{ transform: 'scale(1.025)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' })),
    );
    later(AURA_END, () => shake(20, 800));
  }
}

/**
 * A player's look as shown on their icon: their photo sticker, else their emoji. Looks at
 * every rendered copy of their icon (a hidden lobby roster still has it), falling back to
 * the name's default emoji.
 */
function faceOf(name) {
  const escaped = window.CSS && CSS.escape ? CSS.escape(name) : String(name).replace(/["\\]/g, '\\$&');
  for (const el of document.querySelectorAll(`[data-player="${escaped}"]`)) {
    const img = el.tagName === 'IMG' ? el : el.querySelector('img');
    if (img && img.getAttribute('src')) return { src: img.getAttribute('src') };
    const text = el.textContent.trim();
    if (text) return { icon: [...text].slice(0, 2).join('') };
  }
  return { icon: iconForName(name) };
}

/** Where a player's icon is on screen (its center), or null if they aren't shown. */
function centerOf(name) {
  const a = findAnchor(name);
  if (!a) return null;
  const r = a.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

const PUPPET_H = 128; // how tall a player's photo stands, in px
const BODY_H = 168; // how tall a realistic generated body stands, in px

/**
 * A player as a standing figure, placed by its feet (bottom center) via the outer element's
 * transform; poses (pp-walk, pp-bent, ...) animate the inner body around the feet. With
 * `poses` (realistic body images from server/bodies.js, drawn facing right) it shows those
 * and `setPose(name)` switches between them; `flip` mirrors it to face left. Without, it's
 * the player's own photo sticker (or a big emoji).
 */
function puppet(stage, className, name, poses, flip) {
  const el = document.createElement('span');
  el.className = `sfx-puppet ${className}`;
  el.innerHTML = '<span class="pp-shadow"></span><span class="pp-anchor"><span class="pp-body"></span></span>';
  const body = el.querySelector('.pp-body');
  let img = null;
  if (poses) {
    el.classList.add('pp-real');
    el.style.setProperty('--flip', flip ? -1 : 1);
    img = document.createElement('img');
    img.src = poses.stand;
    img.alt = '';
    body.appendChild(img);
  } else {
    const look = faceOf(name);
    if (look.src) {
      img = document.createElement('img');
      img.src = look.src;
      img.alt = '';
      body.appendChild(img);
    } else {
      body.classList.add('pp-emoji');
      body.textContent = look.icon;
    }
  }
  el.setPose = (pose) => {
    if (poses && img && poses[pose]) img.src = poses[pose];
  };
  stage.appendChild(el);
  return el;
}

/**
 * 🍑 Spanking with the players' own photos: the sender's photo waddles over from their icon
 * to the target, whose photo bends over; a hand swings down three times (SMACK!), then the
 * target hops around while the sender bounces. Stage-relative positions (the stage sits on
 * the target's icon); the walk is a Web Animation, poses are CSS classes on a timeline.
 */
const SPANK_T0 = 2600; // with an AI video, when the clip pops up, in ms
// When the cartoon smack lands on the clip, in ms after it starts (the clip itself only shows the
// jump - fal won't film the hit - so the game draws it; tuned to roughly when they jump).
const SPANK_HIT = 1200;

function buildSpank(stage, { fromName, targetName, bodies, video }) {
  const walkerPoses = (bodies && bodies.from) || null;
  const victimPoses = (bodies && bodies.target) || null;
  const victimH = victimPoses ? BODY_H : PUPPET_H;
  const tallest = walkerPoses || victimPoses ? BODY_H : PUPPET_H;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const target = centerOf(targetName) || { x: vw / 2, y: vh * 0.45 };
  const from = fromName !== targetName ? centerOf(fromName) : null;
  // The sender ends up on the side with room, else the side they walk in from.
  let side;
  if (target.x < 110) side = 1;
  else if (target.x > vw - 110) side = -1;
  else side = from && from.x < target.x ? -1 : 1;

  // Feet a little below the icon, everything kept on screen.
  const onX = (x) => Math.max(62, Math.min(vw - 62, x));
  const onY = (y) => Math.max(tallest + 30, Math.min(vh - 10, y));
  // The target bends away from the sender, so leave room on that side for the lean.
  const lean = 70;
  const victimX = Math.max(62 + (side === 1 ? lean : 0), Math.min(vw - 62 - (side === -1 ? lean : 0), target.x));
  const victimAt = { x: victimX, y: onY(target.y + 40) };
  const gap = walkerPoses || victimPoses ? 92 : 80;
  const endAbs = { x: Math.max(40, Math.min(vw - 40, victimAt.x + side * gap)), y: victimAt.y };
  let startAbs = from ? { x: onX(from.x), y: onY(from.y + 40) } : { x: onX(victimAt.x + side * 220), y: victimAt.y };
  if (Math.hypot(startAbs.x - endAbs.x, startAbs.y - endAbs.y) < 60) startAbs = { x: onX(victimAt.x + side * 200), y: victimAt.y };
  const rel = (p) => ({ x: p.x - target.x, y: p.y - target.y });
  const vic = rel(victimAt);
  const end = rel(endAbs);
  const start = rel(startAbs);
  const at = (p) => `translate(${p.x}px, ${p.y}px)`;

  // Realistic bodies are drawn facing right: both face left when the sender is on the right
  // (the sender toward the target, the target away from them).
  const flip = side === 1;
  const victim = puppet(stage, 'pp-victim', targetName, victimPoses, flip);
  victim.style.transform = at(vic);
  victim.style.setProperty('--bend', `${-side * 38}deg`); // leans away from the sender
  victim.style.setProperty('--side', side);
  const walker = puppet(stage, 'pp-walker', fromName || targetName, walkerPoses, flip);
  walker.style.transform = at(start);
  walker.style.setProperty('--lean', `${-side * 12}deg`); // leans in toward the target
  walker.style.setProperty('--side', side);

  // Where the smacks land: the target's backside (higher up on a bent-over real body).
  const butt = victimPoses
    ? { x: vic.x + side * BODY_H * 0.2, y: vic.y - BODY_H * 0.47 }
    : { x: vic.x + side * 26, y: vic.y - PUPPET_H * 0.3 };

  const later = (ms, fn) => setTimeout(() => stage.isConnected && fn(), ms);
  if (video) {
    // The walk-up, then both puppets vanish and the target's AI clip takes over.
    later(300, () => {
      walker.classList.add('pp-walk');
      if (walker.animate) {
        walker.animate([{ transform: at(start) }, { transform: at(end) }], { duration: 2200, easing: 'ease-in-out', fill: 'forwards' });
      } else {
        walker.style.transform = at(end);
      }
    });
    if (walkerPoses) for (let t = 300, i = 0; t < 2500; t += 240, i++) later(t, () => walker.setPose(i % 2 ? 'walk2' : 'walk1'));
    later(SPANK_T0 - 300, () => {
      walker.classList.add('pp-out');
      victim.classList.add('pp-out');
    });
    stage.style.setProperty('--t0', `${SPANK_T0 / 1000}s`);
    const card = playGagVideo(stage, target, video, later, SPANK_T0);
    // The hit, drawn over the clip: a hand swings in from the side and lands low on the card
    // (SMACK! + a red handprint) 425ms into its 500ms swing.
    const hit = { x: card.x, y: card.y + card.h * 0.12 };
    const hitAt = SPANK_T0 + SPANK_HIT;
    const swing = part(stage, 'sfx-spank-hand', ICON.hand);
    swing.style.setProperty('--hx', `${hit.x}px`);
    swing.style.setProperty('--hy', `${hit.y}px`);
    swing.style.setProperty('--side', side);
    later(hitAt - 425, () => swing.classList.add('sfx-spank-hand-once'));
    part(stage, 'sfx-handprint sfx-handprint-big', ICON.handprint, { left: `${hit.x}px`, top: `${hit.y}px`, animationDelay: `${hitAt}ms` });
    part(stage, 'sfx-smack sfx-smack-big', 'SMACK!', { left: `${hit.x + side * 50}px`, top: `${hit.y - 60}px`, animationDelay: `${hitAt}ms` });
    return;
  }
  // A photo has no arm, so a hand swings in for it; a realistic body swings its own.
  let hand = null;
  if (!walkerPoses) {
    hand = part(stage, 'sfx-spank-hand', ICON.hand);
    hand.style.setProperty('--hx', `${butt.x}px`);
    hand.style.setProperty('--hy', `${butt.y}px`);
    hand.style.setProperty('--side', side);
  }
  later(300, () => {
    walker.classList.add('pp-walk');
    if (walker.animate) {
      walker.animate([{ transform: at(start) }, { transform: at(end) }], { duration: 2200, easing: 'ease-in-out', fill: 'forwards' });
    } else {
      walker.style.transform = at(end);
    }
  });
  later(2050, () => {
    victim.classList.add('pp-bent');
    victim.setPose('bent');
  });
  later(2500, () => {
    walker.classList.remove('pp-walk');
    walker.classList.add('pp-swing');
    victim.classList.add('pp-spanked');
    if (hand) hand.classList.add('sfx-spank-hand-on');
  });
  later(4050, () => {
    walker.classList.remove('pp-swing');
    walker.classList.add('pp-cheer');
    walker.setPose('cheer');
    victim.classList.remove('pp-spanked', 'pp-bent');
    victim.classList.add('pp-ow');
    victim.setPose('rub');
  });
  if (walkerPoses) {
    // Real walk cycle while crossing, then wind up / swing through on each smack.
    for (let t = 300, i = 0; t < 2500; t += 240, i++) later(t, () => walker.setPose(i % 2 ? 'walk2' : 'walk1'));
    later(2500, () => walker.setPose('stand'));
    // Wind up between smacks; the swung-through pose holds ~225ms after each hit.
    [2560, 3150, 3650].forEach((t) => later(t, () => walker.setPose('raise')));
    [2925, 3425, 3925].forEach((t) => later(t, () => walker.setPose('slap')));
  }
  later(5000, () => {
    walker.classList.add('pp-out');
    victim.classList.add('pp-out');
  });

  // Each smack lands 425ms into a 500ms swing: SMACK! and a red handprint on the backside.
  [2925, 3425, 3925].forEach((t, i) => {
    part(stage, 'sfx-handprint', ICON.handprint, { left: `${butt.x + (i - 1) * 6 * side}px`, top: `${butt.y + (i - 1) * 5}px`, animationDelay: `${t}ms` });
    part(stage, 'sfx-smack', 'SMACK!', { left: `calc(${butt.x + side * 34}px + var(--nudge))`, top: `${butt.y - 70 - i * 8}px`, animationDelay: `${t}ms` });
  });
  part(stage, 'sfx-ow', 'OW!', { left: `calc(${vic.x - side * 10}px + var(--nudge))`, top: `${vic.y - victimH - 20}px` });
}

/**
 * Where a one-player scene goes: their feet a little below their icon, kept `half` px clear of
 * the side edges and `head` px clear of the top, relative to the stage (which sits on the icon).
 */
function sceneAt(targetName, half, head) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const target = centerOf(targetName) || { x: vw / 2, y: vh * 0.45 };
  return {
    target,
    x: Math.max(half, Math.min(vw - half, target.x)) - target.x,
    y: Math.max(PUPPET_H + head, Math.min(vh - 20, target.y + 50)) - target.y,
  };
}

/** Moves a scene element through timed stops: [ms, x, y, easing-to-the-next-stop?], from t = 0. */
function moveThrough(el, stops) {
  const total = stops[stops.length - 1][0];
  const at = ([, x, y]) => `translate(${x}px, ${y}px)`;
  if (!el.animate) {
    el.style.transform = at(stops[stops.length - 1]);
    return;
  }
  el.animate(
    stops.map((s) => ({ offset: s[0] / total, transform: at(s), easing: s[3] || 'linear' })),
    { duration: total, fill: 'both' },
  );
}

/**
 * 🌵 Cactus Seat with the target's own photo: a cactus pops up, they hop onto it, freeze, then
 * shoot into the air (OUCH!) and hop about with spines stuck in them.
 */
const CACTUS_T0 = 2000; // with an AI video, when the clip pops up, in ms (after they shoot up)
const CACTUS_SIT = 1000; // when they land on it, in ms

function buildCactus(stage, { targetName, video }) {
  const { target, x, y } = sceneAt(targetName, 125, 110);
  const later = (ms, fn) => setTimeout(() => stage.isConnected && fn(), ms);
  const side = target.x + x > window.innerWidth / 2 ? -1 : 1; // they start and land on the roomier side
  const seat = y - 62;

  part(stage, 'sfx-cactus', ICON.cactus, { left: `${x}px`, top: `${y}px` });
  const sitter = puppet(stage, 'pp-sitter', targetName, null, false);
  moveThrough(sitter, [
    [0, x + side * 78, y],
    [600, x + side * 78, y, 'ease-out'],
    [800, x + side * 36, seat - 45, 'ease-in'],
    [CACTUS_SIT, x, seat],
    [CACTUS_SIT + 160, x, seat, 'cubic-bezier(0.1, 0.8, 0.3, 1)'],
    [CACTUS_SIT + 560, x + side * 30, seat - 130, 'ease-in'],
    [CACTUS_SIT + 980, x + side * 78, y],
  ]);
  const spines = document.createElement('span');
  spines.className = 'sfx-cactus-spines';
  spines.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
  sitter.querySelector('.pp-body').appendChild(spines);

  part(stage, 'sfx-ouch', 'OUCH!', { left: `${x - side * 40}px`, top: `${seat - PUPPET_H - 20}px`, animationDelay: `${CACTUS_SIT + 150}ms` });
  const pop = part(stage, 'sfx-scene-origin', '', { left: `${x}px`, top: `${seat}px` });
  burst(pop, { count: 14, colors: ['#5fae4b', '#3d7d33', '#d9f2b4'], spread: 100, className: 'sfx-spine', delay: CACTUS_SIT + 60 });
  later(CACTUS_SIT + 980, () => sitter.classList.add('pp-ow'));

  if (video) {
    later(CACTUS_T0 - 200, () => sitter.classList.add('pp-out'));
    stage.style.setProperty('--t0', `${CACTUS_T0}ms`);
    playGagVideo(stage, target, video, later, CACTUS_T0);
    return;
  }
  later(4350, () => sitter.classList.add('pp-out'));
}

/**
 * 🐔 Chicken Chase with the target's own photo: a chicken bolts off one side of the screen with
 * them waddling after it, back across the other way, and in again - until they stop, worn out,
 * and the chicken hops up onto their head (BAWK!).
 */
const CHICKEN_T0 = 1700; // with an AI video, when the clip pops up, in ms (once they've run off)
const CHICKEN_LEAD = 105; // how far ahead the chicken stays, in px

function buildChicken(stage, { targetName, video }) {
  const { target, x, y } = sceneAt(targetName, 125, 90);
  const later = (ms, fn) => setTimeout(() => stage.isConnected && fn(), ms);
  const L = -target.x - 90; // just off the left edge, for the runner
  const R = window.innerWidth - target.x + 90;
  const lead = CHICKEN_LEAD;

  const runner = puppet(stage, 'pp-runner', targetName, null, false);
  const bird = part(stage, 'sfx-chicken');
  bird.innerHTML = `<span class="ck-body">${ICON.rooster}</span>`;
  // The emoji faces left; mirrored while it runs right.
  const face = (dir) => bird.style.setProperty('--fx', dir === 'right' ? -1 : 1);
  const feathers = (ms, fx) => {
    const puff = part(stage, 'sfx-scene-origin', '', { left: `${fx}px`, top: `${y - 30}px` });
    burst(puff, { count: 5, glyphs: [ICON.feather], spread: 60, delay: ms });
  };
  face('right');
  runner.classList.add('pp-walk');
  feathers(250, x + 60);

  const runnerStops = [[0, x - 40, y], [400, x - 40, y, 'ease-in'], [1500, R, y]];
  const birdStops = [[0, x + 45, y], [250, x + 45, y, 'ease-in'], [1350, R + lead, y]];
  if (video) {
    moveThrough(runner, runnerStops);
    moveThrough(bird, birdStops);
    stage.style.setProperty('--t0', `${CHICKEN_T0}ms`);
    playGagVideo(stage, target, video, later, CHICKEN_T0);
    return;
  }
  // Back across to the left, then in from the left to the middle, and up onto their head.
  const head = y - PUPPET_H + 14;
  moveThrough(runner, [...runnerStops, [1700, R + lead, y], [2950, L, y], [3100, L, y, 'ease-out'], [4100, x, y]]);
  moveThrough(bird, [
    ...birdStops,
    [1700, R, y],
    [2950, L - lead, y],
    [2951, L + lead, y],
    [3100, L + lead, y, 'ease-out'],
    [4100, x + 80, y, 'ease-out'],
    [4320, x + 45, head - 60, 'ease-in'],
    [4500, x, head],
  ]);
  later(1600, () => face('left'));
  later(3000, () => face('right'));
  later(4100, () => {
    runner.classList.remove('pp-walk');
    runner.classList.add('pp-tired');
    face('left');
  });
  feathers(4450, x);
  later(4500, () => bird.classList.add('ck-proud'));
  part(stage, 'sfx-bawk', 'BAWK!', { left: `${x + 62}px`, top: `${head - 62}px`, animationDelay: '4500ms' });
  later(5450, () => {
    runner.classList.add('pp-out');
    bird.classList.add('ck-out');
  });
}

/**
 * 🧽 Go do the dishes, in two acts. First the sender's photo pops out of their icon (or walks
 * in from the edge) and stomps over to the target, red in the face with a 💢, stands beside
 * them, points and yells "GO DO THE DISHES!!!", then storms off. Then the target's photo pops
 * up behind a sink, grows stick arms and scrubs plates: one a second goes from the dirty stack
 * to the clean one. Stage-relative positions, kept on screen. The walk is a Web Animation;
 * the rest of the timeline is CSS animation delays (public/style.css "Go do the dishes"),
 * the dishes part offset by --t0 (DISHES_T0).
 */
// Stick-arm geometry for the dishes gag, in px. The photo floats `lift` above the sink's rim; the
// arms grow from its two bottom corners (`shoulderUp` above its bottom edge) and reach down to
// the plate on the rim (hands `hand` out from the middle, `handUp` above the rim).
const ARM = { lift: 56, shoulderUp: 8, upper: 52, fore: 58, hand: 24, handUp: 4 };

/**
 * Where the sticker's visible pixels start and end (px from its center, left negative) on the
 * row `up` px above its feet, as drawn by .pp-body (PUPPET_H tall, max 130 wide, bottom-aligned).
 * Falls back to a typical width for an emoji, an unloaded image or an unreadable one.
 */
function stickerEdges(img, up) {
  const fallback = { left: -40, right: 40 };
  if (!img || !img.naturalWidth || !img.naturalHeight) return fallback;
  const cw = Math.round(Math.min(130, (PUPPET_H * img.naturalWidth) / img.naturalHeight));
  const ch = Math.round((cw * img.naturalHeight) / img.naturalWidth);
  const y = Math.max(0, Math.min(ch - 1, ch - up));
  try {
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, cw, ch);
    // A few rows around shoulder height, so a single see-through pixel doesn't decide it.
    const rows = g.getImageData(0, Math.max(0, y - 3), cw, Math.min(7, ch - Math.max(0, y - 3))).data;
    let lo = cw;
    let hi = -1;
    for (let i = 3; i < rows.length; i += 4) {
      if (rows[i] < 80) continue;
      const x = ((i - 3) / 4) % cw;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    if (hi < lo) return fallback;
    return { left: lo - cw / 2, right: hi - cw / 2 };
  } catch (e) {
    return fallback; // e.g. a cross-origin image taints the canvas
  }
}

/**
 * Two-bone reach in the right arm's frame (x outward, y down): the upper arm's angle and the
 * forearm's angle relative to it (degrees, CSS rotate) so a hand `dx`, `dy` from the shoulder is
 * reached with the elbow bent outward. Out of reach = arm pointing straight at it.
 */
function reach(dx, dy, upper, fore) {
  const d = Math.min(Math.hypot(dx, dy), upper + fore - 1);
  const toHand = Math.atan2(dy, dx);
  const bend = Math.acos(Math.max(-1, Math.min(1, (upper * upper + d * d - fore * fore) / (2 * upper * d))));
  const a1 = toHand - bend; // elbow out to the side
  const ex = upper * Math.cos(a1);
  const ey = upper * Math.sin(a1);
  const hx = d * Math.cos(toHand);
  const hy = d * Math.sin(toHand);
  const a2 = Math.atan2(hy - ey, hx - ex) - a1;
  const deg = (r) => Math.round((r * 180) / Math.PI);
  return { a1: deg(a1), a2: deg(a2) };
}

const DISHES_T0 = 3000; // when the sink scene starts, in ms (matches --t0 in style.css)
const SINK_RIM = 30; // how far the sink's rim is above the scene's feet line, in px

function buildDishes(stage, { fromName, targetName, video }) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const target = centerOf(targetName) || { x: vw / 2, y: vh * 0.45 };
  const feet = {
    x: Math.max(122, Math.min(vw - 122, target.x)),
    y: Math.max(PUPPET_H + 150, Math.min(vh - 30, target.y + 40)),
  };
  const rel = (p) => ({ x: p.x - target.x, y: p.y - target.y });
  const at = (p) => `translate(${p.x}px, ${p.y}px)`;
  const f = rel(feet);
  const centered = (x, half) => Math.max(half, Math.min(vw - half, x)) - target.x;

  // --- Act 1: the angry walk-up -------------------------------------------------------
  const from = fromName && fromName !== targetName ? centerOf(fromName) : null;
  let side = from ? (from.x < target.x ? -1 : 1) : 1;
  if (target.x + side * 105 < 60 || target.x + side * 105 > vw - 60) side = -side;
  const standAbs = { x: Math.max(60, Math.min(vw - 60, target.x + side * 105)), y: feet.y };
  let startAbs = from
    ? { x: Math.max(60, Math.min(vw - 60, from.x)), y: Math.max(PUPPET_H + 30, Math.min(vh - 10, from.y + 40)) }
    : { x: side === 1 ? vw + 70 : -70, y: feet.y };
  if (Math.hypot(startAbs.x - standAbs.x, startAbs.y - standAbs.y) < 60) startAbs = { x: side === 1 ? vw + 70 : -70, y: feet.y };
  const start = rel(startAbs);
  const stand = rel(standAbs);

  const boss = puppet(stage, 'pp-boss', fromName || targetName, null, false);
  boss.style.transform = at(start);
  boss.style.setProperty('--side', side);
  const fume = document.createElement('span');
  fume.className = 'dd-fume';
  fume.innerHTML = `<span class="dd-anger">${ICON.anger}</span><span class="dd-steam dd-steam-l">${ICON.puff}</span><span class="dd-steam dd-steam-r">${ICON.puff}</span>`;
  boss.appendChild(fume);
  if (boss.animate) {
    boss.animate([{ transform: at(start) }, { transform: at(stand) }], { duration: 1750, delay: 400, easing: 'ease-in-out', fill: 'forwards' });
  } else {
    boss.style.transform = at(stand);
  }

  part(stage, 'sfx-dish-shout', 'GO DO THE DISHES!!!', { left: `${centered(standAbs.x, 150)}px`, top: `${f.y - PUPPET_H - 30}px` });
  part(stage, 'sfx-dish-point', ICON.pointRight, {
    left: `${stand.x - side * 62}px`,
    top: `${f.y - PUPPET_H * 0.5}px`,
    '--fx': side === 1 ? -1 : 1,
  });

  const later = (ms, fn) => setTimeout(() => stage.isConnected && fn(), ms);
  later(400, () => boss.classList.add('pp-stomp'));
  later(2150, () => {
    boss.classList.remove('pp-stomp');
    boss.classList.add('pp-yell');
  });
  later(DISHES_T0 - 300, () => boss.classList.add('pp-out'));

  // --- Act 2: the dishes --------------------------------------------------------------
  if (video) {
    playGagVideo(stage, target, video, later, DISHES_T0);
    return;
  }
  part(stage, 'sfx-dish-spot', '', { left: `${f.x}px`, top: `${f.y - 95}px` });
  // The photo floats above the sink's rim (SINK_RIM above the scene's feet line), so none of it
  // is hidden and its arms have room to reach down to the plate.
  const onRim = { x: f.x, y: f.y - SINK_RIM - ARM.lift };
  const washer = puppet(stage, 'pp-washer', targetName, null, false);
  washer.style.transform = at(onRim);

  // Each arm grows from one of the sticker's bottom corners (its visible edge, found from its
  // pixels), and a two-bone reach (shoulder -> elbow -> hand) bends the elbow outward so the hand
  // lands on the plate at the rim.
  const edges = stickerEdges(washer.querySelector('img'), ARM.shoulderUp);
  const rig = document.createElement('span');
  rig.className = 'sfx-dish-rig';
  rig.style.transform = at(onRim);
  rig.innerHTML = [-1, 1]
    .map((s) => {
      const shoulder = Math.max(14, (s === 1 ? edges.right : -edges.left) - 4);
      const { a1, a2 } = reach(ARM.hand - shoulder, ARM.shoulderUp + ARM.lift - ARM.handUp, ARM.upper, ARM.fore);
      const vars = `--s:${s};--sx:${shoulder}px;--sy:${-ARM.shoulderUp}px;--u:${ARM.upper}px;--l:${ARM.fore}px;--a1:${a1}deg;--a2:${a2}deg`;
      return `<span class="dd-arm" style="${vars}"><span class="dd-upper"><span class="dd-fore"><span class="dd-hand">${s === 1 ? `<span class="dd-sponge">${ICON.soap}</span>` : ''}</span></span></span></span>`;
    })
    .join('');
  stage.appendChild(rig);

  const grimy = (el) => {
    const g = document.createElement('span');
    g.className = 'dd-grime';
    el.appendChild(g);
    return el;
  };
  grimy(part(stage, 'sfx-dish-plate', ICON.plate, { left: `${f.x}px`, top: `${f.y - SINK_RIM - 2}px` }));
  part(stage, 'sfx-dish-sink', '', { left: `${f.x}px`, top: `${f.y - 10}px` }).innerHTML = '<span class="dd-water"></span>';

  // Dirty stack on one side of the sink, clean stack on the other: one plate moves per second.
  const cleanTimes = [2300, 3300, 4300].map((t) => t + DISHES_T0);
  cleanTimes.forEach((t, i) => {
    grimy(part(stage, 'sfx-dish-dirty', ICON.plate, { left: `${f.x - 102}px`, top: `${f.y - 22 - i * 8}px`, '--gone': `${cleanTimes[2 - i] - 300}ms` }));
    part(stage, 'sfx-dish-clean', ICON.plate, { left: `${f.x + 102}px`, top: `${f.y - 22 - i * 8}px`, '--at': `${t}ms` });
    part(stage, 'sfx-dish-shine', ICON.sparkle, { left: `${f.x + 112}px`, top: `${f.y - 40 - i * 8}px`, '--at': `${t}ms` });
  });

  for (let i = 0; i < 10; i++) {
    const size = 8 + Math.round(Math.random() * 7);
    part(stage, 'sfx-dish-bubble', '', {
      left: `${f.x - 45 + Math.random() * 90}px`,
      top: `${f.y - 30}px`,
      width: `${size}px`,
      height: `${size}px`,
      '--drift': `${Math.round(Math.random() * 30 - 15)}px`,
      animationDelay: `${DISHES_T0 + 1900 + i * 290}ms`,
    });
  }

  later(DISHES_T0, () => washer.classList.add('dd-on'));
  later(DISHES_T0 + 4950, () => washer.classList.add('pp-out'));
}

/**
 * A gag's realistic AI video of the target (server/gagVideos.js; the Dishes act 2, the Spanking
 * after the walk-up): a 4:5 card that pops up over a dimmed screen near the target at `t0` ms
 * (the stage's --t0 in CSS) and plays the clip once. Returns the card's box (stage-relative
 * center x/y, w, h). It plays with sound unless
 * the app is muted or the phone won't autoplay sound, in which case it plays silently.
 */
function playGagVideo(stage, target, src, later, t0) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // 4:5 portrait. The clips come out square from a square sticker, sometimes with a black band
  // down the right edge, which the card crops off (the video is pinned to its left edge).
  const w = Math.min(270, vw - 40, ((vh - 120) * 4) / 5);
  const h = (w * 5) / 4;
  const cx = Math.max(w / 2 + 16, Math.min(vw - w / 2 - 16, target.x));
  const cy = Math.max(h / 2 + 70, Math.min(vh - h / 2 - 16, target.y));
  part(stage, 'sfx-video-dim', '', { left: `${vw / 2 - target.x}px`, top: `${vh / 2 - target.y}px` });
  const card = part(stage, 'sfx-video-card', '', { left: `${cx - target.x}px`, top: `${cy - target.y}px`, width: `${w}px`, height: `${h}px` });
  const v = document.createElement('video');
  v.src = src;
  v.playsInline = true;
  v.preload = 'auto';
  v.muted = true;
  card.appendChild(v);
  const box = { x: cx - target.x, y: cy - target.y, w, h };
  later(t0, () => {
    v.currentTime = 0;
    v.muted = isMuted();
    const p = v.play();
    if (p && p.catch) {
      p.catch(() => {
        v.muted = true;
        v.play().catch(() => {});
      });
    }
  });
  return box;
}

/**
 * The player's icon that is actually on screen. The same player can be rendered in several
 * places (the hidden lobby roster stays in the DOM during a game), so skip any that have no
 * size - otherwise a gag in a game would land at the top-left corner.
 */
function findAnchor(name) {
  const escaped = window.CSS && CSS.escape ? CSS.escape(name) : String(name).replace(/["\\]/g, '\\$&');
  for (const el of document.querySelectorAll(`[data-player="${escaped}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

/** The column captions stack in (newest at the bottom), created on first use. */
function captionStack(layer) {
  let stack = layer.querySelector('.sfx-captions');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'sfx-captions';
    layer.appendChild(stack);
  }
  return stack;
}

function showCaption(layer, text, ms) {
  const cap = document.createElement('div');
  cap.className = 'sfx-caption';
  cap.textContent = text;
  cap.style.setProperty('--life', `${ms}ms`);
  captionStack(layer).appendChild(cap);
  setTimeout(() => cap.remove(), ms + 200);
}

// target name -> gags waiting for the one currently playing on them to finish.
const queues = new Map();

/**
 * Plays a gag, or lines it up behind the one already playing on the same player so hits
 * never pile on top of each other. Every phone gets the same broadcasts in the same order,
 * so the queue plays out identically everywhere (the server caps its length, server/store.js).
 * Self-targeted gags (the confetti bomb) never wait.
 */
export function playStoreFx(layer, action) {
  if (!layer) return;
  const self = !action.fromName || action.fromName === action.targetName;
  if (self) {
    prepare(action).then(() => playNow(layer, action));
    return;
  }
  const key = action.targetName;
  if (queues.has(key)) {
    queues.get(key).push(action);
    return;
  }
  queues.set(key, []);
  const next = (a) => {
    prepare(a).then(() => {
      const ms = playNow(layer, a);
      setTimeout(() => {
        const waiting = queues.get(key);
        if (waiting && waiting.length) next(waiting.shift());
        else queues.delete(key);
      }, ms);
    });
  };
  next(action);
}

/**
 * Anything a gag needs loaded before it starts: the Spanking shows both players' photos (and
 * their realistic body poses, when the server has them - server/bodies.js), so it waits up to
 * 2.5s for those images and doesn't start with blank bodies. A body whose poses didn't all
 * load in time isn't used this time (usableBodies) - the photo version plays instead.
 */
const loadedImages = new Set();

function loadImage(src) {
  if (loadedImages.has(src)) return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      loadedImages.add(src);
      resolve();
    };
    img.onerror = resolve;
    img.src = src;
  });
}

// The gags' AI videos: URLs that are ready to start, and ones that failed to load
// (those play the drawn version). One that's merely slow is still used - the clip isn't due
// until a few seconds into the gag (after the walk-up), and starts as soon as it can.
const loadedVideos = new Set();
const failedVideos = new Set();

function loadVideo(src) {
  if (loadedVideos.has(src)) return Promise.resolve();
  failedVideos.delete(src); // a past failure gets another try
  // iPhone Safari won't buffer a video that isn't in the page and playing, so this one sits
  // off-screen, muted and inline (allowed to autoplay), and counts as loaded once it has
  // enough to start ('canplay') - the card's own element then plays it from the browser cache.
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.preload = 'auto';
    v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:-10px;top:-10px';
    const done = (ok) => {
      if (ok) loadedVideos.add(src);
      else failedVideos.add(src);
      v.pause();
      v.remove();
      resolve();
    };
    v.addEventListener('canplay', () => done(true), { once: true });
    v.addEventListener('error', () => done(false), { once: true });
    setTimeout(() => {
      if (!v.isConnected) return;
      if (v.readyState >= 2) loadedVideos.add(src);
      v.pause();
      v.remove();
      resolve();
    }, 2400);
    v.src = src;
    document.body.appendChild(v);
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
  });
}

function prepare(action) {
  if (['tomato', 'salmon', 'him', 'cactus', 'chicken'].includes(action.itemId)) {
    if (!action.video) return Promise.resolve();
    return Promise.race([loadVideo(action.video), new Promise((resolve) => setTimeout(resolve, 2500))]);
  }
  if (action.itemId === 'dishes') {
    const srcs = [action.fromName, action.targetName].filter(Boolean).map((n) => faceOf(n).src).filter(Boolean);
    const loads = srcs.map(loadImage);
    if (action.video) loads.push(loadVideo(action.video));
    return Promise.race([Promise.all(loads), new Promise((resolve) => setTimeout(resolve, 2500))]);
  }
  if (action.itemId !== 'spank') return Promise.resolve();
  const srcs = [action.fromName, action.targetName].filter(Boolean).map((n) => faceOf(n).src).filter(Boolean);
  for (const set of Object.values(action.bodies || {})) if (set) srcs.push(...Object.values(set));
  const loads = srcs.map(loadImage);
  if (action.video) loads.push(loadVideo(action.video));
  return Promise.race([Promise.all(loads), new Promise((resolve) => setTimeout(resolve, 2500))]);
}

/** The body sets whose every pose image is loaded; the others become null. */
function usableBodies(bodies) {
  const ok = (set) => (set && Object.values(set).every((src) => loadedImages.has(src)) ? set : null);
  return { from: ok(bodies && bodies.from), target: ok(bodies && bodies.target) };
}

/**
 * Plays one gag right away and returns how long it lasts. `icon` is the catalog icon, used
 * as a fallback for an unknown item id.
 */
function playNow(layer, { itemId, fromName, targetName, icon, bodies, video }) {
  const gag = GAGS[itemId];
  const usable = { bodies: usableBodies(bodies), video: video && !failedVideos.has(video) ? video : null };
  const pick = (v) => (typeof v === 'function' ? v(usable) : v);
  const ms = gag ? pick(gag.ms) : 2000;
  if (gag) {
    gag.sound({ video: usable.video });
    haptic(pick(gag.haptic));
  }

  const stage = document.createElement('div');
  stage.className = `sfx-stage sfx-gag-${itemId}`;
  stage.style.setProperty('--life', `${ms}ms`);
  layer.appendChild(stage);

  if (reducedMotion || !gag) {
    stage.classList.add('sfx-simple');
    part(stage, 'sfx-simple-glyph', icon || ICON.sparkle);
  } else {
    gag.build(stage, { fromName, targetName, bodies: usable.bodies, video: usable.video });
  }

  const self = !fromName || fromName === targetName;
  if (gag && fromName) showCaption(layer, gag.caption(fromName, targetName), ms);
  else if (!self) showCaption(layer, `${icon || ICON.sparkle} ${fromName} → ${targetName}`, ms);

  // Follow the target's avatar for the whole show (screens re-render, lists scroll), and
  // keep the avatar's mood class on whichever element currently represents them.
  let anchor = null;
  const moodClass = gag && !reducedMotion ? gag.avatarClass : null;
  const place = () => {
    const next = findAnchor(targetName);
    if (next !== anchor) {
      if (anchor && moodClass) anchor.classList.remove(moodClass);
      anchor = next;
      if (anchor && moodClass) anchor.classList.add(moodClass);
    }
    let x = window.innerWidth / 2;
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      x = r.left + r.width / 2;
      stage.classList.remove('sfx-floating');
      stage.style.left = `${x}px`;
      stage.style.top = `${r.top + r.height / 2}px`;
      // Avatars range from tiny roster icons to big seats; keep the show readable.
      stage.style.setProperty('--size', `${Math.round(Math.max(72, Math.min(Math.max(r.width, r.height) * 1.4, 130)))}px`);
    } else {
      stage.classList.add('sfx-floating');
      stage.style.left = '50%';
      stage.style.top = '45%';
      stage.style.setProperty('--size', '110px');
    }
    // Things that fly in (glove, trumpet, tomato, salmon) come from the side with more room, and
    // wide labels (POW!, HA HA HA) are nudged back onscreen near the edges.
    stage.style.setProperty('--side', x < window.innerWidth / 2 ? '-1' : '1');
    const margin = 95;
    const nudge = Math.max(0, margin - x) - Math.max(0, x - (window.innerWidth - margin));
    stage.style.setProperty('--nudge', `${Math.round(nudge)}px`);
  };
  place();
  const tracker = setInterval(place, 100);

  setTimeout(() => {
    clearInterval(tracker);
    if (anchor && moodClass) anchor.classList.remove(moodClass);
    stage.remove();
  }, ms);
  return ms;
}
