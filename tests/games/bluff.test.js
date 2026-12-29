'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// Must be set before server/betting.js is first required (by bluff.js below) - it reads
// this once at module load, same pattern tests/games/betting.test.js uses.
process.env.BETTING_ENABLED = 'true';
process.env.BETS_ENABLED = 'true';
const db = require('../../server/db');
const betting = require('../../server/betting');
const bluff = require('../../server/games/bluff');
const {
  createTestCtx,
  createRoom,
  addPlayer,
  makeHandlerSocket,
  registerGame,
  call,
  emissionsFor,
  flush,
} = require('../helpers/harness');

test('contract shape', () => {
  assert.equal(bluff.id, 'bluff');
  assert.equal(bluff.minPlayers, 2);
});

test('bfSetStartingCount: host-only, clamped to 1..floor(52/connectedCount)', async () => {
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'seating' });
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  const other = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Bob'));

  const rejected = await call(other, 'bfSetStartingCount', { count: 5 });
  assert.equal(rejected.ok, false);

  const tooHigh = await call(host, 'bfSetStartingCount', { count: 999 });
  assert.equal(tooHigh.ok, true);
  assert.equal(room.state.bluff.pendingStartCount, 26, 'floor(52/2) = 26 max for 2 players');

  const tooLow = await call(host, 'bfSetStartingCount', { count: 0 });
  assert.equal(tooLow.ok, true);
  assert.equal(room.state.bluff.pendingStartCount, 1);
});

test('startBluffMatch: deals every connected player the chosen starting count', async () => {
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'seating' });
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  await call(host, 'bfSetStartingCount', { count: 3 });

  const res = await call(host, 'startBluffMatch');
  assert.equal(res.ok, true);
  assert.equal(room.phase, 'playing');
  assert.equal(room.state.bluff.roundNumber, 1);
  for (const name of ['Ann', 'Bob', 'Cid']) {
    assert.equal(room.state.bluff.counts[name], 3);
    assert.equal(room.state.bluff.hands[name].length, 3);
  }
});

test('bfSelectLoser down to one player ends the match immediately and scores by elimination order', async () => {
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob'];
  room.state.bluff.counts = { Ann: 1, Bob: 1 };
  room.state.bluff.hands = { Ann: ['Ah'], Bob: ['2c'] };
  room.state.bluff.roundNumber = 1;
  room.state.bluff.eliminationOrder = [];

  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  const res = await call(host, 'bfSelectLoser', { name: 'Bob' });
  assert.equal(res.ok, true);

  assert.equal(room.state.bluff.counts.Bob, 0);
  assert.equal(room.phase, 'gameover');
  assert.equal(room.scoreboard.Ann, 2, 'winner of a 2-player match scores N points');
  assert.equal(room.scoreboard.Bob, 1);
});

test('bfSelectLoser with players remaining schedules the next deal (not immediate)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid'];
  room.state.bluff.counts = { Ann: 2, Bob: 2, Cid: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'], Cid: ['4d', '5d'] };
  room.state.bluff.roundNumber = 1;
  room.state.bluff.eliminationOrder = [];

  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  const res = await call(host, 'bfSelectLoser', { name: 'Bob' });
  assert.equal(res.ok, true);
  assert.equal(room.state.bluff.counts.Bob, 1);
  assert.equal(room.phase, 'playing', 'match keeps going - Bob is not eliminated yet');
  assert.equal(room.state.bluff.roundNumber, 1, 'no new deal until the highlight pause elapses');

  t.mock.timers.tick(1500 + 2200);
  assert.equal(room.state.bluff.roundNumber, 2, 'the scheduled deal fired after the pause');
  assert.equal(room.state.bluff.lastResult, null);
});

test('bfCheckHand: reveals presence after the countdown, host-only, one check at a time', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob'];
  room.state.bluff.counts = { Ann: 2, Bob: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'] };
  room.state.bluff.roundNumber = 1;

  const other = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Bob'));
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  const rejected = await call(other, 'bfCheckHand', { ranks: ['A'] });
  assert.equal(rejected.ok, false);

  const present = await call(host, 'bfCheckHand', { ranks: ['A', '2'] });
  assert.equal(present.ok, true);
  assert.equal(room.state.bluff.check.present, null, 'result is withheld during the countdown');

  const duringCountdown = await call(host, 'bfCheckHand', { ranks: ['K'] });
  assert.equal(duringCountdown.ok, false);

  t.mock.timers.tick(3000);
  assert.equal(room.state.bluff.check.present, true, 'A and 2 are both in the pooled hands');
});

