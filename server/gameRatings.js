'use strict';

/**
 * Per-game skill ratings (1–10, shown in 0.5 steps) — separate from the overall OVR card
 * (server/ratings.js). A rating is a pure function of a player's recorded games of that type:
 * start at the game's baseline, apply each match's delta, clamped to [min, max].
 *
 * Only games in SPECS have a rating; everything else is "unrated" (delta 0, no items). Adding a
 * game later = one SPECS entry here + that game recording the detail fields its scoreMatch() reads
 * into game_participants.details. No DB, no HTTP — fully unit-testable.
 */

const HALF = (x) => Math.round(x * 2) / 2; // snap to the 0.5 display grid
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

const SPECS = {
  bluff: {
    baseline: 5.0,
    min: 1,
    max: 10,
    // details: { rounds, correctCalls, wrongCalls, caughtBluffing, won } (place is ignored here)
    scoreMatch(d = {}) {
      const rounds = Number(d.rounds) || 0;
      const correct = Number(d.correctCalls) || 0;
      const wrong = Number(d.wrongCalls) || 0;
      const caught = Number(d.caughtBluffing) || 0;
      const won = d.won === true;
      const items = [];
      if (rounds) items.push({ label: `Survived ${rounds} round${rounds === 1 ? '' : 's'}`, points: 0.1 * rounds });
      if (correct) items.push({ label: `Called bluff right${correct > 1 ? ` ×${correct}` : ''}`, points: 0.6 * correct });
      if (wrong) items.push({ label: `Wrong bluff call${wrong > 1 ? ` ×${wrong}` : ''}`, points: -0.4 * wrong });
      if (caught) items.push({ label: `Caught bluffing${caught > 1 ? ` ×${caught}` : ''}`, points: -0.6 * caught });
      if (won) items.push({ label: 'Won the match', points: 0.4 });
      const delta = items.reduce((s, it) => s + it.points, 0);
      return { delta, items };
    },
  },
};

function spec(gameType) {
  return SPECS[gameType] || null;
}

function isRated(gameType) {
  return !!spec(gameType);
}

/** Game types that currently have a rating (for the lobby form query's ANY($) filter). */
function ratedTypes() {
  return Object.keys(SPECS);
}

/** This match's net rating change + line items. Unrated game → { delta: 0, items: [] }. */
function matchDelta(gameType, details) {
  const s = spec(gameType);
  if (!s) return { delta: 0, items: [] };
  return s.scoreMatch(details || {});
}

/**
 * Current rating from this game's matches, OLDEST FIRST (each entry is that match's `details`).
 * `raw` is precise; `value` is snapped to 0.5 for display. null if the game is unrated.
 */
function ratingFromMatches(gameType, detailsOldestFirst = []) {
  const s = spec(gameType);
  if (!s) return null;
  let raw = s.baseline;
  for (const d of detailsOldestFirst) raw = clamp(raw + s.scoreMatch(d || {}).delta, s.min, s.max);
  return { raw, value: HALF(raw) };
}

/** OVR 10s bracket, for the rank-up/down crossing test (69→70 crosses, 60→59 crosses). */
function ovrRankBracket(ovr) {
  return Math.floor((Number(ovr) || 0) / 10);
}

/**
 * Lobby form from recent per-match deltas. Pass EXACTLY the most-recent rated-game deltas
 * (the caller uses LIMIT 3). Needs ≥3: all > 0 → 'up', all < 0 → 'down', else null.
 */
function formFromDeltas(deltas = []) {
  if (!Array.isArray(deltas) || deltas.length < 3) return null;
  if (deltas.every((d) => d > 0)) return 'up';
  if (deltas.every((d) => d < 0)) return 'down';
  return null;
}

module.exports = {
  HALF,
  clamp,
  spec,
  isRated,
  ratedTypes,
  matchDelta,
  ratingFromMatches,
  ovrRankBracket,
  formFromDeltas,
};
