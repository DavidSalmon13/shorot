import test from 'node:test';
import assert from 'node:assert/strict';
import { matchHighlights } from '../../public/js/games/bluffResults.js';

const hand = (name, avg, bestHandScore) => ({ name, avg, bestHandScore, bestHand: `${name}'s hand` });
const calls = (name, correct, timesCalled, caught) => ({ name, correct, timesCalled, caught });
const find = (list, word) => list.find((h) => h.title.includes(word));

test('names the leader of each stat', () => {
  const list = matchHighlights({
    handLuck: [hand('Ann', 0.7, 0.8), hand('Bob', 0.4, 0.95)],
    callStats: [calls('Ann', 2, 1, 0), calls('Bob', 0, 3, 2)],
  });
  assert.deepEqual([find(list, 'Best cards').who, find(list, 'Best cards').detail], ['Ann', '0.70 average hand']);
  assert.deepEqual([find(list, 'single hand').who, find(list, 'single hand').detail], ['Bob', "Bob's hand"]);
  assert.deepEqual([find(list, 'Called on').who, find(list, 'Called on').detail], ['Bob', '3 times']);
  assert.equal(find(list, 'Caught').detail, 'twice');
  assert.equal(find(list, 'catcher').who, 'Ann');
});

test('ties name both players, or count three and more', () => {
  const list = matchHighlights({ callStats: [calls('Ann', 1, 1, 0), calls('Bob', 1, 1, 0), calls('Cid', 0, 1, 0)] });
  assert.equal(find(list, 'catcher').who, 'Ann & Bob');
  assert.equal(find(list, 'Called on').who, '3 players tied');
  assert.equal(find(list, 'Caught'), undefined, 'nobody was caught, so nobody is named');
});

test('no recorded stats means no highlights', () => {
  assert.deepEqual(matchHighlights({ handLuck: [], callStats: [] }), []);
});
