/**
 * Document model.
 *
 * Shape follows the behaviour observed in the Canva editor: a design is an
 * ordered list of pages, each page an ordered list of elements, where array
 * order IS z-order (last = front).
 * Every element shares a common transform box so selection/resize/rotate code
 * is written once.
 */

export type ElementKind =
  | "text" | "shape" | "image" | "line" | "frame" | "group"
  | "vector" | "table" | "chart" | "video";

/** Geometry shared by every element. Units are design px, not screen px. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** degrees, clockwise, about the box centre */
  rotation: number;
}

export interface BaseElement extends Box {
  id: string;
  kind: ElementKind;
  name?: string;
  opacity: number;
  locked?: boolean;
  hidden?: boolean;
  /** Animation preset id from the Animate panel. */
  animation?: string;
  /** When the animation runs: on entering the page, leaving it, or both. */
  animateOn?: "enter" | "exit" | "both";
  /** Opened when clicked in Present mode and in downloaded PDFs. */
  link?: string;
  flipX?: boolean;
  flipY?: boolean;
}

export type TextAlign = "left" | "center" | "right" | "justify";
export type TextCase = "none" | "upper" | "lower" | "title";
export type ListStyle = "none" | "bullet" | "number";

/** Text effects mirror the Effects panel: one style at a time, plus curve. */
export type TextEffect =
  | { type: "none" }
  | { type: "shadow"; offset: number; direction: number; blur: number; color: string; transparency: number }
  | { type: "lift"; intensity: number }
  | { type: "hollow"; thickness: number }
  | { type: "splice"; thickness: number; offset: number; direction: number; color: string }
  | { type: "outline"; thickness: number; color: string }
  | { type: "echo"; offset: number; direction: number; color: string }
  | { type: "glitch"; offset: number; direction: number }
  | { type: "neon"; intensity: number }
  | { type: "background"; roundness: number; spread: number; color: string; transparency: number };

/**
 * Styling for part of a text box. Offsets index into `text` (UTF-16 units, end
 * exclusive). Anything left undefined falls back to the box's own style, so a
 * box with no spans behaves exactly as it did before spans existed.
 */
export interface TextSpan {
  start: number;
  end: number;
  color?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  link?: string;
}
export type SpanStyle = Omit<TextSpan, "start" | "end">;

export interface TextElement extends BaseElement {
  kind: "text";
  text: string;
  spans?: TextSpan[];
  /** Box fill, e.g. a sticky note. Solid colour or CSS gradient. */
  fill?: string;
  padding?: number;
  cornerRadius?: number;
  vAlign?: "top" | "middle" | "bottom";
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  color: string;
  align: TextAlign;
  lineHeight: number;
  letterSpacing: number;
  textCase: TextCase;
  listStyle: ListStyle;
  effect: TextEffect;
  /** curve amount in degrees; 0 = straight */
  curve: number;
  /** Base writing direction for bidi (Arabic/Hebrew). Default "auto" = first strong character. */
  direction?: "ltr" | "rtl" | "auto";
}

export type ShapeKind =
  | "rect" | "rounded" | "circle" | "triangle" | "triangle-down"
  | "pentagon" | "hexagon" | "octagon" | "diamond"
  | "star5" | "star6" | "star8"
  | "arrow-right" | "arrow-left" | "arrow-up" | "arrow-down" | "arrow-both"
  | "speech" | "heart" | "cross" | "parallelogram" | "trapezoid";

export interface ShapeElement extends BaseElement {
  kind: "shape";
  shape: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeStyle: "solid" | "dashed" | "dotted";
  cornerRadius: number;
  /** drop shadow in element-local units; used by composite frame presets */
  shadow?: { dx: number; dy: number; blur: number; color: string };
}

export type LineCap = "none" | "arrow" | "dot" | "square" | "diamond";

export interface LineElement extends BaseElement {
  kind: "line";
  stroke: string;
  strokeWidth: number;
  strokeStyle: "solid" | "dashed" | "dotted";
  startCap: LineCap;
  endCap: LineCap;
  /** straight | elbow | curved — "line type" in the observed toolbar */
  lineType: "straight" | "elbow" | "curved";
}

export interface ImageFilters {
  brightness: number;
  contrast: number;
  saturate: number;
  blur: number;
  grayscale: number;
  sepia: number;
  hueRotate: number;
}

export interface CropRect { x: number; y: number; w: number; h: number }

export interface ImageElement extends BaseElement {
  kind: "image";
  src: string;
  /** object-fit style crop inside the box */
  fit: "cover" | "contain" | "fill";
  /** normalised 0..1 focal offsets used when fit=cover */
  offsetX: number;
  offsetY: number;
  filters: ImageFilters;
  /** Visible part of the source, as fractions of its width and height. */
  crop?: CropRect;
  cornerRadius: number;
  /** when the image sits inside a frame */
  frameId?: string;
}

/** A frame clips whatever image is dropped into it. */
export interface FrameElement extends BaseElement {
  kind: "frame";
  shape: ShapeKind;
  childId?: string;
  fill: string;
  /** Arbitrary clip outline (path `d` in its own `vw`×`vh` box); overrides `shape` when set. */
  clip?: { d: string; vw: number; vh: number };
}

export interface GroupElement extends BaseElement {
  kind: "group";
  childIds: string[];
}

/** One stroke or filled outline, in the vector's own coordinate space. */
export interface VectorPath {
  d: string;
  /** undefined = an outline in the element's colour, "none" = leave empty */
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  /** fill with the even-odd rule instead of nonzero (filled icons with holes) */
  evenodd?: boolean;
}

