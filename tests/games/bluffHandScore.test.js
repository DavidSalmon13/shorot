'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { handScore, handLabel, handValue } = require('../../server/games/bluffHandScore');

const cards = (s) => s.split(' ');

test('handScore: A A A A K is 1, the weakest 5-card hand is 0', () => {
  assert.equal(handScore(cards('AS AH AD AC KS')), 1);
  assert.equal(handScore(cards('6S 5H 4D 3C 2S')), 0);
});

test('handScore: no straights or flushes - 6 5 4 3 2 suited is still the worst hand', () => {
  assert.equal(handScore(cards('6S 5S 4S 3S 2S')), 0);
});

test('handScore: matches the known 5- and 8-card values (sampled, so within a small margin)', () => {
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.02, `${actual} vs ${expected}`);
  near(handScore(cards('2S 2H 5D 4C 3S')), 0.51); // pair of 2s, 5 cards
  near(handScore(cards('AS AH KD 5C 4S')), 0.92); // pair of aces, 5 cards
  near(handScore(cards('8S 9H TD 2C AS AH TC QD')), 0.86); // A A 10 10 Q from 8 cards
});

test('handScore: the same hand is worth less out of more cards', () => {
  const five = handScore(cards('AS AH 2D 3C 4S'));
  const twelve = handScore(cards('AS AH 2D 3C 4S 5D 6H 7C 8D 9S JH QC'));
  assert.ok(twelve < five);
});

test('handScore: deterministic, and null for empty or bad input', () => {
  const h = cards('KS KH 7D 3C 2S');
  assert.equal(handScore(h), handScore(h));
  assert.equal(handScore([]), null);
  assert.equal(handScore(['ZZ']), null);
  assert.equal(handScore(null), null);
});

test('handValue: category order quads > full house > trips > two pair > pair > high', () => {
  const v = (s) => handValue(cards(s).map((c) => '23456789TJQKA'.indexOf(c[0])));
  const order = ['2S 2H 2D 2C 3S', 'AS AH AD KC KS', 'AS AH AD KC QS', 'AS AH KD KC QS', 'AS AH KD QC JS', 'AS KH QD JC 9S'];
  for (let i = 1; i < order.length; i++) assert.ok(v(order[i - 1]) > v(order[i]), order[i - 1]);
});

test('handLabel: the cards that make the best hand', () => {
  assert.equal(handLabel(cards('8S 9H TD 2C AS AH TC QD')), 'A A 10 10 Q');
  assert.equal(handLabel(cards('QS QH QD 5C 5S 5D')), 'Q Q Q 5 5');
  assert.equal(handLabel(cards('7S')), '7');
});
