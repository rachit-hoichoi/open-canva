import { useEffect, useMemo, useRef, useState } from "react";
import { centerOf, placeImage, rotatePt, type AnyElement, type FrameElement, type ImageElement } from "@open-canva/core";
import { useEditor } from "@/store/editor";
import { useUrl } from "./ElementView";

type Rect = { x: number; y: number; w: number; h: number };
const SIDES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
type Side = (typeof SIDES)[number];
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));

/** The whole picture's box, in the element's own coordinates, from how it is cropped now. */
function wholeOf(img: ImageElement, w: number, h: number, nw: number, nh: number): Rect {
  const p = placeImage(nw, nh, { x: 0, y: 0, w, h, fit: img.fit, ox: img.offsetX, oy: img.offsetY, crop: img.crop });
  const kx = p.w / p.sw, ky = p.h / p.sh;
  return { x: p.x - p.sx * kx, y: p.y - p.sy * ky, w: nw * kx, h: nh * ky };
}

/**
 * Cropping: drag the picture under the crop box, pull the box's edges, or zoom.
 * A picture inside a frame keeps the frame's shape, so only it moves.
 */
export function CropOverlay({ el, child, zoom, panX, panY }: {
  el: AnyElement; child?: ImageElement; zoom: number; panX: number; panY: number;
}) {
  const img = (child ?? el) as ImageElement;
  const url = useUrl(img.src);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const i = new Image();
    i.onload = () => { if (live) setSize({ w: i.naturalWidth || 1, h: i.naturalHeight || 1 }); };
    i.src = url;
    return () => { live = false; };
  }, [url]);
  return size && url
    ? <Cropper key={el.id} el={el} img={img} framed={!!child} url={url} size={size} zoom={zoom} panX={panX} panY={panY} />
    : null;
}

