import { create } from "zustand";
import type { AnyElement, AudioAsset, BrandKit, Clip, ColorGrade, DesignDoc, Page, Tool } from "@open-canva/core";
import { cloneElements, expandGroups, makeDoc, makePage, sceneClip, uid, unionBox } from "@open-canva/core";
import { clipDuration } from "@open-canva/core";
import { rippleDelete, splitClip, trimClip } from "@open-canva/core";
import { audioDuration, clipUid, loopToFill, makeClip, makeTrack, projectDuration } from "@open-canva/core";

/** Panels that the left rail can open, in observed order. */
export type RailTab =
  | "templates" | "elements" | "text" | "brand" | "uploads" | "audio"
  | "tools" | "projects" | "apps" | "magic";

/** Right-side overlay panels opened from the contextual toolbar. */
export type SidePanel = null | "position" | "effects" | "animate" | "transparency" | "filters" | "adjust";

export interface Upload { id: string; name: string; src: string; w: number; h: number; kind: "image" | "video" }

interface Snapshot { doc: DesignDoc; pageIndex: number; selection: string[] }

interface EditorState {
  doc: DesignDoc;
  pageIndex: number;
  selection: string[];
  editingTextId: string | null;

  // viewport
  zoom: number;
  /** pan offset in screen px */
  panX: number;
  panY: number;
  fitRequested: number;

  // chrome
  rail: RailTab | null;
  sidePanel: SidePanel;
  tool: Tool;
  showPages: boolean;
  showRulers: boolean;
  showGuides: boolean;
  dark: boolean;

  uploads: Upload[];
  brand: BrandKit;

  /**
   * Decoded audio the document references.
   *
   * Kept beside the doc rather than inside it: the peaks are a derived
   * display cache, and a 10-minute track's worth would bloat every autosave.
   * The doc stores the data: URL; the peaks are rebuilt on load.
   */
  audioAssets: AudioAsset[];
  /** master output gain, 0..1 — the timeline's own mute */
  masterVolume: number;

  /**
   * Save state, owned here rather than by the TopBar.
   *
   * It was local component state, which meant only the title field could mark
   * the document dirty and only an explicit File → Save could mark it clean:
   * a canvas edit left the badge reading "All changes saved" forever, and a
   * title edit left it stuck on "Unsaved changes" even after the autosave had
   * written. Every writer now goes through `markDirty` / `markSaved`.
   */
  dirty: boolean;
  saveError: string | null;

  // timeline (video docs)
  /** playhead position in seconds */
  playhead: number;
  playing: boolean;
  selectedClipId: string | null;
  /** timeline horizontal scale, px per second */
  timelineScale: number;

  // history
  past: Snapshot[];
  future: Snapshot[];

  // ——— derived helpers ———
  page: () => Page;
  selected: () => AnyElement[];

  // ——— commands ———
  commit: () => void;
  undo: () => void;
  redo: () => void;

  setDoc: (d: DesignDoc) => void;
  newDoc: (presetKey: string) => void;
  setTitle: (t: string) => void;

  setPageIndex: (i: number) => void;
  addPage: (at?: number) => void;
  duplicatePage: (i: number) => void;
  deletePage: (i: number) => void;
  movePage: (from: number, to: number) => void;
  setPageBackground: (c: string) => void;

  addElement: (el: AnyElement) => void;
  updateElement: (id: string, patch: Partial<AnyElement>, transient?: boolean) => void;
  updateSelected: (patch: Partial<AnyElement>, transient?: boolean) => void;
  removeSelected: () => void;
  duplicateSelected: () => void;
  select: (ids: string[]) => void;
  selectAll: () => void;
  toggleSelect: (id: string) => void;
  clearSelection: () => void;
  setEditingText: (id: string | null) => void;

  // z-order
  bringForward: () => void;
  sendBackward: () => void;
  bringToFront: () => void;
  sendToBack: () => void;
  alignSelection: (how: "left" | "center" | "right" | "top" | "middle" | "bottom") => void;

