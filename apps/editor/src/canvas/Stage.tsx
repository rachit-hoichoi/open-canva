import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditor } from "@/store/editor";
import type { AnyElement, ImageElement, TextElement } from "@open-canva/core";
import { ElementView } from "./ElementView";
import {
  CURSOR_FOR, type Guide, type HandleId, type Pt, ROTATE_STEP, SNAP_PX,
  aabb, angleTo, centerOf, computeSnap, handlePositions, hitTest, resizeBox, unionBox,
} from "@open-canva/core";
import { QuickActions } from "./QuickActions";
import { gradeToFilter, gradeToVignette } from "@open-canva/core";

type Drag =
  | { mode: "none" }
  | { mode: "pan"; sx: number; sy: number; px: number; py: number }
  | { mode: "move"; sx: number; sy: number; start: Map<string, { x: number; y: number }> }
  | { mode: "resize"; handle: HandleId; id: string; start: AnyElement }
  | { mode: "rotate"; id: string; start: AnyElement; center: Pt; grab: number }
  | { mode: "marquee"; sx: number; sy: number; x: number; y: number };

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

  // The grade of whichever scene clip owns this page, previewed live.
  const sceneGrade = useEditor((s) =>
    s.doc.video ? (s.doc.clips ?? []).find((c) => c.kind === "scene" && c.pageId === page.id)?.grade ?? null : null,
  );
  const sceneVignette = sceneGrade ? gradeToVignette(sceneGrade) : null;

  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag>({ mode: "none" });
  const [guides, setGuides] = useState<Guide[]>([]);
  const [spaceDown, setSpaceDown] = useState(false);

  const st = useEditor;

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
  const fit = useCallback(() => {
    const host = ref.current;
    if (!host) return false;
    const vw = host.clientWidth;
    const vh = host.clientHeight;
    if (vw < 80 || vh < 80) return false;
    const pad = 72;
    const z = Math.min((vw - pad * 2) / doc.width, (vh - pad * 2) / doc.height);
    const nz = Math.max(0.02, Math.min(4, z));
    st.getState().setZoom(nz);
    st.getState().setPan((vw - doc.width * nz) / 2, (vh - doc.height * nz) / 2);
    return true;
  }, [doc.width, doc.height, st]);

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

  // Space-to-pan, matching the usual design-tool convention.
  useEffect(() => {
    const d = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isTyping(e)) { setSpaceDown(true); }
    };
    const u = (e: KeyboardEvent) => { if (e.code === "Space") setSpaceDown(false); };
    window.addEventListener("keydown", d);
    window.addEventListener("keyup", u);
    return () => { window.removeEventListener("keydown", d); window.removeEventListener("keyup", u); };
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

  const selectedEls = page.elements.filter((e) => selection.includes(e.id));
  const box = unionBox(selectedEls);
  const single = selectedEls.length === 1 ? selectedEls[0] : null;

  // ─────────── pointer handling ───────────

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || spaceDown || tool === "select" && e.button === 0 && e.altKey) {
      setDrag({ mode: "pan", sx: e.clientX, sy: e.clientY, px: panX, py: panY });
      (e.target as Element).setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;

    const p = toDesign(e.clientX, e.clientY);

    // topmost hit wins (elements render back→front)
    let hit: AnyElement | null = null;
    for (let i = page.elements.length - 1; i >= 0; i--) {
      const el = page.elements[i];
      if (el.hidden || el.locked) continue;
      if (hitTest(el, p)) { hit = el; break; }
    }

    if (!hit) {
      st.getState().clearSelection();
      setDrag({ mode: "marquee", sx: p.x, sy: p.y, x: p.x, y: p.y });
      (e.target as Element).setPointerCapture(e.pointerId);
      return;
    }

    const already = selection.includes(hit.id);
    if (e.shiftKey) {
      st.getState().toggleSelect(hit.id);
    } else if (!already) {
      st.getState().select([hit.id]);
    }

    const ids = e.shiftKey || already ? [...new Set([...selection, hit.id])] : [hit.id];
    const start = new Map<string, { x: number; y: number }>();
    for (const el of page.elements) if (ids.includes(el.id)) start.set(el.id, { x: el.x, y: el.y });
    setDrag({ mode: "move", sx: p.x, sy: p.y, start });
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const beginHandle = (e: React.PointerEvent, handle: HandleId) => {
    e.stopPropagation();
    if (!single && !box) return;
    const target = single ?? ({ ...box!, id: "__multi__", kind: "group", opacity: 1, childIds: [] } as AnyElement);
    if (handle === "rotate") {
      const c = centerOf(target);
      const p = toDesign(e.clientX, e.clientY);
      setDrag({ mode: "rotate", id: target.id, start: structuredClone(target), center: c, grab: angleTo(c, p) });
    } else {
      setDrag({ mode: "resize", handle, id: target.id, start: structuredClone(target) });
    }
    (e.target as Element).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (drag.mode === "none") return;
    const s = st.getState();

    if (drag.mode === "pan") {
      s.setPan(drag.px + (e.clientX - drag.sx), drag.py + (e.clientY - drag.sy));
      return;
    }

    const p = toDesign(e.clientX, e.clientY);

    if (drag.mode === "marquee") {
      setDrag({ ...drag, x: p.x, y: p.y });
      const x1 = Math.min(drag.sx, p.x), x2 = Math.max(drag.sx, p.x);
      const y1 = Math.min(drag.sy, p.y), y2 = Math.max(drag.sy, p.y);
      const inside = page.elements.filter((el) => {
        if (el.hidden || el.locked) return false;
        const b = aabb(el);
        return b.x >= x1 && b.y >= y1 && b.x + b.w <= x2 && b.y + b.h <= y2;
      });
      s.select(inside.map((el) => el.id));
      return;
    }

    if (drag.mode === "move") {
      let dx = p.x - drag.sx;
      let dy = p.y - drag.sy;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }

      // snap the union box against page + the elements we are not moving
      const movingIds = new Set(drag.start.keys());
      const moving = unionBox(page.elements.filter((el) => movingIds.has(el.id)));
      if (moving && showGuides) {
        const probe = { x: moving.x + dx, y: moving.y + dy, w: moving.w, h: moving.h };
        const others = page.elements.filter((el) => !movingIds.has(el.id) && !el.hidden);
        const snapped = computeSnap(probe, others, { w: doc.width, h: doc.height }, SNAP_PX / zoom);
        dx += snapped.dx; dy += snapped.dy;
        setGuides(snapped.guides);
      }

      for (const [id, o] of drag.start) {
        s.updateElement(id, { x: o.x + dx, y: o.y + dy }, true);
      }
      return;
    }

    if (drag.mode === "resize") {
      const nb = resizeBox(drag.start, drag.handle, p, {
        proportional: e.shiftKey || drag.start.kind === "image" && drag.handle.length === 2,
        fromCenter: e.altKey,
        min: 8,
      });
      if (drag.id === "__multi__") {
        // scale every selected element proportionally inside the new box
        const o = drag.start;
        const fx = nb.w / o.w, fy = nb.h / o.h;
        for (const el of selectedEls) {
          s.updateElement(el.id, {
            x: nb.x + (el.x - o.x) * fx,
            y: nb.y + (el.y - o.y) * fy,
            w: el.w * fx,
            h: el.h * fy,
          }, true);
        }
      } else {
        const patch: Partial<AnyElement> = { x: nb.x, y: nb.y, w: nb.w, h: nb.h };
        // Corner-dragging text scales the type; side handles reflow only.
        if (drag.start.kind === "text" && drag.handle.length === 2) {
          const t = drag.start as TextElement;
          (patch as Partial<TextElement>).fontSize = Math.max(4, Math.round(t.fontSize * (nb.h / drag.start.h)));
        }
        s.updateElement(drag.id, patch, true);
      }
      return;
    }

    if (drag.mode === "rotate") {
      const a = angleTo(drag.center, p);
      let rot = drag.start.rotation + (a - drag.grab);
      if (e.shiftKey) rot = Math.round(rot / ROTATE_STEP) * ROTATE_STEP;
      rot = ((rot % 360) + 360) % 360;
      if (drag.id === "__multi__") {
        for (const el of selectedEls) s.updateElement(el.id, { rotation: rot }, true);
      } else {
        s.updateElement(drag.id, { rotation: rot }, true);
      }
    }
  };

  const endDrag = () => {
    // One history entry per gesture: snapshot was taken on the first commit,
    // so push a commit now only if we actually transformed something.
    if (drag.mode === "move" || drag.mode === "resize" || drag.mode === "rotate") {
      st.getState().commit();
    }
    setDrag({ mode: "none" });
    setGuides([]);
  };

  const cursor =
    spaceDown || drag.mode === "pan" ? "grabbing" :
    drag.mode === "marquee" ? "crosshair" : "default";

  const handles = box ? handlePositions(box) : null;
  const showChrome = !!box && !editingTextId;

  return (
    <div
      ref={ref}
      className="absolute inset-0 no-select"
      style={{ cursor }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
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
            if (el.hidden || el.kind === "group") return null;
            const child = el.kind === "frame" && el.childId
              ? (page.elements.find((c) => c.id === el.childId) as ImageElement | undefined)
              : undefined;
            return (
              <div
                key={el.id}
                data-canvas-item={el.id}
                style={{
                  position: "absolute",
                  left: el.x, top: el.y, width: el.w, height: el.h,
                  transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                  opacity: el.opacity,
                  pointerEvents: "none",
                }}
              >
                {editingTextId === el.id && el.kind === "text" ? (
                  <TextEditor el={el as TextElement} />
                ) : (
                  <ElementView el={el} child={child} />
                )}
              </div>
            );
          })}
        </div>
      </div>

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

      {/* selection chrome */}
      {showChrome && box && handles && (
        <>
          {/* outline */}
          <div
            className="pointer-events-none absolute border"
            style={{
              left: panX + box.x * zoom, top: panY + box.y * zoom,
              width: box.w * zoom, height: box.h * zoom,
              borderColor: "var(--brand)",
              background: "color-mix(in srgb, var(--brand) 7%, transparent)",
            }}
          />
          {/* corner handles — 12px visual inside a 32px hit area (observed) */}
          {(["nw", "ne", "se", "sw"] as HandleId[]).map((h) => (
            <div
              key={h}
              onPointerDown={(e) => beginHandle(e, h)}
              className="absolute grid place-items-center"
              style={{
                left: panX + handles[h].x * zoom - 16,
                top: panY + handles[h].y * zoom - 16,
                width: 32, height: 32, cursor: CURSOR_FOR[h],
              }}
              aria-label={`Resize from ${h}`}
            >
              {/* 12px circle in a 32px hit area — measured (E-09). */}
              <span
                className="block rounded-full border bg-[var(--handle-fill)]"
                style={{
                  width: 12, height: 12, borderColor: "var(--handle)",
                  boxShadow: "rgba(57,70,96,.14) 0 0 4px 1px, rgba(43,53,74,.3) 0 1px 2px",
                }}
              />
            </div>
          ))}
          {/* side handles — 26×16 pills (observed) */}
          {(["n", "e", "s", "w"] as HandleId[]).map((h) => {
            const vertical = h === "e" || h === "w";
            return (
              <div
                key={h}
                onPointerDown={(e) => beginHandle(e, h)}
                className="absolute grid place-items-center"
                style={{
                  left: panX + handles[h].x * zoom - 16,
                  top: panY + handles[h].y * zoom - 16,
                  width: 32, height: 32, cursor: CURSOR_FOR[h],
                }}
                aria-label={`Resize ${h}`}
              >
                {/* 6x18 pill — measured on Canva (evidence E-09); the old
                    26x16 was far chunkier than the real thing. */}
                <span
                  className="block border bg-[var(--handle-fill)]"
                  style={{
                    width: vertical ? 6 : 18, height: vertical ? 18 : 6,
                    borderRadius: 3,
                    borderColor: "var(--handle)",
                    boxShadow: "rgba(57,70,96,.14) 0 0 4px 1px, rgba(43,53,74,.3) 0 1px 2px",
                  }}
                />
              </div>
            );
          })}
          {/* rotate handle, 46px below the box (observed) */}
          <div
            onPointerDown={(e) => beginHandle(e, "rotate")}
            className="absolute grid cursor-grab place-items-center active:cursor-grabbing"
            style={{
              left: panX + handles.rotate.x * zoom - 16,
              top: panY + handles.rotate.y * zoom - 16,
              width: 32, height: 32,
            }}
            aria-label="Rotate selection"
          >
            <span className="grid size-6 place-items-center rounded-full bg-[var(--handle-fill)] shadow-[0_1px_4px_rgba(0,0,0,.3)]">
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="var(--handle)" strokeWidth="2.4" strokeLinecap="round">
                <path d="M4 10a8 8 0 1 1 1.6 6" /><path d="M3 4v6h6" />
              </svg>
            </span>
          </div>

          <QuickActions box={box} zoom={zoom} panX={panX} panY={panY} />
        </>
      )}
    </div>
  );
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}

