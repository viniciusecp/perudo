// The three styles chosen in the design. Each one changes colors, type, table,
// cup and dice; the layout is the same for all of them.

export type ThemeId = "mono" | "glass" | "casino";

export interface UiTheme {
  font: string;
  titleFont: string;
  titleSize: number;
  titleWeight: number;
  titleTracking: string;
  /** Page background on phones (the column fills the screen). */
  background: string;
  /** Full-screen background on wide screens, behind the centered column. */
  backgroundDesktop: string;
  themeColor: string;
  text: string;
  muted: string;
  primary: string;
  primaryText: string;
  /** Strong secondary action ("Terminar rodada", "Ver meus dados"). */
  dark: string;
  darkText: string;
  /** Light secondary action ("Tampar"). */
  light: string;
  lightText: string;
  line: string;
  optionOn: string;
  optionOnText: string;
  optionBackground: string;
  optionInactive: string;
  radius: number;
  radiusSmall: number;
  buttonShadow: string;
  surfaceFilter: string;
  veil: string;
  sheet: string;
  sheetText: string;
  sheetMuted: string;
  sheetLine: string;
  sheetRadius: number;
}

export interface PickerTheme {
  font: string;
  titleFont: string;
  titleSize: number;
  titleWeight: number;
  titleTracking: string;
  background: string;
  backgroundDesktop: string;
  text: string;
  muted: string;
  card: string;
  cardFilter: string;
  cardRadius: number;
  previewRadius: number;
  cardRing: string;
  cardRingOn: string;
  accent: string;
  checkOff: string;
  checkText: string;
  primary: string;
  primaryText: string;
  buttonRadius: number;
  buttonShadow: string;
}

/** A color for a lit surface and the color it takes when facing away from the light. */
export interface Shade {
  lit: string;
  dark: string;
}

export interface TableTheme {
  shape: "disc" | "roundedSquare";
  size: number;
  cornerRadius: number;
  /** Paints the table top on a square canvas of the given size in px. */
  paintTop: (ctx: CanvasRenderingContext2D, size: number) => void;
  side: string;
  transparent: boolean;
}

export interface CupTheme {
  segments: number;
  mouth: number;
  base: number;
  /** Outer wall, top to bottom. */
  bodyTop: string;
  bodyBottom: string;
  /** Bands around the mouth, from the rim down. */
  bands: { color: string; height: number }[];
  inside: Shade;
  outerBottom: string;
  innerBottom: string;
  opacity: number;
}

export interface DiceTheme {
  face: Shade;
  opacity: number;
  cornerRadius: number;
  pip: string;
  ace: string;
  pipSize: number;
  aceSize: number;
}

/** What the online screens need besides the colors of the game screen. */
export interface RoomTheme {
  error: string;
  /** The box where the next letter goes, and the chosen style in its sheet. */
  accent: string;
  field: string;
  fieldLine: string;
  card: string;
  cardShadow: string;
  cardRadius: number;
  divider: string;
  /** A row being dragged, or whose turn it is to reveal. */
  highlight: string;
  /** Around the dice drawn flat in the reveal, and in place of one still not found. */
  dieLine: string;
  dieEmpty: string;
  /** What sweeps across "Duvidar" while it is held. */
  holdFill: string;
  /** The rest replace the game's colors where they are too faint for the small online text. */
  background?: string;
  backgroundDesktop?: string;
  muted?: string;
  sheet?: string;
  /** Behind small white text, and the focus outline. */
  primaryStrong?: string;
  focus?: string;
}

export interface Theme {
  id: ThemeId;
  name: string;
  description: string;
  previewBackground: string;
  ui: UiTheme;
  picker: PickerTheme;
  room: RoomTheme;
  shadow: string;
  table: TableTheme;
  cup: CupTheme;
  dice: DiceTheme;
}

const INTER = "var(--font-inter), system-ui, sans-serif";
const INTER_APPLE = "var(--font-inter), -apple-system, system-ui, sans-serif";
const SERIF = "var(--font-serif), Georgia, serif";

// Liquid glass surfaces (based on liqui-design).
const GLASS = "linear-gradient(135deg, rgba(255, 255, 255, 0.48), rgba(255, 255, 255, 0.14))";
const GLASS_SHADOW =
  "inset 0 1px 1px rgba(255, 255, 255, 0.85), inset 0 -1px 1px rgba(255, 255, 255, 0.28), 0 12px 30px rgba(10, 15, 40, 0.22)";
const GLASS_FILTER = "blur(18px) saturate(1.6)";

