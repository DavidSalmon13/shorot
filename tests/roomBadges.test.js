const test = require('node:test');
const assert = require('node:assert');
const { computeRoomBadges, syncRoomBadges } = require('../server/roomBadges');

function room(players) {
  return { players: new Map(Object.entries(players)) };
}
const rated = (ovr, extra = {}) => ({ connected: true, signedIn: true, rating: { ovr, tier: 'x' }, ...extra });

test('highest level gets the crown, lowest the tembel hat', () => {
  const r = room({ A: rated(80), B: rated(60), C: rated(70) });
  assert.deepStrictEqual(computeRoomBadges(r), { A: 'crown', B: 'tembel' });
});

test('guests, disconnected and unrated players are ignored', () => {
  const r = room({
    A: rated(80),
    B: rated(50, { connected: false }),
    G: { connected: true, signedIn: false },
    U: { connected: true, signedIn: true, rating: null },
    C: rated(60),
  });
  assert.deepStrictEqual(computeRoomBadges(r), { A: 'crown', C: 'tembel' });
});

test('nobody is badged with fewer than two rated players or everyone level', () => {
  assert.deepStrictEqual(computeRoomBadges(room({ A: rated(80), G: { connected: true } })), {});
  assert.deepStrictEqual(computeRoomBadges(room({ A: rated(70), B: rated(70) })), {});
});

test('ties share the badge', () => {
  const r = room({ A: rated(80), B: rated(80), C: rated(60), D: rated(60), E: rated(70) });
  assert.deepStrictEqual(computeRoomBadges(r), { A: 'crown', B: 'crown', C: 'tembel', D: 'tembel' });
});

test('syncRoomBadges only emits when the holders change', () => {
  const sent = [];
  const emit = (code, ev, data) => sent.push([code, ev, data]);
  const r = room({ A: rated(80), B: rated(60) });
  syncRoomBadges(emit, 'MAIN', r);
  syncRoomBadges(emit, 'MAIN', r);
  assert.strictEqual(sent.length, 1);
  assert.deepStrictEqual(sent[0], ['MAIN', 'playerBadges', { badges: { A: 'crown', B: 'tembel' } }]);
  r.players.get('B').connected = false;
  syncRoomBadges(emit, 'MAIN', r);
  assert.strictEqual(sent.length, 2);
  assert.deepStrictEqual(sent[1][2], { badges: {} });
});
