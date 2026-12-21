// The 3D objects of one style: table, cup, five dice and their soft shadows.

import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  Shape,
  ShapeGeometry,
  type Texture,
  Vector2,
  WebGLRenderer,
  LinearSRGBColorSpace,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { MAX_DICE } from "../game.ts";
import type { CupTheme, DiceTheme, TableTheme, Theme } from "../themes.ts";
import { CUP_FLOOR, CUP_HEIGHT, CUP_WALL, DIE_SIZE, type ScenePose } from "./choreography.ts";
import { canvasTexture, createLight, cupWallMaterial, flatMaterial, litMaterial, parseColor, shadedMaterial } from "./materials.ts";

const TABLE_THICKNESS = 22;
/** Cup walls darken to this share of their color when facing away from the light. */
const CUP_SHADE = 0.7;
/** The design's camera: tilted 32° from looking straight down, 1000 px away. */
const CAMERA_TILT = (32 * Math.PI) / 180;
export const CAMERA_DISTANCE = 1000;

export function createRenderer(canvas: HTMLCanvasElement, preserveDrawingBuffer = false): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

export function createCamera(): PerspectiveCamera {
  const camera = new PerspectiveCamera(40, 1, 10, 5000);
  camera.position.set(0, CAMERA_DISTANCE * Math.cos(CAMERA_TILT), CAMERA_DISTANCE * Math.sin(CAMERA_TILT));
  camera.lookAt(0, 0, 0);
  return camera;
}

/**
 * Points the camera so the table center lands on (centerX, centerY) of a
 * view of viewWidth x viewHeight px, with `focal` px of focal length (1000 at
 * the design's scale). `crop` renders only part of that view.
 */
export function frameCamera(
  camera: PerspectiveCamera,
  view: { width: number; height: number; centerX: number; centerY: number; focal: number },
  crop = { x: 0, y: 0, width: view.width, height: view.height },
) {
  const halfW = Math.max(view.centerX, view.width - view.centerX);
  const halfH = Math.max(view.centerY, view.height - view.centerY);
  camera.fov = (2 * Math.atan(halfH / view.focal) * 180) / Math.PI;
  camera.aspect = halfW / halfH;
  camera.setViewOffset(
    2 * halfW,
    2 * halfH,
    halfW - view.centerX + crop.x,
    halfH - view.centerY + crop.y,
    crop.width,
    crop.height,
  );
  camera.updateProjectionMatrix();
}

// ---- Table ----

function buildTable(theme: TableTheme): Group {
  const group = new Group();
  const size = theme.size;
  const top = canvasTexture(1024, 1024, (ctx) => {
    ctx.scale(1024 / size, 1024 / size);
    theme.paintTop(ctx, size);
  });
  const topMaterial = new MeshBasicMaterial({ map: top, transparent: true });

  let topGeometry: BufferGeometry;
  let body: BufferGeometry;
  if (theme.shape === "disc") {
    topGeometry = new CircleGeometry(size / 2, 128);
    body = new CylinderGeometry(size / 2, size / 2, TABLE_THICKNESS, 128, 1, true);
    body.translate(0, -TABLE_THICKNESS / 2, 0);
  } else {
    const shape = roundedSquare(size, theme.cornerRadius);
    topGeometry = new ShapeGeometry(shape, 24);
    // Map the square onto the whole texture.
    const uv = topGeometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) / size + 0.5, uv.getY(i) / size + 0.5);
    body = new ExtrudeGeometry(shape, { depth: TABLE_THICKNESS, bevelEnabled: false, curveSegments: 24 });
    body.rotateX(-Math.PI / 2);
    body.translate(0, -TABLE_THICKNESS, 0);
  }
  // Lay the top flat with the texture's upper edge on the far side of the table.
  topGeometry.rotateX(-Math.PI / 2);
  topGeometry.translate(0, 0.2, 0);

  const sideMaterial = flatMaterial(theme.side, DoubleSide);
  sideMaterial.depthWrite = !theme.transparent;
  group.add(new Mesh(body, sideMaterial));
  const topMesh = new Mesh(topGeometry, topMaterial);
  topMesh.renderOrder = 1;
  group.add(topMesh);
  return group;
}

function roundedSquare(size: number, radius: number): Shape {
  const h = size / 2;
  const shape = new Shape();
  shape.moveTo(-h + radius, -h);
  shape.lineTo(h - radius, -h);
  shape.quadraticCurveTo(h, -h, h, -h + radius);
  shape.lineTo(h, h - radius);
  shape.quadraticCurveTo(h, h, h - radius, h);
  shape.lineTo(-h + radius, h);
  shape.quadraticCurveTo(-h, h, -h, h - radius);
  shape.lineTo(-h, -h + radius);
  shape.quadraticCurveTo(-h, -h, -h + radius, -h);
  return shape;
}

