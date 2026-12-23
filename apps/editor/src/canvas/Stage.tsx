import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  type AnyElement, type Box, CURSOR_FOR, type Guide, type HandleId, type ImageElement, type Pt, ROTATE_STEP, SNAP_PX,
  aabb, angleTo, centerOf, computeSnap, expandGroups, gradeToFilter, gradeToVignette, hitTest, makeInk,
  resizeBox, rotateAbout, scaleInto, textHeight, unionBox,
} from "@open-canva/core";
import { measure } from "@open-canva/render";
import { inFrame, useEditor } from "@/store/editor";
import { followLink, linkAt, toLocal } from "@/lib/links";
import { dropOnPage, hasDrop } from "@/lib/importFiles";
import { boxStyle, ElementView } from "./ElementView";
import { CropOverlay, croppable } from "./CropOverlay";
import { PagePreview } from "./PagePlayer";
import { QuickActions } from "./QuickActions";
import { Rulers } from "./Rulers";
import { SelectionChrome } from "./SelectionChrome";
import { cellAt, TableEditor } from "./TableEditor";
import { TextEditor } from "./TextEditor";
import { level, lineEnds, place, scaledType, strokeAt, withEnds } from "./tools";

// Every transform reads the boxes captured at pointerdown. Re-reading the live
// elements on each pointermove compounds the change (multi-resize grew to
// millions of px; the snap probe counted the drag offset twice).
type Drag =
  | { mode: "none" }
  | { mode: "pan"; sx: number; sy: number; px: number; py: number }
  | { mode: "move"; sx: number; sy: number; start: Map<string, { x: number; y: number }>; box: Box | null; hit: AnyElement; again: boolean }
  | { mode: "resize"; handle: HandleId; id: string; start: AnyElement; els: AnyElement[] }
  | { mode: "rotate"; id: string; start: AnyElement; center: Pt; grab: number; els: AnyElement[] }
  | { mode: "end"; which: 0 | 1; start: AnyElement; ends: [Pt, Pt] }
  | { mode: "marquee"; sx: number; sy: number; x: number; y: number }
  | { mode: "place"; a: Pt; b: Pt; even: boolean }
  | { mode: "ink" }
  | { mode: "erase"; last: Pt };

/** Tools that make something from a drag or a click on the page. */
const PLACING = new Set(["shape", "line", "sticky", "text", "table"]);

