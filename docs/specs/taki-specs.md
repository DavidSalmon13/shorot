# Taki — Specs

A same-room card game, the tenth game in this app alongside Imposter, Codenames, 10 Seconds,
Menifot, Music Timeline, All-In or Fold, Mind Meld, Bluff, and Warfront. Taki is Israel's hugely
popular UNO-style shedding game, and unlike Bluff (where the cards are a prop and the real game is
played verbally in the room) this is a **fully digital** game: the app **is** the deck and the
table. Each player holds a private hand on their own phone, taps to play or draw, and the **server
enforces every rule** — legal moves, turn order, every special card, and the win. The room plays
hand after hand until someone has won enough hands to take the match. Because it's the whole table's
instantly-recognizable childhood card game, it's aimed squarely at broadening the app's appeal to a
general crowd.

## Relationship to existing games / shared app changes

- New option on the "Choose a game" screen: `room.game = 'taki'`, tile id `choose-taki-btn`, icon
  suggestion `🃏`.
- Reuses the shared lobby, host concept (first joiner, reassigned on disconnect), room-code model,
  and the shared per-room `room.scoreboard` (see `scoreboard-specs.md`).
- Mid-game joins are blocked the same way as every other game: once the room leaves the shared
  lobby phase, new joiners get "Game in progress, wait for the next round."
- "Back to Lobby" returns everyone to the shared lobby / choose-a-game screen, keeping the
  roster/names intact, clearing only Taki state — same pattern as every other game.
- **Frozen roster at Start**, same rule as Menifot and Bluff: every currently-connected room member
  becomes a player the moment the host clicks "Start Match." No seat-picking, no mid-match joining.
- No ChatGPT / external API calls needed — this is deck/card logic only, like 10 Seconds is
  timer/state logic only and Menifot is deck logic only.
- Players are dealt real cards privately to their own phone (the Bluff/Menifot per-viewer pattern),
  but — unlike Bluff — **the app enforces the rules**: every play is validated server-side, so there
  is effectively no client-trust surface to cheat on (a deliberate contrast to the app's usual
  trust-based model; see "Explicitly out of scope").

## Configurable constants

Kept as named constants (matching `MF_MIN_PLAYERS` / `BF_MIN_PLAYERS` / `MM_MIN_PLAYERS` in the
other game modules) so the rules can be tuned later without touching game logic. Not exposed as
per-room host settings in v1 — code constants only, same precedent as every other game's constants
table.

| Constant | Value | Meaning |
|---|---|---|
| `TK_MIN_PLAYERS` | 2 | Floor to start a match |
| `TK_MAX_PLAYERS` | 10 | Ceiling on the frozen roster |
| `TK_STARTING_HAND` | 8 | Cards dealt to each player at the start of a hand (classic Taki) |
| `TK_HANDS_TO_WIN` | 2 | Hand-wins a player needs to win the whole match |
| `TK_TURN_TIME_MS` | 45000 | Per-turn clock; on expiry the active player auto-resolves (draw the pending penalty, or draw one and pass) so an AFK/dropped player can't stall the room |
| `TK_LAST_CARD_WINDOW_MS` | 4000 | Window to tap "Last Card!" after reaching one card before the penalty fires |
| `TK_LAST_CARD_PENALTY` | 1 | Cards auto-drawn for failing to declare last card in time |
| `TK_DEAL_ANIMATION_MS` | 2000 | Shuffle/deal animation before a hand's state is usable (matches Bluff's `BF_DEAL_ANIMATION_MS` precedent) |

The per-color card counts in the deck table below are tunable too; the **set of card types** is the
full Taki set and is not meant to change.

## The deck

A full Taki deck. Four colors — Red, Yellow, Green, Blue — plus colorless wild cards. Counts below
are the v1 default (a ~116-card deck); only the counts are tunable.