test('bfStartEdit / bfAdjustEditCount / bfConfirmEdit: host-only draft counts, capped by the deck', async () => {
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob'];
  room.state.bluff.counts = { Ann: 2, Bob: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'] };
  room.state.bluff.roundNumber = 1;

  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  const start = await call(host, 'bfStartEdit');
  assert.equal(start.ok, true);
  assert.deepEqual(room.state.bluff.editCounts, { Ann: 2, Bob: 2 });

  const bumped = await call(host, 'bfAdjustEditCount', { name: 'Ann', delta: 1 });
  assert.equal(bumped.ok, true);
  assert.equal(room.state.bluff.editCounts.Ann, 3);

  const downToOne = await call(host, 'bfAdjustEditCount', { name: 'Bob', delta: -1 });
  assert.equal(downToOne.ok, true);
  const downToZero = await call(host, 'bfAdjustEditCount', { name: 'Bob', delta: -1 });
  assert.equal(downToZero.ok, true);
  assert.equal(room.state.bluff.editCounts.Bob, 0);
  const tooLow = await call(host, 'bfAdjustEditCount', { name: 'Bob', delta: -1 });
  assert.equal(tooLow.ok, false, 'cannot go below 0');

  // Bring Bob back up before confirming so the match doesn't end as a side effect here -
  // that path (editing a player down to 0) is covered separately.
  await call(host, 'bfAdjustEditCount', { name: 'Bob', delta: 1 });

  const confirmed = await call(host, 'bfConfirmEdit');
  assert.equal(confirmed.ok, true);
  assert.equal(room.state.bluff.counts.Ann, 3);
  assert.equal(room.state.bluff.counts.Bob, 1);
  assert.equal(room.state.bluff.editing, false);
});

test('an eliminated player becomes a spectator who sees every active hand', async () => {
  const { ctx, io } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid'];
  room.state.bluff.counts = { Ann: 2, Bob: 1, Cid: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c'], Cid: ['4d', '5d'] };
  room.state.bluff.roundNumber = 1;
  room.state.bluff.eliminationOrder = [];

  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  const res = await call(host, 'bfSelectLoser', { name: 'Bob' });
  assert.equal(res.ok, true);
  assert.equal(room.state.bluff.counts.Bob, 0);

  const bobEmits = emissionsFor(io, room, 'Bob');
  const bobState = bobEmits[bobEmits.length - 1].payload;
  assert.equal(bobState.isSpectator, true);
  assert.deepEqual(
    bobState.allHands.map((h) => h.name).sort(),
    ['Ann', 'Cid']
  );

  const annEmits = emissionsFor(io, room, 'Ann');
  const annState = annEmits[annEmits.length - 1].payload;
  assert.equal(annState.isSpectator, false);
  assert.equal(annState.allHands, null);
});

test('startBluffMatch opens a start global-bet window for the whole frozen roster', async (t) => {
  const calls = [];
  t.mock.method(betting, 'openGlobalBetWindow', (room, roomCode, opts) => calls.push(opts));
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'seating' });
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  await call(host, 'startBluffMatch');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].trigger, 'start');
  assert.deepEqual(calls[0].offerTo.slice().sort(), ['Ann', 'Bob', 'Cid']);
  assert.deepEqual(calls[0].eligible.slice().sort(), ['Ann', 'Bob', 'Cid']);
});

