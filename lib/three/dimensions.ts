// Sizes shared by the 3D scene, the animation and the physics, in pixels of
// the design's 390 x 844 screen.

import type { Quaternion, Vector3 } from "three";

export const DIE_SIZE = 78;
export const HALF_DIE = DIE_SIZE / 2;
export const CUP_HEIGHT = 200;
export const CUP_WALL = 4;
export const CUP_FLOOR = 6;
/**
 * Dice are drawn smaller while in the cup, so they have room to tumble when
 * it shakes (a real cup is far bigger than its dice). They grow back to full
 * size on the way out to the table.
 */
export const CUP_DIE_SCALE = 0.75;

export interface Pose {
  position: Vector3;
  rotation: Quaternion;
}
