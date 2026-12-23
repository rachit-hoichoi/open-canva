import { useEffect, useRef, useState } from "react";
import { inkPath, makeVector, scalePath } from "@open-canva/core";
import { useEditor } from "@/store/editor";

const W = 560, H = 220;

/** Sign with the mouse, a pen or a finger; the signature becomes one drawing on the page. */
export function SignatureDialog() {
  const open = useEditor((s) => s.tool === "signature");
  const setTool = useEditor((s) => s.setTool);
  const [strokes, setStrokes] = useState<[number, number][][]>([]);
  const [color, setColor] = useState("#14213d");
  const dialog = useRef<HTMLDialogElement>(null);
  const drawing = useRef(false);

  useEffect(() => {
    if (!open) return;
    setStrokes([]);
    dialog.current?.showModal();
  }, [open]);
  if (!open) return null;

  const at = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const place = () => {
    const s = useEditor.getState(), k = (s.doc.width * 0.3) / W;
    // every stroke becomes a path of one drawing, so it moves and scales as a whole
    const ink = strokes.map((pts) => inkPath(pts, 4)).filter((i) => !!i);
    if (ink.length) {
      const x = Math.min(...ink.map((i) => i.x)), y = Math.min(...ink.map((i) => i.y));
      const w = Math.max(...ink.map((i) => i.x + i.w)) - x, h = Math.max(...ink.map((i) => i.y + i.h)) - y;
      const paths = ink.map((i) => ({ d: scalePath(i.d, 1, 1, i.x - x, i.y - y) }));
      s.addElements([{ ...makeVector(paths, w, h, s.doc.width / 2, s.doc.height / 2, w * k, h * k), name: "Signature", color, strokeWidth: 4 }]);
    }
    setTool("select");
  };

  return (
    <dialog
      ref={dialog} onClose={() => useEditor.getState().tool === "signature" && setTool("select")} aria-labelledby="sign-title"
      className="m-auto w-[min(640px,calc(100vw-32px))] rounded-2xl bg-[var(--raised)] p-5 text-fg shadow-[var(--shadow-overlay)] backdrop:bg-black/50"
    >
      <h2 id="sign-title" className="mb-3 text-base font-semibold">Draw your signature</h2>
      <svg
        viewBox={`0 0 ${W} ${H}`} className="w-full touch-none cursor-crosshair rounded-xl border border-[var(--border)] bg-white"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; const p = at(e); setStrokes((s) => [...s, [p]]); }}
        onPointerMove={(e) => { if (!drawing.current) return; const p = at(e); setStrokes((s) => [...s.slice(0, -1), [...s[s.length - 1], p]]); }}
        onPointerUp={() => { drawing.current = false; }}
        onPointerCancel={() => { drawing.current = false; }}
      >
        <line x1="40" x2={W - 40} y1={H - 48} y2={H - 48} stroke="#c9ccd3" strokeWidth="1" />
        {strokes.map((pts, i) => {
          const p = inkPath(pts, 4);
          return p && <path key={i} d={p.d} transform={`translate(${p.x} ${p.y})`} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />;
        })}
      </svg>
      <div className="mt-3 flex items-center gap-2">
        {["#14213d", "#111111", "#1d4ed8"].map((c) => (
          <button key={c} type="button" aria-label={`Ink ${c}`} aria-pressed={c === color} onClick={() => setColor(c)}
            className={`size-7 rounded-full border-2 ${c === color ? "border-[var(--brand)]" : "border-transparent"}`} style={{ background: c }} />
        ))}
        <button type="button" onClick={() => setStrokes([])} className="h-9 rounded-lg px-3 text-sm hover:bg-[var(--hover-layer)]">Clear</button>
        <span className="flex-1" />
        <button type="button" onClick={() => setTool("select")} className="h-9 rounded-lg px-3 text-sm hover:bg-[var(--hover-layer)]">Cancel</button>
        <button type="button" disabled={!strokes.length} onClick={place} className="h-9 rounded-lg bg-[var(--brand)] px-4 text-sm font-medium text-white disabled:opacity-40">Add to page</button>
      </div>
    </dialog>
  );
}