test('eliminating a player opens a global-bet window offered only to them, eligible = who is still active', async (t) => {
  const calls = [];
  t.mock.method(betting, 'openGlobalBetWindow', (room, roomCode, opts) => calls.push(opts));
  t.mock.method(betting, 'resolveSideBets', async () => []);
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid'];
  room.state.bluff.counts = { Ann: 2, Bob: 1, Cid: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c'], Cid: ['4d', '5d'] };
  room.state.bluff.roundNumber = 1;
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  await call(host, 'bfSelectLoser', { name: 'Bob' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].trigger, 'elimination:Bob');
  assert.deepEqual(calls[0].offerTo, ['Bob']);
  assert.deepEqual(calls[0].eligible.slice().sort(), ['Ann', 'Cid']);
});

test('a round ending resolves side bets for that exact round and loser, win or not', async (t) => {
  const calls = [];
  t.mock.method(betting, 'resolveSideBets', async (room, roomCode, opts) => {
    calls.push(opts);
    return [];
  });
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid'];
  room.state.bluff.counts = { Ann: 2, Bob: 2, Cid: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'], Cid: ['4d', '5d'] };
  room.state.bluff.roundNumber = 5;
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  await call(host, 'bfSelectLoser', { name: 'Bob' });
  assert.deepEqual(calls, [{ roundNumber: 5, loserName: 'Bob' }]);
});

test('the match ending resolves global bets once the game is recorded, naming the real winner', async (t) => {
  const calls = [];
  t.mock.method(betting, 'resolveGlobalBets', async (room, roomCode, opts) => {
    calls.push(opts);
    return [];
  });
  t.mock.method(betting, 'resolveSideBets', async () => []);
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob'];
  room.state.bluff.counts = { Ann: 1, Bob: 1 };
  room.state.bluff.hands = { Ann: ['Ah'], Bob: ['2c'] };
  room.state.bluff.roundNumber = 1;
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  await call(host, 'bfSelectLoser', { name: 'Bob' });
  assert.equal(room.phase, 'gameover');
  // finishBluffMatch now records (and so resolves global bets) only after the showdown
  // promise settles - a microtask later than the handler's own callback.
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].winnerName, 'Ann', 'Ann is the one player left with cards');
  assert.equal(typeof calls[0].gameId, 'number', 'the fake gameId from ctx.recordGameResult\'s onRecorded');
});

test('confirming a card-count edit voids side bets for the edited round before dealing on', async (t) => {
  const calls = [];
  t.mock.method(betting, 'voidSideBets', async (room, roomCode, roundNumber) => {
    calls.push(roundNumber);
    return [];
  });
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid'];
  room.state.bluff.counts = { Ann: 2, Bob: 2, Cid: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'], Cid: ['4d', '5d'] };
  room.state.bluff.roundNumber = 3;
  room.state.bluff.editing = true;
  room.state.bluff.editCounts = { Ann: 2, Bob: 1, Cid: 2 };
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  const res = await call(host, 'bfConfirmEdit');
  assert.equal(res.ok, true);
  assert.deepEqual(calls, [3]);
});

test('bfResetGame clears any open betting windows and proposals, and expires dangling DB bets', async (t) => {
  const expireCalls = [];
  t.mock.method(betting, 'expireDanglingBets', async (roomCode) => expireCalls.push(roomCode));
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'gameover' });
  room.state.betting.globalWindows = { start: { eligible: ['Ann'], offerTo: ['Ann'], responded: new Set() } };
  room.state.betting.sideProposals = { 1: [{ id: 1, bettorName: 'Ann' }] };
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  const res = await call(host, 'bfResetGame');
  assert.equal(res.ok, true);
  assert.deepEqual(room.state.betting.globalWindows, {});
  assert.deepEqual(room.state.betting.sideProposals, {});
  // Without this, an already-accepted bet's Postgres row would survive the reset and be
  // mis-resolved against the next match in this same room (room_code-scoped sweep).
  assert.deepEqual(expireCalls, ['AAAA']);
});

