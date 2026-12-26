// Draws the game's table on a full-screen canvas and runs the roll animation.
// React tells it the game state; it reports back when the dice land and when
// the roll is over. It only draws frames while something moves.

import type { PerspectiveCamera, WebGLRenderer } from "three";
import { prefersReducedMotion } from "../device.ts";
import type { GameState } from "../game.ts";
import type { Theme } from "../themes.ts";
import { COVER_MS, FIRST_IMPACT_MS, RETURN_TO_CUP_MS, ROLL_DURATION_MS, RollAnimation, UNCOVER_MS, coverPose, scenePose, type DiePose, type PileDie, type SceneInput, type ScenePose } from "./choreography.ts";
import { pickPile } from "./piles.ts";
import { CAMERA_DISTANCE, TableScene, createCamera, createRenderer, frameCamera } from "./tableScene.ts";

/** Free area for the table on the design's 390 x 844 screen, between the text and the buttons... */
const DESIGN_AREA_WIDTH = 342;
const DESIGN_AREA_HEIGHT = 476;
/** ...where the table center sits in it... */
const DESIGN_CENTER_Y = 199;
/** ...and the room the cup and the dice need above and below that center. */
const ROOM_ABOVE = 180;
const ROOM_BELOW = 155;
/** Dice slide to their new places when their number changes. */
const SLIDE_MS = 260;

export interface Layout {
  /** Size of the canvas (the whole window). */
  width: number;
  height: number;
  /** Where the cup and the dice must fit, inside the window. */
  area: { left: number; top: number; width: number; height: number };
  /** Wide screen: the cup comes from and leaves to further away. */
  wide: boolean;
}

export interface TableEvents {
  onRollFinished: () => void;
  /** Called once per roll when the dice hit the table. */
  onDiceLand: (diceCount: number) => void;
  /** The device dropped the 3D drawing (as phones do to save memory), or gave it back. */
  onDrawable: (drawable: boolean) => void;
}

