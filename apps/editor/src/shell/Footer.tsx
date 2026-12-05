import { useEffect, useRef, useState } from "react";
import {
  Minus, Plus, Maximize2, LayoutGrid, StickyNote, Timer, HelpCircle, Layers, X, Play, Pause, RotateCcw,
} from "lucide-react";
import { useEditor } from "@/store/editor";
import { clipEnd } from "@open-canva/core";

/**
 * Footer / status bar.
 * Left: Notes · Timer. Right: zoom slider + %, Pages toggle, counter,
 * grid view, fullscreen, help — as observed.
 */
export function Footer() {
  const zoom = useEditor((s) => s.zoom);
  const setZoom = useEditor((s) => s.setZoom);
  const requestFit = useEditor((s) => s.requestFit);
  const doc = useEditor((s) => s.doc);
  const pageIndex = useEditor((s) => s.pageIndex);
  const showPages = useEditor((s) => s.showPages);
  const playhead = useEditor((s) => s.playhead);
  const set = useEditor((s) => s.set);

  const [overlay, setOverlay] = useState<null | "notes" | "timer" | "grid" | "help">(null);
  const pct = Math.round(zoom * 100);

  return (
    <>
      <footer
        className="relative z-20 flex shrink-0 items-center gap-1 border-t border-[var(--border)] bg-[var(--bg)] px-3"
        style={{ height: "var(--footer-h)" }}
      >
        <FootBtn icon={<StickyNote />} label="Notes" onClick={() => setOverlay("notes")} active={overlay === "notes"} />
        <FootBtn icon={<Timer />} label="Timer" onClick={() => setOverlay("timer")} active={overlay === "timer"} />

        <div className="ml-auto flex items-center gap-1">
          <button
            className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-4"
            onClick={() => setZoom(zoom / 1.2)} aria-label="Zoom out"
          >
            <Minus />
          </button>
          <input
            type="range"
            min={2} max={400} value={Math.min(400, pct)}
            onChange={(e) => setZoom(Number(e.target.value) / 100)}
            aria-label="Zoom"
            className="h-1 w-28 cursor-pointer appearance-none rounded-full bg-[var(--track)] accent-[var(--brand)]"
          />
          <button
            className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-4"
            onClick={() => setZoom(zoom * 1.2)} aria-label="Zoom in"
          >
            <Plus />
          </button>
          <button
            onClick={requestFit}
            className="min-w-[54px] rounded-lg px-2 py-1 text-[13px] font-medium text-fg tabular-nums hover:bg-[var(--hover-layer)]"
            title="Fit to screen"
          >
            {pct}%
          </button>

          <div className="mx-1 h-5 w-px bg-[var(--border)]" />

          <button
            onClick={() => set({ showPages: !showPages })}
            aria-pressed={showPages}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors [&_svg]:size-4 ${
              showPages ? "bg-[var(--hover-layer)] text-fg" : "text-fg-muted hover:bg-[var(--hover-layer)]"
            }`}
          >
            <Layers /> Pages
          </button>
          <span className="px-1 text-[13px] text-fg-muted tabular-nums">
            {doc.video
              ? `${fmt(playhead)} / ${fmt(videoTotal(doc))}`
              : `${pageIndex + 1} / ${doc.pages.length}`}
          </span>

          <FootBtn icon={<LayoutGrid />} label="Grid view" onClick={() => setOverlay("grid")} />
          <FootBtn icon={<Maximize2 />} label="Full screen" onClick={() => document.documentElement.requestFullscreen?.()} />
          <FootBtn icon={<HelpCircle />} label="Help" onClick={() => setOverlay("help")} active={overlay === "help"} />
        </div>
      </footer>

      {overlay === "notes" && <NotesOverlay onClose={() => setOverlay(null)} />}
      {overlay === "timer" && <TimerOverlay onClose={() => setOverlay(null)} />}
      {overlay === "grid" && <GridOverlay onClose={() => setOverlay(null)} />}
      {overlay === "help" && <HelpOverlay onClose={() => setOverlay(null)} />}
    </>
  );
}

function FootBtn({
  icon, label, onClick, active,
}: { icon: React.ReactNode; label: string; onClick?: () => void; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors [&_svg]:size-4 ${
        active ? "bg-[var(--hover-layer)] text-fg" : "text-fg-muted hover:bg-[var(--hover-layer)] hover:text-fg"
      }`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

// ───────────────────────── overlays ─────────────────────────

/** Esc closes, and the panel traps nothing — matching the other overlays. */
function useEscape(onClose: () => void) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", k, true);
    return () => document.removeEventListener("keydown", k, true);
  }, [onClose]);
}