| Card | Color | Count | Effect |
|---|---|---|---|
| Numbers 1–9 | each color | ×2 per number per color (72) | Must match the active color **or** the top card's number |
| **STOP** | each color | ×2 per color (8) | Skip the next player's turn |
| **PLUS** (play again) | each color | ×2 per color (8) | You must immediately play another card; if you have no legal card, draw one and your turn ends |
| **CHANGE DIRECTION** | each color | ×2 per color (8) | Reverse turn order. With exactly 2 players it acts as "play again" (per Taki) |
| **+2** | each color | ×2 per color (8) | Next player must stack another draw-card onto the pending total or draw the whole total and lose their turn (stackable — see below) |
| **TAKI** | each color | ×2 per color (8) | Opens a run: play any number of cards of **that color** in one turn, then close the run (see "The TAKI run") |
| **CHANGE COLOR** | wild | ×4 | Playable on anything; you choose the new active color |
| **SUPER TAKI** | wild | ×2 | Playable on anything; you choose a color, then run that color like a TAKI |
| **KING** | wild | ×2 | The strongest card; playable on anything, cancels a pending +2 stack aimed at you, then you play again and set the active color (see "The KING") |

### Legality

A card is legal to play if, against the current top-of-pile card and active color, any of:
- its color equals the active color, or
- (number cards) its number equals the top card's number, or
- it is a wild card (CHANGE COLOR / SUPER TAKI / KING), or
- it is a `+2` played while a `+2` stack is pending (stacking), or a KING played onto a pending
  `+2` stack (cancelling).

A hand's **starter card** is the first card flipped from the draw pile onto the discard pile when a
hand begins. The starter must be a plain **number** card — if a special/wild card is flipped, it is
reshuffled back and another is flipped, so every hand opens from a neutral position.

### The +2 stack

When a `+2` is played, a running `pendingDraw` accumulates (`+2`, `+4`, `+6`, …). The next player
must either play their own `+2` (adding to the stack and passing it on) or draw the entire
`pendingDraw` total, after which the stack clears and their turn ends. A **KING** cancels a stack
aimed at the player (clears `pendingDraw` to 0, no draw) and lets them continue.

### The TAKI run

Playing a colored **TAKI** opens a run (`openTaki`): on the same turn the player may lay down any
number of cards **of that TAKI's color**, one after another (including other specials, whose effects
queue), then **closes** the run — explicitly via a "Close TAKI" button, or automatically when they
have no more cards of that color. The **last card played in the run** is the one whose effect applies
to the next player (e.g. closing on a STOP skips the next player; closing on a `+2` starts a draw
stack; closing on a number just passes the turn). A player may close an open TAKI by playing their
whole hand of that color and win the hand on the run's final card. **SUPER TAKI** works the same but
the player first picks the color the run will be in.

### The KING

