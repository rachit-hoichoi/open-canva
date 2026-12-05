import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play, Pause, Plus, Music, Film, Scissors, Trash2, Copy, ZoomIn, ZoomOut,
  SkipBack, SkipForward, Volume2, VolumeX, Lock, Eye, EyeOff, Sliders, Layers,
} from "lucide-react";
import { useEditor } from "@/store/editor";
import type { Clip } from "@open-canva/core";
import { clipDuration, clipEnd } from "@open-canva/core";
import {
  clipPeaks, formatTime, gradeToFilter, moveClip, projectDuration, rulerSteps,
} from "@open-canva/core";
import { audioEngine } from "@/lib/audioEngine";

/**
 * Video timeline.
 *
 * Built for real edits, not a toy strip: the ruler scrolls and zooms so an
 * 8–10 minute project is workable, clips drag and trim against a snap
 * threshold converted from the measured 5 screen px, and the playhead is
 * scrubbable anywhere along the ruler.
 *
 * Layout follows the observed Canva timeline (evidence E-10): a transport row,
 * then a ruler, then stacked tracks with a fixed header column on the left.
 */

const HEADER_W = 132;
const SNAP_PX = 5; // same screen-space threshold the canvas uses

export function Timeline() {
  const doc = useEditor((s) => s.doc);
  const pageIndex = useEditor((s) => s.pageIndex);
  const setPageIndex = useEditor((s) => s.setPageIndex);
  const addPage = useEditor((s) => s.addPage);
  const playhead = useEditor((s) => s.playhead);
  const setPlayhead = useEditor((s) => s.setPlayhead);
  const playing = useEditor((s) => s.playing);
  const setPlaying = useEditor((s) => s.setPlaying);
  const selectedClipId = useEditor((s) => s.selectedClipId);
  const selectClip = useEditor((s) => s.selectClip);
  const scale = useEditor((s) => s.timelineScale);
  const setScale = useEditor((s) => s.setTimelineScale);

  const clips = useMemo(() => doc.clips ?? [], [doc.clips]);
  const tracks = doc.tracks ?? [];
  const total = projectDuration(clips);

  const scrollRef = useRef<HTMLDivElement>(null);
  const laneRef = useRef<HTMLDivElement>(null);
  const [, force] = useState(0);

  /** Scale so the whole project fits the visible lane width. */
  const fitScale = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const avail = el.clientWidth - HEADER_W - 24;
    if (avail < 80) return;
    setScale(avail / Math.max(1, total));
    el.scrollLeft = 0;
  }, [total, setScale]);

  // Fit once per document. A long project opened at the 24px/s default would
  // run minutes off screen, so the first view shows the whole thing — then the
  // user's own zoom is left alone.
  const fittedFor = useRef<string>("");
  useEffect(() => {
    if (fittedFor.current === doc.id) return;
    fittedFor.current = doc.id;
    const t = setTimeout(fitScale, 0);
    return () => clearTimeout(t);
  }, [doc.id, fitScale]);

  // ── playback clock ───────────────────────────────────────────
  //
  // When there is audio, the AUDIO clock drives the playhead: sound cannot be
  // nudged back into step, so the picture has to follow it. With no audio
  // there is nothing to follow, and a rAF accumulator is used instead.
  const raf = useRef(0);
  useEffect(() => {
    if (!playing) return;

    let last = performance.now();
    const step = (now: number) => {
      const fromAudio = audioEngine.position();
      const next =
        fromAudio !== null
          ? fromAudio
          : useEditor.getState().playhead + (now - last) / 1000;
      last = now;

      if (next >= total) {
        useEditor.getState().setPlayhead(total);
        useEditor.getState().setPlaying(false);
        return;
      }
      useEditor.getState().setPlayhead(next);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, total]);

  // ── audio transport ──────────────────────────────────────────
  //
  // Keyed on `playing` alone: a seek while paused must not start sound, and a
  // re-render from any other state change must not restart it.
  useEffect(() => {
    if (!playing) {
      audioEngine.stop();
      return;
    }
    const s = useEditor.getState();
    void audioEngine.play(
      s.doc.clips ?? [],
      s.doc.tracks ?? [],
      s.playhead,
      (c) => c.assetId,
    );
    return () => audioEngine.stop();
  }, [playing]);

  // Rebuild decoded buffers for assets restored from a saved document: the
  // doc keeps the data: URL, but the AudioBuffer cannot be serialised.
  const assets = useEditor((s) => s.audioAssets);
  useEffect(() => {
    for (const a of assets) if (!audioEngine.has(a.id)) void audioEngine.rehydrate(a);
  }, [assets]);

  const masterVolume = useEditor((s) => s.masterVolume);
  useEffect(() => { audioEngine.setMasterGain(masterVolume); }, [masterVolume]);

  // Follow the playhead into whichever scene it sits inside, so the stage
  // shows the right page. Scene clips live on track 0.
  useEffect(() => {
    const scene = clips.find(
      (c) => c.kind === "scene" && playhead >= c.start && playhead < clipEnd(c),
    );
    if (!scene?.pageId) return;
    const i = doc.pages.findIndex((p) => p.id === scene.pageId);
    if (i >= 0 && i !== pageIndex) setPageIndex(i);
  }, [playhead, clips, doc.pages, pageIndex, setPageIndex]);

  // Keep the playhead in view while playing.
  useEffect(() => {
    if (!playing) return;
    const el = scrollRef.current;
    if (!el) return;
    const x = playhead * scale;
    const left = el.scrollLeft;
    const right = left + el.clientWidth - HEADER_W;
    if (x < left || x > right - 60) el.scrollLeft = Math.max(0, x - el.clientWidth / 3);
  }, [playhead, playing, scale]);

  const togglePlay = () => {
    if (!playing && playhead >= total - 0.01) setPlayhead(0);
    setPlaying(!playing);
  };

  // ── scrubbing ────────────────────────────────────────────────
  const timeFromEvent = useCallback(
    (clientX: number) => {
      const lane = laneRef.current;
      if (!lane) return 0;
      const r = lane.getBoundingClientRect();
      return Math.max(0, (clientX - r.left) / scale);
    },
    [scale],
  );

  const scrub = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setPlaying(false);
    setPlayhead(timeFromEvent(e.clientX));
    const move = (ev: PointerEvent) => setPlayhead(timeFromEvent(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // ── ctrl+wheel zoom, matching the canvas ─────────────────────
  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const el = scrollRef.current;
    const anchorTime = el ? (el.scrollLeft + e.clientX - (el.getBoundingClientRect().left + HEADER_W)) / scale : 0;
    const next = Math.max(2, Math.min(240, scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    setScale(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.scrollLeft = Math.max(0, anchorTime * next - (e.clientX - (el.getBoundingClientRect().left + HEADER_W)));
    });
  };

  const { major, minor } = rulerSteps(total, scale);
  const laneW = Math.max(total * scale + 160, 600);

  return (
    <div
      className="absolute inset-x-0 bottom-0 z-10 flex flex-col border-t border-[var(--border)] bg-[var(--bg)]"
      style={{ height: 232 }}
    >
      <Transport
        playhead={playhead}
        total={total}
        playing={playing}
        fps={doc.fps}
        onToggle={togglePlay}
        onHome={() => { setPlaying(false); setPlayhead(0); }}
        onEnd={() => { setPlaying(false); setPlayhead(total); }}
        scale={scale}
        setScale={setScale}
        onFit={fitScale}
      />

      <div
        ref={scrollRef}
        onWheel={onWheel}
        className="scrollbar-slim relative min-h-0 flex-1 overflow-x-auto overflow-y-hidden"
      >
        <div className="flex" style={{ width: HEADER_W + laneW }}>
          {/* sticky header column */}
          <div
            className="sticky left-0 z-20 shrink-0 bg-[var(--bg)]"
            style={{ width: HEADER_W }}
          >
            <div className="h-6 border-b border-[var(--border)]" />
            {tracks.map((t, i) => (
              <TrackHeader key={t.id} track={t} index={i} onChange={() => force((n) => n + 1)} />
            ))}
          </div>

          {/* lanes */}
          <div ref={laneRef} className="relative" style={{ width: laneW }}>
            {/* ruler */}
            <div
              onPointerDown={scrub}
              className="relative h-6 cursor-ew-resize border-b border-[var(--border)] select-none"
            >
              {Array.from({ length: Math.ceil(total / minor) + 2 }, (_, i) => {
                const t = i * minor;
                const isMajor = Math.abs(t % major) < 1e-6;
                return (
                  <span
                    key={i}
                    className="absolute bottom-0 w-px bg-[var(--track-strong)]"
                    style={{ left: t * scale, height: isMajor ? 9 : 4, opacity: isMajor ? 0.9 : 0.45 }}
                  />
                );
              })}
              {Array.from({ length: Math.ceil(total / major) + 2 }, (_, i) => (
                <span
                  key={i}
                  className="absolute top-0.5 pl-1 text-[10px] text-fg-subtle tabular-nums"
                  style={{ left: i * major * scale }}
                >
                  {formatTime(i * major)}
                </span>
              ))}
            </div>

            {/* tracks */}
            {tracks.map((t, i) => (
              <Lane
                key={t.id}
                index={i}
                height={t.height}
                clips={clips.filter((c) => c.track === i)}
                allClips={clips}
                scale={scale}
                selectedId={selectedClipId}
                onSelect={selectClip}
                locked={t.locked}
              />
            ))}

            {/* add-scene button, parked after the last scene */}
            <button
              onClick={() => addPage()}
              className="absolute grid size-8 place-items-center rounded-md border border-dashed border-[var(--border)] text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-4"
              style={{
                left: (clips.filter((c) => c.track === 0).reduce((m, c) => Math.max(m, clipEnd(c)), 0)) * scale + 6,
                top: 30,
              }}
              aria-label="Add scene"
            >
              <Plus />
            </button>

            {/* playhead */}
            <div
              className="pointer-events-none absolute top-0 z-10 w-px bg-[var(--brand)]"
              style={{ left: playhead * scale, height: "100%" }}
            >
              <span className="absolute -left-[5px] -top-0.5 size-[11px] rounded-sm bg-[var(--brand)]" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ───────────────────────── transport ─────────────────────────

function Transport({
  playhead, total, playing, fps, onToggle, onHome, onEnd, scale, setScale, onFit,
}: {
  playhead: number; total: number; playing: boolean; fps?: number;
  onToggle: () => void; onHome: () => void; onEnd: () => void;
  scale: number; setScale: (s: number) => void; onFit: () => void;
}) {
  const split = useEditor((s) => s.splitAtPlayhead);
  const selectedId = useEditor((s) => s.selectedClipId);
  const del = useEditor((s) => s.deleteClip);
  const dup = useEditor((s) => s.duplicateClip);
  const setSidePanel = useEditor((s) => s.setSidePanel);
  const sidePanel = useEditor((s) => s.sidePanel);

  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-[var(--border)] px-2">
      <TBtn onClick={onHome} title="Go to start"><SkipBack /></TBtn>
      <button
        onClick={onToggle}
        aria-label={playing ? "Pause" : "Play"}
        className="grid size-8 place-items-center rounded-full bg-[var(--brand)] text-white transition-opacity hover:opacity-90 [&_svg]:size-4"
      >
        {playing ? <Pause /> : <Play />}
      </button>
      <TBtn onClick={onEnd} title="Go to end"><SkipForward /></TBtn>

      <span className="ml-2 text-[12px] font-medium text-fg tabular-nums">
        {formatTime(playhead, fps)}
      </span>
      <span className="text-[12px] text-fg-subtle">/</span>
      <span className="text-[12px] text-fg-muted tabular-nums">{formatTime(total)}</span>

      <div className="mx-1.5 h-5 w-px bg-[var(--border)]" />

      <TBtn onClick={split} title="Split at playhead (S)"><Scissors /></TBtn>
      <TBtn onClick={() => selectedId && dup(selectedId)} title="Duplicate clip" disabled={!selectedId}><Copy /></TBtn>
      <TBtn onClick={() => selectedId && del(selectedId, true)} title="Delete clip (ripple)" disabled={!selectedId}><Trash2 /></TBtn>
      <TBtn
        onClick={() => setSidePanel("adjust")}
        title="Adjust colour"
        disabled={!selectedId}
        active={sidePanel === "adjust"}
      >
        <Sliders />
      </TBtn>

      <div className="ml-auto flex items-center gap-1">
        <MasterVolume />
        <div className="mx-1 h-5 w-px bg-[var(--border)]" />
        <TBtn onClick={() => setScale(scale / 1.4)} title="Zoom out"><ZoomOut /></TBtn>
        <button
          onClick={onFit}
          title="Fit project to width"
          className="h-7 rounded-lg px-2 text-[11px] font-medium text-fg-muted tabular-nums hover:bg-[var(--hover-layer)]"
        >
          {scale < 10 ? `${(scale * 60).toFixed(0)}px/min` : `${scale.toFixed(0)}px/s`}
        </button>
        <TBtn onClick={() => setScale(scale * 1.4)} title="Zoom in"><ZoomIn /></TBtn>
      </div>
    </div>
  );
}

/**
 * Master output level.
 *
 * Mute is a separate toggle from the slider rather than "drag to zero", so
 * unmuting restores the level you had — losing it is the thing that makes a
 * combined control annoying.
 */
function MasterVolume() {
  const v = useEditor((s) => s.masterVolume);
  const setV = useEditor((s) => s.setMasterVolume);
  const last = useRef(1);

  const muted = v === 0;
  const toggle = () => {
    if (muted) setV(last.current || 1);
    else { last.current = v; setV(0); }
  };

  return (
    <div className="flex items-center gap-1.5">
      <TBtn onClick={toggle} title={muted ? "Unmute output" : "Mute output"} active={muted}>
        {muted ? <VolumeX /> : <Volume2 />}
      </TBtn>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(v * 100)}
        aria-label="Master volume"
        onChange={(e) => setV(Number(e.target.value) / 100)}
        className="h-1 w-16 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
      />
    </div>
  );
}

function TBtn({
  children, onClick, title, disabled, active,
}: { children: React.ReactNode; onClick?: () => void; title: string; disabled?: boolean; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      disabled={disabled}
      aria-pressed={active}
      className={`grid size-8 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-35 [&_svg]:size-4 ${
        active ? "bg-brand-soft text-brand-text" : "text-fg hover:bg-[var(--hover-layer)]"
      }`}
    >
      {children}
    </button>
  );
}

// ───────────────────────── track header ─────────────────────────

function TrackHeader({
  track, index, onChange,
}: { track: NonNullable<ReturnType<typeof useEditor.getState>["doc"]["tracks"]>[number]; index: number; onChange: () => void }) {
  const icons = [<Film key="f" />, <Layers key="l" />, <Music key="m" />];
  const patch = (p: Partial<typeof track>) => {
    const s = useEditor.getState();
    const tracks = (s.doc.tracks ?? []).map((t, i) => (i === index ? { ...t, ...p } : t));
    s.set({ doc: { ...s.doc, tracks } });
    onChange();
  };

  return (
    <div
      className="flex items-center gap-1 border-b border-[var(--border)] pl-2 pr-1"
      style={{ height: track.height }}
    >
      <span className="text-fg-muted [&_svg]:size-3.5">{icons[index] ?? icons[1]}</span>
      <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-fg-muted">{track.name}</span>
      {track.kind === "audio" ? (
        <HBtn on={track.muted} onClick={() => patch({ muted: !track.muted })} title={track.muted ? "Unmute" : "Mute"}>
          {track.muted ? <VolumeX /> : <Volume2 />}
        </HBtn>
      ) : (
        <HBtn on={track.hidden} onClick={() => patch({ hidden: !track.hidden })} title={track.hidden ? "Show" : "Hide"}>
          {track.hidden ? <EyeOff /> : <Eye />}
        </HBtn>
      )}
      <HBtn on={track.locked} onClick={() => patch({ locked: !track.locked })} title={track.locked ? "Unlock" : "Lock"}>
        <Lock />
      </HBtn>
    </div>
  );
}

function HBtn({
  children, on, onClick, title,
}: { children: React.ReactNode; on?: boolean; onClick: () => void; title: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={on}
      className={`grid size-5 place-items-center rounded transition-colors [&_svg]:size-3 ${
        on ? "text-brand-text" : "text-fg-subtle hover:text-fg"
      }`}
    >
      {children}
    </button>
  );
}

// ───────────────────────── lane + clips ─────────────────────────

function Lane({
  index, height, clips, allClips, scale, selectedId, onSelect, locked,
}: {
  index: number; height: number; clips: Clip[]; allClips: Clip[]; scale: number;
  selectedId: string | null; onSelect: (id: string | null) => void; locked: boolean;
}) {
  return (
    <div
      className="relative border-b border-[var(--border)]"
      style={{ height }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}
    >
      {!clips.length && (
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-fg-subtle">
          {index === 2 ? "Drop audio here" : index === 1 ? "Drop media here" : ""}
        </span>
      )}
      {clips.map((c) => (
        <ClipView
          key={c.id}
          clip={c}
          allClips={allClips}
          scale={scale}
          height={height}
          selected={c.id === selectedId}
          onSelect={onSelect}
          locked={locked || !!c.locked}
        />
      ))}
    </div>
  );
}

function ClipView({
  clip, allClips, scale, height, selected, onSelect, locked,
}: {
  clip: Clip; allClips: Clip[]; scale: number; height: number;
  selected: boolean; onSelect: (id: string) => void; locked: boolean;
}) {
  const [snapAt, setSnapAt] = useState<number | null>(null);
  const page = useEditor((s) => s.doc.pages.find((p) => p.id === clip.pageId));

  const w = clipDuration(clip) * scale;
  const left = clip.start * scale;

  /** Drag the body: move the clip, snapping to neighbouring edges. */
  const startMove = (e: React.PointerEvent) => {
    if (locked) return;
    e.stopPropagation();
    onSelect(clip.id);
    const x0 = e.clientX;
    const start0 = clip.start;
    const store = useEditor.getState();
    let moved = false;

    const move = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / scale;
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      if (!moved) { store.commit(); moved = true; }
      const { clip: next, snappedTo } = moveClip(
        clip, start0 + dt, allClips, useEditor.getState().playhead, SNAP_PX / scale,
      );
      setSnapAt(snappedTo);
      useEditor.getState().updateClip(clip.id, { start: next.start }, true);
    };
    const up = () => {
      setSnapAt(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  /** Drag an edge: trim into the source, non-destructively. */
  const startTrim = (edge: "in" | "out") => (e: React.PointerEvent) => {
    if (locked) return;
    e.stopPropagation();
    onSelect(clip.id);
    const x0 = e.clientX;
    const base = clip;
    let committed = false;

    const move = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / scale;
      if (!committed && Math.abs(ev.clientX - x0) < 3) return;
      if (!committed) { useEditor.getState().commit(); committed = true; }
      // Re-derive from the gesture's STARTING clip, so the drag is absolute:
      // applying a delta to the live clip each frame would compound.
      const store = useEditor.getState();
      store.setClips(
        (store.doc.clips ?? []).map((c) => (c.id === clip.id ? applyTrim(base, edge, dt) : c)),
        true,
      );
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      // A scene's length IS its page's duration, so write it back and re-lay
      // the track — every later scene shifts by the amount this one changed.
      const s = useEditor.getState();
      const c = (s.doc.clips ?? []).find((x) => x.id === clip.id);
      if (c?.kind === "scene" && c.pageId) {
        const pages = s.doc.pages.map((p) => (p.id === c.pageId ? { ...p, duration: clipDuration(c) } : p));
        s.set({ doc: { ...s.doc, pages } });
        s.syncSceneClips();
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const bg =
    clip.kind === "scene" ? page?.background ?? "#ddd"
    : clip.kind === "audio" ? "var(--brand-soft)"
    : "var(--subtle)";

  return (
    <>
      <div
        onPointerDown={startMove}
        className={`group absolute top-1 overflow-hidden rounded-md border transition-shadow ${
          selected ? "border-[var(--brand)] shadow-[0_0_0_1px_var(--brand)]" : "border-[var(--border)]"
        } ${locked ? "cursor-not-allowed opacity-70" : "cursor-grab active:cursor-grabbing"}`}
        style={{ left, width: Math.max(10, w), height: height - 8, background: bg }}
        title={`${clip.name} · ${clipDuration(clip).toFixed(1)}s`}
      >
        {/* colour grade preview on media clips */}
        {clip.kind !== "scene" && clip.kind !== "audio" && (
          <div className="absolute inset-0" style={{ filter: gradeToFilter(clip.grade) }} />
        )}

        {clip.kind === "audio" && <Waveform clip={clip} width={w} height={height - 8} />}

        <span className="pointer-events-none absolute inset-x-1 top-0.5 truncate text-[10px] font-medium text-fg">
          {clip.name}
        </span>
        <span className="pointer-events-none absolute bottom-0.5 left-1 rounded bg-black/45 px-1 text-[9px] text-white tabular-nums">
          {clipDuration(clip).toFixed(1)}s
        </span>
        {clip.muted && <VolumeX className="pointer-events-none absolute bottom-0.5 right-1 size-3 text-fg-muted" />}

        {/* trim handles */}
        {!locked && (
          <>
            <span
              onPointerDown={startTrim("in")}
              className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-[var(--brand)] opacity-0 transition-opacity group-hover:opacity-80"
              role="separator"
              aria-label={`Trim ${clip.name} start`}
            />
            <span
              onPointerDown={startTrim("out")}
              className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-[var(--brand)] opacity-0 transition-opacity group-hover:opacity-80"
              role="separator"
              aria-label={`Trim ${clip.name} end`}
            />
          </>
        )}
      </div>

      {/* snap guide, matching the canvas guide colour */}
      {snapAt !== null && (
        <span
          className="pointer-events-none absolute top-0 z-20 w-px bg-[var(--guide)]"
          style={{ left: snapAt * scale, height }}
        />
      )}
    </>
  );
}

/**
 * Waveform inside an audio clip, with its fade ramps drawn over it.
 *
 * Canvas rather than elements: a 10-minute clip at high zoom is thousands of
 * bars, and that many DOM nodes makes every timeline scroll janky. The peak
 * data is resampled to exactly the pixel width, so zooming never redraws more
 * bars than there are pixels to show them in.
 */
function Waveform({ clip, width, height }: { clip: Clip; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const asset = useEditor((s) => (clip.assetId ? s.audioAssets.find((a) => a.id === clip.assetId) : undefined));

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !asset || width < 2 || height < 2) return;

    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.max(1, Math.floor(width * dpr));
    cv.height = Math.max(1, Math.floor(height * dpr));
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const bins = Math.max(1, Math.floor(width));
    const peaks = clipPeaks(asset, clip, bins);
    const mid = height / 2;
    const usable = height - 10;

    ctx.fillStyle = getComputedStyle(cv).getPropertyValue("--brand").trim() || "#6d4aff";
    ctx.globalAlpha = clip.muted ? 0.25 : 0.65;
    for (let i = 0; i < peaks.length; i++) {
      const h = Math.max(1, peaks[i] * usable);
      ctx.fillRect(i, mid - h / 2, 1, h);
    }

    // Fade ramps, drawn as the wedge of signal they remove.
    const visible = clipDuration(clip);
    if (visible > 0 && (clip.fadeIn > 0 || clip.fadeOut > 0)) {
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = "rgba(0,0,0,1)";
      if (clip.fadeIn > 0) {
        const w = (clip.fadeIn / visible) * width;
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(0, height); ctx.closePath();
        ctx.fill();
      }
      if (clip.fadeOut > 0) {
        const w = (clip.fadeOut / visible) * width;
        ctx.beginPath();
        ctx.moveTo(width, 0); ctx.lineTo(width, height); ctx.lineTo(width - w, 0); ctx.closePath();
        ctx.fill();
      }
    }
  }, [asset, clip, width, height]);

  if (!asset) {
    return (
      <span className="pointer-events-none absolute inset-0 grid place-items-center text-[10px] text-fg-subtle">
        audio unavailable
      </span>
    );
  }
  return <canvas ref={ref} className="pointer-events-none absolute inset-0" style={{ width, height }} />;
}

/** Pure helper so a trim drag is absolute against the gesture's start clip. */
function applyTrim(base: Clip, edge: "in" | "out", deltaSeconds: number): Clip {
  const speed = base.speed || 1;
  const minLen = 0.1;
  if (edge === "in") {
    const nextIn = Math.max(0, Math.min(base.inPoint + deltaSeconds * speed, base.outPoint - minLen * speed));
    return { ...base, inPoint: nextIn, start: base.start + (nextIn - base.inPoint) / speed };
  }
  const nextOut = Math.max(
    base.inPoint + minLen * speed,
    Math.min(base.outPoint + deltaSeconds * speed, base.sourceDuration),
  );
  return { ...base, outPoint: nextOut };
}