test('a synchronous broadcast omits the betting key, so the client keeps its betting UI', async (t) => {
  // The sync frame must NOT carry betting: null - that would make the client tear down the
  // betting panel/modal on every broadcast. betting rides only on the pushBettingViews
  // follow-up. We assert on what broadcastBluff actually emits over the fake io.
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob'];
  room.state.bluff.counts = { Ann: 2, Bob: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'] };
  room.state.bluff.roundNumber = 1;
  registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  // Drive a real synchronous broadcast and inspect exactly what went over the fake io.
  bluff.onReconnectBroadcast(ctx, 'AAAA', room);
  const frames = ctx.io.emissions.filter((e) => e.event === 'bluffState');
  assert.ok(frames.length > 0, 'a synchronous frame was emitted');
  for (const f of frames) {
    assert.equal('betting' in f.payload, false, 'sync frame does not carry a betting key');
  }
});

test('betPlaceGlobal/betProposeSide/betAcceptSide all reject a player who is not signed in', async () => {
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob'];
  room.state.bluff.counts = { Ann: 2, Bob: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'] };
  room.state.bluff.roundNumber = 1;
  room.state.betting.globalWindows = { start: { eligible: ['Ann', 'Bob'], offerTo: ['Ann', 'Bob'], responded: new Set() } };
  const ann = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann')); // no userId - a guest

  const place = await call(ann, 'betPlaceGlobal', { trigger: 'start', pick: 'Ann', stake: 50 });
  assert.equal(place.ok, false);
  const propose = await call(ann, 'betProposeSide', { pick: 'Bob', stake: 20 });
  assert.equal(propose.ok, false);
  const accept = await call(ann, 'betAcceptSide', { proposalId: 1 });
  assert.equal(accept.ok, false);
});

test('betPlaceGlobal: a signed-in player places a bet on an open window end to end', async (t) => {
  t.mock.method(db, 'isEnabled', () => true);
  // Covers pushBettingViews' own getBalance/bettingViewFor reads, fired as a
  // fire-and-forget side effect of every broadcast - not the point of this test.
  t.mock.method(db, 'query', async () => ({ rows: [] }));
  t.mock.method(db, 'transaction', async (fn) => fn({ query: async () => ({ rows: [], rowCount: 1 }) }));
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'seating' });
  addPlayer(room, 'Ann', { userId: 1 });
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  await call(host, 'startBluffMatch');
  assert.deepEqual(room.state.betting.globalWindows.start.offerTo.slice().sort(), ['Ann', 'Bob']);

  const res = await call(host, 'betPlaceGlobal', { trigger: 'start', pick: 'Ann', stake: 50 });
  assert.equal(res.ok, true);
  assert.equal(room.state.betting.globalWindows.start.responded.has('Ann'), true);
});

test('the match-start bet window closes once round 1 loser is picked', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(db, 'isEnabled', () => true);
  t.mock.method(db, 'query', async () => ({ rows: [] }));
  t.mock.method(db, 'transaction', async (fn) => fn({ query: async () => ({ rows: [], rowCount: 1 }) }));
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'seating' });
  addPlayer(room, 'Ann', { userId: 1 });
  addPlayer(room, 'Bob', { userId: 2 });
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  const bob = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Bob'));
  await call(host, 'startBluffMatch');
  assert.equal((await call(host, 'betPlaceGlobal', { trigger: 'start', pick: 'Ann', stake: 50 })).ok, true);

  assert.equal((await call(host, 'bfSelectLoser', { name: 'Bob' })).ok, true);
  const late = await call(bob, 'betPlaceGlobal', { trigger: 'start', pick: 'Bob', stake: 50 });
  assert.equal(late.ok, false);
  // Ann's already-placed bet still has its window to resolve against at match end.
  assert.ok(room.state.betting.globalWindows.start);
});

test('betProposeSide then betAcceptSide locks in a side bet and clears the proposal, end to end', async (t) => {
  t.mock.method(db, 'isEnabled', () => true);
  t.mock.method(db, 'query', async () => ({ rows: [{ balance: 500 }] }));
  t.mock.method(db, 'transaction', async (fn) => fn({ query: async () => ({ rows: [], rowCount: 1 }) }));
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'playing' });
  addPlayer(room, 'Ann', { userId: 1 });
  addPlayer(room, 'Bob', { userId: 2 });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid'];
  room.state.bluff.counts = { Ann: 2, Bob: 2, Cid: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'], Cid: ['4d', '5d'] };
  room.state.bluff.roundNumber = 1;
  const ann = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  const bob = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Bob'));

  const proposed = await call(ann, 'betProposeSide', { pick: 'Cid', stake: 20, targetName: 'Bob' });
  assert.equal(proposed.ok, true);

  const accepted = await call(bob, 'betAcceptSide', { proposalId: proposed.proposal.id });
  assert.equal(accepted.ok, true);
  assert.deepEqual(room.state.betting.sideProposals[1], []);
});

