'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { rankWeek } = require('../server/playerOfWeek');

const games = (n, player, over = {}) =>
  Array.from({ length: n }, () => ({
    player, name: player, sticker: null, gameType: 'imposter', won: true, placement: 1, opponents: 3, ...over,
  }));

test('the best score wins, with games and wins counted', () => {
  const ranked = rankWeek([
    ...games(3, 'Ann'),
    ...games(4, 'Bob'),
    ...games(1, 'Bob', { won: false, placement: 0 }),
  ]);
  assert.deepEqual(ranked.map((p) => [p.name, p.score, p.games, p.wins]), [['Bob', 3.5, 5, 4], ['Ann', 3, 3, 3]]);
});

test('fewer than 3 games, or a score that is not positive, does not qualify', () => {
  assert.deepEqual(rankWeek([...games(2, 'Ann'), ...games(9, 'Bob', { won: false, placement: 0 })]), []);
});

test('games without opponents and unrated game types do not count', () => {
  assert.deepEqual(rankWeek([...games(5, 'Ann', { opponents: 0 }), ...games(5, 'Bob', { gameType: 'mindmeld' })]), []);
});

test('a tie on score goes to the player with more wins', () => {
  const ranked = rankWeek([
    ...games(3, 'Ann'),
    ...games(4, 'Bob'),
    ...games(2, 'Bob', { won: false, placement: 0 }),
  ]);
  assert.deepEqual(ranked.map((p) => p.name), ['Bob', 'Ann']);
});

test('shows the name played under most recently', () => {
  const ranked = rankWeek([...games(2, 'u1', { name: 'Old' }), ...games(1, 'u1', { name: 'New' })]);
  assert.equal(ranked[0].name, 'New');
});
