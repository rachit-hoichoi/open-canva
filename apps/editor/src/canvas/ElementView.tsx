import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import {
  elementOps, filterCss, isNeutral, placeImage, scalePath, shapePath,
  type AnyElement, type FrameElement, type ImageElement, type ImageFilters, type ImageOp, type VideoElement,
} from "@open-canva/core";
import { footageTime, measure, measureVersion, onFontsChanged, opsToSvg, playableUrl } from "@open-canva/render";
import { useEditor } from "@/store/editor";

/* -------------------------------------------------------------------------- */
/*  What an element looks like on the canvas                                   */
/*                                                                             */
/*  Text, shapes, lines, drawings, tables and charts are described once, in    */
/*  core/lib/scene.ts, and drawn from that description here and in every       */
/*  export. Only pictures and footage are left to the browser's own <img> and  */
/*  <video>, placed with the same arithmetic the exports use.                  */
/* -------------------------------------------------------------------------- */

const subscribeFonts = (fn: () => void) => onFontsChanged(fn);
/** Changes when a font arrives, because text laid out before that is wrong. */
export const useFontsVersion = () => useSyncExternalStore(subscribeFonts, measureVersion);

/** Something an <img> or <video> can load, for any source a design may hold. */
export function useUrl(src: string | undefined): string | undefined {
  const direct = src && !src.startsWith("asset:") ? src : undefined;
  const [held, setHeld] = useState<{ src: string; url: string } | null>(null);
  useEffect(() => {
    if (!src || direct) return;
    let live = true;
    void playableUrl(src).then((url) => { if (live && url) setHeld({ src, url }); });
    return () => { live = false; };
  }, [src, direct]);
  return direct ?? (held && held.src === src ? held.url : undefined);
}

function Drawing({ el }: { el: AnyElement }) {
  const fonts = useFontsVersion();
  const html = useMemo(
    () => opsToSvg(elementOps(el, { measure }), { prefix: `c${el.id.replace(/[^\w-]/g, "")}` }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [el, fonts],
  );
  return (
    <svg
      aria-hidden
      width={el.w}
      height={el.h}
      viewBox={`0 0 ${Math.max(el.w, 0.01)} ${Math.max(el.h, 0.01)}`}
      style={{ display: "block", overflow: "visible" }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

const naturals = new Map<string, { w: number; h: number }>();

function place(size: { w: number; h: number } | undefined, op: Pick<ImageOp, "w" | "h" | "fit" | "ox" | "oy" | "crop">, filters: ImageFilters | undefined) {
  const filter = isNeutral(filters) ? undefined : filterCss(filters!);
  if (!size) {
    return {
      box: { left: 0, top: 0, width: op.w, height: op.h },
      media: { width: "100%", height: "100%", objectFit: op.fit, filter } as CSSProperties,
    };
  }
  const p = placeImage(size.w, size.h, { x: 0, y: 0, ...op });
  const kx = p.w / p.sw, ky = p.h / p.sh;
  return {
    box: { left: p.x, top: p.y, width: p.w, height: p.h },
    media: {
      position: "absolute", left: -p.sx * kx, top: -p.sy * ky,
      width: size.w * kx, height: size.h * ky, maxWidth: "none", filter,
    } as CSSProperties,
  };
}

function Picture({ el, w, h, fit = el.fit }: { el: ImageElement; w: number; h: number; fit?: ImageElement["fit"] }) {
  const url = useUrl(el.src);
  const [, loaded] = useState(0);
  const size = naturals.get(el.src);
  const { box, media } = place(size, { w, h, fit, ox: el.offsetX, oy: el.offsetY, crop: el.crop }, el.filters);
  if (!url) return <div style={{ width: w, height: h, background: "#e5e7eb" }} />;
  return (
    <div style={{ position: "absolute", overflow: "hidden", ...box }}>
      <img
        src={url}
        alt=""
        draggable={false}
        decoding="async"
        style={media}
        onLoad={(e) => {
          const i = e.currentTarget;
          // An SVG with no size of its own reports 0; its box is then the best guess.
          naturals.set(el.src, { w: i.naturalWidth || w, h: i.naturalHeight || h });
          if (!size) loaded((v) => v + 1);
        }}
      />
    </div>
  );
}

const rounded = (r: number, w: number, h: number) => Math.min(r, w / 2, h / 2);

function FrameView({ el, child }: { el: FrameElement; child: ImageElement }) {
  const d = useMemo(() => scalePath(shapePath(el.shape), el.w / 100, el.h / 100), [el.shape, el.w, el.h]);
  return (
    <div style={{ position: "absolute", inset: 0, clipPath: `path("${d}")` }}>
      <Picture el={child} w={el.w} h={el.h} fit="cover" />
    </div>
  );
}

/**
 * Footage follows the timeline on a video project. On a page that has no
 * timeline it holds its first frame until it is played from the toolbar.
 */
function VideoView({ el }: { el: VideoElement }) {
  const url = useUrl(el.src);
  const poster = useUrl(el.poster);
  const ref = useRef<HTMLVideoElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>();
  const latest = useRef(el);
  latest.current = el;

  useEffect(() => {
    const v = ref.current;
    if (!v || !url) return;
    const follow = () => {
      const s = useEditor.getState();
      const it = latest.current;
      const scene = s.doc.video ? s.doc.clips?.find((c) => c.kind === "scene" && c.pageId === s.doc.pages[s.pageIndex]?.id) : undefined;
      v.muted = it.muted;
      v.volume = Math.max(0, Math.min(1, (it.volume / 100) * s.masterVolume));
      if (scene) {
        const t = footageTime(it, Math.max(0, s.playhead - scene.start));
        const past = !it.loop && s.playhead - scene.start >= it.trimEnd - it.trimStart;
        if (Math.abs(v.currentTime - t) > (s.playing ? 0.25 : 0.02)) v.currentTime = t;
        if (s.playing && !past) { if (v.paused) void v.play().catch(() => {}); }
        else if (!v.paused) v.pause();
      } else if (s.previewVideoId === it.id) {
        if (v.currentTime < it.trimStart - 0.05 || v.currentTime >= it.trimEnd - 0.03) v.currentTime = it.trimStart;
        if (v.paused) void v.play().catch(() => {});
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - it.trimStart) > 0.02) v.currentTime = it.trimStart;
      }
    };
    const onTime = () => {
      const s = useEditor.getState();
      const it = latest.current;
      if (s.previewVideoId !== it.id || v.currentTime < it.trimEnd - 0.05) return;
      if (it.loop) v.currentTime = it.trimStart; else s.set({ previewVideoId: null });
    };
    follow();
    v.addEventListener("loadedmetadata", follow);
    v.addEventListener("timeupdate", onTime);
    const stop = useEditor.subscribe(follow);
    return () => { stop(); v.removeEventListener("loadedmetadata", follow); v.removeEventListener("timeupdate", onTime); v.pause(); };
  }, [url]);

  const { box, media } = place(size, { w: el.w, h: el.h, fit: el.fit, ox: 0.5, oy: 0.5 }, el.filters);
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: rounded(el.cornerRadius, el.w, el.h) }}>
      <div style={{ position: "absolute", overflow: "hidden", ...box }}>
        {url ? (
          <video
            ref={ref} src={url} poster={poster} playsInline preload="auto" style={media}
            onLoadedMetadata={(e) => setSize({ w: e.currentTarget.videoWidth || el.w, h: e.currentTarget.videoHeight || el.h })}
          />
        ) : poster ? <img src={poster} alt="" style={{ width: "100%", height: "100%", objectFit: el.fit }} /> : (
          <div style={{ width: "100%", height: "100%", background: "#1f2430" }} />
        )}
      </div>
    </div>
  );
}

