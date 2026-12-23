import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, ScreenShare, TimerReset, X } from "lucide-react";
import { DEFAULT_PAGE_SECONDS, formatTime, planPages, plannedSeconds, settleTime, type DesignDoc, type Page, type PlannedPage } from "@open-canva/core";
import { footageOn } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { Player } from "@/lib/player";
import { followLink, linkAt } from "@/lib/links";
import { PageThumb } from "@/ui/PageThumb";

/** Shows the design full screen, or beside its notes for whoever is speaking. */
export function Presenter() {
  const mode = useEditor((s) => s.presenting);
  const [doc, setDoc] = useState<DesignDoc | null>(null);
  // the design is fixed when the show starts
  useLayoutEffect(() => { setDoc(mode ? useEditor.getState().doc : null); }, [mode]);
  if (!mode || !doc) return null;
  if (mode === "presenter") return <SpeakerView doc={doc} />;
  return doc.video ? <FilmView doc={doc} /> : <ShowView doc={doc} />;
}

const close = () => useEditor.getState().set({ presenting: null });

/** As sharp as the screen is, but no larger than 4K. */
function fitCanvas(canvas: HTMLCanvasElement, doc: DesignDoc) {
  const dpr = window.devicePixelRatio || 1;
  const k = Math.min((screen.width * dpr) / doc.width, (screen.height * dpr) / doc.height, 3840 / Math.max(doc.width, doc.height));
  canvas.width = Math.max(1, Math.round(doc.width * k));
  canvas.height = Math.max(1, Math.round(doc.height * k));
}

/** The slides, which one is up, and a canvas that plays it. */
function useSlides(doc: DesignDoc, auto: boolean) {
  const slides = useMemo(() => {
    const shown = doc.pages.map((page, index) => ({ page, index })).filter((s) => !s.page.hidden);
    return shown.length ? shown : [{ page: doc.pages[0], index: 0 }];
  }, [doc]);
  const [{ at, from }, setPlace] = useState(() => {
    const here = slides.findIndex((s) => s.index >= useEditor.getState().pageIndex);
    return { at: Math.max(0, here), from: null as Page | null };
  });
  const canvas = useRef<HTMLCanvasElement>(null);
  const audience = useRef<HTMLCanvasElement | null>(null);
  const player = useRef<Player | null>(null);

  const go = useCallback((to: number) => setPlace((p) => {
    const next = Math.max(0, Math.min(slides.length - 1, to));
    // only a step forward plays the change between two pages
    return next === p.at ? p : { at: next, from: next === p.at + 1 ? slides[p.at].page : null };
  }), [slides]);
  const goToPage = useCallback((page: number) => {
    const i = slides.findIndex((s) => s.index === page);
    if (i >= 0) go(i);
  }, [slides, go]);

  useEffect(() => {
    if (!canvas.current) return;
    fitCanvas(canvas.current, doc);
    player.current = new Player(canvas.current, doc);
    return () => { player.current?.dispose(); player.current = null; };
  }, [doc]);

  const mirror = useCallback(() => {
    const from = canvas.current, to = audience.current;
    if (!from || !to) return;
    if (to.width !== from.width || to.height !== from.height) { to.width = from.width; to.height = from.height; }
    to.getContext("2d")?.drawImage(from, 0, 0);
  }, []);

  useEffect(() => {
    const p = player.current, page = slides[at].page, next = slides[at + 1]?.page;
    if (!p) return;
    const plan: PlannedPage[] = [
      ...(from ? [{ index: 0, page: from, start: -60, end: 0 }] : []),
      { index: 1, page, start: 0, end: Infinity },
    ];
    const stay = page.duration ?? DEFAULT_PAGE_SECONDS;
    const still = Math.max(settleTime(page), 1) + 0.1, moving = footageOn(page).length > 0;
    let frame = 0, stopped = false;
    void p.prepare([from, page].filter((x): x is Page => !!x)).then(() => {
      if (stopped) return;
      const t0 = performance.now();
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        p.draw(plan, t, true);
        mirror();
        if (auto && t >= stay && slides.length > 1) { go(at + 1 < slides.length ? at + 1 : 0); return; }
        // once everything has arrived there is nothing left to redraw
        if (auto || moving || t < still) frame = requestAnimationFrame(step);
        // so the next change starts at once
        if (t >= still && next) { void p.prepare([page, next]); }
      };
      step();
    });
    return () => { stopped = true; cancelAnimationFrame(frame); };
  }, [slides, at, from, auto, go, mirror]);

  return { slides, at, page: slides[at], canvas, audience, mirror, go, goToPage };
}
type Slides = ReturnType<typeof useSlides>;

