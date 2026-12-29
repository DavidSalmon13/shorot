'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

process.env.BETTING_ENABLED = 'true';
delete process.env.BETS_ENABLED;
const db = require('../server/db');
const betting = require('../server/betting');

test('without BETS_ENABLED, wallets work but no bet can be offered, placed or shown', async (t) => {
  t.mock.method(db, 'isEnabled', () => true);
  t.mock.method(db, 'query', async () => ({ rows: [{ balance: 500 }], rowCount: 1 }));
  t.mock.method(db, 'transaction', async () => assert.fail('no bet should reach the database'));
  const room = { players: new Map([['Ann', { userId: 1 }], ['Bob', { userId: 2 }]]), state: {} };

  assert.equal(betting.isEnabled(), true);
  assert.equal(await betting.getBalance(1), 500);

  betting.openGlobalBetWindow(room, 'ABCD', { trigger: 'start', offerTo: ['Ann'], eligible: ['Ann', 'Bob'] });
  assert.deepEqual((room.state.betting || betting.createState()).globalWindows, {});
  const bet = { playerName: 'Ann', bettorName: 'Ann', userId: 1, trigger: 'start', pick: 'Bob', stake: 50, roundNumber: 1, eligible: ['Ann', 'Bob'] };
  assert.equal((await betting.placeGlobalBet(room, 'ABCD', bet)).ok, false);
  assert.equal((await betting.proposeSideBet(room, 'ABCD', bet)).ok, false);
  const accept = { roundNumber: 1, proposalId: 1, accepterName: 'Bob', accepterUserId: 2 };
  assert.equal((await betting.acceptSideBet(room, 'ABCD', accept)).ok, false);
  assert.equal(await betting.bettingViewFor(room, 'ABCD', 'Ann'), null);
});
