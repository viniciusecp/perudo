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
  ShaderMaterial,
  Vector4,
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

const CUP_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const CUP_FRAGMENT = /* glsl */ `
  uniform sampler2D wall;
  uniform vec3 light;
  uniform vec4 insideLit;
  uniform vec4 insideDark;
  uniform float bandsStart;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorld;

  float lightOn(vec3 n) { return dot(n, light) / ${UP_FACING.toFixed(2)}; }

  void main() {
    vec3 n = normalize(vNormal);
    bool outside = dot(n, cameraPosition - vWorld) > 0.0;
    vec4 base = texture2D(wall, vUv);
    if (!outside) {
      // The inside of the cup, with the bands around the mouth showing through.
      n = -n;
      if (vUv.y < bandsStart) base = mix(insideDark, insideLit, clamp(0.35 + lightOn(n) * 0.5, 0.0, 1.0));
      gl_FragColor = base;
      return;
    }
    // Outside: a black veil on the side facing away from the light, a white
    // one on the side facing it (the design's shading of the cup).
    float k = lightOn(n) * 0.75 + 0.35;
    float veil = k < 1.0 ? min(0.55, (1.0 - k) * 0.45) : min(0.3, (k - 1.0) * 0.35);
    vec3 tone = k < 1.0 ? vec3(0.0) : vec3(1.0);
    float alpha = veil + base.a * (1.0 - veil);
    vec3 color = (tone * veil + base.rgb * base.a * (1.0 - veil)) / max(alpha, 1e-4);
    gl_FragColor = vec4(color, alpha);
  }
`;

/**
 * The cup's wall as one shell, shaded like the design: the outside shows
 * `wall` (body gradient and bands) darkened away from the light; the inside
 * shows the inside colors. Translucent walls also get more solid on their
 * shaded side, which is what makes a glass cup read as a cup.
 */
export function cupWallMaterial(wall: Texture, inside: { lit: string; dark: string }, bandsStart: number, transparent: boolean) {
  const toVector = (css: string) => {
    const { color, alpha } = parseColor(css);
    return new Vector4(color.r, color.g, color.b, alpha);
  };
  return new ShaderMaterial({
    vertexShader: CUP_VERTEX,
    fragmentShader: CUP_FRAGMENT,
    uniforms: {
      wall: { value: wall },
      light: { value: fromDesign(LIGHT) },
      insideLit: { value: toVector(inside.lit) },
      insideDark: { value: toVector(inside.dark) },
      bandsStart: { value: bandsStart },
    },
    side: DoubleSide,
    transparent,
    depthWrite: !transparent,
  });
}
