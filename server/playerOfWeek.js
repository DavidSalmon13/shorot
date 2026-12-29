/**
 * Player of the week: whoever gained the most rating over a Sunday-Saturday week (Israel time).
 * The lobby shows the top three of last week and of this week, from one game up. Last week's best
 * player with at least MIN_GAMES games is the player of the week for the whole following week, and their Player Card is diamond
 * (accounts.js playerCard; a guest has no card). Points per game are the Player Card's own steps (ratings.gameDelta), so the
 * same game types count, and grinding doesn't pay for a player who mostly loses.
 *
 * Nothing is stored: both weeks are worked out from the recorded games when asked for, so there
 * is no job that has to run at the end of the week.
 */
const db = require('./db');
const { PLACEMENT_JOIN } = require('./accounts');
const { gameDelta, GAME_STAT_WEIGHTS } = require('./ratings');

const WEEK_TZ = 'Asia/Jerusalem';
const MIN_GAMES = 3; // to be player of the week, so one lucky game can't win it; the tables need just one
const TOP = 3;
const CACHE_MS = 30 * 1000;

/**
 * Ranks one week. rows: oldest first, each { player, name, gameType, won, placement,
 * opponents }, `player` being the account or guest device. Returns the players with
 * a positive score, best first: [{ player, name, score, games, wins }].
 */
function rankWeek(rows) {
  const byPlayer = new Map();
  for (const r of rows) {
    if (!GAME_STAT_WEIGHTS[r.gameType] || !(r.opponents > 0)) continue;
    let p = byPlayer.get(r.player);
    if (!p) byPlayer.set(r.player, (p = { player: r.player, score: 0, games: 0, wins: 0 }));
    p.name = r.name; // the name they played under most recently
    p.score += gameDelta(r);
    p.games += 1;
    if (r.won) p.wins += 1;
  }
  return [...byPlayer.values()]
    .map((p) => ({ ...p, score: Math.round(p.score * 10) / 10 }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || b.wins - a.wins || a.games - b.games);
}

/** { lastWeek, thisWeek, winner }: the top three of each, and the player of the week (or null). */
async function playerOfWeek() {
  // The week arithmetic happens on local wall-clock time, so daylight saving can't shift it.
  // date_trunc('week') starts on Monday; the day added and taken away makes it Sunday.
  const { rows } = await db.query(
    `WITH week AS (
       SELECT date_trunc('week', (now() AT TIME ZONE $1) + interval '1 day') - interval '1 day' AS start
     )
     SELECT CASE WHEN p.user_id IS NOT NULL THEN 'u' || p.user_id ELSE 'p' || p.id END AS player,
            gp.name_used, g.game_type,
            coalesce(gp.won, false) AS won,
            coalesce(o.placement, 0)::float8 AS placement,
            coalesce(o.opponents, 0)::int AS opponents,
            g.ended_at >= week.start AT TIME ZONE $1 AS this_week
       FROM week
       JOIN games g ON g.ended_at >= (week.start - interval '7 days') AT TIME ZONE $1
       JOIN game_participants gp ON gp.game_id = g.id
       JOIN players p ON p.id = gp.player_id
       LEFT JOIN users u ON u.id = p.user_id
${PLACEMENT_JOIN}
      WHERE g.game_type = ANY($2) AND p.banned_at IS NULL AND u.banned_at IS NULL
      ORDER BY g.ended_at, g.id`,
    [WEEK_TZ, Object.keys(GAME_STAT_WEIGHTS)]
  );
  const games = rows.map((r) => ({
    player: r.player,
    name: r.name_used,
    gameType: r.game_type,
    won: r.won,
    placement: r.placement,
    opponents: r.opponents,
    thisWeek: r.this_week,
  }));
  const lastWeek = rankWeek(games.filter((g) => !g.thisWeek));
  return {
    winner: lastWeek.find((p) => p.games >= MIN_GAMES) || null,
    lastWeek: lastWeek.slice(0, TOP),
    thisWeek: rankWeek(games.filter((g) => g.thisWeek)).slice(0, TOP),
  };
}

let cached = null; // { at, result: Promise } - a whole room asks at once after every game

function standings() {
  if (!cached || Date.now() - cached.at > CACHE_MS) {
    const entry = { at: Date.now(), result: playerOfWeek() };
    cached = entry;
    entry.result.catch(() => {
      if (cached === entry) cached = null;
    });
  }
  return cached.result;
}

/** Whether this account is the current player of the week. Never throws. */
async function isPlayerOfWeek(userId) {
  if (!userId || !db.isEnabled()) return false;
  try {
    const { winner } = await standings();
    return !!winner && winner.player === `u${userId}`;
  } catch (err) {
    console.error('Player of the week lookup failed:', err.message);
    return false;
  }
}

/** The rows as sent to clients: no account or device ids. */
const publicRows = (rows) => rows.map(({ player, ...row }) => row);

function registerPlayerOfWeekRoutes(app) {
  app.get('/api/player-of-week', async (req, res) => {
    if (!db.isEnabled()) return res.json({ lastWeek: [], thisWeek: [] });
    try {
      const { lastWeek, thisWeek } = await standings();
      res.json({ lastWeek: publicRows(lastWeek), thisWeek: publicRows(thisWeek) });
    } catch (err) {
      console.error('GET /api/player-of-week failed:', err.message);
      res.status(500).json({ ok: false, error: 'Could not load the player of the week' });
    }
  });
}

module.exports = { registerPlayerOfWeekRoutes, playerOfWeek, isPlayerOfWeek, rankWeek, MIN_GAMES };