const LANDSCAPE =
  "radial-gradient(150% 34% at 18% 66%, #6F655B 0 48%, rgba(111, 101, 91, 0) 49%), radial-gradient(170% 36% at 92% 70%, #5C534B 0 47%, rgba(92, 83, 75, 0) 48%), radial-gradient(190% 44% at 40% 104%, #DCCFBC 0 60%, rgba(220, 207, 188, 0) 61%), radial-gradient(200% 40% at 90% 112%, #CBBBA5 0 58%, rgba(203, 187, 165, 0) 59%), linear-gradient(to bottom, #88AAC3 0%, #B9C0C2 30%, #E3CBB5 52%, #EBD3BD 62%)";
const LANDSCAPE_WIDE =
  "radial-gradient(40% 9% at 14% 57%, #A39C95 0 97%, rgba(163, 156, 149, 0) 100%), radial-gradient(36% 8% at 52% 56%, #9C958F 0 97%, rgba(156, 149, 143, 0) 100%), radial-gradient(42% 10% at 90% 58%, #A39C95 0 97%, rgba(163, 156, 149, 0) 100%), radial-gradient(58% 12% at 24% 64%, #74695F 0 97%, rgba(116, 105, 95, 0) 100%), radial-gradient(54% 11% at 82% 65%, #635950 0 97%, rgba(99, 89, 80, 0) 100%), radial-gradient(95% 22% at 30% 99%, #DCCFBC 0 97%, rgba(220, 207, 188, 0) 100%), radial-gradient(85% 20% at 92% 101%, #CDBDA7 0 97%, rgba(205, 189, 167, 0) 100%), linear-gradient(to bottom, #86A9C3 0%, #B4BEC3 34%, #E2CBB6 54%, #E9D3BE 70%, #DED0BD 100%)";