function View({ el, child }: { el: AnyElement; child?: ImageElement }) {
  switch (el.kind) {
    case "group": return null;
    case "image": return (
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: rounded(el.cornerRadius, el.w, el.h) }}>
        <Picture el={el} w={el.w} h={el.h} />
      </div>
    );
    case "video": return <VideoView el={el} />;
    case "frame": return child ? <FrameView el={el} child={child} /> : <Drawing el={el} />;
    default: return <Drawing el={el} />;
  }
}

/** Where an element sits is the wrapper's business, so moving one redraws nothing. */
const PLACEMENT = new Set(["x", "y", "rotation", "opacity", "locked", "name", "flipX", "flipY", "animation", "animateOn"]);
function sameLook(a: AnyElement | undefined, b: AnyElement | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const x = a as unknown as Record<string, unknown>, y = b as unknown as Record<string, unknown>;
  for (const k in x) if (!PLACEMENT.has(k) && x[k] !== y[k]) return false;
  for (const k in y) if (!PLACEMENT.has(k) && !(k in x)) return false;
  return true;
}

export const ElementView = memo(View, (a, b) => sameLook(a.el, b.el) && sameLook(a.child, b.child));

/** The box an element sits in, on the canvas and in presentations alike. */
export function boxStyle(el: AnyElement): CSSProperties {
  const t = [
    el.rotation ? `rotate(${el.rotation}deg)` : "",
    el.flipX || el.flipY ? `scale(${el.flipX ? -1 : 1}, ${el.flipY ? -1 : 1})` : "",
  ].filter(Boolean).join(" ");
  return {
    position: "absolute", left: el.x, top: el.y, width: el.w, height: el.h,
    transform: t || undefined, opacity: el.opacity,
    mixBlendMode: el.kind === "vector" && el.blend ? "multiply" : undefined,
  };
}