test('a resolved side bet pushes a betResolved toast to both the bettor and the accepter', async (t) => {
  t.mock.method(db, 'isEnabled', () => true);
  t.mock.method(db, 'query', async (text) => {
    if (/^SELECT.*bets\b/s.test(text) && /kind = 'side'/.test(text)) {
      return { rows: [{ id: 1, bettor_user_id: 1, opponent_user_id: 2, pick_name: 'Cid', stake: 20 }] };
    }
    return { rows: [] };
  });
  t.mock.method(db, 'transaction', async (fn) => fn({ query: async () => ({ rows: [], rowCount: 1 }) }));
  const { ctx, io } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'playing' });
  addPlayer(room, 'Ann', { userId: 1 });
  addPlayer(room, 'Bob', { userId: 2 });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid'];
  room.state.bluff.counts = { Ann: 2, Bob: 2, Cid: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'], Cid: ['4d', '5d'] };
  room.state.bluff.roundNumber = 1;
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));

  // Ann bet Cid would lose this round; Cid really does - Ann wins, Bob loses.
  const res = await call(host, 'bfSelectLoser', { name: 'Cid' });
  assert.equal(res.ok, true);
  await flush();

  const annResolved = emissionsFor(io, room, 'Ann').find((e) => e.event === 'betResolved');
  const bobResolved = emissionsFor(io, room, 'Bob').find((e) => e.event === 'betResolved');
  assert.ok(annResolved, 'Ann (the bettor, correct pick) gets a toast');
  assert.equal(annResolved.payload.won, true);
  assert.equal(annResolved.payload.payout, 40);
  assert.ok(bobResolved, 'Bob (the accepter, wrong side) gets a toast too');
  assert.equal(bobResolved.payload.won, false);
});

test('bfSwapSeats: host swaps two seats any time in the match; others and bad names are rejected', async () => {
  const { ctx } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid'];
  room.state.bluff.counts = { Ann: 3, Bob: 0, Cid: 2 };
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  const other = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Bob'));

  assert.equal((await call(other, 'bfSwapSeats', { a: 'Ann', b: 'Cid' })).ok, false);
  assert.equal((await call(host, 'bfSwapSeats', { a: 'Ann', b: 'Zed' })).ok, false);
  assert.equal((await call(host, 'bfSwapSeats', { a: 'Ann', b: 'Ann' })).ok, false);
  assert.deepEqual(room.state.bluff.players, ['Ann', 'Bob', 'Cid']);

  // Eliminated players keep a seat and can be moved too; counts follow the name.
  assert.equal((await call(host, 'bfSwapSeats', { a: 'Ann', b: 'Bob' })).ok, true);
  assert.deepEqual(room.state.bluff.players, ['Bob', 'Ann', 'Cid']);
  assert.deepEqual(room.state.bluff.counts, { Ann: 3, Bob: 0, Cid: 2 });

  room.phase = 'gameover';
  assert.equal((await call(host, 'bfSwapSeats', { a: 'Ann', b: 'Cid' })).ok, false);
});

// Ann (host) - Bob - Cid - Dee sit in that (clockwise) order; Cid is out.
function callBluffRoom(ctx) {
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob', 'Cid', 'Dee'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob', 'Cid', 'Dee'];
  room.state.bluff.counts = { Ann: 2, Bob: 2, Cid: 0, Dee: 2 };
  room.state.bluff.hands = { Ann: ['Ah', 'Kh'], Bob: ['2c', '3c'], Dee: ['7d', '7s'] };
  room.state.bluff.roundNumber = 1;
  return room;
}

