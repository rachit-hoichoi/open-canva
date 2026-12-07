import type {
  AnyElement, Clip, DesignDoc, FrameElement, ImageElement, LineElement, Page,
  ShapeElement, ShapeKind, TextElement,
} from "./types.ts";
import { makeClip, makeTrack } from "../lib/timeline.ts";

export const uid = (p = "e") => `${p}_${Math.random().toString(36).slice(2, 10)}`;

/** Doc presets mirror the home-screen doc-type strip. */
export const PRESETS: Record<string, { label: string; w: number; h: number; video?: boolean }> = {
  presentation: { label: "Presentation (16:9)", w: 1920, h: 1080 },
  instagram: { label: "Instagram Post", w: 1080, h: 1080 },
  story: { label: "Instagram Story", w: 1080, h: 1920 },
  a4: { label: "A4 Document", w: 2480, h: 3508 },
  businessCard: { label: "Business Card (US)", w: 1050, h: 600 },
  poster: { label: "Poster", w: 1587, h: 2245 },
  flyer: { label: "Flyer", w: 1275, h: 1650 },
  youtube: { label: "YouTube Thumbnail", w: 1280, h: 720 },
  logo: { label: "Logo", w: 500, h: 500 },
  facebook: { label: "Facebook Post", w: 1200, h: 630 },
  video: { label: "Landscape Video", w: 1920, h: 1080, video: true },
  mobileVideo: { label: "Mobile Video", w: 1080, h: 1920, video: true },
  whiteboard: { label: "Whiteboard", w: 1920, h: 1080 },
  custom: { label: "Custom", w: 1200, h: 800 },
};

export function makePage(background = "#ffffff", video = false): Page {
  return {
    id: uid("p"),
    background,
    elements: [],
    ...(video ? { duration: 5 } : {}),
  };
}

export function makeDoc(presetKey = "presentation"): DesignDoc {
  const p = PRESETS[presetKey] ?? PRESETS.presentation;
  const video = !!p.video;
  const first = makePage("#ffffff", video);
  return {
    id: uid("d"),
    title: "Untitled design",
    width: p.w,
    height: p.h,
    preset: p.label,
    video,
    pages: [first],
    // A video doc always has the three observed tracks. Track 0 carries the
    // scenes (one clip per page); 1 and 2 are empty until media is dropped in.
    ...(video
      ? {
          fps: 30,
          tracks: [
            makeTrack("video", "Scenes", 0),
            makeTrack("overlay", "Media", 1),
            makeTrack("audio", "Audio", 2),
          ],
          clips: [sceneClip(first.id, 0, first.duration ?? 5, 1)],
        }
      : {}),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

/** A scene clip stands in for a page on track 0. */
export function sceneClip(pageId: string, start: number, duration: number, n: number): Clip {
  return makeClip({
    kind: "scene",
    name: `Scene ${n}`,
    pageId,
    track: 0,
    start,
    sourceDuration: 600, // a scene can be stretched; it is not real media
    inPoint: 0,
    outPoint: duration,
  });
}

const base = (x: number, y: number, w: number, h: number) => ({
  id: uid(),
  x, y, w, h,
  rotation: 0,
  opacity: 1,
});

/** The three default text styles from the Text panel. */
export type TextPreset = "heading" | "subheading" | "body";

const TEXT_PRESETS: Record<TextPreset, { text: string; size: number; weight: number }> = {
  heading: { text: "Add a heading", size: 72, weight: 700 },
  subheading: { text: "Add a subheading", size: 40, weight: 600 },
  body: { text: "Add a little bit of body text", size: 24, weight: 400 },
};

export function makeText(preset: TextPreset, x: number, y: number, fontFamily = "Inter"): TextElement {
  const p = TEXT_PRESETS[preset];
  // Width is generous so the preset text fits on one line; height follows the
  // line box. Canva sizes the inserted box to the text, then lets side handles
  // reflow it.
  const w = Math.round(p.text.length * p.size * 0.52);
  const h = Math.round(p.size * 1.25);
  return {
    ...base(x - w / 2, y - h / 2, w, h),
    kind: "text",
    text: p.text,
    fontFamily,
    fontSize: p.size,
    fontWeight: p.weight,
    italic: false,
    underline: false,
    strikethrough: false,
    color: "#111319",
    align: "center",
    lineHeight: 1.25,
    letterSpacing: 0,
    textCase: "none",
    listStyle: "none",
    effect: { type: "none" },
    curve: 0,
  };
}

export function makeShape(shape: ShapeKind, x: number, y: number, size = 240): ShapeElement {
  return {
    ...base(x - size / 2, y - size / 2, size, size),
    kind: "shape",
    shape,
    fill: "#6d4aff",
    stroke: "transparent",
    strokeWidth: 0,
    strokeStyle: "solid",
    cornerRadius: shape === "rounded" ? 24 : 0,
  };
}

export function makeLine(x: number, y: number, len = 320): LineElement {
  return {
    ...base(x - len / 2, y - 1, len, 2),
    kind: "line",
    stroke: "#111319",
    strokeWidth: 2,
    strokeStyle: "solid",
    startCap: "none",
    endCap: "none",
    lineType: "straight",
  };
}

export function makeImage(src: string, x: number, y: number, w: number, h: number): ImageElement {
  return {
    ...base(x - w / 2, y - h / 2, w, h),
    kind: "image",
    src,
    fit: "cover",
    offsetX: 0.5,
    offsetY: 0.5,
    filters: { brightness: 100, contrast: 100, saturate: 100, blur: 0, grayscale: 0, sepia: 0, hueRotate: 0 },
    cornerRadius: 0,
  };
}

export function makeFrame(shape: ShapeKind, x: number, y: number, size = 320): FrameElement {
  return {
    ...base(x - size / 2, y - size / 2, size, size),
    kind: "frame",
    shape,
    fill: "#e7e7ee",
  };
}

/** The ids plus every member of any group among them, nested groups included. */
export function expandGroups(ids: string[], els: AnyElement[]): string[] {
  const out = new Set(ids);
  for (let grew = true; grew;) {
    grew = false;
    for (const e of els) {
      if (e.kind !== "group" || !out.has(e.id)) continue;
      for (const c of e.childIds) if (!out.has(c)) { out.add(c); grew = true; }
    }
  }
  return [...out];
}

/**
 * Clone several elements at once, pointing group members and frame children
 * at the copies. Cloning one at a time left a copied group referencing the
 * ORIGINAL members, so moving or deleting the copy acted on the originals.
 * A reference to an element outside `els` is dropped.
 */
export function cloneElements(els: AnyElement[], dx = 0, dy = 0): AnyElement[] {
  const copies = els.map((e) => cloneElement(e, dx, dy));
  const fresh = new Map(els.map((e, i) => [e.id, copies[i].id]));
  return copies.map((c) =>
    c.kind === "group" ? { ...c, childIds: c.childIds.flatMap((id) => fresh.get(id) ?? []) }
    : c.kind === "frame" && c.childId ? { ...c, childId: fresh.get(c.childId) }
    : c,
  );
}

/** Deep-clone an element with a fresh id (used by Duplicate / paste). */
export function cloneElement<T extends AnyElement>(el: T, dx = 0, dy = 0): T {
  return { ...structuredClone(el), id: uid(), x: el.x + dx, y: el.y + dy } as T;
}
