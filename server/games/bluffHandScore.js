'use strict';

/**
 * Bluff "hand luck" score, 0..1: the share of random hands OF THE SAME SIZE that a dealt
 * hand beats (ties count half). A pair of aces is 0.92 out of 5 cards but 0.03 out of 12,
 * because almost every 12-card hand holds two pair - so players dealt different-sized hands
 * compare fairly. See docs/specs/bluff-specs.md ("Hand luck").
 *
 * Hands are ranked like Omaha/poker best-5 with ranks only - no straights, no flushes:
 * four of a kind > full house > three of a kind > two pair > pair > high card, then the
 * ranks inside the hand, then kickers. A A A A K is the top hand of any size.
 *
 * The distribution for each hand size is sampled once (seeded, so it's the same on every
 * boot and in tests) and cached; scoring after that is a binary search.
 */

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const SAMPLES = 40000;

const CATEGORY = { high: 1, pair: 2, twoPair: 3, trips: 4, fullHouse: 5, quads: 6 };

/**
 * Comparable number for a hand's best 5 cards, rank-only: higher is better. `ranks` are
 * rank indexes 0 ('2') .. 12 ('A'). Encodes the category then five rank slots (base 14,
 * 0 = empty slot, so a short hand with no kicker sorts below one with a kicker).
 */
function handValue(ranks) {
  const counts = new Array(13).fill(0);
  for (const r of ranks) counts[r] += 1;
  // Highest rank (not in `skip`) with at least `min` copies, or -1.
  const top = (min, skip) => {
    for (let r = 12; r >= 0; r--) if (counts[r] >= min && !skip.includes(r)) return r;
    return -1;
  };
  // The `n` highest ranks not in `skip`, padded with -1.
  const kickers = (skip, n) => {
    const out = [];
    for (let r = 12; r >= 0 && out.length < n; r--) if (counts[r] && !skip.includes(r)) out.push(r);
    while (out.length < n) out.push(-1);
    return out;
  };
  const encode = (cat, slots) => slots.reduce((acc, r) => acc * 14 + (r + 1), cat);

  const quad = top(4, []);
  if (quad >= 0) return encode(CATEGORY.quads, [quad, ...kickers([quad], 1), -1, -1, -1]);
  const trip = top(3, []);
  if (trip >= 0) {
    const pair = top(2, [trip]);
    if (pair >= 0) return encode(CATEGORY.fullHouse, [trip, pair, -1, -1, -1]);
    return encode(CATEGORY.trips, [trip, ...kickers([trip], 2), -1, -1]);
  }
  const hi = top(2, []);
  if (hi >= 0) {
    const lo = top(2, [hi]);
    if (lo >= 0) return encode(CATEGORY.twoPair, [hi, lo, ...kickers([hi, lo], 1), -1, -1]);
    return encode(CATEGORY.pair, [hi, ...kickers([hi], 3), -1]);
  }
  return encode(CATEGORY.high, kickers([], 5));
}

/** Small seeded PRNG (mulberry32) so the sampled tables are identical every run. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tables = new Map(); // hand size -> sorted Float64Array of sampled hand values

function tableFor(size) {
  let table = tables.get(size);
  if (table) return table;
  const rand = rng(0xb1ff ^ Math.imul(size, 2654435761));
  const deck = [];
  for (let r = 0; r < 13; r++) for (let s = 0; s < 4; s++) deck.push(r);
  table = new Float64Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    // Partial Fisher-Yates: only the first `size` slots need shuffling.
    for (let j = 0; j < size; j++) {
      const k = j + Math.floor(rand() * (52 - j));
      const tmp = deck[j];
      deck[j] = deck[k];
      deck[k] = tmp;
    }
    table[i] = handValue(deck.slice(0, size));
  }
  table.sort();
  tables.set(size, table);
  return table;
}

/** First index in sorted `arr` whose value is >= v (strict = false) or > v (strict = true). */
function bound(arr, v, strict) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (strict ? arr[mid] <= v : arr[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Score for a dealt Bluff hand: card codes as buildDeck() makes them (rank + suit, e.g.
 * 'AS', 'TD'). Returns a number in 0..1 rounded to 3 decimals, or null for an empty or
 * invalid hand.
 */
function handScore(cards) {
  if (!Array.isArray(cards) || cards.length === 0 || cards.length > 52) return null;
  const ranks = [];
  for (const card of cards) {
    const r = RANKS.indexOf(String(card).slice(0, -1));
    if (r < 0) return null;
    ranks.push(r);
  }
  const table = tableFor(ranks.length);
  const v = handValue(ranks);
  const below = bound(table, v, false);
  const notAbove = bound(table, v, true);
  const score = (below + (notAbove - below) / 2) / table.length;
  return Math.round(score * 1000) / 1000;
}

// How many copies of each slot's rank the hand uses, per category (see handValue).
const SLOT_COPIES = {
  [CATEGORY.quads]: [4, 1],
  [CATEGORY.fullHouse]: [3, 2],
  [CATEGORY.trips]: [3, 1, 1],
  [CATEGORY.twoPair]: [2, 2, 1],
  [CATEGORY.pair]: [2, 1, 1, 1],
  [CATEGORY.high]: [1, 1, 1, 1, 1],
};

/** "A A 10 10 Q"-style label of the (up to 5) cards that make the hand, read off handValue. */
function handLabel(cards) {
  const ranks = (cards || []).map((c) => RANKS.indexOf(String(c).slice(0, -1))).filter((r) => r >= 0);
  if (!ranks.length) return '';
  let v = handValue(ranks);
  const slots = [];
  for (let i = 0; i < 5; i++) {
    slots.unshift((v % 14) - 1);
    v = Math.floor(v / 14);
  }
  const out = [];
  SLOT_COPIES[v].forEach((copies, i) => {
    if (slots[i] >= 0) for (let c = 0; c < copies; c++) out.push(RANKS[slots[i]] === 'T' ? '10' : RANKS[slots[i]]);
  });
  return out.join(' ');
}

module.exports = { handScore, handLabel, handValue };