/** The online screens write over the hills: paler ones let the small text be read. */
function paleHills(scene: string): string {
  const pale: Record<string, string> = {
    "#6F655B": "#ADA398",
    "#5C534B": "#A89E93",
    "#A39C95": "#B5AFA9",
    "#9C958F": "#B0AAA4",
    "#74695F": "#ADA398",
    "#635950": "#A89E93",
  };
  return scene.replace(/#[0-9A-F]{6}/g, (color) => pale[color] ?? color);
}

const mono: Theme = {
  id: "mono",
  name: "Mono redondo",
  description: "Branco e preto, com o 1 em vermelho. Direto ao ponto.",
  previewBackground: "#FFFFFF",
  ui: {
    font: INTER,
    titleFont: INTER,
    titleSize: 38,
    titleWeight: 600,
    titleTracking: "-0.04em",
    background: "#FFFFFF",
    backgroundDesktop: "radial-gradient(ellipse 70% 80% at 50% 46%, #FFFFFF 45%, #F1F1F1 100%)",
    themeColor: "#FFFFFF",
    text: "#0A0A0A",
    muted: "#5C5C5C",
    primary: "#0A0A0A",
    primaryText: "#FFFFFF",
    dark: "#0A0A0A",
    darkText: "#FFFFFF",
    light: "#FFFFFF",
    lightText: "#0A0A0A",
    line: "#0A0A0A",
    optionOn: "#0A0A0A",
    optionOnText: "#FFFFFF",
    optionBackground: "#FFFFFF",
    optionInactive: "#6B6B6B",
    radius: 6,
    radiusSmall: 6,
    buttonShadow: "none",
    surfaceFilter: "none",
    veil: "rgba(0, 0, 0, 0.5)",
    sheet: "#FFFFFF",
    sheetText: "#0A0A0A",
    sheetMuted: "#4A4A4A",
    sheetLine: "#0A0A0A",
    sheetRadius: 8,
  },
  picker: {
    font: INTER,
    titleFont: INTER,
    titleSize: 38,
    titleWeight: 600,
    titleTracking: "-0.04em",
    background: "#FFFFFF",
    backgroundDesktop: "radial-gradient(ellipse 70% 80% at 50% 46%, #FFFFFF 45%, #F1F1F1 100%)",
    text: "#0A0A0A",
    muted: "#5C5C5C",
    card: "#FFFFFF",
    cardFilter: "none",
    cardRadius: 8,
    previewRadius: 4,
    cardRing: "inset 0 0 0 1.5px #D4D4D4",
    cardRingOn: "inset 0 0 0 2.5px #0A0A0A",
    accent: "#0A0A0A",
    checkOff: "#BDBDBD",
    checkText: "#FFFFFF",
    primary: "#0A0A0A",
    primaryText: "#FFFFFF",
    buttonRadius: 6,
    buttonShadow: "none",
  },
  room: {
    error: "#C01525",
    accent: "#0A0A0A",
    field: "#FFFFFF",
    fieldLine: "#8A8A8A",
    card: "#FFFFFF",
    cardShadow: "inset 0 0 0 1.5px #D4D4D4",
    cardRadius: 8,
    divider: "#E6E6E6",
    highlight: "rgba(0, 0, 0, 0.06)",
    dieLine: "#B4B4B4",
    dieEmpty: "#A6A6A6",
    holdFill: "rgba(10, 10, 10, 0.25)",
  },
  shadow: "rgba(0, 0, 0, 0.32)",
  table: {
    shape: "roundedSquare",
    size: 336,
    cornerRadius: 34,
    paintTop: (ctx, size) => {
      ctx.fillStyle = "#EDEDED";
      ctx.fillRect(0, 0, size, size);
    },
    side: "#CCCCCC",
    transparent: false,
  },
  cup: {
    segments: 40,
    mouth: 118,
    base: 96,
    bodyTop: "#1E1E1E",
    bodyBottom: "#1E1E1E",
    bands: [{ color: "#3C3C3C", height: 8 }],
    inside: { lit: "#2A2A2A", dark: "#080808" },
    outerBottom: "#1E1E1E",
    innerBottom: "#050505",
    opacity: 1,
  },
  dice: {
    face: { lit: "#FFFFFF", dark: "#B0B0B0" },
    opacity: 1,
    cornerRadius: 8,
    pip: "#0A0A0A",
    ace: "#D7192B",
    pipSize: 15,
    aceSize: 28,
  },
};

const glass: Theme = {
  id: "glass",
  name: "Vidro líquido",
  description: "Mesa, copo e dados de vidro sobre uma paisagem.",
  previewBackground: "#C9C2B8",
  ui: {
    font: INTER_APPLE,
    titleFont: INTER_APPLE,
    titleSize: 36,
    titleWeight: 700,
    titleTracking: "-0.025em",
    background: LANDSCAPE,
    backgroundDesktop: LANDSCAPE_WIDE,
    themeColor: "#88AAC3",
    text: "rgba(0, 0, 0, 0.85)",
    muted: "rgba(0, 0, 0, 0.62)",
    primary: "#0088FF",
    primaryText: "#FFFFFF",
    dark: GLASS,
    darkText: "rgba(0, 0, 0, 0.85)",
    light: GLASS,
    lightText: "rgba(0, 0, 0, 0.85)",
    line: "rgba(255, 255, 255, 0.6)",
    optionOn: "#0088FF",
    optionOnText: "#FFFFFF",
    optionBackground: GLASS,
    optionInactive: "rgba(0, 0, 0, 0.5)",
    radius: 34,
    radiusSmall: 26,
    buttonShadow: GLASS_SHADOW,
    surfaceFilter: GLASS_FILTER,
    veil: "rgba(12, 14, 28, 0.32)",
    sheet: "linear-gradient(135deg, rgba(255, 255, 255, 0.72), rgba(255, 255, 255, 0.5))",
    sheetText: "rgba(0, 0, 0, 0.85)",
    sheetMuted: "rgba(0, 0, 0, 0.66)",
    sheetLine: "rgba(0, 0, 0, 0.16)",
    sheetRadius: 36,
  },
  picker: {
    font: INTER_APPLE,
    titleFont: INTER_APPLE,
    titleSize: 36,
    titleWeight: 700,
    titleTracking: "-0.025em",
    background: LANDSCAPE,
    backgroundDesktop: LANDSCAPE_WIDE,
    text: "rgba(0, 0, 0, 0.85)",
    muted: "rgba(0, 0, 0, 0.64)",
    card: "linear-gradient(135deg, rgba(255, 255, 255, 0.68), rgba(255, 255, 255, 0.4))",
    cardFilter: GLASS_FILTER,
    cardRadius: 30,
    previewRadius: 20,
    cardRing:
      "inset 0 1px 1px rgba(255, 255, 255, 0.85), inset 0 -1px 1px rgba(255, 255, 255, 0.28), 0 12px 30px rgba(10, 15, 40, 0.18)",
    cardRingOn:
      "0 0 0 2.5px #0088FF, inset 0 1px 1px rgba(255, 255, 255, 0.85), inset 0 -1px 1px rgba(255, 255, 255, 0.28), 0 12px 30px rgba(10, 15, 40, 0.18)",
    accent: "#0088FF",
    checkOff: "rgba(0, 0, 0, 0.22)",
    checkText: "#FFFFFF",
    primary: "#0088FF",
    primaryText: "#FFFFFF",
    buttonRadius: 34,
    buttonShadow:
      "inset 0 1px 1px rgba(255, 255, 255, 0.5), 0 12px 30px rgba(10, 15, 40, 0.22), 0 2px 8px rgba(10, 15, 40, 0.12)",
  },
  room: {
    error: "#6E0712",
    accent: "#0088FF",
    field: "rgba(255, 255, 255, 0.58)",
    fieldLine: "rgba(0, 0, 0, 0.3)",
    card: "linear-gradient(135deg, rgba(255, 255, 255, 0.72), rgba(255, 255, 255, 0.5))",
    cardShadow:
      "inset 0 1px 1px rgba(255, 255, 255, 0.85), inset 0 -1px 1px rgba(255, 255, 255, 0.28), 0 12px 30px rgba(10, 15, 40, 0.18)",
    cardRadius: 26,
    divider: "rgba(0, 0, 0, 0.09)",
    highlight: "rgba(255, 255, 255, 0.45)",
    dieLine: "rgba(20, 40, 80, 0.16)",
    dieEmpty: "rgba(0, 0, 0, 0.4)",
    holdFill: "rgba(0, 136, 255, 0.35)",
    background: paleHills(LANDSCAPE),
    backgroundDesktop: paleHills(LANDSCAPE_WIDE),
    muted: "rgba(0, 0, 0, 0.68)",
    // Nearly opaque, or the blue button under a sheet shows as a blot behind its last lines.
    sheet: "linear-gradient(135deg, rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0.86))",
    primaryStrong: "#0073E0",
    focus: "#003A75",
  },
  shadow: "rgba(10, 15, 40, 0.38)",
  table: {
    shape: "disc",
    size: 520,
    cornerRadius: 0,
    paintTop: (ctx, size) => {
      const r = size / 2;
      const glow = ctx.createRadialGradient(size * 0.34, size * 0.28, 0, size * 0.34, size * 0.28, size * 0.9);
      glow.addColorStop(0, "rgba(255, 255, 255, 0.42)");
      glow.addColorStop(0.62, "rgba(255, 255, 255, 0.12)");
      glow.addColorStop(1, "rgba(255, 255, 255, 0.22)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(r, r, r, 0, Math.PI * 2);
      ctx.fill();
      // Bright inner edge at the top, as on a glass surface.
      ctx.save();
      ctx.beginPath();
      ctx.arc(r, r, r - 1.5, 0, Math.PI * 2);
      ctx.clip();
      ctx.shadowColor = "rgba(255, 255, 255, 0.85)";
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 3;
      ctx.lineWidth = 6;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.beginPath();
      ctx.arc(r, r, r + 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.beginPath();
      ctx.arc(r, r, r - 0.75, 0, Math.PI * 2);
      ctx.stroke();
    },
    side: "rgba(255, 255, 255, 0.2)",
    transparent: true,
  },
  cup: {
    segments: 36,
    mouth: 120,
    base: 104,
    bodyTop: "rgba(255, 255, 255, 0.34)",
    bodyBottom: "rgba(255, 255, 255, 0.2)",
    bands: [
      { color: "#FFFFFF", height: 4 },
      { color: "rgba(255, 255, 255, 0.55)", height: 8 },
    ],
    inside: { lit: "rgba(255, 255, 255, 0.1)", dark: "rgba(255, 255, 255, 0.1)" },
    outerBottom: "rgba(255, 255, 255, 0.32)",
    innerBottom: "rgba(255, 255, 255, 0.2)",
    opacity: 1,
  },
  dice: {
    face: { lit: "#FFFFFF", dark: "rgb(196, 206, 222)" },
    opacity: 0.74,
    cornerRadius: 14,
    pip: "rgba(0, 0, 0, 0.82)",
    ace: "#0088FF",
    pipSize: 15,
    aceSize: 28,
  },
};

const casino: Theme = {
  id: "casino",
  name: "Cassino noturno",
  description: "Feltro verde, copo de couro e dados de marfim.",
  previewBackground: "#0F1714",
  ui: {
    font: INTER,
    titleFont: SERIF,
    titleSize: 40,
    titleWeight: 400,
    titleTracking: "0",
    background: "#0F1714",
    backgroundDesktop: "radial-gradient(ellipse 48% 62% at 50% 50%, #1D3A2C 0%, #13201A 55%, #0B110E 100%)",
    themeColor: "#0F1714",
    text: "#F3EEE3",
    muted: "#A9B3AC",
    primary: "#D6B26A",
    primaryText: "#1B1307",
    dark: "#F3EEE3",
    darkText: "#0F1714",
    light: "transparent",
    lightText: "#F3EEE3",
    line: "#3B4A42",
    optionOn: "#F3EEE3",
    optionOnText: "#0F1714",
    optionBackground: "#18231E",
    optionInactive: "#7F8B84",
    radius: 16,
    radiusSmall: 14,
    buttonShadow: "none",
    surfaceFilter: "none",
    veil: "rgba(0, 0, 0, 0.6)",
    sheet: "#18231E",
    sheetText: "#F3EEE3",
    sheetMuted: "#B9C2BC",
    sheetLine: "#3B4A42",
    sheetRadius: 24,
  },
  picker: {
    font: INTER,
    titleFont: SERIF,
    titleSize: 40,
    titleWeight: 400,
    titleTracking: "0",
    background: "radial-gradient(120% 60% at 50% 28%, #18271F, #0F1714)",
    backgroundDesktop: "radial-gradient(ellipse 48% 62% at 50% 50%, #1D3A2C 0%, #13201A 55%, #0B110E 100%)",
    text: "#F3EEE3",
    muted: "#A9B3AC",
    card: "#18231E",
    cardFilter: "none",
    cardRadius: 18,
    previewRadius: 12,
    cardRing: "inset 0 0 0 1.5px #33433A",
    cardRingOn: "inset 0 0 0 2px #D6B26A, 0 0 0 4px rgba(214, 178, 106, 0.18)",
    accent: "#D6B26A",
    checkOff: "#4A5A51",
    checkText: "#1B1307",
    primary: "#D6B26A",
    primaryText: "#1B1307",
    buttonRadius: 16,
    buttonShadow: "none",
  },
  room: {
    error: "#F2A48F",
    accent: "#D6B26A",
    field: "#18231E",
    fieldLine: "#5C6D64",
    card: "#18231E",
    cardShadow: "inset 0 0 0 1.5px #33433A",
    cardRadius: 18,
    divider: "#2B3932",
    highlight: "rgba(120, 200, 160, 0.13)",
    dieLine: "transparent",
    dieEmpty: "#4A5A51",
    holdFill: "rgba(214, 178, 106, 0.35)",
  },
  shadow: "rgba(0, 8, 4, 0.85)",
  table: {
    shape: "disc",
    size: 540,
    cornerRadius: 0,
    paintTop: (ctx, size) => {
      const r = size / 2;
      const scale = size / 540;
      const rim = 16 * scale;
      // Wooden rim.
      ctx.fillStyle = "#5B3A22";
      ctx.beginPath();
      ctx.arc(r, r, r, 0, Math.PI * 2);
      ctx.fill();
      // Felt, lit from slightly above the center.
      const felt = ctx.createRadialGradient(r, size * 0.42, 0, r, size * 0.42, r * 1.1);
      felt.addColorStop(0, "#217451");
      felt.addColorStop(1, "#134330");
      ctx.fillStyle = felt;
      ctx.beginPath();
      ctx.arc(r, r, r - rim, 0, Math.PI * 2);
      ctx.fill();
      // Thin golden line inside the rim.
      ctx.strokeStyle = "rgba(214, 178, 106, 0.45)";
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.arc(r, r, r - rim - 1.5 * scale, 0, Math.PI * 2);
      ctx.stroke();
    },
    side: "#2E1C0F",
    transparent: false,
  },
  cup: {
    segments: 32,
    mouth: 120,
    base: 100,
    bodyTop: "#7A4A2A",
    bodyBottom: "#5A331B",
    bands: [
      { color: "#8F5C37", height: 15 },
      { color: "#D6B26A", height: 2 },
    ],
    inside: { lit: "rgb(74, 44, 24)", dark: "rgb(34, 18, 9)" },
    outerBottom: "#5A331B",
    innerBottom: "#24140A",
    opacity: 1,
  },
  dice: {
    face: { lit: "#FCF7EC", dark: "rgb(176, 160, 135)" },
    opacity: 1,
    cornerRadius: 8,
    pip: "#1A1A1A",
    ace: "#B8862F",
    pipSize: 15,
    aceSize: 28,
  },
};

export const THEMES: Record<ThemeId, Theme> = { mono, glass, casino };
/** Order of the cards on the style screen. */
export const THEME_ORDER: ThemeId[] = ["casino", "mono", "glass"];
export const DEFAULT_THEME: ThemeId = "casino";