function Sheet({
  title, onClose, children, wide,
}: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEscape(onClose);
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/35 p-6"
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`flex max-h-full flex-col overflow-hidden rounded-2xl bg-[var(--raised)] shadow-[var(--shadow-overlay)] ${wide ? "w-full max-w-4xl" : "w-full max-w-md"}`}>
        <header className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-[var(--hover-layer)] [&_svg]:size-4"
          >
            <X />
          </button>
        </header>
        <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

/** Per-page speaker notes, stored on the page itself. */
function NotesOverlay({ onClose }: { onClose: () => void }) {
  const pageIndex = useEditor((s) => s.pageIndex);
  const notes = useEditor((s) => s.doc.pages[s.pageIndex]?.notes ?? "");
  const write = (v: string) => {
    const s = useEditor.getState();
    const pages = s.doc.pages.map((p, i) => (i === s.pageIndex ? { ...p, notes: v } : p));
    s.set({ doc: { ...s.doc, pages, updatedAt: Date.now() } });
  };
  return (
    <Sheet title={`Notes — page ${pageIndex + 1}`} onClose={onClose}>
      <textarea
        autoFocus
        value={notes}
        onChange={(e) => write(e.target.value)}
        placeholder="Speaker notes for this page…"
        aria-label="Speaker notes"
        className="h-56 w-full resize-none rounded-xl border border-[var(--border)] bg-transparent p-3 text-[13px] leading-relaxed text-fg outline-none placeholder:text-fg-subtle focus:border-[var(--brand)]"
      />
      <p className="mt-2 text-[12px] text-fg-subtle">Notes are saved with the design and are not shown on the page.</p>
    </Sheet>
  );
}

