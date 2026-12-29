# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

One player's Perudo cup on their phone, as an installable PWA with two modes. Bets are spoken at the table in both.

- **Offline**: shake, peek at the dice, cover them, and lose, keep or gain a die at the end of the round. Static pages, nothing leaves the phone, and it works without a network. The app tracks neither bets nor turns.
- **Online**: the phones of a table share a room. The server rolls the dice, reveals them after a challenge, counts them and takes the die from whoever lost. Next.js routes on Vercel, with the rooms in Redis.

`README.md` (in Portuguese) records the product decisions under "Decisões". Read them before changing behavior: several things that look like omissions are deliberate, such as no loading screen, no sound, three.js in the first download, and players not being told who still has to shake.

`GLOSSARY.md` has the names of the online mode; use them in code. `docs/adr/` has the two decisions that shaped it, and `docs/publishing.md` how it is published.

Code, file names, comments and commit messages are in English; text shown on screen is in Portuguese.

## Commands

```bash
npm run dev        # http://localhost:3000 (the service worker is not registered in dev)
npm run lint
npm test           # rules, saved game and animation (lib/**/*.test.ts)
npm run test:e2e   # starts Redis (Docker), production build, then the screens in Chrome
npm run redis      # the Redis of the online mode (Docker), for `npm run dev` and `npm start`

node --test lib/game.test.ts                                      # one file
node --test --test-name-pattern="palifico" lib/game.test.ts       # one test
npx next build && node --test --test-name-pattern="broken save" e2e/game.test.ts
```

- Tests use Node's own runner, and Node runs the TypeScript directly. There is no Jest, Vitest or Playwright Test.
- `e2e/` tests run whatever is in `.next`, so build first when not using `npm run test:e2e`. They drive the installed Google Chrome through `playwright-core` (`CHROME_PATH` overrides `/usr/bin/google-chrome`).
- The online tests need Redis running; without it `e2e/rooms.test.ts` hangs instead of failing. `startOnlineApp` (`e2e/helpers.ts`) runs two servers over one Redis behind a proxy that alternates between them, as Vercel's instances would, with short times for cutting connections and for being away.
- `next build` is what checks types; `npx tsc --noEmit` does it alone.

Because Node loads them directly, modules in `lib/` import each other with relative paths ending in `.ts`, not with `@/`, and tested code there cannot be `.tsx`. `components/`, `hooks/` and `app/` use `@/`.

## Architecture

**Pages.** The game played on the device lives in the route group `app/(local)/`: `/` is the start of both modes, `/estilo` chooses the style, before or in the middle of a game, and `/jogar` is the game (opened with nothing saved, it starts one). The online mode lives in `app/(online)/`: `/online` creates or enters a room and `/sala` is the room, from waiting to the winner. Each page only composes what is in `components/`.

Going from one mode to the other loads the page in full (`lib/loadPage.ts`), so each starts from what is saved and only one table exists at a time.

### The game on the device, and what both modes share

**State flows one way.** `lib/game.ts` is a pure reducer with all the rules. `LocalGameProvider` (`components/LocalGame.tsx`), in the layout of the group, owns that state and the chosen style and saves both on every action; pages read them with `useLocalGame`. It stays across page changes, so the game survives them even with storage blocked (unless the network fails and Next.js loads the whole page), and it is not in the root layout. A page the browser froze and shows again on going back is loaded again from the save (`reloadSavedGame`), as its game may be old. State that belongs only to a screen, such as an open sheet, stays in the component.

`AppShell` is the styled frame around every screen. `GameTable` is the table (3D canvas, flat drawing and the dice as read aloud), with the header and buttons given by `GameScreen` or, online, by `MatchScreen`.

**Pages are kept hidden.** With `cacheComponents`, Next.js keeps a page that was left, hidden, with its effects cleaned up and run again on return. `app/(local)/jogar/page.tsx` uses that moment to end a roll in progress and to give the next visit a new `GameScreen`: no sheet left open, and a new canvas.

