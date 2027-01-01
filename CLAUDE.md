# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Shorot: a same-room party game web app. Players join a shared room by 4-character
code from their own phones; one game runs at a time per room, with a shared
scoreboard that persists across games. Games today: Imposter, Codenames,
10 Seconds, Menifot, Music Timeline, All-In or Fold, Mind Meld, Bluff, and
Warfront (a real-time strategy game still being built step by step from
`docs/implementation/warfront-plan.md`; its pure engine is `server/games/warfront/engine/`, driven by
a per-room `setInterval` sim loop in `server/games/warfront/loop.js` that pushes each player a fogged
`wfLive` snapshot 5×/s). Warfront is split into small single-purpose modules (server engine, server
shell, client, CSS, tests); **before touching it, open `docs/implementation/warfront-code-map.md`** to
find the 1–3 files a change needs, and keep every Warfront file at 400 lines or fewer.
Game rules/UX for each live in `docs/specs/*.md` — read the
relevant one before changing that game's logic.

## Commands

```
npm start          # node server.js — no build step, serves public/ statically
npm test           # node --test — runs the server-side unit suite in tests/ (recursively)
```

No lint command exists yet. `tests/` holds Node's built-in test runner suite
covering each game's server-side logic (one file per game under
`tests/games/`, shared ctx/socket/room fakes and an OpenAI-call mock in
`tests/helpers/harness.js`) — see "Testing" below for what it does and
doesn't cover.

Requires Node 22 (`engines` in package.json, `.nvmrc`; `sharp` needs >=18.17). Environment variables (see `.env.example`):
- `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-4o-mini`) — used for
  Imposter word/hint generation and Codenames board generation. The key also powers the
  🍑 Spanking gag's realistic bodies (`server/bodies.js`, image model `OPENAI_IMAGE_MODEL`,
  default `gpt-image-1`, quality `BODIES_QUALITY`, default `medium`): 8 poses per player
  sticker, generated once in the background and cached in `DATA_DIR/bodies`.
- `FAL_KEY` — fal.ai key for the 🧽 Go Do the Dishes gag's realistic AI video (`server/dishVideos.js`,
  model `FAL_VIDEO_MODEL`, default `wan/v2.6/image-to-video`): one ~5s clip per player sticker,
  generated in the background the first time that player is targeted and cached in
  `DATA_DIR/dishvideos`; until then (or with no key) the stick-arms animation plays.
  The 🍅 Tomato Throw gag has the same kind of clip (`server/tomatoVideos.js`, `DATA_DIR/tomatovideos`),
  played after the drawn splat lands. The 🐟 Salmon Slap gag does the same (`server/salmonVideos.js`,
  `DATA_DIR/salmonvideos`): a fish-market salmon toss, played after the drawn slap lands.
  The 🍑 Spanking gag has one too, **opt-in only** (`server/spankConsent.js`: the player turns it
  on themselves for a photo sticker they uploaded while signed in; admins can only turn it off):
  `server/spankVideos.js` first makes an opening frame with an image-edit model (`FAL_FRAME_MODEL`,
  default `fal-ai/bytedance/seedream/v4/edit`), then animates it; cached in `DATA_DIR/spankvideos`.
  The 😎 I Am Him gag has one too (`server/himVideos.js`, `DATA_DIR/himvideos`), same two-step
  frame-then-video as the Spanking: the player stands arms-crossed in front of a wall of crossed-out
  rivals, black shades drop onto their face, cocky smirk — it **replaces** the drawn "I AM HIM."
  animation when ready (the drawn one plays until then, or with no clip). The five rivals are generic,
  not the real room (the clip is cached once per sticker).
  The 🌵 Cactus Seat (`server/cactusVideos.js`, `DATA_DIR/cactusvideos`) and 🐔 Chicken Chase
  (`server/chickenVideos.js`, `DATA_DIR/chickenvideos`) gags have the same two-step clips, played after
  the drawn gag's opening.
  All share `server/gagVideos.js`. Stickers are at most 256px, so before sending one to fal it is
  upscaled (shorter side to 720px, `server/videoInput.js`, uses `sharp`); fal rejects tiny images.
  Don't reword prompts to get past fal's content check.
  `DISABLE_SPANK_GAG=true` drops the 🍑 Spanking gag from the Store catalog entirely
  (`server/store/catalog.js` filters it out, so it can't be bought and `getItem('spank')`
  returns null) — used for the Google Play build, where its photo-realistic output trips
  app-store mature-content policies. Other gags are unaffected.
- `RECAPS_ENABLED` — `true` turns on recap videos: a short video of each finished game
  (`server/recaps/`, templates in `recaps/templates/`, spec `docs/specs/recap-videos-specs.md`),
  rendered by the HyperFrames CLI in a child process and cached in `DATA_DIR/recaps` for 24 h.
  Needs Node >= 22, FFmpeg and Chromium (`deploy/recaps.Dockerfile`); otherwise it stays off by
  itself. Games opt in to a per-game highlight with an optional `recapData(room, participants)`
  hook (Imposter and 10 Seconds have one); every other game gets the generic recap.