/** Presentation timer: count up, or count down from a set number of minutes. */
function TimerOverlay({ onClose }: { onClose: () => void }) {
  const [running, setRunning] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [limit, setLimit] = useState(0); // 0 = count up
  const raf = useRef(0);

  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setSeconds((s) => s + dt);
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [running]);

  const shown = limit ? Math.max(0, limit * 60 - seconds) : seconds;
  const done = limit > 0 && seconds >= limit * 60;

  return (
    <Sheet title="Timer" onClose={onClose}>
      <div className="flex flex-col items-center gap-4 py-2">
        <span className={`text-[44px] font-semibold tabular-nums ${done ? "text-[var(--danger,#e5484d)]" : "text-fg"}`}>
          {fmt(shown)}
        </span>
        <div className="flex gap-2">
          <button
            onClick={() => setRunning((r) => !r)}
            aria-label={running ? "Pause timer" : "Start timer"}
            className="flex h-10 items-center gap-2 rounded-xl bg-[var(--brand)] px-4 text-[13px] font-medium text-white [&_svg]:size-4"
          >
            {running ? <Pause /> : <Play />} {running ? "Pause" : "Start"}
          </button>
          <button
            onClick={() => { setRunning(false); setSeconds(0); }}
            aria-label="Reset timer"
            className="flex h-10 items-center gap-2 rounded-xl border border-[var(--border)] px-4 text-[13px] font-medium text-fg [&_svg]:size-4"
          >
            <RotateCcw /> Reset
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          {[0, 5, 10, 20, 45].map((m) => (
            <button
              key={m}
              onClick={() => { setLimit(m); setSeconds(0); setRunning(false); }}
              aria-pressed={limit === m}
              className={`h-8 rounded-lg px-3 text-[12px] font-medium transition-colors ${
                limit === m ? "bg-brand-soft text-brand-text" : "text-fg-muted hover:bg-[var(--hover-layer)]"
              }`}
            >
              {m ? `${m} min` : "Count up"}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

/** All pages at once, click to jump — Canva's grid view. */
function GridOverlay({ onClose }: { onClose: () => void }) {
  const doc = useEditor((s) => s.doc);
  const pageIndex = useEditor((s) => s.pageIndex);
  const setPageIndex = useEditor((s) => s.setPageIndex);
  const ratio = doc.height / doc.width;

  return (
    <Sheet title={`All pages — ${doc.pages.length}`} onClose={onClose} wide>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
        {doc.pages.map((p, i) => (
          <button
            key={p.id}
            onClick={() => { setPageIndex(i); onClose(); }}
            aria-label={`Go to page ${i + 1}`}
            aria-current={i === pageIndex}
            className={`group relative overflow-hidden rounded-xl border-2 transition-colors ${
              i === pageIndex ? "border-[var(--brand)]" : "border-[var(--border)] hover:border-[var(--fg-subtle)]"
            }`}
          >
            <div className="relative w-full" style={{ paddingTop: `${ratio * 100}%`, background: p.background }}>
              {/* Elements are drawn to scale inside the thumbnail, so the grid
                  reads as the design rather than as empty cards. */}
              <div className="absolute inset-0">
                {p.elements.filter((e) => !e.hidden).slice(0, 40).map((e) => (
                  <span
                    key={e.id}
                    className="absolute block"
                    style={{
                      left: `${(e.x / doc.width) * 100}%`,
                      top: `${(e.y / doc.height) * 100}%`,
                      width: `${(e.w / doc.width) * 100}%`,
                      height: `${(e.h / doc.height) * 100}%`,
                      transform: e.rotation ? `rotate(${e.rotation}deg)` : undefined,
                      background:
                        e.kind === "text" ? "transparent"
                        : e.kind === "shape" ? (e as { fill?: string }).fill ?? "var(--track)"
                        : "var(--track)",
                      borderBottom: e.kind === "text" ? "2px solid var(--fg-subtle)" : undefined,
                      opacity: e.opacity,
                      borderRadius: 2,
                    }}
                  />
                ))}
              </div>
            </div>
            <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1.5 text-[10px] font-medium text-white tabular-nums">
              {i + 1}
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** The shortcut sheet, listing what useShortcuts actually binds. */
function HelpOverlay({ onClose }: { onClose: () => void }) {
  const video = useEditor((s) => s.doc.video);
  const mod = navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl";
  const groups: { title: string; keys: [string, string][] }[] = [
    {
      title: "Essentials",
      keys: [
        [`${mod} Z`, "Undo"], [`${mod} ⇧ Z`, "Redo"], [`${mod} C`, "Copy"], [`${mod} V`, "Paste"],
        [`${mod} X`, "Cut"], [`${mod} D`, "Duplicate"], [`${mod} A`, "Select all"], [`${mod} S`, "Save"],
      ],
    },
    {
      title: "Design",
      keys: [
        [`${mod} ⏎`, "Add page"], [`${mod} G`, "Group"], [`${mod} ⇧ G`, "Ungroup"],
        [`${mod} ⌥ L`, "Lock / unlock"], [`${mod} ]`, "Bring forward"], [`${mod} [`, "Send backward"],
        ["⌫", "Delete"], ["Arrows", "Nudge (⇧ for 10px)"],
      ],
    },
    {
      title: "View",
      keys: [
        [`${mod} +`, "Zoom in"], [`${mod} −`, "Zoom out"], [`${mod} 0`, "Fit to screen"],
        ["Space + drag", "Pan"], ["T", "Text panel"], ["R", "Elements panel"], ["Esc", "Deselect"],
      ],
    },
    ...(video
      ? [{
          title: "Timeline",
          keys: [
            ["Space", "Play / pause"], ["S", "Split at playhead"], ["J / K / L", "Back · pause · play"],
            ["← / →", "Step one frame (⇧ one second)"], ["Home", "Go to start"], ["⌫", "Delete clip (ripple)"],
          ] as [string, string][],
        }]
      : []),
  ];

  return (
    <Sheet title="Keyboard shortcuts" onClose={onClose} wide>
      <div className="grid gap-5 sm:grid-cols-2">
        {groups.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-fg-subtle">{g.title}</h3>
            <dl className="space-y-1">
              {g.keys.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-4 rounded-lg px-1 py-1 text-[13px]">
                  <dt className="text-fg-muted">{v}</dt>
                  <dd>
                    <kbd className="rounded-md border border-[var(--border)] bg-[var(--subtle)] px-1.5 py-0.5 font-sans text-[11px] font-medium text-fg">
                      {k}
                    </kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Sheet>
  );
}

/**
 * Video length comes from the timeline when there is one, so the footer agrees
 * with the timeline's own total rather than re-adding page durations.
 */
const videoTotal = (d: { pages: { duration?: number }[]; clips?: { start: number; inPoint: number; outPoint: number; speed: number }[] }) => {
  const clips = d.clips ?? [];
  if (clips.length) return Math.max(0, ...clips.map((c) => clipEnd(c as never)));
  return d.pages.reduce((a, p) => a + (p.duration ?? 5), 0);
};
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