/** Inline text editing — double-click enters, Escape/blur exits. */
function TextEditor({ el }: { el: TextElement }) {
  const update = useEditor((s) => s.updateElement);
  const setEditing = useEditor((s) => s.setEditingText);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  return (
    <textarea
      ref={ref}
      defaultValue={el.text}
      onChange={(e) => update(el.id, { text: e.target.value } as Partial<AnyElement>, true)}
      onBlur={() => { useEditor.getState().commit(); setEditing(null); }}
      onKeyDown={(e) => {
        if (e.key === "Escape") { e.currentTarget.blur(); }
        e.stopPropagation();
      }}
      spellCheck={false}
      style={{
        width: "100%", height: "100%",
        pointerEvents: "auto",
        resize: "none", border: "none", outline: "2px solid var(--brand)", background: "transparent",
        fontFamily: `"${el.fontFamily}", Inter, sans-serif`,
        fontSize: el.fontSize,
        fontWeight: el.fontWeight,
        fontStyle: el.italic ? "italic" : "normal",
        color: el.color,
        textAlign: el.align,
        lineHeight: el.lineHeight,
        letterSpacing: `${el.letterSpacing}em`,
        padding: 0, margin: 0, overflow: "hidden",
      }}
    />
  );
}

/**
 * Rulers along the top and left edges, in design units.
 *
 * `showRulers` existed in the store and in the File menu but nothing read it,
 * so the menu entry was a toggle that did nothing. The tick ladder is the
 * timeline's idea reused: pick a step that keeps labels about 80px apart, so
 * the rulers stay readable from 10% to 500% zoom.
 */
