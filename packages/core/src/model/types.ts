/**
 * Document model.
 *
 * Shape follows the behaviour observed in the Canva editor: a design is an
 * ordered list of pages, each page an ordered list of elements, where array
 * order IS z-order (last = front).
 * Every element shares a common transform box so selection/resize/rotate code
 * is written once.
 */

export type ElementKind = "text" | "shape" | "image" | "line" | "frame" | "group";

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

export interface TextElement extends BaseElement {
  kind: "text";
  text: string;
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

export interface ImageElement extends BaseElement {
  kind: "image";
  src: string;
  /** object-fit style crop inside the box */
  fit: "cover" | "contain" | "fill";
  /** normalised 0..1 focal offsets used when fit=cover */
  offsetX: number;
  offsetY: number;
  filters: {
    brightness: number;
    contrast: number;
    saturate: number;
    blur: number;
    grayscale: number;
    sepia: number;
    hueRotate: number;
  };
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
}

export interface GroupElement extends BaseElement {
  kind: "group";
  childIds: string[];
}

export type AnyElement =
  | TextElement | ShapeElement | LineElement | ImageElement | FrameElement | GroupElement;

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
  colors: string[];
  fonts: { heading: string; subheading: string; body: string };
  logos: string[];
}

export type Tool =
  | "select" | "draw" | "shape" | "line" | "sticky" | "text" | "signature" | "table";