/** Keys that move through a show. They are caught before the editor's own shortcuts see them. */
function useKeys(on: { next: () => void; back: () => void; first?: () => void; last?: () => void; space?: () => void }, extra?: Window | null) {
  const latest = useRef(on);
  latest.current = on;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const o = latest.current, k = e.key;
      const button = (e.target as Element | null)?.closest?.("button, input");
      e.stopPropagation();
      if (button && (k === " " || k === "Enter" || k === "Tab")) return;
      if (k === "Tab") return;
      const act =
        k === "Escape" ? close
        : k === " " ? o.space ?? o.next
        : ["ArrowRight", "ArrowDown", "PageDown", "Enter"].includes(k) ? o.next
        : ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k) ? o.back
        : k === "Home" ? o.first : k === "End" ? o.last : undefined;
      if (act) { e.preventDefault(); act(); }
    };
    window.addEventListener("keydown", key, true);
    extra?.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); extra?.removeEventListener("keydown", key, true); };
  }, [extra]);
}

/** Full screen, with controls that fade away while nobody is moving the mouse. */
function Screen({ children, controls }: { children: React.ReactNode; controls: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [awake, setAwake] = useState(true);
  const timer = useRef(0);
  const wake = () => {
    setAwake(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAwake(false), 2500);
  };
  useEffect(() => {
    let was = false;
    const changed = () => { if (document.fullscreenElement) was = true; else if (was) close(); };
    document.addEventListener("fullscreenchange", changed);
    // a browser may refuse; the show then fills the window instead
    void root.current?.requestFullscreen?.().catch(() => {});
    wake();
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      clearTimeout(timer.current);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  return (
    <div ref={root} role="dialog" aria-modal aria-label="Presentation" onPointerMove={wake} className="fixed inset-0 z-[90] grid place-items-center bg-black" style={{ cursor: awake ? undefined : "none" }}>
      {children}
      <div className={`absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-[#1b1c21]/90 p-1.5 text-white transition-opacity focus-within:opacity-100 ${awake ? "opacity-100" : "opacity-0"}`}>
        {controls}
      </div>
    </div>
  );
}

function Btn({ label, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button title={label} aria-label={label} {...rest} className="grid size-9 place-items-center rounded-lg hover:bg-white/15 disabled:opacity-35 [&_svg]:size-[18px]" />;
}

/** The slide itself. A click follows a link under it, or moves on. */
function Slide({ doc, show, className = "", style }: { doc: DesignDoc; show: Slides; className?: string; style?: React.CSSProperties }) {
  const find = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return linkAt(show.page.page, { x: ((e.clientX - r.left) / r.width) * doc.width, y: ((e.clientY - r.top) / r.height) * doc.height });
  };
  return (
    <canvas
      ref={show.canvas}
      data-slide={show.page.index}
      className={className}
      style={{ aspectRatio: `${doc.width} / ${doc.height}`, ...style }}
      onPointerMove={(e) => { e.currentTarget.style.cursor = find(e) ? "pointer" : ""; }}
      onClick={(e) => { const link = find(e); if (link) followLink(link, show.goToPage); else show.go(show.at + 1); }}
    />
  );
}

const filling = (doc: DesignDoc): React.CSSProperties => ({ width: `min(100vw, calc(100vh * ${doc.width / doc.height}))` });

function ShowView({ doc }: { doc: DesignDoc }) {
  const [auto, setAuto] = useState(false);
  const show = useSlides(doc, auto);
  const { at, go, slides } = show;
  useKeys({ next: () => go(at + 1), back: () => go(at - 1), first: () => go(0), last: () => go(slides.length - 1) });
  return (
    <Screen
      controls={
        <>
          <Btn label="Previous page" disabled={!at} onClick={() => go(at - 1)}><ChevronLeft /></Btn>
          <span className="min-w-14 text-center text-[13px] tabular-nums">{at + 1} / {slides.length}</span>
          <Btn label="Next page" disabled={at === slides.length - 1} onClick={() => go(at + 1)}><ChevronRight /></Btn>
          <Btn label={auto ? "Stop moving on by itself" : "Move on by itself"} aria-pressed={auto} onClick={() => setAuto(!auto)}>{auto ? <Pause /> : <Play />}</Btn>
          <Btn label="End the show" onClick={close}><X /></Btn>
        </>
      }
    >
      <Slide doc={doc} show={show} style={filling(doc)} />
    </Screen>
  );
}

/** A video design plays on its own timeline, which also runs its sound. */
function FilmView({ doc }: { doc: DesignDoc }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const playing = useEditor((s) => s.playing);
  const playhead = useEditor((s) => s.playhead);
  const { setPlayhead, setPlaying } = useEditor.getState();
  const plan = useMemo(() => planPages(doc), [doc]);
  const length = plannedSeconds(plan);

  useEffect(() => {
    if (!canvas.current || !plan.length) return;
    fitCanvas(canvas.current, doc);
    const player = new Player(canvas.current, doc);
    let frame = 0, stopped = false, loaded = -1;
    const near = (t: number) => Math.max(0, plan.findIndex((p) => t < p.end));
    // the scene on show, the one it came from and the one after are kept ready
    const load = (i: number) => { loaded = i; return player.prepare(plan.slice(Math.max(0, i - 1), i + 2).map((p) => p.page)); };
    setPlayhead(0);
    void load(0).then(() => {
      if (stopped) return;
      setPlaying(true);
      const step = () => {
        const s = useEditor.getState(), t = Math.min(s.playhead, length - 0.001), i = near(t);
        if (i !== loaded) void load(i);
        player.draw(plan, t, s.playing);
        frame = requestAnimationFrame(step);
      };
      step();
    });
    return () => { stopped = true; cancelAnimationFrame(frame); player.dispose(); setPlaying(false); };
  }, [doc, plan, length, setPlayhead, setPlaying]);

  const toggle = () => { if (!playing && playhead >= length - 0.05) setPlayhead(0); setPlaying(!playing); };
  useKeys({
    space: toggle, next: () => setPlayhead(Math.min(length, playhead + 5)), back: () => setPlayhead(Math.max(0, playhead - 5)),
    first: () => setPlayhead(0), last: () => setPlayhead(length),
  });
  return (
    <Screen
      controls={
        <>
          <Btn label={playing ? "Pause" : "Play"} onClick={toggle}>{playing ? <Pause /> : <Play />}</Btn>
          <input type="range" aria-label="Position" min={0} max={length} step={0.05} value={Math.min(playhead, length)} onChange={(e) => setPlayhead(Number(e.target.value))} className="h-1 w-[min(420px,40vw)] cursor-pointer accent-white" />
          <span className="px-2 text-[13px] tabular-nums">{formatTime(Math.min(playhead, length))} / {formatTime(length)}</span>
          <Btn label="End the show" onClick={close}><X /></Btn>
        </>
      }
    >
      <canvas ref={canvas} onClick={toggle} style={{ aspectRatio: `${doc.width} / ${doc.height}`, ...filling(doc) }} />
    </Screen>
  );
}

function Elapsed() {
  const [start, setStart] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((now - start) / 1000)), pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className="flex items-center gap-2">
      <span className="text-[26px] font-semibold tabular-nums" aria-label="Time since the start">{s >= 3600 && `${Math.floor(s / 3600)}:`}{pad(Math.floor(s / 60) % 60)}:{pad(s % 60)}</span>
      <Btn label="Start the timer again" onClick={() => { setStart(Date.now()); setNow(Date.now()); }}><TimerReset /></Btn>
    </div>
  );
}

/** For the speaker: this page, the next one, the notes and the time. The audience gets a window of its own. */
function SpeakerView({ doc }: { doc: DesignDoc }) {
  const show = useSlides(doc, false);
  const { at, go, slides, audience, mirror } = show;
  const [win, setWin] = useState<Window | null>(null);
  const move = { next: () => go(at + 1), back: () => go(at - 1), first: () => go(0), last: () => go(slides.length - 1) };
  useKeys(move, win);

  const openAudience = () => {
    if (win && !win.closed) { win.focus(); return; }
    const w = window.open("", "open-canva-audience", "popup,width=1120,height=660");
    if (!w) { useEditor.getState().set({ notice: "The browser blocked the audience window. Allow pop-ups for this page and try again." }); return; }
    w.document.title = doc.title;
    w.document.body.style.cssText = "margin:0;height:100vh;display:grid;place-items:center;background:#000;overflow:hidden";
    const c = w.document.createElement("canvas");
    c.style.cssText = "max-width:100vw;max-height:100vh";
    c.ondblclick = () => { void w.document.documentElement.requestFullscreen().catch(() => {}); };
    c.title = "Double-click for full screen";
    w.document.body.replaceChildren(c);
    audience.current = c;
    mirror();
    setWin(w);
  };
  useEffect(() => {
    if (!win) return;
    const gone = () => { audience.current = null; setWin(null); };
    win.addEventListener("pagehide", gone);
    return () => win.removeEventListener("pagehide", gone);
  }, [win, audience]);
  useEffect(() => () => win?.close(), [win]);

  const next = slides[at + 1]?.page;
  return (
    <div role="dialog" aria-modal aria-label="Presenter view" className="fixed inset-0 z-[90] flex flex-col bg-[#101116] text-white">
      <div className="flex items-center justify-between gap-4 px-6 py-3">
        <Elapsed />
        <div className="flex items-center gap-2">
          <button onClick={openAudience} className="flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-[13px] font-semibold text-[#16161c]">
            <ScreenShare className="size-4" /> {win ? "Show the audience window" : "Open the audience window"}
          </button>
          <Btn label="End the show" onClick={close}><X /></Btn>
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] gap-6 px-6 pb-4">
        <div className="grid min-h-0 place-items-center">
          <Slide doc={doc} show={show} className="max-h-full max-w-full rounded-lg" style={{ width: `min(100%, calc((100vh - 150px) * ${doc.width / doc.height}))` }} />
        </div>
        <div className="flex min-h-0 flex-col gap-3">
          <p className="text-[12px] text-white/60">{next ? "Next" : "This is the last page"}</p>
          {next && <div className="w-full max-w-[360px] overflow-hidden rounded-lg" style={{ aspectRatio: `${doc.width} / ${doc.height}`, maxHeight: "32vh" }}><PageThumb page={next} width={480} /></div>}
          <p className="mt-3 text-[12px] text-white/60">Notes</p>
          <div className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap text-[19px] leading-relaxed">
            {show.page.page.notes || <span className="text-white/50">No notes on this page.</span>}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-center gap-2 pb-4">
        <Btn label="Previous page" disabled={!at} onClick={move.back}><ChevronLeft /></Btn>
        <span className="min-w-16 text-center text-[13px] tabular-nums">{at + 1} / {slides.length}</span>
        <Btn label="Next page" disabled={!next} onClick={move.next}><ChevronRight /></Btn>
      </div>
    </div>
  );
}