export class TableRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly camera: PerspectiveCamera;
  private readonly table: TableScene;
  private state: GameState | null = null;
  private layout: Layout | null = null;
  private frame = 0;
  private landedRoll = -1;
  private finishedRoll = -1;
  private shown: ScenePose | null = null;
  private slide: { from: DiePose[]; start: number } | null = null;
  /** How the dice lie in the cup before the first shake of a game. */
  private pile: PileDie[] | null = null;
  /** The cup coming down over the dice or lifting off them. */
  private cover: { start: number; covering: boolean } | null = null;
  /** The roll being animated, made once per roll (its physics only runs forward). */
  private roll: { startedAt: number; animation: RollAnimation } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    theme: Theme,
    private readonly events: TableEvents,
  ) {
    this.renderer = createRenderer(canvas);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.camera = createCamera();
    this.table = new TableScene(theme);
    // After three.js's own listeners, which rebuild what it had on the GPU.
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onRestored);
  }

  private onLost = () => this.events.onDrawable(false);

  private onRestored = () => {
    this.redraw();
    this.events.onDrawable(true);
  };

  setLayout(layout: Layout) {
    this.layout = layout;
    this.renderer.setSize(layout.width, layout.height, false);
    const { area } = layout;
    const scale = Math.min(area.width / DESIGN_AREA_WIDTH, area.height / (ROOM_ABOVE + ROOM_BELOW));
    // Leftover height is split above and below as in the design.
    const spare = area.height - (ROOM_ABOVE + ROOM_BELOW) * scale;
    const spareAbove = (DESIGN_CENTER_Y - ROOM_ABOVE) / (DESIGN_AREA_HEIGHT - ROOM_ABOVE - ROOM_BELOW);
    frameCamera(this.camera, {
      width: layout.width,
      height: layout.height,
      centerX: area.left + area.width / 2,
      centerY: area.top + ROOM_ABOVE * scale + spare * spareAbove,
      focal: CAMERA_DISTANCE * scale,
    });
    this.redraw();
  }

  update(state: GameState) {
    const previous = this.state;
    this.state = state;
    const corrected =
      previous?.phase === "table" && state.phase === "table" && !state.covered && previous.diceCount !== state.diceCount;
    const slides =
      previous && (state.phase === "end" || previous.phase === "end" || corrected) && state.phase !== "rolling" && this.shown;
    if (slides && this.shown) this.slide = { from: this.shown.dice, start: performance.now() };
    else this.slide = null;
    const coverChanged = previous?.phase === "table" && state.phase === "table" && previous.covered !== state.covered;
    const reducedMotion = prefersReducedMotion();
    if (coverChanged && !reducedMotion) this.cover = { start: performance.now(), covering: state.covered };
    else if (state.phase !== "table") this.cover = null;
    this.redraw();
  }

  private redraw() {
    cancelAnimationFrame(this.frame);
    this.draw();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.table.dispose();
    this.renderer.resetState(); // in development, React starts another renderer on this same canvas
    this.renderer.dispose();
  }

  private draw = () => {
    this.frame = 0;
    const state = this.state;
    if (!state || !this.layout) return;
    const now = performance.now();
    let animating = false;

    let time = 0;
    if (state.phase === "rolling") {
      time = now - state.rollStartedAt - (state.fromTable ? RETURN_TO_CUP_MS : 0);
      if (time >= FIRST_IMPACT_MS && this.landedRoll !== state.rollStartedAt) {
        this.landedRoll = state.rollStartedAt;
        this.events.onDiceLand(state.diceCount);
      }
      if (time >= ROLL_DURATION_MS) {
        time = ROLL_DURATION_MS;
        if (this.finishedRoll !== state.rollStartedAt) {
          this.finishedRoll = state.rollStartedAt;
          this.events.onRollFinished();
        }
      } else {
        animating = true;
      }
    }

    const input: SceneInput = {
      phase: state.phase,
      time,
      diceCount: state.phase === "end" ? state.diceCount + state.choice : state.diceCount,
      roll: state.roll,
      previousRoll: state.previousRoll,
      covered: state.covered,
      wide: this.layout.wide,
      fromTable: state.fromTable,
    };
    if (state.phase === "ready" && this.pile?.length !== state.diceCount) this.pile = pickPile(state.diceCount);
    let covering = false;
    if (this.cover) {
      const t = now - this.cover.start;
      if (t < (this.cover.covering ? COVER_MS : UNCOVER_MS)) covering = true;
      else this.cover = null;
    }

    let pose: ScenePose;
    if (covering && this.cover) {
      pose = coverPose(input, now - this.cover.start, this.cover.covering);
      animating = true;
    } else if (state.phase === "rolling") {
      if (this.roll?.startedAt !== state.rollStartedAt) {
        // From the table the dice drop into a fresh jumbled pile; otherwise they start as shown in the cup.
        const pile = state.fromTable || !this.pile ? pickPile(state.diceCount) : this.pile;
        this.roll = { startedAt: state.rollStartedAt, animation: new RollAnimation(input, pile) };
        this.pile = null;
      }
      pose = this.roll.animation.poseAt(time);
    } else {
      pose = scenePose(input, this.pile);
    }

    if (this.slide) {
      const k = Math.min(1, (now - this.slide.start) / SLIDE_MS);
      const ease = 1 - Math.pow(1 - k, 3);
      const from = this.slide.from;
      pose.dice = pose.dice.map((die, i) =>
        from[i]
          ? { ...die, position: from[i].position.clone().lerp(die.position, ease), rotation: from[i].rotation.clone().slerp(die.rotation, ease) }
          : die,
      );
      if (k < 1) animating = true;
      else this.slide = null;
    }

    this.shown = pose;
    this.table.apply(pose, {
      covered: state.phase === "table" && state.covered && !covering,
      lyingCup: state.phase === "out",
    });
    this.renderer.render(this.table.scene, this.camera);
    if (animating) this.frame = requestAnimationFrame(this.draw);
  };
}