test('bfCallBluff: any active player calls the previous active seat; reveal names who should lose', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx);
  const dee = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Dee'));
  const ann = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));

  // Dee's previous seat is Cid, who's out - so Dee calls Bob.
  const res = await call(dee, 'bfCallBluff', { ranks: ['A', 'A'] });
  assert.equal(res.ok, true);
  assert.equal(res.target, 'Bob');
  assert.equal(room.state.bluff.check.caller, 'Dee');
  assert.equal(room.state.bluff.check.suggestedLoser, null, 'nothing named before the reveal');
  assert.equal((await call(ann, 'bfCallBluff', { ranks: ['K'] })).ok, false, 'one check at a time');

  t.mock.timers.tick(3000);
  assert.equal(room.state.bluff.check.present, false, 'only one A on the table');
  assert.equal(room.state.bluff.check.suggestedLoser, 'Bob', 'not there -> the called player');
  // Never ends the round itself - only the host does.
  assert.equal(room.state.bluff.counts.Bob, 2);
  assert.equal(room.state.bluff.lastResult, null);

  // Wraps round: Ann (seat 0) calls Dee (last seat); cards there -> Ann should lose.
  assert.equal((await call(ann, 'bfCallBluff', { ranks: ['7', '7'] })).ok, true);
  t.mock.timers.tick(3000);
  assert.equal(room.state.bluff.check.target, 'Dee');
  assert.equal(room.state.bluff.check.suggestedLoser, 'Ann');
});

test('bfCallBluff: eliminated players, no live round and editing are all rejected', async () => {
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx);
  const cid = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Cid'));
  const bob = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Bob'));

  assert.equal((await call(cid, 'bfCallBluff', { ranks: ['A'] })).ok, false, 'out of cards');
  assert.equal((await call(bob, 'bfCallBluff', { ranks: [] })).ok, false, 'no cards picked');

  room.state.bluff.editing = true;
  assert.equal((await call(bob, 'bfCallBluff', { ranks: ['A'] })).ok, false);
  room.state.bluff.editing = false;

  room.state.bluff.lastResult = { loserName: 'Ann', newCount: 1, eliminated: false };
  assert.equal((await call(bob, 'bfCallBluff', { ranks: ['A'] })).ok, false, 'between rounds');
});

test('the payload tells each player who they can call bluff on', async () => {
  const { ctx, io } = createTestCtx();
  const room = callBluffRoom(ctx);
  const ann = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  await call(ann, 'bfSwapSeats', { a: 'Bob', b: 'Dee' }); // Ann, Dee, Cid, Bob
  const last = (name) => emissionsFor(io, room, name).filter((e) => e.event === 'bluffState').at(-1).payload;
  assert.equal(last('Ann').bluffTarget, 'Bob', 'seat swaps change the target');
  assert.equal(last('Dee').bluffTarget, 'Ann');
  assert.equal(last('Bob').bluffTarget, 'Dee', 'skips Cid, who is out');
  assert.equal(last('Cid').bluffTarget, null);
});

test('finishing a match folds each player\'s tracked rating events into the recorded details', async () => {
  const { ctx, recordedResults } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'playing' });
  room.state.bluff.players = ['Ann', 'Bob'];
  room.state.bluff.counts = { Ann: 1, Bob: 1 };
  room.state.bluff.hands = { Ann: ['Ah'], Bob: ['2c'] };
  room.state.bluff.roundNumber = 1;
  room.state.bluff.eliminationOrder = [];

  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  await call(host, 'bfSelectLoser', { name: 'Bob' });
  // Recording is deferred behind the showdown promise - let that microtask chain settle.
  await flush();

  const rec = recordedResults.find((r) => r.gameType === 'bluff');
  assert.ok(rec, 'the match was recorded');
  const champ = rec.participants.find((p) => p.won);
  assert.equal(champ.name, 'Ann');
  assert.ok(champ.details.rounds >= 1, 'winner survived >=1 round');
  assert.equal(champ.details.won, true);
  assert.equal(typeof champ.details.correctCalls, 'number');
  assert.equal(typeof champ.details.caughtBluffing, 'number');
});