KING is wild and always legal. When played it: cancels any `+2` stack currently aimed at the player,
lets the player set the active color, and lets them play again (effectively a "get out of a draw and
keep going" card). It does not count as a number for matching purposes.

### The "last card" declaration

When a play leaves a player holding exactly one card, they must tap **"Last Card!"** within
`TK_LAST_CARD_WINDOW_MS`. If the window elapses before they declare (and before their next turn
resolves), the server auto-draws `TK_LAST_CARD_PENALTY` cards onto their hand — the classic Taki
"you forgot to call it" penalty, preserved as a live social moment rather than silently automated.

## Phases

```
lobby (shared) → ready → dealing → playing → handResults → (dealing again | gameover)
```

- **ready**: host presses "Start Match." Host-only, same control-plane pattern as every other game.
  Freezes the connected roster into `turnOrder`.
- **dealing**: server-only and brief. Shuffles the deck, deals `TK_STARTING_HAND` to each player,
  flips a number starter (reshuffling specials per above), and plays the deal animation
  (`TK_DEAL_ANIMATION_MS`) before moving to `playing`.
- **playing**: turn-based. The active player is `turnOrder[turnIndex]` (advanced by `direction`).
  Each connected player is sent a **per-viewer** `takiState` payload — their own hand plus the
  public table (top card + active color, every player's card count, direction, `pendingDraw`, whose
  turn it is, who has/hasn't called last card). This is Menifot's per-socket broadcast pattern; the
  full state is **never** `roomEmit`-ed, so a hand stays secret to its owner.
- **handResults**: a player empties their hand → they win the hand, their `handWins` count
  increments, and everyone sees the standings. Host presses "Next Hand" to deal the next one.
- **gameover**: once a player reaches `TK_HANDS_TO_WIN` hand-wins, final standings are shown, the
  scoreboard is updated, the ratings showdown is pushed, and (if enabled) a recap is captured. Host
  can press Play Again or Back to Lobby.

## Turn flow

On your turn you may:
- **Play a legal card** (tap it) — the server validates legality, applies the card's effect, runs
  the last-card check, and advances the turn (unless the card grants another play: PLUS, an open
  TAKI, or a KING).
- **Draw one card** — your turn then ends. (v1 house rule: drawing always ends the turn; "play the
  card you just drew" is noted as a tunable variant in "Explicitly out of scope.")
- **Resolve a pending `+2` stack** — stack another `+2`, play a KING to cancel, or draw the whole
  `pendingDraw` total and end your turn.

The per-turn clock (`TK_TURN_TIME_MS`) protects the room: when it expires the active player
auto-resolves (draw the pending stack if one is aimed at them, else draw one card) and the turn
passes.

## Match end & scoreboard integration

- A match is **first to `TK_HANDS_TO_WIN` hand-wins**. Each hand's winner is the first player to
  empty their hand.
- At match end, rank every player by cumulative **hand-wins** descending, breaking ties by **fewest
  cards left** in their final hand. Standard competition ranking, same as every other recent game:
  with N players, 1st gets **N** scoreboard points, 2nd gets **N − 1**, … last gets **1**; ties
  share rank and points, and the next distinct rank skips accordingly (two players tied for 2nd both
  get N − 1, and the next player is ranked 4th, not 3rd).
- Points are awarded via `ctx.addScore(room, name, delta)` per player, then recorded with a single
  `ctx.recordGameResult(room, 'taki', participants)` where
  `participants = [{ name, won, points, details: { handWins, place } }]` — the same shape Menifot
  and Mind Meld use.
- The scoreboard supports negative deltas (that's how Imposter/10 Seconds *reduce* a total), but
  Taki uses the positive N..1 convention for consistency with the other recent games. An optional
  **−1 last-place penalty** instead of +1 is noted as a tunable alternative, not v1 default.

### Worked example match

Table: Maya, Tom, Noa, Ariel (4 players, so N = 4). `TK_HANDS_TO_WIN = 2`.

| Hand | Winner (emptied first) | Running hand-wins |
|---|---|---|
| 1 | Maya | Maya 1 |
| 2 | Tom | Maya 1, Tom 1 |
| 3 | Maya | **Maya 2** → match over |

Final ranking and scoreboard award (break the Tom/Noa/Ariel ties by fewest cards left in hand 3):

| Player | Hand-wins | Cards left (hand 3) | Rank | Scoreboard points |
|---|---|---|---|---|
| Maya | 2 | 0 | 1st | **+4** |
| Tom | 1 | 2 | 2nd | **+3** |
| Noa | 0 | 5 | 3rd | **+2** |
| Ariel | 0 | 9 | 4th | **+1** |

Points are added to `room.scoreboard[name]`, same mechanism every other game uses.

## Per-game ratings

Taki is a **rated** game (the second after Bluff). See `game-ratings-specs.md` for the full system;
the Taki-specific pieces:

- Add a `SPECS` entry in `server/gameRatings.js`: **baseline 5.0**, range **1–10**,
  `scoreMatch(details) → { delta, items }` returning the clamped delta and the human-readable line
  items the showdown animates.
- **Point table** — tracked per match in `room.state.taki.ratingEvents` and folded into
  `game_participants.details` at game-over (no DB migration; `details` is existing JSONB). All of
  these are derivable from the per-hand record:

  | Event | Points | When |
  |---|---|---|
  | Won the match | **+0.5** | reached `TK_HANDS_TO_WIN` first |
  | Won a hand | **+0.4** each | emptied your hand first that hand |
  | Stuck badly | **−0.3** each | finished a lost hand holding ≥10 cards |
  | Forgot last card | **−0.2** each | penalized for not declaring last card in time |

  (All tunable; the table is expected to be adjusted after watching real play, like Bluff's.)
- At game-over, call `ctx.pushGameShowdown(room, roomCode, 'taki', participants)` with
  `[{ name, details, rank, fieldSize }]` **before** `ctx.recordGameResult` — the showdown reads each
  player's *prior* history for its "before", so recording must land after (chain the record off the
  showdown promise, as Bluff does).
- Client: mount a `.rating-showdown` element in `#tk-showdown` and wire the `gameShowdown` socket
  event to `playRatingShowdown` (`public/js/shared/ratingShowdown.js`), which animates the line
  items, ticks the number with sound (`fx.js`), then plays the rank flourish if the player's OVR
  crossed a multiple of ten.
- **Lobby form arrows** (▲/▼) come for free — `accounts.recentGameForm` computes every connected
  player's OVR trend over their last 3 games of any type and ships it as `playerForm`; no
  Taki-specific work is needed.
- Everything degrades to nothing with no `DATABASE_URL` / no identity: the match still finishes with
  its normal standings and scoreboard, just no showdown and no arrows.

## Recap video

Optional, and only when `RECAPS_ENABLED` is on. Taki may provide a pure `recapData(room, participants)`
hook (read-only, no I/O, returns plain JSON) returning something like
`{ template: 'taki', winner, handWins, biggestTakiRun, longestStack }`. The `'taki'` HyperFrames
template is authored separately (no pipeline change); until a template exists, Taki falls back to the
**generic** recap (title card + results). Recaps only observe a finished game — they never affect
gameplay, scores, ratings, or tokens. See `recap-videos-specs.md`.

## Sounds & haptics

Reuses the existing synthesized `fx.js` cues — no new cues are required for v1:

| Moment | Cue |
|---|---|
| Dealing a hand | `deal` |
| Playing a card | `flip` / `reveal` |
| Your turn begins | `turn` chime |
| Tapping a card / button | `click` / `pop` |
| Winning a hand / the match | `win` / `fanfare` |
| Losing the match | `lose` |
| Illegal move attempt / forced draw | `buzzer` |
| Turn-clock countdown | `tick` |
| Scoreboard change (at match end) | `scoreUp` / `scoreDown` fire automatically |

Guard once-per-state cues (your-turn, win, lose) with a previous-state flag so socket re-pushes and
reconnects don't replay them — the `wasMyTurn` / `announcedGameover` pattern in `codenames.js`. A
bespoke "TAKI-run whoosh" and a "+2 stack" sting are a future nicety tied to the `sound-ux-upgrade`
effort, not v1.

## Store & gags

Nothing in the Store changes how Taki is played (see `store-specs.md`). Gags are room-wide and play
over a **target's on-screen icon wherever it's rendered** — so Taki's opponent seats (the round-table
of names and card counts) are automatically a gag surface, exactly like any other game's seats, with
no Taki-specific work. Optionally, the in-game shop 🛒 tray Bluff shows during play (`setInGameShop`
in `public/js/shared/storeActions.js`) can be switched on during the `playing` phase for signed-in
players; marked optional, not required for v1.

## Disconnect handling

- **Player disconnects while it's their turn**: resolved immediately the same way the turn clock
  would — draw the pending `+2` stack if one is aimed at them, otherwise draw one card, then the turn
  passes. The room never hangs on a dropped active player.
- **Player disconnects when it's not their turn**: their hand persists (kept under
  `room.state.taki.hands`, keyed by name — the Menifot precedent), and the turn skips them with an
  auto-draw if they're still gone when it comes back around. They can reconnect and resume the same
  hand.
- **Frozen turn order** — a drop never reshuffles the match structure (the app-wide precedent:
  Menifot's frozen roster, Music Timeline's permanently-gone team).
- **Host disconnects**: standard host handoff via the shared lobby mechanism, unaffected by whatever
  Taki phase the room is in.
- **Reconnect**: `reconnectPayload` returns `{ ok: true, ...takiState(room, viewerName) }`, so a
  reconnecting player immediately gets their own hand and the current table back (Menifot pattern).

## Play Again / Back to Lobby

- **Back to Lobby** (host-only, any time): returns everyone to the shared lobby / choose-a-game
  screen, roster intact. Clears all Taki state.
- **Play Again** (host-only, from `gameover`): re-snapshots whoever is currently connected as the new
  match roster, resets hand-win tallies to zero, reshuffles, and returns to `ready`. No cross-match
  carryover, matching every other game's full-reset-on-replay pattern.

## Server state additions (`room.state.taki`)

State lives under the **namespace** `room.state.taki` via a `createState()` factory (the current
migrated pattern — not flat `room.tk*` fields):

- `turnOrder`: frozen array of player names, set once at match start.
- `turnIndex`: pointer into `turnOrder`; the active player is `turnOrder[turnIndex]`.
- `direction`: `+1` or `−1`, flipped by CHANGE DIRECTION.
- `deck`: the remaining draw pile (array of card objects).
- `discard`: the discard pile; its top is the current card, plus the current **active color**.
- `hands`: map of name → that player's current cards.
- `pendingDraw`: accumulated `+2` stack the next player must answer, or 0.
- `openTaki`: marker for an in-progress TAKI run (owner + color), or null.
- `lastCardCalled`: map of name → whether they've declared their last card this hand.
- `handWins`: map of name → hands won this match.
- `handsPlayed`: integer count of hands resolved this match.
- `ratingEvents`: per-player accumulators for the ratings point table, folded into `details` at
  game-over.

**`savedFields`** (keys within `room.state.taki` to persist): **match-level progress only** —
`turnOrder`, `handWins`, `handsPlayed`. The in-flight hand (`deck`, `hands`, `discard`,
`pendingDraw`, `openTaki`, `turnIndex`, `direction`, `lastCardCalled`) is deliberately **not**
persisted: `repairOnLoad` rolls a room loaded mid-`dealing`/`playing`/`handResults` back to `ready`,
keeping the match's hand-win tally while the host re-starts the current hand. This avoids persisting
a 100+-card deck/hands blob and matches the same roll-back-to-a-safe-phase simplification
Menifot/Mind Meld use for their in-flight state. Full mid-hand persistence is noted as an
out-of-scope alternative.

Shared fields (`game`, `phase`, `hostName`, `scoreboard`, `gameHistory`, `recap`, …) persist via
`SHARED_SAVED_FIELDS` as for every game.

## Explicitly out of scope (v1)

- No per-room-configurable tunables (hand size, hands-to-win, timers) — code constants only, same
  precedent as every other game's constants table.
- No "play the card you just drew" variant — drawing always ends the turn in v1 (noted as a tunable
  house rule).
- No spectator mode beyond "disconnected but still on the roster."
- No AI/bot players to fill empty seats — Taki needs at least `TK_MIN_PLAYERS` real players.
- No penalty-points **elimination** variant of Taki (where losers accumulate card-value penalties
  until knocked out) — v1 is best-of multi-hand, chosen for its shorter, punchier arc and clean
  rating signal.
- No custom `'taki'` recap template in v1 — the generic recap is used until a template is authored.
- No full mid-hand restart persistence — an in-progress hand rolls back to `ready` on a server
  restart (see "Server state additions").
- No anti-cheat framework is needed: because the server enforces every legal move, there is
  effectively no client-trust surface to exploit — a deliberate contrast to the trust-based model
  the app's other games rely on.