- `DATA_DIR` — where `rooms.json` (room state snapshot), uploaded
  background images, and player-uploaded stickers (`DATA_DIR/stickers`) are persisted; point this at a mounted volume in
  production (e.g. Railway) so state survives redeploys.
- `STATS_PASSWORD` — enables the owner-only stats page at `/stats` (daily
  visitors/players/games, `server/stats.js`, persisted to `DATA_DIR/stats.json`).
  Also the owner password for `/admin`. Unset = owner login is disabled (no fallback).
- `BETTING_ENABLED` — `true` turns on coin wallets (signup/daily grants, header pill), which the Store
  (`STORE_ENABLED`) spends. `BETS_ENABLED` — betting those coins on Bluff; **off for now** by the
  owner's request (`betsEnabled()` in `server/betting.js`), coins stay. Don't set it back on unasked.
- `DATABASE_URL` — Postgres for accounts and lifetime game history
  (`server/db.js`, `server/accounts.js`, schema in `migrations/`, applied on boot).
  Optional: unset or unreachable = no accounts, games still run.
- `GOOGLE_CLIENT_ID` — enables Google sign-in and the lobby's 👤 Player Card.
  Design and setup: `docs/plans/accounts-plan.md`.
  With a database the lobby also shows the top three of last week and this week (`server/playerOfWeek.js`,
  `/api/player-of-week`, `public/js/shared/playerOfWeek.js`), worked out from recorded games on request;
  last week's best player with at least 3 games gets a `diamond` card tier (set in `accounts.js` `playerCard`).
- `SUGGESTION_REVIEW_URL`, `SUGGESTION_REVIEW_TOKEN` — send each suggestion-box message to the owner's
  Claude scheduled task, which pushes a summary, a recommendation and how often the idea was asked for before to their phone
  (`server/suggestionReview.js`; at most 10 an hour, texts only, with the latest 100 earlier messages).
  Unset = messages only go to `/admin`.
- `ADMIN_EMAILS` — comma-separated Google account emails allowed into the admin
  page at `/admin` (`server/admin.js`, `public/admin.html`); unset = no admin.
  Needs `DATABASE_URL` + `GOOGLE_CLIENT_ID` (the admin signs in like any player).
  Admins get an Admin button in the lobby and on the account page (the installed
  app has no address bar).
  Live rooms/players with kick, make-host, end-game, reset-scores and announce;
  an in-memory activity feed (`server/activity.js`, not persisted); account
  search/rename/ban/delete, device bans (enforced on `join` and Google sign-in)
  and recent game history, plus a Messages tab listing what players sent through the
  header's 💡 suggestion box (`server/suggestions.js`, `public/js/shared/suggestionBox.js`,
  stored in Postgres - needs `DATABASE_URL`), and a Reports tab for content reports: any
  player can flag another with the ⚑ control on their lobby row (`server/reports.js`,
  `/api/reports`, stored in Postgres), which the admin marks handled or deletes — the
  user-generated-content reporting path app stores require.

## Architecture

**Backend** (CommonJS, `server/`): all room state lives in-process in one
`Map` (`rooms`, in `server/roomStore.js`), keyed by room code. Every 5s it's
snapshotted to `data/rooms.json` (`server/persistence.js`) and reloaded on
boot — this is a single-process design, not built for multiple server
instances (see `docs/implementation/refactor_plan.md` §9 if that ever becomes necessary).

Each game is a self-contained module under `server/games/` implementing a
common contract (`id`, `minPlayers`/`maxPlayers`, `onChoose`,
`registerHandlers`, `reconnectPayload`, `onDisconnect`, `savedFields`, plus
optional `repairOnLoad`/`clearState`/`onReconnectBroadcast`). `server/gameRegistry.js`
wires all four into shared dispatch points (choosing a game, disconnect,
reconnect, persisted-fields list), so **adding a game is one new file
implementing the contract plus one line in `gameRegistry.js`'s `GAMES` map —
no existing game file needs to change.** The full contract shape and rationale
are documented in `docs/implementation/refactor_plan.md` §4; read that before adding or
restructuring a game module.

Room state (`createRoomState()` in `roomStore.js`) is one flat object with
every game's fields at the top level (`cnBoard`, `tsActivePlayers`, `mfHands`,
...) plus shared fields (`scoreboard`, `hostName`, `phase`) — deliberately not
namespaced per game yet. A `ctx` object (`{ rooms, roomEmit, io, getRoom,
connectedNames, scoreboardEntries, addScore, broadcastLobby, attachToRoom,
saveRoomsToDisk, recordGameResult }`) is built once in `server.js` and passed into every game
module's functions, so games never `require` the room store or lobby
directly — this avoids circular requires and keeps each game's dependencies
explicit.