function Rulers({
  width, height, zoom, panX, panY,
}: { width: number; height: number; zoom: number; panX: number; panY: number }) {
  const SIZE = 18;
  const ladder = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500];
  const step = ladder.find((v) => v * zoom >= 80) ?? ladder[ladder.length - 1];

  const ticks = (extent: number) => {
    const out: number[] = [];
    for (let v = 0; v <= extent; v += step) out.push(v);
    return out;
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30" aria-hidden>
      {/* top */}
      <div
        className="absolute left-0 top-0 w-full border-b border-[var(--border)] bg-[var(--raised)]"
        style={{ height: SIZE }}
      >
        {ticks(width).map((v) => (
          <span key={v} className="absolute top-0 h-full" style={{ left: panX + v * zoom }}>
            <span className="absolute bottom-0 h-1.5 w-px bg-[var(--track-strong)]" />
            <span className="absolute left-1 top-0.5 text-[9px] text-fg-subtle tabular-nums">{v}</span>
          </span>
        ))}
      </div>

      {/* left */}
      <div
        className="absolute left-0 top-0 h-full border-r border-[var(--border)] bg-[var(--raised)]"
        style={{ width: SIZE }}
      >
        {ticks(height).map((v) => (
          <span key={v} className="absolute left-0 w-full" style={{ top: panY + v * zoom }}>
            <span className="absolute right-0 h-px w-1.5 bg-[var(--track-strong)]" />
            <span
              className="absolute left-0.5 top-1 origin-top-left -rotate-90 text-[9px] text-fg-subtle tabular-nums"
              style={{ transformOrigin: "0 0", translate: "0 14px" }}
            >
              {v}
            </span>
          </span>
        ))}
      </div>

      {/* corner */}
      <div
        className="absolute left-0 top-0 border-b border-r border-[var(--border)] bg-[var(--raised)]"
        style={{ width: SIZE, height: SIZE }}
      />
    </div>
  );
}
