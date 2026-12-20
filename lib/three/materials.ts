// Materials that reproduce the design's flat, hand-tuned lighting: a surface
// facing the light shows its "lit" color, one facing away shows its "dark"
// color, and anything in between is a straight mix of the two.

import {
  CanvasTexture,
  Color,
  ColorManagement,
  DirectionalLight,
  DoubleSide,
  FrontSide,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Side,
  type Texture,
} from "three";
import { fromDesign } from "./choreography.ts";

// Colors are used exactly as written in the design (CSS colors), so the
// renderer works without color-space conversion; see createRenderer().
ColorManagement.enabled = false;

/** Light direction from the design, in design axes. */
const LIGHT: [number, number, number] = [-0.4, 0.34, 0.85];
/** The design normalizes lighting so the table top (facing straight up) is fully lit. */
const UP_FACING = 0.85;

export function createLight(): DirectionalLight {
  // three.js divides diffuse light by π; this intensity makes an up-facing
  // surface come out at exactly its lit color.
  const light = new DirectionalLight(0xffffff, Math.PI / UP_FACING);
  light.position.copy(fromDesign(LIGHT));
  return light;
}

export interface CssColor {
  color: Color;
  alpha: number;
}

/** Parses #rgb, #rrggbb, rgb() and rgba() strings. */
export function parseColor(css: string): CssColor {
  const rgba = css.match(/rgba?\(([^)]+)\)/);
  if (rgba) {
    const [r, g, b, a = "1"] = rgba[1].split(",").map((part) => part.trim());
    return { color: new Color(+r / 255, +g / 255, +b / 255), alpha: +a };
  }
  return { color: new Color(css), alpha: 1 };
}

interface LitOptions {
  lit: string;
  dark: string;
  map?: Texture;
  side?: Side;
  opacity?: number;
}

/** A lit surface whose color goes from `dark` (facing away) to `lit` (facing the light). */
export function litMaterial({ lit, dark, map, side = FrontSide, opacity }: LitOptions): MeshLambertMaterial {
  const top = parseColor(lit);
  const bottom = parseColor(dark);
  const alpha = opacity ?? top.alpha;
  const material = new MeshLambertMaterial({ side, transparent: alpha < 1, opacity: alpha });
  if (map) {
    // The texture holds the lit colors; scale it down to the dark color in shadow.
    const ratio = (a: number, b: number) => (a > 0 ? Math.min(1, b / a) : 1);
    const shade = new Color(
      ratio(top.color.r, bottom.color.r),
      ratio(top.color.g, bottom.color.g),
      ratio(top.color.b, bottom.color.b),
    );
    material.map = map;
    material.emissiveMap = map;
    material.emissive = shade;
    material.color = new Color(1 - shade.r, 1 - shade.g, 1 - shade.b);
  } else {
    material.emissive = bottom.color.clone();
    material.color = top.color.clone().sub(bottom.color);
  }
  return material;
}

/** A lit surface that darkens to `shadeFactor` of its color when facing away. */
export function shadedMaterial(css: string, shadeFactor: number, side: Side = DoubleSide): MeshLambertMaterial {
  const { color, alpha } = parseColor(css);
  const dark = color.clone().multiplyScalar(shadeFactor);
  return litMaterial({
    lit: `rgba(${color.r * 255}, ${color.g * 255}, ${color.b * 255}, ${alpha})`,
    dark: `rgb(${dark.r * 255}, ${dark.g * 255}, ${dark.b * 255})`,
    side,
  });
}

/** An unlit surface that always shows exactly its color. */
export function flatMaterial(css: string, side: Side = FrontSide): MeshBasicMaterial {
  const { color, alpha } = parseColor(css);
  return new MeshBasicMaterial({ color, side, transparent: alpha < 1, opacity: alpha });
}

export function canvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d")!);
  return new CanvasTexture(canvas);
}
