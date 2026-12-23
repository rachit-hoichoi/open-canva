import { useEffect, useRef, useState } from "react";
import { settleTime, type PlannedPage } from "@open-canva/core";
import { useEditor } from "@/store/editor";
import { Player } from "@/lib/player";

/**
 * Plays the page's animation over the page itself, whenever one is chosen.
 * The element views underneath are left alone, so nothing has to be put back.
 */
export function PagePreview({ width, height }: { width: number; height: number }) {
  const asked = useEditor((s) => s.previewMotion);
  const ref = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(0);

  useEffect(() => { if (asked) setPlaying(asked); }, [asked]);

  useEffect(() => {
    const canvas = ref.current;
    if (!playing || !canvas) return;
    const s = useEditor.getState(), page = s.doc.pages[s.pageIndex], next = s.doc.pages[s.pageIndex + 1];
    const across = s.previewTransition && next;
    const k = Math.min(2, (s.zoom || 1) * window.devicePixelRatio);
    canvas.width = Math.max(1, Math.round(width * k)); canvas.height = Math.max(1, Math.round(height * k));
    const plan: PlannedPage[] = across
      ? [{ index: 0, page, start: -60, end: 0.5 }, { index: 1, page: next, start: 0.5, end: 60 }]
      : [{ index: 0, page, start: 0, end: settleTime(page) + 1.6 }];
    const length = across ? 1.8 : plan[0].end;
    // the page is drawn in its own units, whatever size the canvas is on screen
    const player = new Player(canvas, { width: s.doc.width, height: s.doc.height }, true);
    let frame = 0, stopped = false;
    void player.prepare(plan.map((p) => p.page)).then(() => {
      if (stopped) return;
      const t0 = performance.now();
      const step = () => {
        const t = (performance.now() - t0) / 1000;
        if (t >= length) { setPlaying(0); return; }
        player.draw(plan, t, true);
        canvas.style.visibility = "visible";
        frame = requestAnimationFrame(step);
      };
      step();
    });
    // editing takes over from a preview at once
    const stop = () => setPlaying(0);
    window.addEventListener("pointerdown", stop);
    return () => { stopped = true; cancelAnimationFrame(frame); window.removeEventListener("pointerdown", stop); player.dispose(); };
  }, [playing, width, height]);

  if (!playing) return null;
  return <canvas ref={ref} data-page-preview className="pointer-events-none invisible absolute inset-0 z-10 size-full" />;
}
