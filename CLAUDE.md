# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## What this is

One player's Perudo cup on their phone: shake, peek at the dice, cover them, and lose, keep or gain a die at the end of the round. Bets and turns are spoken at the table; the app does not track them. It is an offline-capable PWA with a single static route, no server code and no remote data.

`README.md` (in Portuguese) records the product decisions under "Decisões". Read them before changing behavior: several things that look like omissions are deliberate, such as no loading screen, no sound, and three.js in the first download.

Code, file names, comments and commit messages are in English; text shown on screen is in Portuguese.

## Commands

```bash
npm run dev        # http://localhost:3000 (the service worker is not registered in dev)
npm run lint
npm test           # rules, saved game and animation (lib/**/*.test.ts)
npm run test:e2e   # production build, then the screens in Chrome

node --test lib/game.test.ts                                      # one file
node --test --test-name-pattern="palifico" lib/game.test.ts       # one test
npx next build && node --test --test-name-pattern="broken save" e2e/game.test.ts
```

- Tests use Node's own runner, and Node runs the TypeScript directly. There is no Jest, Vitest or Playwright Test.
- `e2e/` tests run whatever is in `.next`, so build first when not using `npm run test:e2e`. They drive the installed Google Chrome through `playwright-core` (`CHROME_PATH` overrides `/usr/bin/google-chrome`).
- `next build` is what checks types; `npx tsc --noEmit` does it alone.

Because Node loads them directly, modules in `lib/` import each other with relative paths ending in `.ts`, not with `@/`, and tested code there cannot be `.tsx`. `components/`, `hooks/` and `app/` use `@/`.

## Architecture

**State flows one way.** `lib/game.ts` is a pure reducer with all the rules. `components/Perudo.tsx` owns that state and the chosen style, and saves both on every action. `GameScreen` draws the screen from it. State that belongs only to a screen, such as an open sheet, stays in the component.

**The roll is decided before it is animated.** `shake` carries a finished random roll; the animation only brings the dice to those faces. This is why the save happens on the shake (reloading can't roll again) and why correcting a choice changes the number of dice but never the faces. Keep randomness out of the animation's result.

**The 3D table is plain three.js, outside React.** `hooks/useTableRenderer.ts` is the only bridge: it passes game state to `TableRenderer` and gets back events (dice landed, roll finished, 3D lost or restored). Without 3D, `FlatTable` draws the table and a timer in the hook finishes the roll. Inside `lib/three/`:

- `choreography.ts` computes the pose of the cup and dice for a moment in time, without drawing. Its tests check that no die crosses another die, the cup or the table.
- `cupPhysics.ts` (cannon-es) only simulates dice jumbling inside the cup; the pour onto the table is scripted.
- `tableScene.ts` builds the meshes; `tableRenderer.ts` runs the frames, only while something moves.
- Lengths are pixels of the design's 390 x 844 screen, with design z up converted to three.js y up by `fromDesign` in `dimensions.ts`.

**Styles are data.** `lib/themes.ts` describes each of the three styles in full, from CSS colors to the 3D table, cup and dice. `components/themeVariables.ts` turns the interface part into CSS variables on `.app`, which `app/globals.css` uses; layout is the same for every style.

**Opening a saved game.** The page is prerendered as the style screen, so `RESUME_SCRIPT` (`lib/savedGame.ts`, inlined in `<head>`) hides it before the first paint when there is a save, and `finishResuming` shows the page again. Any screen that can appear first, including `app/error.tsx`, must call it. When the saved format changes, bump `VERSION` in the same file; saves are validated on load and invalid ones ignored.

**Offline.** `public/sw.js` is written by hand. The page is network first with a 2 second limit; files named by their content are cache first; icons and the manifest are served from the cache and renewed for next time. A new page is kept only after all its files are.

## Generated files

Do not edit these by hand; rerun the script. All but `generate-piles.ts` need Google Chrome.

| Run | After changing | Writes |
| --- | --- | --- |
| `node scripts/generate-thumbnails.mjs` | how a style looks | `public/styles/`, `lib/stylePictures.generated.ts` |
| `node scripts/generate-share-image.mjs` | the Casino style (after the thumbnails) | `app/opengraph-image.jpg` |
| `npx next build && node scripts/generate-screenshots.ts` | how the screens look | `docs/screenshots/` (used in `README.md`) |
| `node scripts/generate-piles.ts` | the cup's physics | `lib/three/piles.generated.ts` |
| `node scripts/generate-icons.mjs` | the icon artwork | `public/icons/`, `app/apple-icon.png` |
