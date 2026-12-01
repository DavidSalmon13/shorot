# Build plan: Per-game ratings, end-of-game showdown, OVR rank-up/down, lobby form arrows

This is the executable, step-by-step plan for the feature specced in
`C:\Users\david\.claude\plans\async-knitting-quail.md`. Work the steps **in order** — each
phase leaves the tree runnable, and the server phases keep `npm test` green. Every code block is
either a full new file or a precise edit anchored to real code. Do not reorder across phases
(later phases depend on earlier exports).

**Read first:** `docs/specs/bluff-specs.md` (Bluff rules) and `server/ratings.js` (the existing OVR
card — **do not modify it**; we only read its `computeRatings` output).

**Guard rails**
- Do **not** change `server/ratings.js` or the OVR mini-card markup. OVR is read-only here.
- No DB migration. New per-match data rides in the existing `game_participants.details` JSONB.
- Everything degrades to nothing when there's no database / no identity (guests with no clientId).
- Keep each Warfront-style "small module" ethos: the new files are single-purpose and pure where possible.

Run `npm test` after every phase that says "Checkpoint".

---

## Phase A — Pure rating framework (no DB, no UI)

### Step A1 — Create `server/gameRatings.js`

New file. Pure module (no `require` of db/http). This is the reusable core.

```js
'use strict';

/**
 * Per-game skill ratings (1–10, shown in 0.5 steps) — separate from the overall OVR card
 * (server/ratings.js). A rating is a pure function of a player's recorded games of that type:
 * start at the game's baseline, apply each match's delta, clamped to [min, max].
 *
 * Only games in SPECS have a rating; everything else is "unrated" (delta 0, no items). Adding a
 * game later = one SPECS entry here + that game recording the detail fields its scoreMatch() reads
 * into game_participants.details. No DB, no HTTP — fully unit-testable.
 */

const HALF = (x) => Math.round(x * 2) / 2; // snap to the 0.5 display grid
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

const SPECS = {
  bluff: {
    baseline: 5.0,
    min: 1,
    max: 10,
    // details: { rounds, correctCalls, wrongCalls, caughtBluffing, won } (place is ignored here)
    scoreMatch(d = {}) {
      const rounds = Number(d.rounds) || 0;
      const correct = Number(d.correctCalls) || 0;
      const wrong = Number(d.wrongCalls) || 0;
      const caught = Number(d.caughtBluffing) || 0;
      const won = d.won === true;
      const items = [];
      if (rounds) items.push({ label: `Survived ${rounds} round${rounds === 1 ? '' : 's'}`, points: 0.1 * rounds });
      if (correct) items.push({ label: `Called bluff right${correct > 1 ? ` ×${correct}` : ''}`, points: 0.6 * correct });
      if (wrong) items.push({ label: `Wrong bluff call${wrong > 1 ? ` ×${wrong}` : ''}`, points: -0.4 * wrong });
      if (caught) items.push({ label: `Caught bluffing${caught > 1 ? ` ×${caught}` : ''}`, points: -0.6 * caught });
      if (won) items.push({ label: 'Won the match', points: 0.4 });
      const delta = items.reduce((s, it) => s + it.points, 0);
      return { delta, items };
    },
  },
};

function spec(gameType) {
  return SPECS[gameType] || null;
}

function isRated(gameType) {
  return !!spec(gameType);
}

/** Game types that currently have a rating (for the lobby form query's ANY($) filter). */
function ratedTypes() {
  return Object.keys(SPECS);
}

/** This match's net rating change + line items. Unrated game → { delta: 0, items: [] }. */
function matchDelta(gameType, details) {
  const s = spec(gameType);
  if (!s) return { delta: 0, items: [] };
  return s.scoreMatch(details || {});
}

/**
 * Current rating from this game's matches, OLDEST FIRST (each entry is that match's `details`).
 * `raw` is precise; `value` is snapped to 0.5 for display. null if the game is unrated.
 */
function ratingFromMatches(gameType, detailsOldestFirst = []) {
  const s = spec(gameType);
  if (!s) return null;
  let raw = s.baseline;
  for (const d of detailsOldestFirst) raw = clamp(raw + s.scoreMatch(d || {}).delta, s.min, s.max);
  return { raw, value: HALF(raw) };
}

/** OVR 10s bracket, for the rank-up/down crossing test (69→70 crosses, 60→59 crosses). */
function ovrRankBracket(ovr) {
  return Math.floor((Number(ovr) || 0) / 10);
}

/**
 * Lobby form from recent per-match deltas. Pass EXACTLY the most-recent rated-game deltas
 * (the caller uses LIMIT 3). Needs ≥3: all > 0 → 'up', all < 0 → 'down', else null.
 */
function formFromDeltas(deltas = []) {
  if (!Array.isArray(deltas) || deltas.length < 3) return null;
  if (deltas.every((d) => d > 0)) return 'up';
  if (deltas.every((d) => d < 0)) return 'down';
  return null;
}

module.exports = {
  HALF,
  clamp,
  spec,
  isRated,
  ratedTypes,
  matchDelta,
  ratingFromMatches,
  ovrRankBracket,
  formFromDeltas,
};
```