// ---- Cup: a hollow truncated cone, mouth up, centered on its middle ----

function buildCup(theme: CupTheme): Group {
  const group = new Group();
  const H = CUP_HEIGHT;
  const radiusAt = (y: number) => theme.base + ((theme.mouth - theme.base) * (y + H / 2)) / H;
  const lathe = (from: number, to: number) =>
    new LatheGeometry([new Vector2(radiusAt(from), from), new Vector2(radiusAt(to), to)], theme.segments);
  const transparent = parseColor(theme.bodyTop).alpha < 1;

  // One shell for the wall: body gradient with the bands at the top (v = 1 is the rim).
  const bandsHeight = theme.bands.reduce((sum, band) => sum + band.height, 0);
  const size = 512;
  const wall = canvasTexture(4, size, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, theme.bodyTop);
    g.addColorStop(1, theme.bodyBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, size);
    let y = 0;
    for (const band of theme.bands) {
      const h = (band.height / H) * size;
      ctx.clearRect(0, y, 4, h);
      ctx.fillStyle = band.color;
      ctx.fillRect(0, y, 4, h);
      y += h;
    }
  });
  const shell = new Mesh(lathe(-H / 2, H / 2), cupWallMaterial(wall, theme.inside, 1 - bandsHeight / H, transparent));
  shell.renderOrder = 3;
  group.add(shell);

  // Rim and both floors.
  const rim = new RingGeometry(theme.mouth - CUP_WALL, theme.mouth, theme.segments);
  rim.rotateX(-Math.PI / 2);
  rim.translate(0, H / 2, 0);
  add(group, rim, flatMaterial(theme.bands[0]?.color ?? theme.bodyTop, DoubleSide), transparent);

  const innerFloor = new CircleGeometry(theme.base - CUP_WALL, theme.segments);
  innerFloor.rotateX(-Math.PI / 2);
  innerFloor.translate(0, -H / 2 + CUP_FLOOR, 0);
  add(group, innerFloor, flatMaterial(theme.innerBottom), transparent);

  const outerFloor = new CircleGeometry(theme.base, theme.segments);
  outerFloor.rotateX(Math.PI / 2);
  outerFloor.translate(0, -H / 2, 0);
  add(group, outerFloor, shadedMaterial(theme.outerBottom, CUP_SHADE, DoubleSide), transparent);
  return group;
}

function add(group: Group, geometry: BufferGeometry, material: Material, transparent: boolean) {
  if (transparent) {
    material.transparent = true;
    material.depthWrite = false;
  }
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 3;
  group.add(mesh);
}

// ---- Dice ----

// Pip centers on a 78 px face, as in the design.
const A = 19 / 78;
const B = 39 / 78;
const C = 59 / 78;
const PIPS: Record<number, [number, number][]> = {
  1: [[B, B]],
  2: [[C, A], [A, C]],
  3: [[C, A], [B, B], [A, C]],
  4: [[A, A], [C, A], [A, C], [C, C]],
  5: [[A, A], [C, A], [B, B], [A, C], [C, C]],
  6: [[A, A], [C, A], [A, B], [C, B], [A, C], [C, C]],
};
/** Face values in the order of a box geometry's sides: +x, -x, +y, -y, +z, -z. */
const FACE_ORDER = [2, 5, 1, 6, 4, 3];
const ACE_SLOT = FACE_ORDER.indexOf(1);

