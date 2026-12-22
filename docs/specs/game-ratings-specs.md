# Per-game Ratings — Specs

A per-game skill rating (1–10, shown in 0.5 steps), separate from the overall **OVR** card
(`server/ratings.js`, read-only here). Each finished rated match pushes every player an
end-of-game **showdown** on their own phone — their rating ticking from before → after with the
line items that moved it — and, if their OVR crossed a multiple of ten, a rank-up/down flourish.
Back in the lobby, a player whose **level** has climbed or dropped over their last 3 games gets a
▲/▼ **form arrow** next to their name.

Only games listed in `SPECS` (`server/gameRatings.js`) are rated; today that's **Bluff**.
Everything degrades to nothing with no `DATABASE_URL` / no identity: the match still finishes with
its normal standings, just no showdown and no arrows.

## The rating is a pure function of recorded history

`server/gameRatings.js` is the reusable, DB-free core (fully unit-tested in
`tests/gameRatings.test.js`):

- Each game type has a `SPECS` entry: `{ baseline, min, max, scoreMatch(details) }`.
- A rating replays that game's recorded matches **oldest first**: start at `baseline`, add each
  match's `scoreMatch(details).delta`, clamped to `[min, max]`. `raw` is precise; the displayed
  `value` is snapped to the nearest 0.5 (`HALF`).
- `scoreMatch(details)` returns `{ delta, items }` where `items` is `[{ label, points }]` — the
  human-readable breakdown the showdown animates in.
- An unrated game is a no-op: `matchDelta → { delta: 0, items: [] }`, `ratingFromMatches → null`.

The match's `details` live in the existing `game_participants.details` JSONB — **no DB migration**.
Each game records whatever fields its `scoreMatch()` reads.

### Bluff point table

Bluff baseline **5.0**, range **1–10**. Per match (`server/games/bluff.js` tracks these in
`room.state.bluff.ratingEvents`, folded into `details` at game-over):

| Event | Points | When |
|---|---|---|
| Survived a round | **+0.1** each | dealt a hand that round and not picked as its loser |
| Called a bluff right | **+0.6** each | a bluff call that was right, as settled when the host ends the round (`bluff-specs.md` "Bluff call stats") |
| Wrong bluff call | **−0.4** each | a bluff call that was wrong, settled the same way |
| Caught bluffing | **−0.6** each | you were the target of a correct bluff call |
| Won the match | **+0.4** | the lone player left with cards |

A player's call is judged on the pooled cards at the moment of reveal, independent of which loser
the host later picks (the host's own hand-checks don't score anyone). `details.place` is still
recorded (for the OVR card) but isn't read by the Bluff rating.

## End-of-game showdown

On game-over, the finishing game calls `ctx.pushGameShowdown(room, roomCode, gameType, participants)`
**before** `ctx.recordGameResult` — the showdown reads each player's *prior* history for its
"before", so recording must land after (Bluff chains the record off the showdown promise). For each
connected player, `accounts.gameShowdownFor` computes, as a pure read of prior rows:

- `game`: `{ before, after, delta, items }` — the per-game rating before/after this match.
- `ovr`: `{ before, after, rankUp, rankDown }` — the OVR before/after (same rows `playerCard`
  feeds `computeRatings`, plus a synthetic row for this match), with `rankUp`/`rankDown` true when
  the OVR crossed a multiple of ten (`ovrRankBracket`: 69→70 up, 60→59 down).

The result is emitted as a `gameShowdown` event to that player's own socket. The client
(`public/js/shared/ratingShowdown.js`) animates the line items in, ticks the number with sound
(`fx.js`), then plays the rank flourish if the OVR crossed a ten. The Bluff client mounts it in
`#bf-showdown`; the `gameShowdown` event and the game-over state push are order-independent
(whichever lands last plays it once).

## Lobby form arrows

`accounts.recentGameForm` is the trend of a player's own **level** (the OVR from
`server/ratings.js`) over their **last 3 games of any type** — not just rated ones. It recomputes the
OVR twice from the same rows the card is built from (`ratingInputRows`): the level **now** (all
games) and the level **3 games ago** (all games bar the 3 most recent). Level climbed → `'up'`
(▲, green), dropped → `'down'` (▼, red), held or fewer than 3 games → none. So the arrow follows how
recent games actually placed the player, independent of any per-game rating. Computed for every
connected player, guests included (keyed by `userId` or `clientId`), cached on the player in
`server/lobby.js`'s `refreshRatings`, and shipped as `playerForm` on the lobby payloads.
`public/js/main.js`'s `renderLobby` draws the arrow next to the name.

## Adding a game to the ratings

1. Add a `SPECS` entry in `server/gameRatings.js` with its `baseline`/`min`/`max`/`scoreMatch`.
2. Have the game record the `details` fields `scoreMatch` reads into `game_participants.details`.
3. At its game-over, call `ctx.pushGameShowdown(...)` with
   `[{ name, details, rank, fieldSize }]` **before** `ctx.recordGameResult`, and wire its client to
   the `gameShowdown` event (mount a `.rating-showdown` element and call `playRatingShowdown`).

No existing rated game, `server/ratings.js`, or the OVR mini-card needs to change — OVR is
read-only to this feature.