### Step A2 — Create `tests/gameRatings.test.js`

New file. Uses Node's built-in runner (same style as the rest of `tests/`).

```js
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const gr = require('../server/gameRatings');

test('bluff matchDelta: individual events', () => {
  assert.strictEqual(gr.matchDelta('bluff', { rounds: 4 }).delta, 0.4);
  assert.strictEqual(gr.matchDelta('bluff', { correctCalls: 2 }).delta, 1.2);
  assert.strictEqual(gr.matchDelta('bluff', { wrongCalls: 1 }).delta, -0.4);
  assert.strictEqual(gr.matchDelta('bluff', { caughtBluffing: 1 }).delta, -0.6);
  assert.strictEqual(gr.matchDelta('bluff', { won: true }).delta, 0.4);
});

test('bluff matchDelta: combined + items signs', () => {
  const { delta, items } = gr.matchDelta('bluff', { rounds: 3, correctCalls: 1, caughtBluffing: 1, won: true });
  assert.ok(Math.abs(delta - (0.3 + 0.6 - 0.6 + 0.4)) < 1e-9); // 0.7
  assert.strictEqual(items.length, 4);
  assert.ok(items.find((i) => i.label.startsWith('Caught')).points < 0);
  assert.ok(items.find((i) => i.label.startsWith('Won')).points > 0);
});

test('unrated game is a no-op', () => {
  assert.deepStrictEqual(gr.matchDelta('codenames', { won: true }), { delta: 0, items: [] });
  assert.strictEqual(gr.ratingFromMatches('codenames', [{}]), null);
  assert.strictEqual(gr.isRated('bluff'), true);
  assert.strictEqual(gr.isRated('codenames'), false);
});

test('ratingFromMatches: baseline, progression, clamp, 0.5 rounding', () => {
  assert.strictEqual(gr.ratingFromMatches('bluff', []).value, 5); // baseline
  // +0.6, +0.6 → 6.2 raw → 6.0 displayed (HALF of 6.2)
  const r = gr.ratingFromMatches('bluff', [{ correctCalls: 1 }, { correctCalls: 1 }]);
  assert.ok(Math.abs(r.raw - 6.2) < 1e-9);
  assert.strictEqual(r.value, 6);
  // clamp at max: many wins can't exceed 10
  const hi = gr.ratingFromMatches('bluff', Array(100).fill({ won: true, correctCalls: 5 }));
  assert.strictEqual(hi.raw, 10);
  // clamp at min: many losses can't go below 1
  const lo = gr.ratingFromMatches('bluff', Array(100).fill({ caughtBluffing: 5 }));
  assert.strictEqual(lo.raw, 1);
});

test('ovrRankBracket crossings', () => {
  assert.ok(gr.ovrRankBracket(70) > gr.ovrRankBracket(69)); // rank up 69→70
  assert.ok(gr.ovrRankBracket(59) < gr.ovrRankBracket(60)); // rank down 60→59
  assert.strictEqual(gr.ovrRankBracket(72), gr.ovrRankBracket(70)); // 70→72 no change
});

test('formFromDeltas rule', () => {
  assert.strictEqual(gr.formFromDeltas([0.4, 0.1, 1.2]), 'up');
  assert.strictEqual(gr.formFromDeltas([-0.4, -0.6, -0.1]), 'down');
  assert.strictEqual(gr.formFromDeltas([0.4, -0.6, 0.1]), null); // mixed
  assert.strictEqual(gr.formFromDeltas([0.4, 0, 0.1]), null); // a zero breaks "all positive"
  assert.strictEqual(gr.formFromDeltas([0.4, 0.1]), null); // < 3
});
```

**Checkpoint:** `npm test` — the new file passes; nothing else is affected.

---

## Phase B — Bluff event tracking + recording (`server/games/bluff.js`)

All edits in `server/games/bluff.js`. No new imports needed for this phase.

### Step B1 — Per-match rating state