  // grouping
  groupSelection: () => void;
  ungroupSelection: () => void;

  // viewport
  setZoom: (z: number) => void;
  zoomBy: (f: number) => void;
  setPan: (x: number, y: number) => void;
  requestFit: () => void;

  // chrome
  setRail: (t: RailTab | null) => void;
  setSidePanel: (p: SidePanel) => void;
  setTool: (t: Tool) => void;
  toggleDark: () => void;
  set: (patch: Partial<EditorState>) => void;

  addUpload: (u: Upload) => void;
  setBrand: (b: Partial<BrandKit>) => void;

  // ——— timeline ———
  clips: () => Clip[];
  selectedClip: () => Clip | null;
  setPlayhead: (t: number) => void;
  setPlaying: (p: boolean) => void;
  selectClip: (id: string | null) => void;
  setTimelineScale: (s: number) => void;
  addClip: (c: Clip) => void;
  updateClip: (id: string, patch: Partial<Clip>, transient?: boolean) => void;
  setClips: (clips: Clip[], transient?: boolean) => void;
  trimClipEdge: (id: string, edge: "in" | "out", delta: number, transient?: boolean) => void;
  splitAtPlayhead: () => void;
  deleteClip: (id: string, ripple?: boolean) => void;
  duplicateClip: (id: string) => void;
  setGrade: (id: string, patch: Partial<ColorGrade>, transient?: boolean) => void;
  /** keep track-0 scene clips in step with the page list */
  syncSceneClips: () => void;
  /** give a video document its tracks, if a resize left it without any */
  ensureTimeline: () => void;

  markDirty: () => void;
  markSaved: (error?: string | null) => void;

  // ——— audio ———
  addAudioAsset: (a: AudioAsset) => void;
  removeAudioAsset: (id: string) => void;
  /** place an asset on the audio track at `at` seconds (default: the playhead) */
  addAudioClip: (asset: AudioAsset, at?: number) => Clip;
  /** repeat or truncate a clip so it covers the whole project */
  matchAudioToProject: (clipId: string) => void;
  setMasterVolume: (v: number) => void;
  /** the asset a clip's audio comes from, if any */
  assetForClip: (clip: Clip) => AudioAsset | undefined;
}

const HISTORY_LIMIT = 80;

const snap = (s: EditorState): Snapshot => ({
  doc: structuredClone(s.doc),
  pageIndex: s.pageIndex,
  selection: [...s.selection],
});

/** Keep only the ids that still exist on the restored page. */
const liveSelection = (ids: string[], snapshot: Snapshot): string[] => {
  const page = snapshot.doc.pages[Math.min(snapshot.pageIndex, snapshot.doc.pages.length - 1)];
  if (!page) return [];
  const present = new Set(page.elements.map((e) => e.id));
  return ids.filter((id) => present.has(id));
};