/** Freehand drawings, signatures and library graphics. */
export interface VectorElement extends BaseElement {
  kind: "vector";
  /** the coordinate space the paths are written in; stretched to the box */
  vw: number;
  vh: number;
  paths: VectorPath[];
  color: string;
  strokeWidth: number;
  /** highlighter strokes darken what is under them */
  blend?: "multiply";
}

export interface TableCell {
  text: string;
  fill?: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right";
}

export interface TableElement extends BaseElement {
  kind: "table";
  cells: TableCell[][];
  /** fractions of the width and height; each list sums to 1 */
  cols: number[];
  rows: number[];
  fontFamily: string;
  fontSize: number;
  color: string;
  fill: string;
  /** every second body row; empty string = same as `fill` */
  altFill: string;
  headerRow: boolean;
  headerFill: string;
  headerColor: string;
  borderColor: string;
  borderWidth: number;
  padding: number;
}

export type ChartType =
  | "column" | "stacked" | "bar" | "line" | "area" | "pie" | "donut" | "progress";

export interface ChartSeries { name: string; values: number[]; color: string }

export interface ChartElement extends BaseElement {
  kind: "chart";
  chart: ChartType;
  title: string;
  labels: string[];
  series: ChartSeries[];
  /** slice colours for pie, donut and progress */
  palette: string[];
  showLegend: boolean;
  showValues: boolean;
  showGrid: boolean;
  fontFamily: string;
  fontSize: number;
  color: string;
}

export interface VideoElement extends BaseElement {
  kind: "video";
  /** a URL, or "asset:<id>" for a file kept in the browser's own database */
  src: string;
  /** still frame shown when the video itself is not playing */
  poster?: string;
  /** full length of the source, seconds */
  duration: number;
  trimStart: number;
  trimEnd: number;
  volume: number; // 0..100
  muted: boolean;
  loop: boolean;
  fit: "cover" | "contain" | "fill";
  cornerRadius: number;
  filters: ImageFilters;
}

export type AnyElement =
  | TextElement | ShapeElement | LineElement | ImageElement | FrameElement | GroupElement
  | VectorElement | TableElement | ChartElement | VideoElement;

// ───────────────────────── video ─────────────────────────

/**
 * Colour grade applied to a clip. Mirrors the Adjust panel's controls and maps
 * straight onto CSS filters for preview, and onto the same values for export.
 */
export interface ColorGrade {
  brightness: number;   // 0..200, 100 = unchanged
  contrast: number;     // 0..200
  saturate: number;     // 0..200
  temperature: number;  // -100..100, warm positive
  tint: number;         // -100..100, magenta positive
  vibrance: number;     // -100..100
  blur: number;         // 0..20 px
  vignette: number;     // 0..100
  fade: number;         // 0..100, lifts the blacks
  hueRotate: number;    // 0..360
}

export const NEUTRAL_GRADE: ColorGrade = {
  brightness: 100, contrast: 100, saturate: 100,
  temperature: 0, tint: 0, vibrance: 0,
  blur: 0, vignette: 0, fade: 0, hueRotate: 0,
};

export type ClipKind = "video" | "image" | "audio" | "scene";

/**
 * One clip on the timeline.
 *
 * `start` is where it sits on the project timeline; `inPoint`/`outPoint` are
 * the trim handles into the SOURCE media. Keeping them separate is what makes
 * non-destructive trimming and splitting possible: a split produces two clips
 * sharing one source with adjacent in/out points, and trimming never discards
 * anything.
 */
export interface Clip {
  id: string;
  kind: ClipKind;
  name: string;
  /** track index, 0 = bottom */
  track: number;
  /** seconds on the project timeline */
  start: number;
  /** trim points into the source, in source seconds */
  inPoint: number;
  outPoint: number;
  /** full length of the source media, seconds */
  sourceDuration: number;
  /** 0.25 .. 4; playback rate */
  speed: number;
  volume: number;      // 0..100
  muted: boolean;
  grade: ColorGrade;
  /** media clips */
  src?: string;
  /** audio clips point at a decoded AudioAsset held outside the document */
  assetId?: string;
  /** scene clips point at a page */
  pageId?: string;
  /** seconds of cross-fade at each end */
  fadeIn: number;
  fadeOut: number;
  transitionIn?: string;
  locked?: boolean;
  hidden?: boolean;
}

/** Visible length on the timeline, after trimming and speed. */
export const clipDuration = (c: Clip): number =>
  Math.max(0.05, (c.outPoint - c.inPoint) / (c.speed || 1));

export const clipEnd = (c: Clip): number => c.start + clipDuration(c);

export interface Track {
  id: string;
  kind: "video" | "audio" | "overlay";
  name: string;
  muted: boolean;
  locked: boolean;
  hidden: boolean;
  height: number;
}

export interface Page {
  id: string;
  name?: string;
  background: string;
  elements: AnyElement[];
  /** seconds; video documents only */
  duration?: number;
  /** transition to the next page */
  transition?: string;
  hidden?: boolean;
  notes?: string;
}

export interface DesignDoc {
  id: string;
  title: string;
  /** design-space size in px for every page */
  width: number;
  height: number;
  /** the doc-type label shown in the topbar, e.g. "Business Card (US)" */
  preset: string;
  /** true for video docs: enables the timeline */
  video: boolean;
  pages: Page[];
  /** video documents: the timeline. Empty for static docs. */
  tracks?: Track[];
  clips?: Clip[];
  /** frames per second for snapping and the time display */
  fps?: number;
  createdAt: number;
  updatedAt: number;
}

/** Brand kit, backing the Brand panel. */
export interface BrandKit {
  /** absent on kits saved before there could be more than one */
  id?: string;
  name?: string;
  colors: string[];
  fonts: { heading: string; subheading: string; body: string };
  logos: string[];
}

export type Tool =
  | "select" | "draw" | "shape" | "line" | "sticky" | "text" | "signature" | "table";