- In `createState()` (currently returns the object at ~line 26), add a field:
  ```js
  ratingEvents: {}, // name -> { rounds, correctCalls, wrongCalls, caughtBluffing } (NOT dealt per round)
  ```
- Add `'ratingEvents'` to `SAVED_FIELDS` (line 23) so a mid-match restart keeps accrued events:
  ```js
  const SAVED_FIELDS = ['players', 'counts', 'roundNumber', 'eliminationOrder', 'ratingEvents'];
  ```
- Add a helper near `activeBluffPlayers` (after ~line 88):
  ```js
  function bumpEvent(room, name, field, n = 1) {
    const ev = room.state.bluff.ratingEvents || (room.state.bluff.ratingEvents = {});
    if (!ev[name]) ev[name] = { rounds: 0, correctCalls: 0, wrongCalls: 0, caughtBluffing: 0 };
    ev[name][field] += n;
  }
  ```
- In `startBluffMatch`'s handler, alongside the other per-match resets (around
  `room.state.bluff.roundNumber = 0;` ~line 510), add:
  ```js
  room.state.bluff.ratingEvents = {};
  ```
  (`bfResetGame` already rebuilds via `createState()`, so it resets for free.)

### Step B2 — Record "survived a round"

In `applyBluffLoss(ctx, roomCode, room, name)` (~line 364), as the **very first statement** (before
the count is decremented, while `hands` still reflects this round's deal):

```js
// Rating: everyone dealt a hand this round except the loser survived it.
for (const n of Object.keys(room.state.bluff.hands)) {
  if (n !== name) bumpEvent(room, n, 'rounds');
}
```

### Step B3 — Record call correctness

In `startCheck`'s reveal `setTimeout` callback (~line 138), **after** `check.present` is computed
and before `broadcastBluff(...)` (i.e. right after the `if (check.caller) check.suggestedLoser = ...`
line), add:

```js
// Rating: a player's call (not the host's own check) is judged on the cards at reveal,
// independent of which loser the host later picks.
if (check.caller) {
  if (check.present === false) {
    bumpEvent(room, check.caller, 'correctCalls');
    if (check.target) bumpEvent(room, check.target, 'caughtBluffing');
  } else {
    bumpEvent(room, check.caller, 'wrongCalls');
  }
}
```

### Step B4 — Record into `details` + fire the showdown (`finishBluffMatch`)

Replace the whole `finishBluffMatch` function (~line 168) with:

```js
function finishBluffMatch(ctx, roomCode, room) {
  const ranking = computeBluffRanking(room);
  const winnerName = ranking.length ? ranking[0].name : null;
  for (const row of ranking) ctx.addScore(room, row.name, row.points);

  // One entry per player with their tracked rating events folded into details.
  const participants = ranking.map((row, index) => {
    const ev = room.state.bluff.ratingEvents[row.name] || {};
    return {
      name: row.name,
      won: index === 0,
      points: row.points,
      rank: index + 1,
      fieldSize: ranking.length,
      details: {
        place: index + 1,
        rounds: ev.rounds || 0,
        correctCalls: ev.correctCalls || 0,
        wrongCalls: ev.wrongCalls || 0,
        caughtBluffing: ev.caughtBluffing || 0,
        won: index === 0,
      },
    };
  });

  room.phase = 'gameover';
  broadcastBluff(ctx, roomCode, room);

  const record = () =>
    ctx.recordGameResult(
      room,
      'bluff',
      participants.map(({ name, won, points, details }) => ({ name, won, points, details })),
      {
        onRecorded(gameId) {
          ctx.betting.resolveGlobalBets(room, roomCode, { gameId, winnerName });
        },
      }
    );

  // The showdown reads each player's PRE-match history for its "before"; record only after it
  // settles so recordGameResult's INSERT can't land before that read. pushGameShowdown may be
  // absent (unit-test harness) — Promise.resolve(undefined) still records.
  const showdown = participants.map(({ name, details, rank, fieldSize }) => ({ name, details, rank, fieldSize }));
  Promise.resolve(ctx.pushGameShowdown && ctx.pushGameShowdown(room, roomCode, 'bluff', showdown))
    .catch(() => {})
    .finally(record);
}
```

### Step B5 — Harness no-op so Bluff tests still run

In `tests/helpers/harness.js`, inside `createTestCtx`'s `ctx` object, add a sibling to
`recordGameResult` (after its closing `},` ~line 56):

```js
pushGameShowdown() {
  return Promise.resolve();
},
```

### Step B6 — Extend Bluff unit tests

In `tests/games/bluff.test.js`, find the existing test that plays a full match to completion and
asserts on the recorded result (it reads the harness's `recordedResults`). Add assertions that the
winner's recorded `details` now carries the event fields, e.g.:

```js
const rec = recordedResults.find((r) => r.gameType === 'bluff');
const champ = rec.participants.find((p) => p.won);
assert.ok(champ.details.rounds >= 1, 'winner survived ≥1 round');
assert.strictEqual(champ.details.won, true);
assert.strictEqual(typeof champ.details.correctCalls, 'number');
```

If there is a test that exercises a **player** `bfCallBluff` that turns out correct (cards absent),
assert the caller's `correctCalls` and the target's `caughtBluffing` incremented by reading
`room.state.bluff.ratingEvents` right after the reveal timer fires (these tests already drive the
check countdown with `t.mock.timers`; follow that file's existing timer pattern). If no such test
exists, add a minimal one using the same helpers the file already uses to deal a round and call a
bluff, then advance the mock timer past `BF_CHECK_COUNTDOWN_MS`.

**Checkpoint:** `npm test` — Bluff suite + `gameRatings` green.

---

## Phase C — Showdown server plumbing (`accounts.js`, `server.js`)

### Step C1 — Extract the OVR rating-input query into a reusable helper (`accounts.js`)

The function `playerCard({ userId, clientId })` (~line 469) builds `rows` from an inline SELECT
(~lines 483–511) that yields `game_type, placement, opponents, won, ended_at` and then (line 537)
maps them into `computeRatings`. Extract that SELECT into a helper so `gameShowdownFor` can reuse it
verbatim (do not change its SQL):

```js
/** Rows computeRatings() consumes: one per recorded game for `scope`, NEWEST first. */
async function ratingInputRows(scope) {
  const { where, param } = scope;
  const { rows } = await db.query(
    `<<< move the exact SELECT currently inline in playerCard (the one ending
         ORDER BY g.ended_at DESC, g.id DESC) here, keeping ${where} and $1=param >>>`,
    [param]
  );
  return rows;
}
```

Then in `playerCard`, replace its inline query with `const rows = await ratingInputRows(scope);`
(the `scope` there comes from `scopeFor({ userId, clientId })` — confirm `playerCard` already has a
`scope`; it builds `where/param` locally, so either pass `{ where, param }` or compute
`scopeFor(...)` once and pass it). Keep every downstream use of `rows` (byGame, placement average,
`computeRatings`) unchanged. **Re-run `npm test`/boot mentally: `playerCard` output must be identical.**

### Step C2 — Add `gameShowdownFor` and `recentGameForm` (`accounts.js`)

At the top of `accounts.js`, add the require (near the other `require('./...')` lines, e.g. by
`const { computeRatings } = require('./ratings');` at line 21):

```js
const gameRatings = require('./gameRatings');
```

Add these two functions (place them near `recentGames`, ~line 563):

```js
/**
 * End-of-match rating showdown for one identity: the per-game rating before/after this match with
 * line items, plus the OVR before/after and whether it crossed a ten (rank up/down). Pure read of
 * PRIOR history — must run before recordGameResult inserts this match. null when no DB / no scope.
 * details/rank/fieldSize describe THIS finished match (see server/games/bluff.js finishBluffMatch).
 */
async function gameShowdownFor({ userId, clientId }, { gameType, details, rank, fieldSize }) {
  if (!db.isEnabled()) return null;
  const scope = scopeFor({ userId, clientId });
  if (!scope) return null;
  try {
    // Per-game rating: this identity's prior matches of gameType, oldest first.
    const prior = await db.query(
      `SELECT gp.details
         FROM game_participants gp
         JOIN players p ON p.id = gp.player_id
         JOIN games g   ON g.id = gp.game_id
        WHERE ${scope.where} AND g.game_type = $2
        ORDER BY g.ended_at, g.id`,
      [scope.param, gameType]
    );
    const s = gameRatings.spec(gameType);
    const before = gameRatings.ratingFromMatches(gameType, prior.rows.map((r) => r.details || {}));
    const { delta, items } = gameRatings.matchDelta(gameType, details);
    const game = before && s
      ? {
          before: before.value,
          after: gameRatings.HALF(gameRatings.clamp(before.raw + delta, s.min, s.max)),
          delta,
          items,
        }
      : null;

    // OVR before/after — same rows playerCard feeds computeRatings (newest first → reverse).
    const rows = await ratingInputRows(scope);
    const entries = rows.slice().reverse().map((r) => ({
      gameType: r.game_type,
      placement: r.placement,
      opponents: r.opponents,
      won: r.won,
      endedAt: r.ended_at,
    }));
    const ovrBefore = computeRatings(entries).ovr;
    const synthetic = {
      gameType,
      placement: fieldSize > 1 ? (fieldSize - rank) / (fieldSize - 1) : 0.5,
      opponents: Math.max(0, fieldSize - 1),
      won: rank === 1,
      endedAt: new Date(),
    };
    const ovrAfter = computeRatings([...entries, synthetic]).ovr;
    const ovr = {
      before: ovrBefore,
      after: ovrAfter,
      rankUp: gameRatings.ovrRankBracket(ovrAfter) > gameRatings.ovrRankBracket(ovrBefore),
      rankDown: gameRatings.ovrRankBracket(ovrAfter) < gameRatings.ovrRankBracket(ovrBefore),
    };
    return { game, ovr };
  } catch (err) {
    console.error('gameShowdownFor failed:', err.message);
    return null;
  }
}

/** Lobby form arrow for one identity: 'up' | 'down' | null from the last 3 rated games' deltas. */
async function recentGameForm({ userId, clientId }) {
  if (!db.isEnabled()) return null;
  const scope = scopeFor({ userId, clientId });
  if (!scope) return null;
  try {
    const { rows } = await db.query(
      `SELECT g.game_type, gp.details
         FROM game_participants gp
         JOIN players p ON p.id = gp.player_id
         JOIN games g   ON g.id = gp.game_id
        WHERE ${scope.where} AND g.game_type = ANY($2)
        ORDER BY g.ended_at DESC, g.id DESC
        LIMIT 3`,
      [scope.param, gameRatings.ratedTypes()]
    );
    if (rows.length < 3) return null;
    const deltas = rows.map((r) => gameRatings.matchDelta(r.game_type, r.details || {}).delta);
    return gameRatings.formFromDeltas(deltas);
  } catch (err) {
    console.error('recentGameForm failed:', err.message);
    return null;
  }
}
```

Add both to `module.exports` (the object at ~line 910): `gameShowdownFor,` and `recentGameForm,`.

> Note on `opponents`: confirm the extracted `ratingInputRows` SELECT exposes an `opponents`
> column (playerCard's rating map at ~line 540 reads `r.opponents`, so it does). If it's named
> differently in the SQL, map that name here.

### Step C3 — Add `ctx.pushGameShowdown` (`server.js`)

In `server.js`, inside the `ctx` object (after the `recordGameResult(...) {...},` method, ~line 187),
add a sibling method. `emitToPlayer(room, name, event, payload)` and `accounts` are already in scope
(server.js:131 / :37):

```js
// End-of-match rating showdown: per-game rating + OVR before/after, pushed to each player's own
// phone. Reads pre-match history, so games must call this BEFORE ctx.recordGameResult (see
// server/games/bluff.js). Best-effort: no DB / guests simply get no event. Returns a Promise so
// the caller can chain recording off it.
async pushGameShowdown(room, roomCode, gameType, participants) {
  await Promise.all(
    (participants || []).map(async ({ name, details, rank, fieldSize }) => {
      const p = room.players.get(name);
      if (!p || !p.connected) return;
      const result = await accounts.gameShowdownFor(
        { userId: p.userId, clientId: p.clientId },
        { gameType, details, rank, fieldSize }
      );
      if (result) emitToPlayer(room, name, 'gameShowdown', { gameType, ...result });
    })
  );
},
```

**Checkpoint:** `npm test` — still green (harness no-op means Bluff tests don't hit the DB path).
Also boot the server once (`npm start`) with no `DATABASE_URL` to confirm nothing throws on load
(the new requires resolve).

---

## Phase D — Showdown client UI

### Step D1 — Game-over container (`public/index.html`)

Inside `#bf-gameover-panel` (the block at ~line 819), add a mount point **above** `#bf-standings`:

```html
      <div id="bf-gameover-panel" class="hidden">
        <h2 id="bf-champion" class="ts-champion"></h2>
        <div id="bf-showdown" class="rating-showdown hidden"></div>
        <ol id="bf-standings" class="ts-standings"></ol>
        ...
```

### Step D2 — Create `public/js/shared/ratingShowdown.js`

New, reusable module.

```js
/**
 * The end-of-game rating "showdown": animates the per-game rating line items in, ticks the number
 * from before → after, then (if the OVR crossed a ten) plays a rank-up/down flourish. Reused by
 * every game that opts into ratings; today only Bluff calls it. Pure DOM + fx.js, no network.
 */
import { sfx } from '../fx.js';
import { GAME_LABELS } from './cardRender.js';

const fmt = (n) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;

/** payload = the `gameShowdown` event body: { gameType, game:{before,after,delta,items}, ovr }. */
export function playRatingShowdown(mountEl, payload) {
  if (!mountEl || !payload || !payload.game) return;
  const { gameType, game, ovr } = payload;
  mountEl.innerHTML = '';
  mountEl.classList.remove('hidden');

  const title = document.createElement('div');
  title.className = 'rs-title';
  title.textContent = `${GAME_LABELS[gameType] || gameType} rating`;

  const num = document.createElement('div');
  num.className = 'rs-number';
  num.textContent = fmt(game.before);

  const list = document.createElement('ul');
  list.className = 'rs-items';
  game.items.forEach((it, i) => {
    const li = document.createElement('li');
    li.className = `rs-item ${it.points >= 0 ? 'rs-pos' : 'rs-neg'}`;
    li.style.animationDelay = `${i * 180}ms`;
    const label = document.createElement('span');
    label.textContent = it.label;
    const pts = document.createElement('span');
    pts.className = 'rs-pts';
    pts.textContent = signed(it.points);
    li.append(label, pts);
    list.appendChild(li);
  });

  mountEl.append(title, num, list);

  const startDelay = game.items.length * 180 + 250;
  setTimeout(() => {
    tickNumber(num, game.before, game.after, game.delta, () => {
      if (ovr && (ovr.rankUp || ovr.rankDown)) playRankFlourish(mountEl, ovr);
    });
  }, startDelay);
}

function tickNumber(el, from, to, delta, done) {
  const steps = Math.round(Math.abs(to - from) / 0.5);
  const finish = () => {
    el.textContent = fmt(to);
    el.classList.add(delta >= 0 ? 'rs-up' : 'rs-down');
    (delta >= 0 ? sfx.scoreUp : sfx.scoreDown)();
    done && done();
  };
  if (steps <= 0) return finish();
  const dir = to > from ? 0.5 : -0.5;
  let i = 0;
  const timer = setInterval(() => {
    i += 1;
    el.textContent = fmt(Math.round((from + dir * i) * 2) / 2);
    sfx.tick();
    if (i >= steps) {
      clearInterval(timer);
      finish();
    }
  }, 160);
}

function playRankFlourish(mountEl, ovr) {
  const up = ovr.rankUp;
  const el = document.createElement('div');
  el.className = `rank-flourish ${up ? 'rank-flourish-up' : 'rank-flourish-down'}`;
  el.innerHTML =
    `<div class="rank-flourish-label">${up ? 'RANK UP!' : 'RANK DOWN'}</div>` +
    `<div class="rank-flourish-ovr">${ovr.after}</div>`;
  mountEl.appendChild(el);
  if (up) sfx.fanfare();
  else sfx.lose();
}
```

### Step D3 — Wire the showdown into the Bluff client (`public/js/games/bluff.js`)

- Add the import near the other shared imports (top of file, by
  `import { renderScoreboard } from '../shared/scoreboard.js';` ~line 5):
  ```js
  import { playRatingShowdown } from '../shared/ratingShowdown.js';
  ```
- Near the other element refs (~line 45, by `bfGameoverPanel`), add:
  ```js
  let bfShowdownEl = document.getElementById('bf-showdown');
  let bfLastShowdown = null;
  let bfShowdownPlayed = false;
  ```
- In the module's `init(context)` (where it stores `ctx` and has access to the socket — the same
  place the module keeps `ctx`; `context.socket` is the shared socket), register:
  ```js
  context.socket.on('gameShowdown', (p) => {
    if (!p || p.gameType !== 'bluff') return;
    bfLastShowdown = p;
    maybePlayShowdown();
  });
  ```
  (The `gameShowdown` event and the `bluffState` state push can arrive in either order;
  `maybePlayShowdown` is guarded so whichever is last triggers the play exactly once.)
- Add the helper (near `applyGameover`):
  ```js
  function maybePlayShowdown() {
    if (backPhase !== 'gameover' || !bfLastShowdown || bfShowdownPlayed) return;
    if (!bfShowdownEl) bfShowdownEl = document.getElementById('bf-showdown');
    bfShowdownPlayed = true;
    playRatingShowdown(bfShowdownEl, bfLastShowdown);
  }
  ```
- At the end of `applyGameover(data)` (after `renderScoreboard(...)` ~line 1377) add:
  ```js
  maybePlayShowdown();
  ```
- Reset the guard when leaving game-over. In `applyState`, where it already does
  `if (data.phase !== 'gameover') bfAnnouncedGameover = false;` (~line 1391), extend to:
  ```js
  if (data.phase !== 'gameover') {
    bfAnnouncedGameover = false;
    bfShowdownPlayed = false;
    bfLastShowdown = null;
    if (bfShowdownEl) { bfShowdownEl.innerHTML = ''; bfShowdownEl.classList.add('hidden'); }
  }
  ```
  (Keep the existing single-line assignment working — merge it into this block.)

### Step D4 — Styles (`public/style.css`)

Append a block (base styles only — the Afterglow theme restyles via `:where()` and needs nothing
here):

```css
/* --- End-of-game rating showdown --- */
.rating-showdown { margin: 0.5rem auto 1rem; max-width: 22rem; text-align: center; }
.rating-showdown.hidden { display: none; }
.rs-title { font-size: 0.9rem; opacity: 0.8; letter-spacing: 0.02em; }
.rs-number { font-size: 2.6rem; font-weight: 800; line-height: 1.1; transition: color 0.2s; }
.rs-number.rs-up { color: #39d353; }
.rs-number.rs-down { color: #e5534b; }
.rs-items { list-style: none; padding: 0; margin: 0.4rem 0 0; display: grid; gap: 0.25rem; }
.rs-item {
  display: flex; justify-content: space-between; gap: 0.75rem;
  padding: 0.3rem 0.6rem; border-radius: 0.5rem; background: rgba(127,127,127,0.12);
  opacity: 0; transform: translateY(6px); animation: rs-in 0.32s ease forwards;
}
.rs-item .rs-pts { font-variant-numeric: tabular-nums; font-weight: 700; }
.rs-pos .rs-pts { color: #39d353; }
.rs-neg .rs-pts { color: #e5534b; }
@keyframes rs-in { to { opacity: 1; transform: none; } }

.rank-flourish { margin-top: 0.75rem; animation: rank-pop 0.5s ease; }
.rank-flourish-label { font-weight: 800; letter-spacing: 0.08em; }
.rank-flourish-ovr { font-size: 2rem; font-weight: 900; }
.rank-flourish-up { color: #f5c518; animation: rank-rise 0.6s ease; }
.rank-flourish-down { color: #8a8f98; animation: rank-sink 0.6s ease; }
@keyframes rank-rise { from { transform: translateY(14px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes rank-sink { from { transform: translateY(-14px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes rank-pop { from { transform: scale(0.85); } to { transform: scale(1); } }
```

**Checkpoint:** no unit tests cover the client; verify in Phase F.

---

## Phase E — Lobby form arrows

### Step E1 — Compute form in the lobby refresh (`server/lobby.js`)

- Add `recentGameForm` to the `require('./accounts')` destructure (line 21–28):
  ```js
  const {
    canUseSticker,
    userFromSocket,
    setAccountSticker,
    playerCardForUser,
    recentGameForm,
    isBanned,
    linkDeviceToUser,
  } = require('./accounts');
  ```
- Rework `refreshRatings(roomCode, room, names)` (~line 138) so it refreshes the OVR mini-card
  (signed-in only, unchanged) **and** form (every connected player, guests included via clientId):
  ```js
  async function refreshRatings(roomCode, room, names) {
    const targets = names.map((n) => room.players.get(n)).filter((p) => p && p.connected);
    if (!targets.length) return;
    let changed = false;
    await Promise.all(
      targets.map(async (p) => {
        if (p.signedIn && p.userId) {
          const result = await playerCardForUser(p.userId);
          const r = result && result.card && result.card.ratings;
          if (r && (!p.rating || p.rating.ovr !== r.ovr || p.rating.tier !== r.tier)) {
            p.rating = { ovr: r.ovr, tier: r.tier };
            changed = true;
          }
          const cosmetics = await ctx.store.getEquipped(p.userId);
          if (JSON.stringify(cosmetics) !== JSON.stringify(p.cosmetics || {})) {
            p.cosmetics = cosmetics;
            changed = true;
          }
        }
        const form = await recentGameForm({ userId: p.userId, clientId: p.clientId });
        if ((form || null) !== (p.form || null)) {
          p.form = form || null;
          changed = true;
        }
      })
    );
    if (changed && room.phase === 'lobby') broadcastLobby(roomCode, room);
  }
  ```
  Keep its existing callers (`join`, `resetToLobby` at line 233) as-is.
- Add a `connectedForm` helper next to `connectedRatings` (which lives at ~line 96):
  ```js
  function connectedForm(room) {
    const out = {};
    for (const [name, p] of room.players.entries()) {
      if (p.connected && p.form) out[name] = p.form;
    }
    return out;
  }
  ```

### Step E2 — Put form in the lobby payloads (`server/lobby.js`)

Add `playerForm: connectedForm(room),` to **both**:
- `broadcastLobby`'s `lobbyUpdate` object (after `playerRatings:` at line 201).
- `reconnectPayload`'s lobby-branch return object (after `playerRatings:` at line 258).

### Step E3 — Render arrows (`public/js/main.js`)

- Extend `renderLobby`'s signature (line 532) to accept form:
  ```js
  function renderLobby(players, roomHistory, playerStickers, playerSignedIn, playerRatings, playerCosmetics = {}, playerForm = {}) {
  ```
- Inside the `players.forEach((n) => {...})` loop, right after the `label` is built and appended
  (after `li.appendChild(label);` ~line 574), add:
  ```js
  const form = playerForm && playerForm[n];
  if (form === 'up' || form === 'down') {
    const arrow = document.createElement('span');
    arrow.className = `lobby-form lobby-form-${form}`;
    arrow.textContent = form === 'up' ? '▲' : '▼';
    arrow.title = form === 'up' ? 'In form' : 'Out of form';
    label.appendChild(arrow);
  }
  ```
- Thread `playerForm` through the two render call sites:
  - The join/reconnect render (~line 673): append `, res.playerForm || {}` as the last arg.
  - The `lobbyUpdate` socket handler (~line 891): add `playerForm` to the destructured payload,
    and pass `, playerForm || {}` as the last arg of the `renderLobby(...)` call (~line 895).

### Step E4 — Arrow styles (`public/style.css`)

```css
.lobby-form { margin-left: 0.3rem; font-size: 0.75em; vertical-align: middle; }
.lobby-form-up { color: #39d353; }
.lobby-form-down { color: #e5534b; }
```

**Checkpoint:** `npm test` (server still green). Client verified in Phase F.

---

## Phase F — Spec doc + end-to-end verification

### Step F1 — Write `docs/specs/game-ratings-specs.md`

Short spec (repo convention — one per feature). Cover: the 1–10 per-game rating is a pure function
of a game's recorded `details` (framework in `server/gameRatings.js`), the Bluff point table
(+0.1 survive / +0.6 correct call / −0.4 wrong call / −0.6 caught bluffing / +0.4 win), the
end-of-game showdown (`gameShowdown` event → `public/js/shared/ratingShowdown.js`), the OVR
rank-up/down rule (crossing a multiple of 10, read-only over `server/ratings.js`), and the lobby
form arrows (last 3 rated games all-positive/all-negative). Note how a new game opts in: add a
`SPECS` entry + record the detail fields + call `ctx.pushGameShowdown` at its game-over.

### Step F2 — Automated

`npm test` — full suite green (`gameRatings.test.js` + extended Bluff suite + everything else).

### Step F3 — Manual browser (use the `/verify` or `/run` skill)

Requires a signed-in player and `DATABASE_URL` for persistent numbers.
1. Create room → **Bluff** → play a full match that includes at least one **correct player bluff
   call** (cards absent) and one **caught-bluffing**. On game over, confirm: the showdown lists the
   line items (survived N rounds, called bluff right, etc.), the number ticks before → after with
   sound, and — if the signed-in player's OVR crossed a ten this match — the rank-up/down flourish
   fires.
2. Back to lobby → confirm **form arrows** appear next to players with ≥3 rated (Bluff) games and
   match the all-positive ▲ / all-negative ▼ rule; a player with <3 shows none.
3. Degradation: run once with **no `DATABASE_URL`** → finishing a Bluff match shows the normal
   standings with **no** showdown and **no** arrows, and nothing errors in the console.

---

## File-change index

**New:** `server/gameRatings.js`, `public/js/shared/ratingShowdown.js`, `tests/gameRatings.test.js`,
`docs/specs/game-ratings-specs.md`.

**Changed:** `server/games/bluff.js` (B1–B4), `tests/helpers/harness.js` (B5),
`tests/games/bluff.test.js` (B6), `server/accounts.js` (C1–C2), `server.js` (C3),
`public/index.html` (D1), `public/js/games/bluff.js` (D3), `public/style.css` (D4, E4),
`server/lobby.js` (E1–E2), `public/js/main.js` (E3).

**Never touched:** `server/ratings.js` and the OVR mini-card markup (OVR is read-only in this feature).