export const useEditor = create<EditorState>((set, get) => ({
  doc: makeDoc("presentation"),
  pageIndex: 0,
  selection: [],
  editingTextId: null,

  zoom: 1,
  panX: 0,
  panY: 0,
  fitRequested: 0,

  rail: "templates",
  sidePanel: null,
  tool: "select",
  showPages: true,
  showRulers: false,
  showGuides: true,
  dark: false,

  uploads: [],
  brand: {
    colors: ["#6d4aff", "#111319", "#f5f5f7", "#12a150", "#e5484d"],
    fonts: { heading: "Playfair Display", subheading: "Inter", body: "Inter" },
    logos: [],
  },

  audioAssets: [],
  masterVolume: 1,
  dirty: false,
  saveError: null,

  playhead: 0,
  playing: false,
  selectedClipId: null,
  timelineScale: 24,

  past: [],
  future: [],

  page: () => {
    const s = get();
    return s.doc.pages[s.pageIndex] ?? s.doc.pages[0];
  },
  selected: () => {
    const s = get();
    const ids = new Set(s.selection);
    return s.page().elements.filter((e) => ids.has(e.id));
  },

  /** Push the current doc onto the undo stack. Call BEFORE mutating. */
  /**
   * Push an undo entry. Every mutation that is worth undoing passes through
   * here, which makes it the one honest place to mark the document dirty —
   * the save badge would otherwise only ever notice title edits.
   */
  commit: () => {
    const s = get();
    set({
      past: [...s.past, snap(s)].slice(-HISTORY_LIMIT),
      future: [],
      dirty: true,
    });
  },

  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    // Canva keeps the element selected across an undo of a property change, so
    // restore the snapshot's own selection and fall back to whatever of the
    // current selection survives.
    const sel = liveSelection(prev.selection, prev);
    set({
      doc: prev.doc,
      pageIndex: Math.min(prev.pageIndex, prev.doc.pages.length - 1),
      past: s.past.slice(0, -1),
      future: [snap(s), ...s.future].slice(0, HISTORY_LIMIT),
      selection: sel.length ? sel : liveSelection(s.selection, prev),
      editingTextId: null,
    });
  },

  redo: () => {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    const sel = liveSelection(next.selection, next);
    set({
      doc: next.doc,
      pageIndex: Math.min(next.pageIndex, next.doc.pages.length - 1),
      past: [...s.past, snap(s)].slice(-HISTORY_LIMIT),
      future: s.future.slice(1),
      selection: sel.length ? sel : liveSelection(s.selection, next),
      editingTextId: null,
    });
  },

  /**
   * Adopt a document from outside: a restored autosave or an imported JSON
   * file.
   *
   * Repaired on the way in rather than guarded at every read. A document with
   * no `pages` array — an older save, a hand-edited file, a truncated import —
   * made `doc.pages[pageIndex]` undefined and crashed the canvas on
   * `page.elements`, white-screening the editor with no way back. One page is
   * the minimum a design can be.
   */
  setDoc: (d) => {
    const pages = Array.isArray(d.pages) && d.pages.length ? d.pages : [makePage()];
    const doc: DesignDoc = {
      ...d,
      pages,
      // An element list is assumed to exist everywhere downstream.
      ...(pages.some((p) => !Array.isArray(p.elements))
        ? { pages: pages.map((p) => (Array.isArray(p.elements) ? p : { ...p, elements: [] })) }
        : {}),
    };
    set({ doc, pageIndex: 0, selection: [], past: [], future: [] });
  },

  newDoc: (presetKey) => {
    set({ doc: makeDoc(presetKey), pageIndex: 0, selection: [], past: [], future: [], fitRequested: Date.now() });
  },

  setTitle: (t) => set((s) => ({ doc: { ...s.doc, title: t, updatedAt: Date.now() } })),

  setPageIndex: (i) =>
    set((s) => ({ pageIndex: Math.max(0, Math.min(i, s.doc.pages.length - 1)), selection: [], editingTextId: null })),

  addPage: (at) => {
    const s = get();
    s.commit();
    const i = at ?? s.pageIndex + 1;
    const pages = [...s.doc.pages];
    pages.splice(i, 0, makePage("#ffffff", s.doc.video));
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, pageIndex: i, selection: [] });
    get().syncSceneClips();
  },

  duplicatePage: (i) => {
    const s = get();
    s.commit();
    const src = s.doc.pages[i];
    const copy: Page = {
      ...structuredClone(src),
      id: uid("p"),
      elements: cloneElements(src.elements),
    };
    const pages = [...s.doc.pages];
    pages.splice(i + 1, 0, copy);
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, pageIndex: i + 1, selection: [] });
    get().syncSceneClips();
  },

  deletePage: (i) => {
    const s = get();
    if (s.doc.pages.length <= 1) return;
    s.commit();
    const pages = s.doc.pages.filter((_, k) => k !== i);
    set({
      doc: { ...s.doc, pages, updatedAt: Date.now() },
      pageIndex: Math.max(0, Math.min(s.pageIndex, pages.length - 1)),
      selection: [],
    });
    get().syncSceneClips();
  },

  movePage: (from, to) => {
    const s = get();
    s.commit();
    const pages = [...s.doc.pages];
    const [m] = pages.splice(from, 1);
    pages.splice(to, 0, m);
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, pageIndex: to });
    get().syncSceneClips();
  },

  setPageBackground: (c) => {
    const s = get();
    s.commit();
    const pages = s.doc.pages.map((p, i) => (i === s.pageIndex ? { ...p, background: c } : p));
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() } });
  },

  addElement: (el) => {
    const s = get();
    s.commit();
    const page = s.doc.pages[s.pageIndex];

    /*
     * Offset each new element that would land exactly on an existing one.
     *
     * Everything added from a panel is centred, so adding three shapes in a
     * row stacked them perfectly and looked as though only one had appeared.
     * Cascading by 16px is what a window manager does, and for the same
     * reason: you have to be able to see that there is more than one.
     */
    let placed = el;
    if (page) {
      let guard = 0;
      while (
        guard++ < 24 &&
        page.elements.some((o) => Math.abs(o.x - placed.x) < 1 && Math.abs(o.y - placed.y) < 1)
      ) {
        placed = { ...placed, x: placed.x + 16, y: placed.y + 16 };
      }
    }

    const pages = s.doc.pages.map((p, i) =>
      i === s.pageIndex ? { ...p, elements: [...p.elements, placed] } : p,
    );
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, selection: [placed.id], rail: s.rail });
  },

  /**
   * transient=true skips history — used during a drag, where only the final
   * mouseup should produce one undo entry.
   */
  updateElement: (id, patch, transient = false) => {
    const s = get();
    if (!transient) s.commit();
    const pages = s.doc.pages.map((p, i) =>
      i === s.pageIndex
        ? { ...p, elements: p.elements.map((e) => (e.id === id ? ({ ...e, ...patch } as AnyElement) : e)) }
        : p,
    );
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() } });
  },

  updateSelected: (patch, transient = false) => {
    const s = get();
    if (!s.selection.length) return;
    if (!transient) s.commit();
    // a group's members take the edit too: the group itself is never drawn
    const ids = new Set(expandGroups(s.selection, s.page().elements));
    const pages = s.doc.pages.map((p, i) =>
      i === s.pageIndex
        ? { ...p, elements: p.elements.map((e) => (ids.has(e.id) ? ({ ...e, ...patch } as AnyElement) : e)) }
        : p,
    );
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() } });
  },

  removeSelected: () => {
    const s = get();
    // a group goes with its members; locked elements stay put
    const els = s.page().elements;
    const unlocked = (id: string) => !els.find((e) => e.id === id)?.locked;
    const ids = new Set(expandGroups(s.selection.filter(unlocked), els).filter(unlocked));
    if (!ids.size) return;
    s.commit();
    const pages = s.doc.pages.map((p, i) =>
      i === s.pageIndex ? { ...p, elements: p.elements.filter((e) => !ids.has(e.id)) } : p,
    );
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, selection: [], editingTextId: null });
  },

  duplicateSelected: () => {
    const s = get();
    if (!s.selection.length) return;
    s.commit();
    // copy group members too, and point the group copy at the member copies
    const ids = new Set(expandGroups(s.selection, s.page().elements));
    const sel = new Set(s.selection);
    const originals = s.page().elements.filter((e) => ids.has(e.id));
    const copies = cloneElements(originals, 16, 16);
    const pages = s.doc.pages.map((p, i) => (i === s.pageIndex ? { ...p, elements: [...p.elements, ...copies] } : p));
    set({
      doc: { ...s.doc, pages, updatedAt: Date.now() },
      selection: copies.filter((_, i) => sel.has(originals[i].id)).map((c) => c.id),
    });
  },

  select: (ids) => set({ selection: ids, editingTextId: null }),
  selectAll: () => set((s) => ({ selection: s.page().elements.filter((e) => !e.locked).map((e) => e.id) })),
  toggleSelect: (id) =>
    set((s) => ({
      selection: s.selection.includes(id) ? s.selection.filter((x) => x !== id) : [...s.selection, id],
    })),
  clearSelection: () => set({ selection: [], editingTextId: null, sidePanel: null }),
  setEditingText: (id) => set({ editingTextId: id }),

  bringForward: () => reorder(get, set, "forward"),
  sendBackward: () => reorder(get, set, "backward"),
  bringToFront: () => reorder(get, set, "front"),
  sendToBack: () => reorder(get, set, "back"),

  /**
   * Align each selected unit — an element, or a group's members as one body —
   * by its VISIBLE bounds. Patching raw x/y pushed rotated elements past the
   * page edge and left groups untouched. Locked units stay put.
   */
  alignSelection: (how) => {
    const s = get();
    const els = s.page().elements;
    const W = s.doc.width, H = s.doc.height;
    const moves = new Map<string, { dx: number; dy: number }>();
    for (const id of s.selection) {
      const all = expandGroups([id], els);
      const unit = els.filter((e) => all.includes(e.id) && e.kind !== "group");
      const b = unionBox(unit);
      if (!b || els.some((e) => all.includes(e.id) && e.locked)) continue;
      const dx = how === "left" ? -b.x : how === "center" ? (W - b.w) / 2 - b.x : how === "right" ? W - b.w - b.x : 0;
      const dy = how === "top" ? -b.y : how === "middle" ? (H - b.h) / 2 - b.y : how === "bottom" ? H - b.h - b.y : 0;
      for (const e of unit) moves.set(e.id, { dx, dy });
    }
    if (!moves.size) return;
    s.commit();
    const pages = s.doc.pages.map((p, i) =>
      i === s.pageIndex
        ? {
            ...p,
            elements: p.elements.map((e) => {
              const m = moves.get(e.id);
              return m ? ({ ...e, x: e.x + m.dx, y: e.y + m.dy } as AnyElement) : e;
            }),
          }
        : p,
    );
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() } });
  },

  groupSelection: () => {
    const s = get();
    if (s.selection.length < 2) return;
    s.commit();
    const sel = s.selected();
    const x = Math.min(...sel.map((e) => e.x));
    const y = Math.min(...sel.map((e) => e.y));
    const x2 = Math.max(...sel.map((e) => e.x + e.w));
    const y2 = Math.max(...sel.map((e) => e.y + e.h));
    const g: AnyElement = {
      id: uid("g"), kind: "group", x, y, w: x2 - x, h: y2 - y, rotation: 0, opacity: 1,
      childIds: sel.map((e) => e.id),
    };
    const pages = s.doc.pages.map((p, i) => (i === s.pageIndex ? { ...p, elements: [...p.elements, g] } : p));
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, selection: [g.id] });
  },

  ungroupSelection: () => {
    const s = get();
    s.commit();
    const ids = new Set(s.selection);
    const freed: string[] = [];
    const pages = s.doc.pages.map((p, i) => {
      if (i !== s.pageIndex) return p;
      const keep = p.elements.filter((e) => {
        if (ids.has(e.id) && e.kind === "group") { freed.push(...e.childIds); return false; }
        return true;
      });
      return { ...p, elements: keep };
    });
    set({ doc: { ...s.doc, pages, updatedAt: Date.now() }, selection: freed });
  },

  setZoom: (z) => set({ zoom: Math.max(0.02, Math.min(8, z)) }),
  zoomBy: (f) => set((s) => ({ zoom: Math.max(0.02, Math.min(8, s.zoom * f)) })),
  setPan: (x, y) => set({ panX: x, panY: y }),
  requestFit: () => set({ fitRequested: Date.now() }),

  setRail: (t) => set((s) => ({ rail: s.rail === t ? null : t })),
  setSidePanel: (p) => set((s) => ({ sidePanel: s.sidePanel === p ? null : p })),
  setTool: (t) => set({ tool: t }),
  toggleDark: () => set((s) => {
    const d = !s.dark;
    document.documentElement.classList.toggle("dark", d);
    return { dark: d };
  }),
  set: (patch) => set(patch as never),

  addUpload: (u) => set((s) => ({ uploads: [u, ...s.uploads] })),
  setBrand: (b) => set((s) => ({ brand: { ...s.brand, ...b } })),

  // ───────────────────────── timeline ─────────────────────────

  clips: () => get().doc.clips ?? [],
  selectedClip: () => {
    const s = get();
    return (s.doc.clips ?? []).find((c) => c.id === s.selectedClipId) ?? null;
  },

  setPlayhead: (t) => set({ playhead: Math.max(0, t) }),
  setPlaying: (p) => set({ playing: p }),
  selectClip: (id) => set({ selectedClipId: id, selection: [], sidePanel: null }),
  setTimelineScale: (sc) => set({ timelineScale: Math.max(2, Math.min(240, sc)) }),

  addClip: (c) => {
    const s = get();
    s.commit();
    set({ doc: { ...s.doc, clips: [...(s.doc.clips ?? []), c], updatedAt: Date.now() }, selectedClipId: c.id });
  },

  updateClip: (id, patch, transient = false) => {
    const s = get();
    if (!transient) s.commit();
    const clips = (s.doc.clips ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c));
    set({ doc: { ...s.doc, clips, updatedAt: Date.now() } });
  },

  setClips: (clips, transient = false) => {
    const s = get();
    if (!transient) s.commit();
    set({ doc: { ...s.doc, clips, updatedAt: Date.now() } });
  },

  trimClipEdge: (id, edge, delta, transient = false) => {
    const s = get();
    const clip = (s.doc.clips ?? []).find((c) => c.id === id);
    if (!clip) return;
    if (!transient) s.commit();
    const next = trimClip(clip, edge, delta);
    const clips = (s.doc.clips ?? []).map((c) => (c.id === id ? next : c));
    set({ doc: { ...s.doc, clips, updatedAt: Date.now() } });
    // A scene clip's length IS the page duration: write it back, then re-lay
    // track 0 so the following scenes close up or make room.
    if (next.kind === "scene" && next.pageId) {
      syncPageDuration(get, set, next);
      get().syncSceneClips();
    }
  },

  splitAtPlayhead: () => {
    const s = get();
    const all = s.doc.clips ?? [];
    const at = s.playhead;
    // split the selected clip, or every clip the playhead crosses
    const targets = s.selectedClipId
      ? all.filter((c) => c.id === s.selectedClipId)
      : all.filter((c) => at > c.start && at < c.start + clipDuration(c));
    if (!targets.length) return;

    s.commit();
    let out = [...all];
    for (const t of targets) {
      const pair = splitClip(t, at);
      if (!pair) continue;
      const i = out.findIndex((c) => c.id === t.id);
      out.splice(i, 1, pair[0], pair[1]);
    }
    set({ doc: { ...s.doc, clips: out, updatedAt: Date.now() } });
  },

  deleteClip: (id, ripple = false) => {
    const s = get();
    const all = s.doc.clips ?? [];
    if (!all.some((c) => c.id === id)) return;
    s.commit();
    const clips = ripple ? rippleDelete(all, id) : all.filter((c) => c.id !== id);
    set({
      doc: { ...s.doc, clips, updatedAt: Date.now() },
      selectedClipId: s.selectedClipId === id ? null : s.selectedClipId,
    });
  },

  duplicateClip: (id) => {
    const s = get();
    const all = s.doc.clips ?? [];
    const src = all.find((c) => c.id === id);
    if (!src) return;
    s.commit();
    const copy: Clip = {
      ...src,
      id: uid("c"),
      start: src.start + clipDuration(src),
      grade: { ...src.grade },
    };
    set({ doc: { ...s.doc, clips: [...all, copy], updatedAt: Date.now() }, selectedClipId: copy.id });
  },

  setGrade: (id, patch, transient = false) => {
    const s = get();
    const clip = (s.doc.clips ?? []).find((c) => c.id === id);
    if (!clip) return;
    if (!transient) s.commit();
    const clips = (s.doc.clips ?? []).map((c) =>
      c.id === id ? { ...c, grade: { ...c.grade, ...patch } } : c,
    );
    set({ doc: { ...s.doc, clips, updatedAt: Date.now() } });
  },

  /**
   * Track 0 mirrors the page list: one scene clip per page, laid end to end in
   * page order.
   *
   * `page.duration` is the single source of truth for a scene's length — a
   * trim on the timeline writes back to it (see trimClipEdge), so there is
   * never a second, diverging copy of the same number. Other clip state
   * (grade, volume, fades) is carried over from the existing clip.
   */
  syncSceneClips: () => {
    const s = get();
    if (!s.doc.video) return;
    const existing = s.doc.clips ?? [];
    const byPage = new Map(existing.filter((c) => c.kind === "scene").map((c) => [c.pageId, c]));

    let cursor = 0;
    const scenes: Clip[] = s.doc.pages.map((p, i) => {
      const prev = byPage.get(p.id);
      const dur = Math.max(0.1, p.duration ?? 5);
      const c: Clip = prev
        ? { ...prev, start: cursor, name: `Scene ${i + 1}`, inPoint: 0, outPoint: dur * (prev.speed || 1) }
        : sceneClip(p.id, cursor, dur, i + 1);
      cursor += dur;
      return c;
    });

    const others = existing.filter((c) => c.kind !== "scene");
    set({ doc: { ...s.doc, clips: [...scenes, ...others] } });
  },

  /**
   * Give a document a timeline if it does not have one.
   *
   * Resizing a static design to a video preset sets `video: true`, but the
   * tracks only came from `makeDoc` — so a converted document had no lanes to
   * put anything on, and the timeline rendered empty. Idempotent, so it is
   * safe to call on every resize.
   */
  ensureTimeline: () => {
    const s = get();
    if (!s.doc.video || (s.doc.tracks?.length ?? 0) > 0) return;
    set({
      doc: {
        ...s.doc,
        fps: s.doc.fps ?? 30,
        tracks: [
          makeTrack("video", "Scenes", 0),
          makeTrack("overlay", "Media", 1),
          makeTrack("audio", "Audio", 2),
        ],
        clips: s.doc.clips ?? [],
      },
    });
    get().syncSceneClips();
  },

  markDirty: () => { if (!get().dirty) set({ dirty: true }); },
  markSaved: (error = null) => set({ dirty: !!error, saveError: error }),

  // ——— audio ———

  addAudioAsset: (a) => set((s) => ({ audioAssets: [a, ...s.audioAssets] })),

  removeAudioAsset: (id) => {
    const s = get();
    const gone = (s.doc.clips ?? []).filter((c) => c.assetId === id);
    if (gone.length) s.commit();
    set({
      audioAssets: s.audioAssets.filter((a) => a.id !== id),
      // Clips pointing at a removed asset would be silent rectangles, so they
      // go with it rather than lingering as something that cannot play.
      doc: { ...s.doc, clips: (s.doc.clips ?? []).filter((c) => c.assetId !== id) },
    });
  },

  /**
   * Drop an asset onto the audio track.
   *
   * Lands at the playhead by default, which is what every editor does and what
   * was observed: you position, then you add. The track index is found by kind
   * rather than hard-coded to 2, so a document with a different track layout
   * still works.
   */
  addAudioClip: (asset, at) => {
    const s = get();
    const trackIndex = Math.max(0, (s.doc.tracks ?? []).findIndex((t) => t.kind === "audio"));
    const start = Math.max(0, at ?? s.playhead);

    const clip = makeClip({
      kind: "audio",
      name: asset.name,
      track: trackIndex,
      start,
      inPoint: 0,
      outPoint: asset.duration,
      sourceDuration: asset.duration,
      src: asset.src,
      assetId: asset.id,
    });

    s.commit();
    set({
      doc: { ...s.doc, clips: [...(s.doc.clips ?? []), clip], updatedAt: Date.now() },
      selectedClipId: clip.id,
    });
    return clip;
  },

  /**
   * Make one audio clip cover the whole project, repeating or truncating it.
   *
   * The target is the length of the VISUAL timeline, not of everything —
   * measuring against the project's own audio would mean a track already long
   * enough defines its own target and nothing happens.
   */
  matchAudioToProject: (clipId) => {
    const s = get();
    const all = s.doc.clips ?? [];
    const clip = all.find((c) => c.id === clipId);
    if (!clip || clip.kind !== "audio") return;

    const visual = all.filter((c) => c.kind !== "audio");
    const target = (visual.length ? projectDuration(visual) : audioDuration(all)) - clip.start;
    if (target <= 0.05) return;

    s.commit();
    const replacement = loopToFill(clip, target, () => clipUid());
    const rest = all.filter((c) => c.id !== clipId);
    set({
      doc: { ...s.doc, clips: [...rest, ...replacement], updatedAt: Date.now() },
      selectedClipId: replacement[0].id,
    });
  },

  setMasterVolume: (v) => set({ masterVolume: Math.max(0, Math.min(1, v)) }),

  assetForClip: (clip) =>
    clip.assetId ? get().audioAssets.find((a) => a.id === clip.assetId) : undefined,
}));

