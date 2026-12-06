/**
 * Room badges: in any room, the connected signed-in player with the HIGHEST Player Card level
 * (the OVR from server/ratings.js, cached on the player by lobby.js's refreshRatings) wears a
 * 👑 crown, and the one with the LOWEST wears a כובע טמבל (tembel hat). The client draws them
 * on that player's avatar and next to their name in the lobby and in every game
 * (public/js/shared/roomBadges.js).
 *
 * Rules:
 *   - Only connected, signed-in players with a looked-up rating count (guests have no level).
 *   - It needs at least two levels to compare: with fewer than two rated players, or everyone
 *     on the same level, nobody gets either badge.
 *   - Ties share the badge: two players level on the top OVR both wear a crown.
 */

/** name -> 'crown' | 'tembel' for the room's current badge holders. Pure. */
function computeRoomBadges(room) {
  const rated = [];
  for (const [name, p] of room.players.entries()) {
    const ovr = p && p.connected && p.signedIn && p.rating ? Number(p.rating.ovr) : NaN;
    if (Number.isFinite(ovr)) rated.push([name, ovr]);
  }
  const out = {};
  if (rated.length < 2) return out;
  const levels = rated.map(([, ovr]) => ovr);
  const top = Math.max(...levels);
  const bottom = Math.min(...levels);
  if (top === bottom) return out;
  for (const [name, ovr] of rated) {
    if (ovr === top) out[name] = 'crown';
    else if (ovr === bottom) out[name] = 'tembel';
  }
  return out;
}

// Last badges sent per room, so a change is pushed once instead of on every lobby update.
// In-memory only: after a restart every client gets the badges again with its reconnect payload.
const lastSent = new WeakMap();

/**
 * Pushes `playerBadges` to the whole room if the holders changed since the last push. Safe to call
 * from anywhere the roster or ratings may have moved, in any phase (lobby or mid-game).
 */
function syncRoomBadges(roomEmit, roomCode, room) {
  const badges = computeRoomBadges(room);
  const key = JSON.stringify(Object.entries(badges).sort());
  if (lastSent.get(room) === key) return;
  lastSent.set(room, key);
  roomEmit(roomCode, 'playerBadges', { badges });
}

module.exports = { computeRoomBadges, syncRoomBadges };