**The roll is decided before it is animated.** `shake` carries a finished random roll; the animation only brings the dice to those faces. This is why the save happens on the shake (reloading can't roll again) and why correcting a choice changes the number of dice but never the faces. Keep randomness out of the animation's result.

**The 3D table is plain three.js, outside React.** `hooks/useTableRenderer.ts` is the only bridge: it passes game state to `TableRenderer` and gets back events (dice landed, roll finished, 3D lost or restored). Without 3D, `FlatTable` draws the table and a timer in the hook finishes the roll. Inside `lib/three/`:

- `choreography.ts` computes the pose of the cup and dice for a moment in time, without drawing. Its tests check that no die crosses another die, the cup or the table.
- `cupPhysics.ts` (cannon-es) only simulates dice jumbling inside the cup; the pour onto the table is scripted.
- `tableScene.ts` builds the meshes; `tableRenderer.ts` runs the frames, only while something moves.
- Lengths are pixels of the design's 390 x 844 screen, with design z up converted to three.js y up by `fromDesign` in `dimensions.ts`.

**Styles are data.** `lib/themes.ts` describes each of the three styles in full, from CSS colors to the 3D table, cup and dice. `components/themeVariables.ts` turns the interface part into CSS variables on `.app`, which `app/globals.css` uses; layout is the same for every style.

**Opening a saved game.** Pages are prerendered knowing nothing of what is saved, so `RESUME_SCRIPT` (`lib/savedGame.ts`, inlined by the layouts of both groups) hides them before the first paint when there is a save, and `finishResuming` shows the page again. It also sends `/` to `/sala` with a room saved, or to `/jogar` with a game saved, still hidden; `/?inicio` stays at the start. Any screen that can appear first, including `app/error.tsx`, must call `finishResuming`. When the saved format changes, bump `VERSION` in the same file; saves are validated on load and invalid ones ignored.

**Offline.** `public/sw.js` is written by hand, and lists the pages (`PAGES`): add a new one there. Pages are network first with a 2 second limit; what Next.js fetches to change pages (`rsc` requests) is never kept and fails after the same limit, so that Next.js loads the whole page instead; files named by their content are cache first; icons and the manifest are served from the cache and renewed for next time. The pages are renewed together, only after all their files are kept. `/api/` is never touched nor kept.

### The online mode

**Rules are pure, and run on the server.** `lib/online/room.ts` has the room and every rule, with no network, clock or drawing of dice of its own. An action that comes late, twice or from whoever may not do it changes nothing and is not an error. A phone never decides: it sends the tap (`PlayerAction`) and draws the view that comes back.

**What a player may know is decided in one place.** `viewFor` (`lib/online/view.ts`) turns the room into what one player receives, and nothing else may send room data to a phone. Everything the phone receives counts as public, even if no screen shows it. This includes what can be inferred: each player has a version of their own (`viewVersion`), because a shared one would tell how many have shaken. Tests in `view.test.ts` and in the browser check for leaks.

**One tap, end to end.** `useRoom` (over `RoomConnection`, `lib/online/roomConnection.ts`, which knows nothing of React) posts it to `app/api/rooms/[code]/actions`. `server/rooms.ts` applies it through `changeRoom` (`server/store.ts`): read, change, save by a Lua script only if the version is still the same, and start over if someone saved first. Saving publishes a notice; `server/hub.ts`, with one subscription per room in each instance, reads the room again, and `server/events.ts` sends each phone its view by SSE. A tap is never sent twice by the phone: when the answer is lost, a new connection tells how things are.

**Connections are short on purpose.** Vercel cuts them at 5 minutes, so the phone opens the next one before that and drops the old one only when the new one has brought a view. Presence is separate: each phone pings, and the pings of the others find out who has been silent for too long.

**The table is drawn from the view.** `lib/online/table.ts` turns views into the same `GameState` that the 3D table of the offline game draws, and keeps what belongs only to this phone, such as covered dice and the result still being read.

**Identity is a cookie.** `POST /api/key` gives the phone a random key in an HttpOnly cookie; Redis has only its hash. Creating, entering and acting accept only `application/json`, so that a form on another site cannot act for the player: keep this in any new route that changes something.

**Formats.** When the stored room changes, bump `ROOM_FORMAT` in `room.ts`: open rooms then count as closed. When what the phone keeps about its room changes, bump `ROOM_VERSION` in `savedRoom.ts`.

**Settings.** `.env.example` describes every variable, and `server/config.ts` is the only place that reads them. There are only two, `REDIS_URL` and `CRON_SECRET`, both mandatory on Vercel. The times and the key prefix are fixed in that file; only the e2e tests change them, when they start their server (`startNext`). Never log a Redis error in full: it may carry the address, with its password.

## Generated files

Do not edit these by hand; rerun the script. All but `generate-piles.ts` need Google Chrome.

| Run | After changing | Writes |
| --- | --- | --- |
| `node scripts/generate-thumbnails.mjs` | how a style looks | `public/styles/`, `lib/stylePictures.generated.ts` |
| `node scripts/generate-share-image.mjs` | the Casino style (after the thumbnails) | `app/opengraph-image.jpg` |
| `npm run redis && npx next build && node scripts/generate-screenshots.ts` | how the screens look | `docs/screenshots/` (used in `README.md`) |
| `node scripts/generate-piles.ts` | the cup's physics | `lib/three/piles.generated.ts` |
| `node scripts/generate-icons.mjs` | the icon artwork | `public/icons/`, `app/apple-icon.png` |