test('a bluff call from a phone counts once the host ends the round, not at the reveal', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx);
  const dee = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Dee'));

  // Dee calls Bob on two Aces; only one A is on the table -> the call is correct.
  const res = await call(dee, 'bfCallBluff', { ranks: ['A', 'A'] });
  assert.equal(res.ok, true);
  assert.equal(res.target, 'Bob');

  t.mock.timers.tick(3000);
  assert.equal(room.state.bluff.check.present, false);
  assert.deepEqual(room.state.bluff.ratingEvents, {}, 'nothing counted yet');

  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  await call(host, 'bfSelectLoser', { name: 'Bob' });
  assert.equal(room.state.bluff.ratingEvents.Dee.correctCalls, 1);
  assert.equal(room.state.bluff.ratingEvents.Bob.caughtBluffing, 1);
  assert.equal(room.state.bluff.ratingEvents.Dee.wrongCalls, 0);
  t.mock.timers.tick(6000); // let the next deal land, so no timer leaks into the next test
});

test('bfSelectLoser with a "how" after a phone call counts that round only once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx);
  await call(registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Dee')), 'bfCallBluff', { ranks: ['A', 'A'] });
  t.mock.timers.tick(3000);
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  await call(host, 'bfSelectLoser', { name: 'Bob', how: 'wasCalled', opponent: 'Dee' });
  assert.equal(room.state.bluff.ratingEvents.Dee.correctCalls, 1);
  assert.equal(room.state.bluff.ratingEvents.Bob.caughtBluffing, 1);
  t.mock.timers.tick(6000);
  assert.equal(room.state.bluff.phoneCall, null, 'the next round starts clean');
});

test('a loser who was not part of the phone call means the call is not counted', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx);
  await call(registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Dee')), 'bfCallBluff', { ranks: ['A', 'A'] });
  t.mock.timers.tick(3000);
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  await call(host, 'bfSelectLoser', { name: 'Ann' });
  assert.equal(room.state.bluff.ratingEvents.Dee.correctCalls, 0);
  t.mock.timers.tick(6000); // let the next deal land, so no timer leaks into the next test
});

test('bfSelectLoser "wasCalled": the player after the loser called them correctly', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx); // Ann, Bob, Cid (out), Dee
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  const res = await call(host, 'bfSelectLoser', { name: 'Bob', how: 'wasCalled', opponent: 'Dee' });
  assert.equal(res.ok, true);
  assert.equal(room.state.bluff.lastResult.loserName, 'Bob');
  assert.equal(room.state.bluff.lastResult.winnerName, 'Dee');
  assert.deepEqual(room.state.bluff.counts, { Ann: 2, Bob: 1, Cid: 0, Dee: 2 });
  assert.equal(room.state.bluff.ratingEvents.Dee.correctCalls, 1);
  assert.equal(room.state.bluff.ratingEvents.Bob.caughtBluffing, 1);
  t.mock.timers.tick(6000); // let the next deal land, so no timer leaks into the next test
});

test('bfSelectLoser "called": the loser wrongly called the player before them', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx);
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  const res = await call(host, 'bfSelectLoser', { name: 'Dee', how: 'called', opponent: 'Bob' });
  assert.equal(res.ok, true);
  assert.equal(room.state.bluff.lastResult.loserName, 'Dee');
  assert.equal(room.state.bluff.lastResult.winnerName, 'Bob');
  assert.equal(room.state.bluff.ratingEvents.Dee.wrongCalls, 1);
  assert.equal(room.state.bluff.ratingEvents.Bob.calledButTrue, 1);
  assert.equal(room.state.bluff.ratingEvents.Bob.caughtBluffing, 0);
  t.mock.timers.tick(6000); // let the next deal land, so no timer leaks into the next test
});

test('bfSelectLoser guards: host only, active player, known answer, unchanged seats', async () => {
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx);
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  const bob = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Bob'));
  const good = { name: 'Dee', how: 'called', opponent: 'Bob' };
  assert.equal((await call(bob, 'bfSelectLoser', good)).ok, false);
  assert.equal((await call(host, 'bfSelectLoser', { ...good, name: 'Cid' })).ok, false);
  assert.equal((await call(host, 'bfSelectLoser', { ...good, how: 'magic' })).ok, false);
  assert.equal((await call(host, 'bfSelectLoser', { ...good, opponent: 'Ann' })).ok, false);
  assert.deepEqual(room.state.bluff.counts, { Ann: 2, Bob: 2, Cid: 0, Dee: 2 }, 'nobody lost a card');
});