function Cropper({ el, img, framed, url, size, zoom, panX, panY }: {
  el: AnyElement; img: ImageElement; framed: boolean; url: string; size: { w: number; h: number }; zoom: number; panX: number; panY: number;
}) {
  const base = useRef({ x: el.x, y: el.y, w: el.w, h: el.h, rotation: el.rotation, flipX: !!el.flipX, flipY: !!el.flipY }).current;
  const first = useMemo(() => {
    const whole = wholeOf(img, base.w, base.h, size.w, size.h);
    // a "contain" picture leaves bare strips; the crop box hugs the picture instead
    const x = Math.max(0, whole.x), y = Math.max(0, whole.y);
    const box = framed ? { x: 0, y: 0, w: base.w, h: base.h } : {
      x, y, w: Math.min(base.w, whole.x + whole.w) - x, h: Math.min(base.h, whole.y + whole.h) - y,
    };
    return { whole, box };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [s, setS] = useState(first);
  const now = useRef(s);
  const committed = useRef(false);
  const grab = useRef<{ side: Side | "move"; x: number; y: number; from: typeof s } | null>(null);

  const apply = (next: typeof s) => {
    now.current = next;
    setS(next);
    const st = useEditor.getState();
    if (!committed.current) { st.commit(); committed.current = true; }
    const { whole, box } = next;
    const crop = {
      x: clamp((box.x - whole.x) / whole.w, 0, 1), y: clamp((box.y - whole.y) / whole.h, 0, 1),
      w: clamp(box.w / whole.w, 0.001, 1), h: clamp(box.h / whole.h, 0.001, 1),
    };
    const look = { crop, fit: "cover", offsetX: 0.5, offsetY: 0.5 } as Partial<ImageElement>;
    if (framed) { st.updateElement(img.id, look as Partial<AnyElement>, true); return; }
    // the box grew or shrank off centre, and the element turns about its centre
    const mirror = (v: number, whole: number, on: boolean) => (on ? whole - v : v);
    const mid = { x: base.x + mirror(box.x + box.w / 2, base.w, base.flipX), y: base.y + mirror(box.y + box.h / 2, base.h, base.flipY) };
    const c = rotatePt(mid, centerOf(base), base.rotation);
    st.updateElement(img.id, { ...look, x: c.x - box.w / 2, y: c.y - box.h / 2, w: box.w, h: box.h } as Partial<AnyElement>, true);
  };

  const onMove = (e: React.PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    e.stopPropagation();
    const d = rotatePt({ x: (e.clientX - g.x) / zoom, y: (e.clientY - g.y) / zoom }, { x: 0, y: 0 }, -base.rotation);
    const dx = base.flipX ? -d.x : d.x, dy = base.flipY ? -d.y : d.y;
    const { whole, box } = g.from;
    if (g.side === "move") {
      apply({
        box,
        whole: {
          ...whole,
          x: clamp(whole.x + dx, box.x + box.w - whole.w, box.x),
          y: clamp(whole.y + dy, box.y + box.h - whole.h, box.y),
        },
      });
      return;
    }
    const MIN = 12 / zoom;
    let l = box.x, t = box.y, r = box.x + box.w, b = box.y + box.h;
    if (g.side.includes("w")) l = clamp(l + dx, whole.x, r - MIN);
    if (g.side.includes("e")) r = clamp(r + dx, l + MIN, whole.x + whole.w);
    if (g.side.includes("n")) t = clamp(t + dy, whole.y, b - MIN);
    if (g.side.includes("s")) b = clamp(b + dy, t + MIN, whole.y + whole.h);
    apply({ whole, box: { x: l, y: t, w: r - l, h: b - t } });
  };

  /** 1 is the smallest size that still covers the box. */
  const least = Math.max(s.box.w / size.w, s.box.h / size.h);
  const level = s.whole.w / size.w / least;
  const zoomTo = (v: number) => {
    const { whole, box } = now.current;
    const k = (v * least * size.w) / whole.w;
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const w = whole.w * k, h = whole.h * k;
    apply({
      box,
      whole: {
        w, h,
        x: clamp(cx - (cx - whole.x) * k, box.x + box.w - w, box.x),
        y: clamp(cy - (cy - whole.y) * k, box.y + box.h - h, box.y),
      },
    });
  };
  const done = () => useEditor.setState({ cropId: null });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== "Escape") return;
      e.preventDefault(); e.stopPropagation(); done();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  const start = (side: Side | "move") => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    grab.current = { side, x: e.clientX, y: e.clientY, from: now.current };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const px = (r: Rect) => ({ left: r.x * zoom, top: r.y * zoom, width: r.w * zoom, height: r.h * zoom });
  const { box, whole } = s;
  // the element shows what is kept; the pale picture shows only what is cut away
  const outside = `path(evenodd, "M0 0H${whole.w * zoom}V${whole.h * zoom}H0Z M${(box.x - whole.x) * zoom} ${(box.y - whole.y) * zoom}h${box.w * zoom}v${box.h * zoom}h${-box.w * zoom}Z")`;

  return (
    <>
      <div
        className="absolute z-20"
        style={{
          left: panX + base.x * zoom, top: panY + base.y * zoom, width: base.w * zoom, height: base.h * zoom,
          transform: `rotate(${base.rotation}deg) scale(${base.flipX ? -1 : 1}, ${base.flipY ? -1 : 1})`,
        }}
        onPointerMove={onMove}
        onPointerUp={(e) => { e.stopPropagation(); grab.current = null; }}
        onPointerCancel={() => { grab.current = null; }}
        onDoubleClick={(e) => { e.stopPropagation(); done(); }}
      >
        <img src={url} alt="" draggable={false} className="pointer-events-none absolute max-w-none opacity-35" style={{ ...px(whole), clipPath: outside }} />
        <div className="absolute cursor-move" style={px(whole)} onPointerDown={start("move")} />
        <div className="pointer-events-none absolute border-2 border-[var(--brand)]" style={px(box)}>
          {[1, 2].map((i) => <span key={`v${i}`} className="absolute inset-y-0 w-px bg-white/50" style={{ left: `${(i * 100) / 3}%` }} />)}
          {[1, 2].map((i) => <span key={`h${i}`} className="absolute inset-x-0 h-px bg-white/50" style={{ top: `${(i * 100) / 3}%` }} />)}
        </div>
        {!framed && SIDES.map((side) => {
          const x = side.includes("w") ? 0 : side.includes("e") ? 1 : 0.5, y = side.includes("n") ? 0 : side.includes("s") ? 1 : 0.5;
          const wide = side === "n" || side === "s", tall = side === "e" || side === "w";
          return (
            <div
              key={side}
              aria-label={`Crop ${side}`}
              onPointerDown={start(side)}
              className="absolute grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center"
              style={{ left: (box.x + box.w * x) * zoom, top: (box.y + box.h * y) * zoom, cursor: `${side}-resize` }}
            >
              <span
                className="block border border-[var(--handle)] bg-[var(--handle-fill)] shadow"
                style={{ width: tall ? 6 : wide ? 22 : 12, height: wide ? 6 : tall ? 22 : 12, borderRadius: 3 }}
              />
            </div>
          );
        })}
      </div>
      <div
        className="absolute z-30 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[var(--raised)] px-4 py-2 text-[13px] shadow-[var(--shadow-overlay)]"
        style={{ left: panX + (el.x + el.w / 2) * zoom, top: panY + (el.y + el.h) * zoom + 24 }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <label className="flex items-center gap-2 text-fg-muted">
          Zoom
          <input
            type="range" min={1} max={4} step={0.01} value={clamp(level, 1, 4)}
            onChange={(e) => zoomTo(Number(e.target.value))} aria-label="Zoom picture" className="w-28 accent-[var(--brand)]"
          />
        </label>
        <button type="button" className="font-medium text-fg-muted hover:text-fg" onClick={() => apply(first)}>Reset</button>
        <button type="button" className="rounded-full bg-[var(--brand)] px-3 py-1 font-semibold text-white" onClick={done}>Done</button>
      </div>
    </>
  );
}

export const croppable = (el: AnyElement | null | undefined, els: AnyElement[]): boolean =>
  el?.kind === "image" || (el?.kind === "frame" && els.some((c) => c.id === (el as FrameElement).childId && c.kind === "image"));