/** Write a scene clip's visible length back onto its page. */
function syncPageDuration(
  get: () => EditorState,
  set: (p: Partial<EditorState>) => void,
  clip: Clip,
) {
  const s = get();
  const dur = clipDuration(clip);
  const pages = s.doc.pages.map((p) => (p.id === clip.pageId ? { ...p, duration: dur } : p));
  set({ doc: { ...s.doc, pages } });
}

// Handy for debugging in the console; harmless in production.
if (typeof window !== "undefined") {
  (window as unknown as { __editor: typeof useEditor }).__editor = useEditor;
}

/** z-order moves, shared by the four Arrange buttons. */
function reorder(
  get: () => EditorState,
  set: (p: Partial<EditorState>) => void,
  how: "forward" | "backward" | "front" | "back",
) {
  const s = get();
  if (!s.selection.length) return;
  s.commit();
  // a group's members are what is drawn, so they are what moves in the stack
  const ids = new Set(expandGroups(s.selection, s.page().elements));
  const pages = s.doc.pages.map((p, i) => {
    if (i !== s.pageIndex) return p;
    const els = [...p.elements];
    const picked = els.filter((e) => ids.has(e.id));
    const rest = els.filter((e) => !ids.has(e.id));
    if (how === "front") return { ...p, elements: [...rest, ...picked] };
    if (how === "back") return { ...p, elements: [...picked, ...rest] };
    // step one position, preserving relative order within the selection
    const out = [...els];
    const indices = out.map((e, k) => (ids.has(e.id) ? k : -1)).filter((k) => k >= 0);
    if (how === "forward") {
      for (let k = indices.length - 1; k >= 0; k--) {
        const at = indices[k];
        if (at < out.length - 1 && !ids.has(out[at + 1].id)) {
          [out[at], out[at + 1]] = [out[at + 1], out[at]];
        }
      }
    } else {
      for (let k = 0; k < indices.length; k++) {
        const at = indices[k];
        if (at > 0 && !ids.has(out[at - 1].id)) {
          [out[at], out[at - 1]] = [out[at - 1], out[at]];
        }
      }
    }
    return { ...p, elements: out };
  });
  set({ doc: { ...s.doc, pages, updatedAt: Date.now() } });
}