`server/lobby.js` owns everything cross-game: create/join room, host
handoff, scoreboard, background image upload, back-to-lobby, and the
disconnect/reconnect socket handlers that delegate into the active game via
`gameRegistry`.

**Frontend** (`public/`): `index.html` + `style.css` + ES modules under `public/js/`
(`main.js` bootstrap/lobby, `shared/` helpers, `games/<name>.js` per game). Entry is
`<script type="module" src="js/main.js">`. Each game module exports
`init` / `applyState` (or `applyJoin`) / `stop`, matching the Menifot client pattern.

**Warfront is the exception to "one file per game"** because of its size. The server side is a folder
`server/games/warfront/` (an `index.js` implementing the contract, so `gameRegistry.js` still has
one `require`), with a pure layered engine in `engine/` (data → grid → pathing → mapgen → state →
`systems/*` → commands → sim → view) and a thin shell (handlers, loop, payloads, alerts,
battlefield/OpenAI, lifecycle). The client is `public/js/games/warfront/` (`index.js` exports
`Warfront`; shared mutable state lives in one `S` object in `store.js`), and its styles are
`public/warfront/*.css`, linked in cascade order from `index.html`. Layer rules and a "to change X,
edit Y" table: `docs/implementation/warfront-code-map.md`.

The look is the "Afterglow" theme (dark ground, glass panels, lime accent): `public/theme-afterglow.css`,
loaded after `style.css` and switched on by `<html data-theme="afterglow">` in `index.html` and
`account.html`. It overrides `style.css`'s colour tokens and restyles components with
zero-specificity `:where(...)` selectors, so it never changes ids, markup or JS. Removing the
attribute brings back the original wooden theme. Restyle a component there, not in `style.css`.
On top of Afterglow sits the "Night Arcade" skin (near-black, flat surfaces, orange accent, Inter +
Space Grotesk from `public/fonts/`): `public/theme-arcade.css`, loaded after Afterglow and switched on
by `<html data-skin="arcade">` (same `:where(...)` zero-specificity rule). It turns the lobby's game
grid into a list of same-size rows (no featured game, by the owner's request). Keep `.game-tile` at two grid
columns: `public/js/shared/fitTileNames.js` measures the last column as the name's width. Elements with
`.skin-only` (header wordmark, join headline) are hidden by `style.css` and shown only by the skin.
The skin also restyles the games (not Warfront): one graphite felt for the Bluff / All-In or Fold /
Menifot tables, Imposter's role panel, Mind Meld's timer, disabled buttons. Removing `data-skin` brings Afterglow back.
The account page and shop (`account.html`, `js/account-page.js`) have their own layout file, `public/account.css`.
**No emojis in the UI** (owner's request): every icon is a character of our own font, "Shorot Icons", built from
`tools/icons/icons.json` by `tools/icons/build.py` (how to add one: `tools/icons/README.md`). Most are glossy 3D
pictures (`tools/icons/art.json`, the owner's choice), which ignore the text colour; small controls stay flat. In client JS use
`ICON.crown` (`public/js/shared/icons.js`), in HTML `<i class="ico ico-crown" aria-hidden="true"></i>`, in CSS
`content: var(--ico-crown)`; badges and Store items carry an icon *name* (`icon: 'tomato'`) the client looks up.
Any new `font-family` stack must include `'Shorot Icons'`. `tests/icons.test.js` fails if an emoji slips in.
Comments and docs still use emojis as nicknames for the gags.
**UI copy: few words.** Use verbs, numbers and pictures; don't explain features (owner's request).

## Testing

`npm test` runs the server-side unit suite (`tests/games/*.test.js`, one file
per game, plus pure-logic tests for `pokerEval.js`/`bluffHands.js`; Warfront's tests are a folder,
`tests/games/warfront/`, with one engine test file per engine module). It drives
each game module's real `registerHandlers`/`onChoose`/etc. against a fake
`ctx`/`io`/socket (see `tests/helpers/harness.js`) — no real socket.io server,
no real OpenAI calls (mocked via `global.fetch`), no real multi-second
timers (driven with `node:test`'s `t.mock.timers` where a game schedules
one). This catches regressions in scoring, win conditions, and handler
guard clauses (host-only, phase checks, input validation) across all 8 games.

It does **not** cover the frontend (`public/js/`), the lobby/reconnect glue
in `server/lobby.js`, or persistence (`server/persistence.js`). After any
change, still manually run the affected game's full happy path in a browser:
create room → choose game → play a full round → confirm scoreboard updates →
back to lobby — plus one disconnect/reconnect mid-round, since
reconnect/persistence logic is the most likely thing to silently regress.
`docs/implementation/refactor_plan.md` §8 has more detail on what's cheapest to
unit-test if the suite grows.

`npm test` runs automatically on every push to `main` and on every PR via
GitHub Actions (`.github/workflows/test.yml`, pinned to the Node version it
was verified against - the suite uses `node:test`'s experimental
`mock.timers`, which needs Node >=20, newer than this repo's own `>=18`
app-runtime minimum).