function faceTexture(value: number, theme: DiceTheme, highlightAce: boolean): Texture {
  const size = 256;
  const texture = canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = theme.face.lit;
    ctx.fillRect(0, 0, size, size);
    const diameter = ((value === 1 ? theme.aceSize : theme.pipSize) / DIE_SIZE) * size;
    ctx.fillStyle = value === 1 && highlightAce ? theme.ace : theme.pip;
    for (const [x, y] of PIPS[value]) {
      ctx.beginPath();
      ctx.arc(x * size, y * size, diameter / 2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  texture.anisotropy = 8;
  return texture;
}

interface DiceMaterials {
  faces: Material[];
  plainAce: Material;
}

function buildDiceMaterials(theme: DiceTheme): DiceMaterials {
  const make = (value: number, highlightAce = true) =>
    litMaterial({
      lit: theme.face.lit,
      dark: theme.face.dark,
      map: faceTexture(value, theme, highlightAce),
      opacity: theme.opacity,
    });
  // Translucent dice show their far faces (and pips) through the near ones, as in the design.
  const translucent = theme.opacity < 1;
  const faces = FACE_ORDER.map((value) => make(value));
  const plainAce = make(1, false);
  for (const material of [...faces, plainAce]) {
    material.transparent = translucent;
    if (translucent) material.side = DoubleSide;
  }
  return { faces, plainAce };
}

// ---- Soft shadows (as in the design: blurred blobs under each object) ----

function shadowTexture(): Texture {
  // Used as an alpha map, which reads the green channel: white is opaque, black clear.
  return canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0.35, "#FFFFFF");
    g.addColorStop(1, "#000000");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

class Blob {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly alpha: number;

  constructor(texture: Texture, color: string, height: number) {
    const { color: c, alpha } = parseColor(color);
    this.alpha = alpha;
    const geometry = new PlaneGeometry(200, 200);
    geometry.rotateX(-Math.PI / 2);
    this.mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({ color: c, alphaMap: texture, transparent: true, depthWrite: false }),
    );
    this.mesh.position.y = height;
    this.mesh.renderOrder = 2;
  }

  place(x: number, z: number, scale: number, opacity: number) {
    this.mesh.visible = opacity > 0;
    this.mesh.position.x = x;
    this.mesh.position.z = z;
    this.mesh.scale.set(scale, 1, scale);
    this.mesh.material.opacity = Math.max(0, Math.min(1, opacity)) * this.alpha;
  }

  hide() {
    this.mesh.visible = false;
  }
}

// ---- The whole scene ----

export class TableScene {
  readonly scene = new Scene();
  private readonly cup: Group;
  private readonly dice: Mesh[] = [];
  private readonly diceShadows: Blob[] = [];
  private readonly cupShadow: Blob;
  private readonly diceMaterials: DiceMaterials;
  /** Dice under a see-through cup are faded out, so covered dice stay hidden. */
  private readonly seeThroughCup: boolean;
  private readonly diceOpacity: number;

  constructor(theme: Theme) {
    this.seeThroughCup = parseColor(theme.cup.bodyTop).alpha < 1;
    this.diceOpacity = theme.dice.opacity;
    this.scene.add(createLight());
    this.scene.add(buildTable(theme.table));

    this.cup = buildCup(theme.cup);
    this.scene.add(this.cup);

    this.diceMaterials = buildDiceMaterials(theme.dice);
    const geometry = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, 4, theme.dice.cornerRadius);
    const blobTexture = shadowTexture();
    for (let i = 0; i < MAX_DICE; i += 1) {
      const die = new Mesh(geometry, [...this.diceMaterials.faces]);
      die.renderOrder = 4;
      this.dice.push(die);
      this.scene.add(die);
      const shadow = new Blob(blobTexture, theme.shadow, 0.6 + i * 0.1);
      this.diceShadows.push(shadow);
      this.scene.add(shadow.mesh);
    }
    this.cupShadow = new Blob(blobTexture, theme.shadow, 1.4);
    this.scene.add(this.cupShadow.mesh);
  }

  /** Moves everything to a pose. `palifico` removes the highlight from the 1. */
  apply(pose: ScenePose, options: { covered: boolean; lyingCup: boolean; palifico: boolean }) {
    const ace = options.palifico ? this.diceMaterials.plainAce : this.diceMaterials.faces[ACE_SLOT];
    if (this.seeThroughCup) {
      const fade = pose.diceOpacity ?? 1;
      for (const material of [...this.diceMaterials.faces, this.diceMaterials.plainAce]) {
        if (fade < 1 && !material.transparent) {
          material.transparent = true;
          material.needsUpdate = true;
        }
        material.opacity = this.diceOpacity * fade;
      }
    }
    this.dice.forEach((die, i) => {
      const p = pose.dice[i];
      const shadow = this.diceShadows[i];
      if (!p || options.covered) {
        die.visible = false;
        shadow.hide();
        return;
      }
      die.visible = true;
      die.position.copy(p.position);
      die.quaternion.copy(p.rotation);
      die.scale.setScalar(p.scale);
      (die.material as Material[])[ACE_SLOT] = ace;
      if (p.lift < 150) shadow.place(p.position.x + 5, p.position.z + 8, (0.66 + p.lift / 400) * p.scale, 1 - p.lift / 190);
      else shadow.hide();
    });

    if (pose.cup) {
      this.cup.visible = true;
      this.cup.position.copy(pose.cup.position);
      this.cup.quaternion.copy(pose.cup.rotation);
      const height = pose.cup.position.y;
      this.cupShadow.place(
        pose.cup.position.x + 10,
        pose.cup.position.z + 14,
        options.lyingCup ? 1.35 : 1.45,
        Math.max(0.25, 1 - Math.max(0, height - 105) / 110),
      );
    } else {
      this.cup.visible = false;
      this.cupShadow.hide();
    }
  }

  dispose() {
    this.scene.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          for (const value of Object.values(material)) if (value && (value as Texture).isTexture) (value as Texture).dispose();
          material.dispose();
        }
      }
    });
    this.diceMaterials.plainAce.dispose();
  }
}

