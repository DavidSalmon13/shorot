'use strict';

const test = require('node:test');
const assert = require('node:assert');
const gr = require('../server/gameRatings');

test('bluff matchDelta: individual events', () => {
  assert.strictEqual(gr.matchDelta('bluff', { rounds: 4 }).delta, 0.4);
  assert.strictEqual(gr.matchDelta('bluff', { correctCalls: 2 }).delta, 1.2);
  assert.strictEqual(gr.matchDelta('bluff', { wrongCalls: 1 }).delta, -0.4);
  assert.strictEqual(gr.matchDelta('bluff', { caughtBluffing: 1 }).delta, -0.6);
  assert.strictEqual(gr.matchDelta('bluff', { won: true }).delta, 0.4);
});

test('bluff matchDelta: combined + items signs', () => {
  const { delta, items } = gr.matchDelta('bluff', { rounds: 3, correctCalls: 1, caughtBluffing: 1, won: true });
  assert.ok(Math.abs(delta - (0.3 + 0.6 - 0.6 + 0.4)) < 1e-9); // 0.7
  assert.strictEqual(items.length, 4);
  assert.ok(items.find((i) => i.label.startsWith('Caught')).points < 0);
  assert.ok(items.find((i) => i.label.startsWith('Won')).points > 0);
});

test('unrated game is a no-op', () => {
  assert.deepStrictEqual(gr.matchDelta('codenames', { won: true }), { delta: 0, items: [] });
  assert.strictEqual(gr.ratingFromMatches('codenames', [{}]), null);
  assert.strictEqual(gr.isRated('bluff'), true);
  assert.strictEqual(gr.isRated('codenames'), false);
});

test('ratingFromMatches: baseline, progression, clamp, 0.5 rounding', () => {
  assert.strictEqual(gr.ratingFromMatches('bluff', []).value, 5); // baseline
  // +0.6, +0.6 → 6.2 raw → 6.0 displayed (HALF of 6.2)
  const r = gr.ratingFromMatches('bluff', [{ correctCalls: 1 }, { correctCalls: 1 }]);
  assert.ok(Math.abs(r.raw - 6.2) < 1e-9);
  assert.strictEqual(r.value, 6);
  // clamp at max: many wins can't exceed 10
  const hi = gr.ratingFromMatches('bluff', Array(100).fill({ won: true, correctCalls: 5 }));
  assert.strictEqual(hi.raw, 10);
  // clamp at min: many losses can't go below 1
  const lo = gr.ratingFromMatches('bluff', Array(100).fill({ caughtBluffing: 5 }));
  assert.strictEqual(lo.raw, 1);
});

test('ovrRankBracket crossings', () => {
  assert.ok(gr.ovrRankBracket(70) > gr.ovrRankBracket(69)); // rank up 69→70
  assert.ok(gr.ovrRankBracket(59) < gr.ovrRankBracket(60)); // rank down 60→59
  assert.strictEqual(gr.ovrRankBracket(72), gr.ovrRankBracket(70)); // 70→72 no change
});

test('formFromDeltas rule', () => {
  assert.strictEqual(gr.formFromDeltas([0.4, 0.1, 1.2]), 'up');
  assert.strictEqual(gr.formFromDeltas([-0.4, -0.6, -0.1]), 'down');
  assert.strictEqual(gr.formFromDeltas([0.4, -0.6, 0.1]), null); // mixed
  assert.strictEqual(gr.formFromDeltas([0.4, 0, 0.1]), null); // a zero breaks "all positive"
  assert.strictEqual(gr.formFromDeltas([0.4, 0.1]), null); // < 3
});
