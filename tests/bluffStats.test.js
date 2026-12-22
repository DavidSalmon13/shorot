'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { summarizeBluffStats } = require('../server/bluffStats');

const match = (place, field, hands) => ({
  field,
  points: field - place + 1,
  details: { place, ...(hands ? { handsDealt: hands.n, handScoreSum: hands.sum, bestHandScore: hands.best, bestHand: hands.label } : {}) },
});

test('ranking: opponents outlasted over opponents faced, summed across matches', () => {
  // 2nd of 8 beats 6 of 7, 3rd of 3 beats 0 of 2: 6 / 9.
  const s = summarizeBluffStats([match(2, 8), match(3, 3)]);
  assert.deepEqual(s.ranking, { matches: 2, beaten: 6, faced: 9, share: 0.667 });
  assert.equal(s.luck, null);
  assert.equal(s.luckVsSkill, null);
});

test('ranking: falls back to points when a match has no saved place', () => {
  const s = summarizeBluffStats([{ field: 4, points: 4, details: {} }, { field: 4, points: 1, details: {} }]);
  assert.deepEqual(s.ranking, { matches: 2, beaten: 3, faced: 6, share: 0.5 });
});

test('luck: hand-weighted average and the best hand ever', () => {
  const s = summarizeBluffStats([
    match(1, 3, { n: 10, sum: 7, best: 0.9, label: 'A A A K K (7 cards)' }),
    match(2, 3, { n: 30, sum: 9, best: 0.95, label: 'Q Q Q 5 5 (5 cards)' }),
  ]);
  assert.equal(s.luck.hands, 40);
  assert.equal(s.luck.avg, 0.4);
  assert.equal(s.luck.bestHand, 'Q Q Q 5 5 (5 cards)');
});

test('luck vs skill: needs 5 matches with hand scores, counting only those matches', () => {
  const few = summarizeBluffStats([match(1, 3, { n: 5, sum: 2.5 }), match(1, 3)]);
  assert.deepEqual(few.luckVsSkill, { matches: 1, needed: 5 });

  // Five wins on average cards (0.5) -> results 1.0, well above their cards.
  const above = summarizeBluffStats(Array.from({ length: 5 }, () => match(1, 4, { n: 4, sum: 2 })));
  assert.deepEqual(above.luckVsSkill, { matches: 5, cards: 0.5, results: 1, diff: 0.5, label: 'above' });

  // Last every time on great cards -> below their cards.
  const below = summarizeBluffStats(Array.from({ length: 5 }, () => match(4, 4, { n: 4, sum: 3.6 })));
  assert.equal(below.luckVsSkill.label, 'below');

  // Middle of the table on average cards -> plays to their cards.
  const even = summarizeBluffStats(Array.from({ length: 5 }, () => match(2, 3, { n: 4, sum: 2 })));
  assert.equal(even.luckVsSkill.label, 'even');
});

test('luck vs skill: a match without hand scores does not count toward it', () => {
  const rows = [...Array.from({ length: 5 }, () => match(1, 3, { n: 2, sum: 1 })), match(3, 3)];
  const s = summarizeBluffStats(rows);
  assert.equal(s.luckVsSkill.results, 1, 'the loss without hand data is left out');
  assert.equal(s.ranking.share, 0.833, 'but it still counts for the ranking');
});

test('nothing to show for no matches', () => {
  assert.equal(summarizeBluffStats([]), null);
  assert.equal(summarizeBluffStats(null), null);
});

test('calls: accuracy over every match, caught share only over matches that saved both sides', () => {
  const row = (details) => ({ field: 3, points: 3, details: { place: 1, ...details } });
  const s = summarizeBluffStats([
    row({ correctCalls: 2, wrongCalls: 1, caughtBluffing: 4 }), // older match: no calledButTrue
    row({ correctCalls: 1, wrongCalls: 0, caughtBluffing: 1, calledButTrue: 3 }),
  ]);
  assert.deepEqual(s.calls, { made: 4, correct: 3, accuracy: 0.75, called: 4, caught: 1, caughtShare: 0.25 });
  assert.equal(summarizeBluffStats([row({ correctCalls: 0, wrongCalls: 0 })]).calls, null);
});
