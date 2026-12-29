/**
 * Player of the week: whoever gained the most rating over a Sunday-Saturday week (Israel time).
 * The lobby shows the top three of last week and of this week; last week's first place is the
 * player of the week for the whole following week. Points per game are the Player Card's own steps (ratings.gameDelta), so the
 * same game types count, and grinding doesn't pay for a player who mostly loses.
 *
 * Nothing is stored: both weeks are worked out from the recorded games when asked for, so there
 * is no job that has to run at the end of the week.
 */
const db = require('./db');
const { PLACEMENT_JOIN } = require('./accounts');
const { gameDelta, GAME_STAT_WEIGHTS } = require('./ratings');

const WEEK_TZ = 'Asia/Jerusalem';
const MIN_GAMES = 3;
const TOP = 3;
const CACHE_MS = 30 * 1000;

/**
 * Ranks one week. rows: oldest first, each { player, name, sticker, gameType, won, placement,
 * opponents }, `player` being the account or guest device. Returns players with at least
 * MIN_GAMES games and a positive score, best first: [{ name, sticker, score, games, wins }].
 */
function rankWeek(rows) {
  const byPlayer = new Map();
  for (const r of rows) {
    if (!GAME_STAT_WEIGHTS[r.gameType] || !(r.opponents > 0)) continue;
    let p = byPlayer.get(r.player);
    if (!p) byPlayer.set(r.player, (p = { score: 0, games: 0, wins: 0 }));
    p.name = r.name; // the name they played under most recently
    p.sticker = r.sticker || null;
    p.score += gameDelta(r);
    p.games += 1;
    if (r.won) p.wins += 1;
  }
  return [...byPlayer.values()]
    .map((p) => ({ ...p, score: Math.round(p.score * 10) / 10 }))
    .filter((p) => p.games >= MIN_GAMES && p.score > 0)
    .sort((a, b) => b.score - a.score || b.wins - a.wins || a.games - b.games);
}

/** { lastWeek, thisWeek }: the top three of each; lastWeek[0] is the player of the week. */
async function playerOfWeek() {
  // The week arithmetic happens on local wall-clock time, so daylight saving can't shift it.
  // date_trunc('week') starts on Monday; the day added and taken away makes it Sunday.
  const { rows } = await db.query(
    `WITH week AS (
       SELECT date_trunc('week', (now() AT TIME ZONE $1) + interval '1 day') - interval '1 day' AS start
     )
     SELECT CASE WHEN p.user_id IS NOT NULL THEN 'u' || p.user_id ELSE 'p' || p.id END AS player,
            gp.name_used, u.sticker, g.game_type,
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
    sticker: r.sticker,
    gameType: r.game_type,
    won: r.won,
    placement: r.placement,
    opponents: r.opponents,
    thisWeek: r.this_week,
  }));
  return {
    lastWeek: rankWeek(games.filter((g) => !g.thisWeek)).slice(0, TOP),
    thisWeek: rankWeek(games.filter((g) => g.thisWeek)).slice(0, TOP),
  };
}

let cached = null; // { at, result: Promise } - a whole room asks at once after every game

function registerPlayerOfWeekRoutes(app) {
  app.get('/api/player-of-week', async (req, res) => {
    if (!db.isEnabled()) return res.json({ lastWeek: [], thisWeek: [] });
    if (!cached || Date.now() - cached.at > CACHE_MS) cached = { at: Date.now(), result: playerOfWeek() };
    try {
      res.json(await cached.result);
    } catch (err) {
      cached = null;
      console.error('GET /api/player-of-week failed:', err.message);
      res.status(500).json({ ok: false, error: 'Could not load the player of the week' });
    }
  });
}

module.exports = { registerPlayerOfWeekRoutes, playerOfWeek, rankWeek, MIN_GAMES };
