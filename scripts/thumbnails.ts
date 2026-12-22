// Small pictures of each style's table for the style screen, drawn with the
// same 3D scene as the game. scripts/generate-thumbnails.mjs runs this and
// saves the pictures to public/styles, so the app ships them ready-made.

import { createGame } from "../lib/game.ts";
import type { Theme, ThemeId } from "../lib/themes.ts";
import { scenePose } from "../lib/three/choreography.ts";
import { CAMERA_DISTANCE, TableScene, createCamera, createRenderer, frameCamera } from "../lib/three/tableScene.ts";

/** Part of the 390 x 844 game screen shown in a thumbnail (as in the design). */
const CROP = { x: 31.6, y: 215.8, width: 294.7, height: 294.7 };

export function renderThumbnails(
  themes: Theme[],
  sizePx: number,
  type = "image/png",
): Partial<Record<ThemeId, string>> {
  const canvas = document.createElement("canvas");
  const renderer = createRenderer(canvas, true);
  renderer.setPixelRatio(1);
  renderer.setSize(sizePx, sizePx, false);
  const camera = createCamera();
  frameCamera(camera, { width: 390, height: 844, centerX: 195, centerY: 375, focal: CAMERA_DISTANCE }, CROP);

  const game = createGame();
  const pose = scenePose({
    phase: "table",
    time: 0,
    diceCount: game.diceCount,
    roll: game.roll,
    previousRoll: null,
    covered: false,
    wide: false,
  });

  const pictures: Partial<Record<ThemeId, string>> = {};
  for (const theme of themes) {
    const table = new TableScene(theme);
    table.apply(pose, { covered: false, lyingCup: false, palifico: false });
    renderer.clear();
    renderer.render(table.scene, camera);
    pictures[theme.id] = canvas.toDataURL(type, 0.92);
    table.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}