export function Stage() {
  const doc = useEditor((s) => s.doc);
  const pageIndex = useEditor((s) => s.pageIndex);
  const page = doc.pages[pageIndex] ?? doc.pages[0];
  const selection = useEditor((s) => s.selection);
  const zoom = useEditor((s) => s.zoom);
  const panX = useEditor((s) => s.panX);
  const panY = useEditor((s) => s.panY);
  const editingTextId = useEditor((s) => s.editingTextId);
  const showGuides = useEditor((s) => s.showGuides);
  const showRulers = useEditor((s) => s.showRulers);
  const fitRequested = useEditor((s) => s.fitRequested);
  const tool = useEditor((s) => s.tool);
  const viewing = useEditor((s) => s.viewing);
  const cropId = useEditor((s) => s.cropId);
  // the selection's tint would falsify the colours being chosen
  const recolouring = useEditor((s) => s.sidePanel === "filters");
  const cell = useEditor((s) => s.cell);
  const pen = useEditor((s) => s.pen);

  // The grade of whichever scene clip owns this page, previewed live.
  const sceneGrade = useEditor((s) =>
    s.doc.video ? (s.doc.clips ?? []).find((c) => c.kind === "scene" && c.pageId === page.id)?.grade ?? null : null,
  );
  const sceneVignette = sceneGrade ? gradeToVignette(sceneGrade) : null;

  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag>({ mode: "none" });
  const [guides, setGuides] = useState<Guide[]>([]);
  const [spaceDown, setSpaceDown] = useState(false);
  /** the frame a dragged picture would drop into */
  const [target, setTarget] = useState<string | null>(null);
  const [overLink, setOverLink] = useState(false);
  // Ink is drawn straight into the page as it arrives; a render per point falls behind the hand.
  const ink = useRef<[number, number][]>([]);
  const inkPath = useRef<SVGPathElement>(null);

  const st = useEditor;

  // commit() snapshots the CURRENT doc, so it must run before the first change
  // of a gesture — the same `moved` pattern Timeline uses for clip drags.
  // Committing on pointerup recorded the already-moved doc, so undo did nothing.
  const moved = useRef(false);
  const commitOnce = () => {
    if (!moved.current) { st.getState().commit(); moved.current = true; }
  };

  /** screen px → design px */
  const toDesign = useCallback(
    (clientX: number, clientY: number): Pt => {
      const r = ref.current!.getBoundingClientRect();
      return { x: (clientX - r.left - panX) / zoom, y: (clientY - r.top - panY) / zoom };
    },
    [panX, panY, zoom],
  );

  // Fit the page in view, like Canva does on open and on "fit" zoom.
  // Returns false when the stage has not been laid out yet, so callers can
  // retry — on first paint clientWidth/Height are 0 and we would otherwise
  // lock the zoom at its 2% floor.
  const fitted = useRef<[number, number, number] | null>(null);
  const fit = useCallback(() => {
    const host = ref.current;
    if (!host) return false;
    const vw = host.clientWidth;
    const vh = host.clientHeight;
    if (vw < 80 || vh < 80) return false;
    const pad = 72;
    // the page strip floats over the bottom of the stage
    const foot = st.getState().showPages && !doc.video ? 104 : pad;
    const z = Math.min((vw - pad * 2) / doc.width, (vh - pad - foot) / doc.height);
    const nz = Math.max(0.02, Math.min(4, z));
    st.getState().setZoom(nz);
    st.getState().setPan((vw - doc.width * nz) / 2, pad + (vh - pad - foot - doc.height * nz) / 2);
    const s = st.getState();
    fitted.current = [s.zoom, s.panX, s.panY];
    return true;
  }, [doc.width, doc.height, doc.video, st]);

  // Fit on open / document change, retrying via ResizeObserver until the stage
  // actually has a size. Once it has fitted we stop, so a later window resize
  // does not stomp on the zoom the user chose.
  const fittedFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (fittedFor.current === doc.id) return;
    if (fit()) { fittedFor.current = doc.id; return; }
    const host = ref.current;
    if (!host) return;
    const ro = new ResizeObserver(() => {
      if (fit()) { fittedFor.current = doc.id; ro.disconnect(); }
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, [doc.id, fit]);

  useEffect(() => { if (fitRequested) fit(); }, [fitRequested, fit]);

  // A page that is still exactly as it was fitted stays fitted when a panel
  // opens or the window changes size. Zoom or pan by hand and it is left alone.
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const ro = new ResizeObserver(() => {
      const s = st.getState();
      const f = fitted.current;
      if (f && f[0] === s.zoom && f[1] === s.panX && f[2] === s.panY) fit();
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, [fit, st]);

  // Space-to-pan, matching the usual design-tool convention.
  useEffect(() => {
    const d = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping(e)) { setSpaceDown(true); }
    };
    const u = (e: KeyboardEvent) => { if (e.code === "Space") setSpaceDown(false); };
    // keyup never arrives if the window loses focus mid-press; don't stay stuck panning
    const b = () => setSpaceDown(false);
    window.addEventListener("keydown", d);
    window.addEventListener("keyup", u);
    window.addEventListener("blur", b);
    return () => {
      window.removeEventListener("keydown", d);
      window.removeEventListener("keyup", u);
      window.removeEventListener("blur", b);
    };
  }, []);

  // Ctrl/⌘ + wheel zooms about the cursor; plain wheel pans.
  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = st.getState();
      if (e.ctrlKey || e.metaKey) {
        const r = host.getBoundingClientRect();
        const cx = e.clientX - r.left, cy = e.clientY - r.top;
        const factor = Math.exp(-e.deltaY * 0.0022);
        const nz = Math.max(0.02, Math.min(8, s.zoom * factor));
        // keep the point under the cursor fixed
        s.setPan(cx - ((cx - s.panX) / s.zoom) * nz, cy - ((cy - s.panY) / s.zoom) * nz);
        s.setZoom(nz);
      } else {
        s.setPan(s.panX - e.deltaX, s.panY - e.deltaY);
      }
    };
    host.addEventListener("wheel", onWheel, { passive: false });
    return () => host.removeEventListener("wheel", onWheel);
  }, [st]);

  // A text box left with nothing in it would be impossible to see or select again.
  const lastEdited = useRef<string | null>(null);
  useEffect(() => {
    const was = lastEdited.current;
    lastEdited.current = editingTextId;
    if (!was || was === editingTextId) return;
    const s = st.getState();
    const el = s.page().elements.find((e) => e.id === was);
    if (el?.kind !== "text" || el.text.trim() || el.fill) return;
    s.edit((d) => ({
      ...d, pages: d.pages.map((p) => (p.elements.some((e) => e.id === was) ? { ...p, elements: p.elements.filter((e) => e.id !== was) } : p)),
    }), true);
    if (s.selection.includes(was)) st.setState({ selection: s.selection.filter((id) => id !== was) });
  }, [editingTextId, st]);

  // A group stores only its members' ids and its own box is never updated, so
  // the canvas acts on the members and derives the group's bounds from them.
  const membersOf = (ids: string[]) => {
    const all = expandGroups(ids, page.elements);
    return page.elements.filter((e) => all.includes(e.id) && e.kind !== "group" && !inFrame(e));
  };
  const boundsOf = (el: AnyElement): Box | null => (el.kind === "group" ? unionBox(membersOf([el.id])) : el);

  const selAll = expandGroups(selection, page.elements);
  const selectedEls = page.elements.filter((e) => selAll.includes(e.id) && e.kind !== "group" && !inFrame(e));
  const box = unionBox(selectedEls);
  const single = selectedEls.length === 1 ? selectedEls[0] : null;
  const anyLocked = page.elements.some((e) => e.locked && selAll.includes(e.id));

  /** The outermost group an element belongs to, or the element itself. */
  const ownerOf = (el: AnyElement): AnyElement => {
    const g = page.elements.find((e) => e.kind === "group" && e.childIds.includes(el.id));
    return g && g.id !== el.id ? ownerOf(g) : el;
  };

  /**
   * Topmost visible element under p (elements render back→front). Locked ones hit
   * too, so they can be unlocked. Thin things, lines above all, get a wider target.
   */
  const hitAt = (p: Pt, keep?: (el: AnyElement) => boolean): AnyElement | null => {
    const least = 12 / zoom;
    for (let i = page.elements.length - 1; i >= 0; i--) {
      const el = page.elements[i];
      if (el.hidden || el.kind === "group" || inFrame(el) || (keep && !keep(el))) continue;
      const px = Math.max(0, least - el.w) / 2, py = Math.max(0, least - el.h) / 2;
      if (hitTest({ x: el.x - px, y: el.y - py, w: el.w + px * 2, h: el.h + py * 2, rotation: el.rotation }, p)) return el;
    }
    return null;
  };
  const frameAt = (p: Pt, not?: string) => hitAt(p, (el) => el.kind === "frame" && el.id !== not && !el.locked);

  const settings = () => {
    const s = st.getState();
    return { shapeTool: s.shapeTool, lineTool: s.lineTool, stickyColor: s.stickyColor, font: s.brand.fonts.body };
  };

  // ─────────── pointer handling ───────────

  const hold = (e: React.PointerEvent) => ref.current?.setPointerCapture(e.pointerId);

  const eraseAlong = (from: Pt, to: Pt) => {
    const s = st.getState();
    const gone = s.page().elements.filter((el) => el.kind === "vector" && !el.locked && !el.hidden && strokeAt(el, from, to, 6 / zoom));
    if (!gone.length) return;
    commitOnce();
    const ids = new Set(gone.map((el) => el.id));
    s.edit((d) => ({ ...d, pages: d.pages.map((pg, i) => (i === s.pageIndex ? { ...pg, elements: pg.elements.filter((el) => !ids.has(el.id)) } : pg)) }), true);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    // clicks inside an editor on the page place the caret; they are not drags
    if ((e.target as HTMLElement).closest("textarea, input, [data-text-editor]")) return;
    if (e.button === 1 || spaceDown || tool === "select" && e.button === 0 && e.altKey) {
      setDrag({ mode: "pan", sx: e.clientX, sy: e.clientY, px: panX, py: panY });
      hold(e);
      return;
    }
    const p = toDesign(e.clientX, e.clientY);
    moved.current = false;

    if (viewing) {
      if (e.button !== 0) return;
      const link = linkAt(page, p);
      if (link) { followLink(link, st.getState().setPageIndex); return; }
      setDrag({ mode: "pan", sx: e.clientX, sy: e.clientY, px: panX, py: panY });
      hold(e);
      return;
    }

    const under = hitAt(p);
    // a member picked out of its group stays picked out until something else is clicked
    const hit = under && (selection.includes(under.id) ? under : ownerOf(under));
    if (e.button === 2) {
      // right-click targets what is under the cursor, as a left click would; the
      // menu's Delete/Duplicate used to act on whatever was selected before
      if (!hit) st.getState().clearSelection();
      else if (!selection.includes(hit.id)) st.getState().select([hit.id]);
      return;
    }
    if (e.button !== 0) return;
    if (editingTextId) st.getState().setEditingText(null);

    if (tool === "draw") {
      hold(e);
      if (pen.kind === "eraser") { setDrag({ mode: "erase", last: p }); eraseAlong(p, p); return; }
      ink.current = [[p.x, p.y]];
      setDrag({ mode: "ink" });
      return;
    }
    if (PLACING.has(tool)) {
      hold(e);
      setDrag({ mode: "place", a: p, b: p, even: e.shiftKey });
      return;
    }

    if (!hit) {
      st.getState().clearSelection();
      setDrag({ mode: "marquee", sx: p.x, sy: p.y, x: p.x, y: p.y });
      hold(e);
      return;
    }

    const already = selection.includes(hit.id);
    if (e.shiftKey) {
      st.getState().toggleSelect(hit.id);
      if (already) return; // shift-click deselected it; don't drag it anyway
    } else if (!already) {
      st.getState().select([hit.id]);
    }
    if (hit.locked) return; // locked: selectable, not movable

    const movers = membersOf(e.shiftKey || already ? [...selection, hit.id] : [hit.id]).filter((el) => !el.locked);
    const start = new Map(movers.map((el) => [el.id, { x: el.x, y: el.y }]));
    setDrag({ mode: "move", sx: p.x, sy: p.y, start, box: unionBox(movers), hit, again: already && selection.length === 1 });
    hold(e);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (viewing || tool !== "select" || (e.target as HTMLElement).closest("textarea, [data-text-editor]")) return;
    const p = toDesign(e.clientX, e.clientY);
    const hit = hitAt(p);
    if (!hit || hit.locked) return;
    const s = st.getState();
    s.select([hit.id]);
    if (hit.kind === "text") s.setEditingText(hit.id);
    else if (hit.kind === "table") { const q = toLocal(hit, p); s.set({ cell: cellAt(hit, q.x, q.y) }); }
    else if (hit.kind === "chart") s.set({ sidePanel: "data" });
    else if (croppable(hit, page.elements)) s.set({ cropId: hit.id });
  };

  const beginHandle = (e: React.PointerEvent, handle: HandleId) => {
    e.stopPropagation();
    if (!box || anyLocked) return;
    moved.current = false;
    const target = single ?? ({ ...box, id: "__multi__", kind: "group", opacity: 1, childIds: [] } as AnyElement);
    if (handle === "rotate") {
      const c = centerOf(target);
      setDrag({ mode: "rotate", id: target.id, start: target, center: c, grab: angleTo(c, toDesign(e.clientX, e.clientY)), els: selectedEls });
    } else {
      setDrag({ mode: "resize", handle, id: target.id, start: target, els: selectedEls });
    }
    hold(e);
  };

  const beginEnd = (e: React.PointerEvent, which: 0 | 1) => {
    e.stopPropagation();
    if (!single || anyLocked) return;
    moved.current = false;
    setDrag({ mode: "end", which, start: single, ends: lineEnds(single) });
    hold(e);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (drag.mode === "none") {
      if (viewing) setOverLink(!!linkAt(page, toDesign(e.clientX, e.clientY)));
      return;
    }
    const s = st.getState();

    if (drag.mode === "pan") {
      s.setPan(drag.px + (e.clientX - drag.sx), drag.py + (e.clientY - drag.sy));
      return;
    }

    const p = toDesign(e.clientX, e.clientY);

    if (drag.mode === "ink") {
      const batch = e.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const ev of batch.length ? batch : [e.nativeEvent]) {
        const q = toDesign(ev.clientX, ev.clientY);
        ink.current.push([q.x, q.y]);
      }
      const pts = ink.current;
      // Shift rules a straight line from where the stroke began
      if (e.shiftKey) { const q = level({ x: pts[0][0], y: pts[0][1] }, p); ink.current = [pts[0], [q.x, q.y]]; }
      inkPath.current?.setAttribute("d", "M" + ink.current.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join("L"));
      return;
    }
    if (drag.mode === "erase") { eraseAlong(drag.last, p); setDrag({ mode: "erase", last: p }); return; }
    if (drag.mode === "place") { setDrag({ ...drag, b: p, even: e.shiftKey }); return; }

    if (drag.mode === "marquee") {
      setDrag({ ...drag, x: p.x, y: p.y });
      const x1 = Math.min(drag.sx, p.x), x2 = Math.max(drag.sx, p.x);
      const y1 = Math.min(drag.sy, p.y), y2 = Math.max(drag.sy, p.y);
      const inside = page.elements.filter((el) => {
        if (inFrame(el) || el !== ownerOf(el)) return false; // a member is reached through its group
        const bounds = el.hidden || el.locked ? null : boundsOf(el);
        if (!bounds) return false;
        const b = aabb(bounds);
        return b.x >= x1 && b.y >= y1 && b.x + b.w <= x2 && b.y + b.h <= y2;
      });
      s.select(inside.map((el) => el.id));
      return;
    }

    if (drag.mode === "move") {
      let dx = p.x - drag.sx;
      let dy = p.y - drag.sy;
      // a hand is never quite still: a click must not nudge what it lands on
      if (!moved.current && Math.hypot(dx, dy) * zoom < 3) return;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }

      // a picture held over a frame will go inside it
      const only = drag.start.size === 1 ? page.elements.find((el) => drag.start.has(el.id)) : undefined;
      const into = only?.kind === "image" ? frameAt(p) : null;
      setTarget(into?.id ?? null);

      // snap the START union box, offset by this drag, against page + the elements we are not moving
      const moving = drag.box;
      if (moving && showGuides && !into) {
        const probe = { x: moving.x + dx, y: moving.y + dy, w: moving.w, h: moving.h };
        const others = page.elements.filter((el) => !drag.start.has(el.id) && !el.hidden && el.kind !== "group" && !inFrame(el));
        const snapped = computeSnap(probe, others, { w: doc.width, h: doc.height }, SNAP_PX / zoom);
        dx += snapped.dx; dy += snapped.dy;
        setGuides(snapped.guides);
      } else if (guides.length) setGuides([]);

      commitOnce();
      s.updateElements(Object.fromEntries([...drag.start].map(([id, o]) => [id, { x: o.x + dx, y: o.y + dy }])), true);
      return;
    }

    if (drag.mode === "end") {
      const other = drag.ends[drag.which ? 0 : 1];
      const at = e.shiftKey ? level(other, p) : p;
      commitOnce();
      s.updateElement(drag.start.id, withEnds(drag.start, ...(drag.which ? [other, at] : [at, other]) as [Pt, Pt]), true);
      return;
    }

    if (drag.mode === "resize") {
      const multi = drag.id === "__multi__";
      const corner = drag.handle.length === 2;
      const nb = resizeBox(drag.start, drag.handle, p, {
        proportional: e.shiftKey || corner && (multi || KEEPS_SHAPE.has(drag.start.kind)),
        fromCenter: e.altKey,
        min: 8,
      });
      commitOnce();
      if (multi) {
        // scale every selected element inside the new box, from where it started
        const by = nb.h / drag.start.h;
        s.updateElements(Object.fromEntries(scaleInto(drag.els, drag.start, nb).map((u, i) =>
          [u.id, { x: u.x, y: u.y, w: u.w, h: u.h, ...(corner ? scaledType(drag.els[i], by) : {}) }])), true);
        return;
      }
      const patch: Partial<AnyElement> = { x: nb.x, y: nb.y, w: nb.w, h: nb.h };
      // Corner-dragging text scales the type; side handles reflow only.
      if (corner) Object.assign(patch, scaledType(drag.start, Math.min(nb.w / drag.start.w, nb.h / drag.start.h)));
      else if (drag.start.kind === "text" && (drag.handle === "e" || drag.handle === "w") && !drag.start.fill && !drag.start.rotation) {
        patch.h = textHeight({ ...drag.start, w: nb.w }, measure);
      }
      s.updateElement(drag.id, patch, true);
      return;
    }

    if (drag.mode === "rotate") {
      const a = angleTo(drag.center, p);
      let rot = drag.start.rotation + (a - drag.grab);
      if (e.shiftKey) rot = Math.round(rot / ROTATE_STEP) * ROTATE_STEP;
      commitOnce();
      if (drag.id === "__multi__") {
        // the union box starts at rotation 0, so `rot` is the delta: turn the selection as one body
        s.updateElements(Object.fromEntries(rotateAbout(drag.els, drag.center, rot).map((u) =>
          [u.id, { x: u.x, y: u.y, rotation: u.rotation }])), true);
      } else {
        s.updateElement(drag.id, { rotation: ((rot % 360) + 360) % 360 }, true);
      }
    }
  };

  // History was pushed by commitOnce() before the first change of the gesture.
  const endDrag = (e: React.PointerEvent) => {
    const s = st.getState();
    const cancelled = e.type === "pointercancel";
    if (!cancelled && drag.mode === "ink") {
      const pts = ink.current;
      if (pts.length === 1) pts.push([pts[0][0] + 0.1, pts[0][1]]); // a dot
      const el = makeInk(pts, pen.width, pen.color, pen.kind === "highlighter");
      if (el) s.addElements([el], []);
    }
    if (!cancelled && drag.mode === "place") {
      const click = Math.hypot(drag.b.x - drag.a.x, drag.b.y - drag.a.y) * zoom < 5;
      const el = place(tool, drag.a, drag.b, click, drag.even, doc, settings());
      if (el) {
        s.addElements([el]);
        s.setTool("select");
        if (el.kind === "text") s.setEditingText(el.id);
      }
    }
    if (!cancelled && drag.mode === "move") {
      const picture = target && page.elements.find((el): el is ImageElement => drag.start.has(el.id) && el.kind === "image");
      if (picture) s.fillFrame(target, picture, moved.current);
      else if (!moved.current && drag.again && drag.hit.kind === "table") {
        const q = toLocal(drag.hit, toDesign(e.clientX, e.clientY));
        s.set({ cell: cellAt(drag.hit, q.x, q.y) });
      }
    }
    ink.current = [];
    setDrag({ mode: "none" });
    setGuides([]);
    setTarget(null);
  };

  // ─────────── files and uploads dropped on the page ───────────

  const onDragOver = (e: React.DragEvent) => {
    if (viewing || !hasDrop(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setTarget(frameAt(toDesign(e.clientX, e.clientY))?.id ?? null);
  };
  const onDrop = (e: React.DragEvent) => {
    if (viewing || !hasDrop(e.dataTransfer)) return;
    e.preventDefault();
    const p = toDesign(e.clientX, e.clientY);
    void dropOnPage(e.dataTransfer, p, frameAt(p)?.id ?? null);
    setTarget(null);
  };

  const cursor =
    spaceDown || drag.mode === "pan" ? "grabbing" :
    viewing ? (overLink ? "pointer" : "grab") :
    drag.mode === "resize" ? CURSOR_FOR[drag.handle] :
    drag.mode === "rotate" ? "grabbing" :
    drag.mode === "marquee" || tool !== "select" ? (tool === "text" ? "text" : "crosshair") : "default";

  // A single element gets its own rotated frame, so the handles sit on its real
  // corners — the frame resizeBox works in. Drawing them on the axis-aligned
  // bounds made a rotated element jump on the first resize move.
  const frame = single ?? box;
  const cropping = !viewing && single && single.id === cropId ? single : null;
  const childOf = (el: AnyElement) =>
    el.kind === "frame" && el.childId ? (page.elements.find((c) => c.id === el.childId) as ImageElement | undefined) : undefined;
  const pending = drag.mode === "place" && drag.a !== drag.b ? place(tool, drag.a, drag.b, false, drag.even, doc, settings()) : null;
  const hot = target ? page.elements.find((el) => el.id === target) : undefined;
  const held = single?.kind === "line" && single.lineType !== "elbow" ? lineEnds(single) : null;

  return (
    <div
      ref={ref}
      data-stage
      className="absolute inset-0 touch-none no-select"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={onDoubleClick}
      onDragOver={onDragOver}
      onDragLeave={() => setTarget(null)}
      onDrop={onDrop}
    >
      {showRulers && <Rulers width={doc.width} height={doc.height} zoom={zoom} panX={panX} panY={panY} />}

      {/* page */}
      <div
        className="absolute shadow-[0_2px_8px_rgba(0,0,0,0.08),0_12px_32px_rgba(0,0,0,0.10)]"
        style={{
          left: panX, top: panY,
          width: doc.width * zoom, height: doc.height * zoom,
          background: page.background,
          overflow: "hidden",
          // A video scene's colour grade previews on the stage, so the Adjust
          // sliders show their effect where the user is looking.
          filter: sceneGrade ? gradeToFilter(sceneGrade) : undefined,
        }}
      >
        {sceneVignette && (
          <div className="pointer-events-none absolute inset-0 z-[5]" style={{ background: sceneVignette }} />
        )}
        <div style={{ width: doc.width, height: doc.height, transform: `scale(${zoom})`, transformOrigin: "0 0", position: "relative" }}>
          {page.elements.map((el) => {
            // a framed picture is drawn by its frame, and hidden while it is being cropped
            if (el.hidden || el.kind === "group" || inFrame(el)) return null;
            return (
              <div key={el.id} data-canvas-item={el.id} style={{ ...boxStyle(el), pointerEvents: "none" }}>
                {editingTextId === el.id && el.kind === "text" ? <TextEditor el={el} /> : <ElementView el={el} child={childOf(el)} />}
              </div>
            );
          })}
          {pending && <div style={{ ...boxStyle(pending), pointerEvents: "none" }}><ElementView el={pending} /></div>}
          {drag.mode === "ink" && (
            <svg
              className="pointer-events-none absolute left-0 top-0 overflow-visible"
              width={doc.width} height={doc.height}
              style={pen.kind === "highlighter" ? { mixBlendMode: "multiply", opacity: 0.55 } : undefined}
            >
              <path ref={inkPath} fill="none" stroke={pen.color} strokeWidth={pen.width} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          {cell && single?.kind === "table" && !viewing && <TableEditor el={single} zoom={zoom} />}
        </div>
        <PagePreview width={doc.width * zoom} height={doc.height * zoom} />
      </div>

      {/* where a dragged picture would land */}
      {hot && (
        <div
          className="pointer-events-none absolute rounded border-2 border-[var(--brand)]"
          style={{
            left: panX + hot.x * zoom, top: panY + hot.y * zoom, width: hot.w * zoom, height: hot.h * zoom,
            transform: hot.rotation ? `rotate(${hot.rotation}deg)` : undefined,
            background: "color-mix(in srgb, var(--brand) 18%, transparent)",
          }}
        />
      )}

      {/* alignment guides */}
      {showGuides && guides.map((g, i) => (
        <div
          key={i}
          className="pointer-events-none absolute"
          style={
            g.axis === "x"
              ? { left: panX + g.at * zoom, top: panY, width: 1, height: doc.height * zoom, background: "var(--guide)" }
              : { left: panX, top: panY + g.at * zoom, width: doc.width * zoom, height: 1, background: "var(--guide)" }
          }
        />
      ))}

      {/* marquee */}
      {drag.mode === "marquee" && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <rect
            x={panX + Math.min(drag.sx, drag.x) * zoom}
            y={panY + Math.min(drag.sy, drag.y) * zoom}
            width={Math.abs(drag.x - drag.sx) * zoom}
            height={Math.abs(drag.y - drag.sy) * zoom}
            fill="color-mix(in srgb, var(--brand) 10%, transparent)"
            stroke="var(--brand)"
            strokeWidth={1}
            strokeDasharray="4 4"
            className="oc-ants"
          />
        </svg>
      )}

      {cropping && <CropOverlay key={cropping.id} el={cropping} child={childOf(cropping)} zoom={zoom} panX={panX} panY={panY} />}

      {/* selection chrome */}
      {box && frame && !editingTextId && !cropping && !viewing && (
        <>
          <SelectionChrome
            frame={frame} ends={held} zoom={zoom} panX={panX} panY={panY}
            handles={!anyLocked} tint={!recolouring} onHandle={beginHandle} onEnd={beginEnd}
          />
          <QuickActions box={box} zoom={zoom} panX={panX} panY={panY} />
        </>
      )}
    </div>
  );
}

/** What a corner drag scales evenly, so pictures and type are never stretched. */
const KEEPS_SHAPE = new Set<AnyElement["kind"]>(["image", "video", "text", "vector", "table"]);

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}
