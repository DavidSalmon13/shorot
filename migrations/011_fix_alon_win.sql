-- One-time correction: in the last game Salmon won, Alon was wrongly recorded as a winner.
-- Lifetime stats and the Player Card's overall rating are computed live from
-- game_participants, so flipping that one row fixes them too.
-- "Last" is pinned to games that ended before this fix was written, so a game Salmon wins
-- between now and the deploy isn't the one edited. Names match case-insensitively.

UPDATE game_participants gp
   SET won = false
 WHERE lower(trim(gp.name_used)) = 'alon'
   AND gp.won = true
   AND gp.game_id = (
         SELECT s.game_id
           FROM game_participants s
           JOIN games g ON g.id = s.game_id
          WHERE lower(trim(s.name_used)) = 'salmon'
            AND s.won = true
            AND g.ended_at < '2026-12-09T21:40:00Z'
          ORDER BY g.ended_at DESC, g.id DESC
          LIMIT 1
       );