test('matchups follow the seats and go to the host only; call stats show at game over', async () => {
  const { ctx, io, recordedResults } = createTestCtx();
  const room = callBluffRoom(ctx);
  room.state.bluff.counts = { Ann: 1, Bob: 0, Cid: 0, Dee: 1 };
  room.state.bluff.eliminationOrder = ['Bob', 'Cid'];
  const last = (name) => emissionsFor(io, room, name).filter((e) => e.event === 'bluffState').at(-1).payload;
  bluff.onReconnectBroadcast(ctx, 'AAAA', room);
  assert.deepEqual(last('Ann').matchups, {
    Ann: { calledOn: 'Dee', calledBy: 'Dee' },
    Dee: { calledOn: 'Ann', calledBy: 'Ann' },
  });
  assert.equal(last('Dee').matchups, null);

  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  await call(host, 'bfSelectLoser', { name: 'Dee', how: 'called', opponent: 'Ann' });
  await flush();
  assert.equal(room.phase, 'gameover');
  const stats = last('Dee').callStats;
  assert.deepEqual(stats.find((r) => r.name === 'Dee'), { name: 'Dee', calls: 1, correct: 0, timesCalled: 0, caught: 0 });
  assert.deepEqual(stats.find((r) => r.name === 'Ann'), { name: 'Ann', calls: 0, correct: 0, timesCalled: 1, caught: 0 });
  const ann = recordedResults[0].participants.find((p) => p.name === 'Ann');
  assert.equal(ann.details.calledButTrue, 1);
});

test('hand luck: every dealt hand is scored, saved to the match details and shown at game over', async () => {
  const { ctx, io, recordedResults } = createTestCtx();
  const room = createRoom(ctx, 'AAAA', ['Ann', 'Bob'], { game: 'bluff', phase: 'seating' });
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', room.hostName));
  await call(host, 'bfSetStartingCount', { count: 1 });
  await call(host, 'startBluffMatch');

  for (const name of ['Ann', 'Bob']) {
    const ev = room.state.bluff.ratingEvents[name];
    assert.equal(ev.handsDealt, 1);
    assert.ok(ev.handScoreSum >= 0 && ev.handScoreSum <= 1);
    assert.match(ev.bestHand, /\(1 card\)$/);
  }

  await call(host, 'bfSelectLoser', { name: 'Bob' });
  await flush();
  const rec = recordedResults.find((r) => r.gameType === 'bluff');
  for (const p of rec.participants) {
    assert.equal(p.details.handsDealt, 1);
    assert.equal(p.details.handScoreSum, room.state.bluff.ratingEvents[p.name].handScoreSum);
    assert.equal(typeof p.details.bestHand, 'string');
  }
  const over = emissionsFor(io, room, 'Ann').filter((e) => e.event === 'bluffState').at(-1).payload;
  assert.equal(over.handLuck.length, 2);
  assert.ok(over.handLuck[0].avg >= over.handLuck[1].avg, 'best average first');
});

test('a loser marked without a call has no round winner, unless only two players are left', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctx } = createTestCtx();
  const room = callBluffRoom(ctx); // Ann, Bob, Cid (out), Dee
  const host = registerGame(bluff, ctx, makeHandlerSocket('AAAA', 'Ann'));
  await call(host, 'bfSelectLoser', { name: 'Bob' });
  assert.equal(room.state.bluff.lastResult.winnerName, null);
  assert.equal(room.state.bluff.lastResult.highlightMs, 1500);
  t.mock.timers.tick(1500 + 2200);

  room.state.bluff.counts.Bob = 0;
  await call(host, 'bfSelectLoser', { name: 'Dee' });
  assert.equal(room.state.bluff.lastResult.winnerName, 'Ann');
  // The next deal waits for the slap: 1s, then 2.4s of animation, then the deal itself.
  t.mock.timers.tick(1500 + 2200);
  assert.notEqual(room.state.bluff.lastResult, null);
  t.mock.timers.tick(1900);
  assert.equal(room.state.bluff.lastResult, null);
});
