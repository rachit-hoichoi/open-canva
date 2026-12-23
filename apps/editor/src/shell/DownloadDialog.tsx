import { useEffect, useRef, useState } from "react";
import { printDpi } from "@open-canva/core";
import { downloadDesign, type ExportFormat, type ExportOptions } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { Dialog } from "@/ui/Dialog";
import { Check, Slider, fieldClass, mainButton, softButton } from "@/ui/controls";

const NAMES: Record<ExportFormat, string> = { png: "PNG", jpg: "JPG", svg: "SVG", pdf: "PDF", pptx: "PowerPoint", gif: "GIF", mp4: "MP4 video" };

export function DownloadDialog() {
  const format = useEditor((s) => s.download);
  return format && <Options key={format} format={format} />;
}

function Options({ format }: { format: ExportFormat }) {
  const { set } = useEditor.getState();
  const doc = useEditor((s) => s.doc);
  const pages = doc.pages.filter((p) => !p.hidden).length;
  const [o, setO] = useState<ExportOptions>({
    scale: 2, allPages: false, quality: 0.9,
    width: Math.min(doc.width, format === "gif" ? 720 : 1920), fps: format === "gif" ? 12.5 : 30,
  });
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const change = (patch: Partial<ExportOptions>) => setO((v) => ({ ...v, ...patch }));
  const busy = progress !== null;
  const still = format === "png" || format === "jpg" || format === "svg";
  const film = format === "gif" || format === "mp4";
  const k = film ? (o.width ?? doc.width) / doc.width : o.scale ?? 1;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  const size = film ? `${even(doc.width * k)} × ${even(doc.height * k)} px` : `${Math.round(doc.width * k)} × ${Math.round(doc.height * k)} px`;

  const start = async () => {
    const s = useEditor.getState();
    stop.current = new AbortController();
    setMessage(null);
    setProgress(0);
    try {
      const notes = await downloadDesign(s, format, { ...o, audio: s.audioAssets, signal: stop.current.signal, onProgress: setProgress });
      if (notes.length) setMessage(notes.join(" "));
      else set({ download: null });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setMessage(`The file could not be made: ${(e as Error).message}`);
    } finally {
      setProgress(null);
    }
  };

  return (
    <Dialog title="Download" width={440} onClose={() => set({ download: null })}>
      <fieldset disabled={busy} className="flex flex-col gap-4 disabled:opacity-60">
        <label className="block">
          <span className="mb-1.5 block text-[12px] text-fg-muted">File type</span>
          <select value={format} onChange={(e) => set({ download: e.target.value as ExportFormat })} className={fieldClass}>
            {Object.entries(NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>

        {(format === "png" || format === "jpg") && (
          <Slider label="Size" min={0.5} max={4} step={0.5} value={o.scale ?? 2} display={`${o.scale}× · ${size}`} onChange={(scale) => change({ scale })} />
        )}
        {(format === "jpg" || format === "pdf") && (
          <Slider label="Quality" min={0.3} max={1} step={0.05} value={o.quality ?? 0.9} display={`${Math.round((o.quality ?? 0.9) * 100)}%`} onChange={(quality) => change({ quality })} />
        )}
        {film && (
          <>
            <Slider label="Width" min={320} max={Math.max(320, Math.min(doc.width, format === "gif" ? 1080 : 3840))} step={20} value={o.width ?? doc.width} display={size} onChange={(width) => change({ width })} />
            <label className="block">
              <span className="mb-1.5 block text-[12px] text-fg-muted">Frames per second</span>
              <select value={o.fps} onChange={(e) => change({ fps: Number(e.target.value) })} className={fieldClass}>
                {(format === "gif" ? [10, 12.5, 20, 25] : [24, 30, 60]).map((n) => <option key={n}>{n}</option>)}
              </select>
            </label>
          </>
        )}
        {(still || (format === "pdf")) && (
          <div>
            {still && pages > 1 && <Check label={`All ${pages} pages, as a zip file`} checked={!!o.allPages} onChange={(allPages) => change({ allPages })} />}
            {(format === "png" || format === "svg") && <Check label="Transparent background" checked={!!o.transparent} onChange={(transparent) => change({ transparent })} />}
            {format === "pdf" && (
              <>
                <Check label="Crop marks and bleed" checked={!!o.print} onChange={(print) => change({ print })} />
                <Check label="CMYK colours for a print shop" checked={!!o.cmyk} onChange={(cmyk) => change({ cmyk })} />
                {o.print && <p className="mt-1 text-[12px] text-fg-muted">Printed at {printDpi(doc)} dots per inch. Let backgrounds and pictures run past the page edge.</p>}
              </>
            )}
          </div>
        )}
        {!still && pages > 1 && <p className="text-[12px] text-fg-muted">All {pages} pages are included. Hidden pages are left out.</p>}
      </fieldset>

      {message && <p role="status" className="mt-4 rounded-xl bg-[var(--hover-layer)] p-3 text-[13px]">{message}</p>}

      <div className="mt-5 flex items-center gap-3">
        {busy ? (
          <>
            <progress className="h-1.5 flex-1 accent-[var(--brand)]" value={progress} max={1} aria-label="Progress" />
            <span className="w-10 text-right text-[12px] tabular-nums text-fg-muted">{Math.round(progress * 100)}%</span>
            <button className={softButton} onClick={() => stop.current?.abort()}>Cancel</button>
          </>
        ) : (
          <button className={`${mainButton} w-full`} onClick={() => { void start(); }}>Download</button>
        )}
      </div>
    </Dialog>
  );
}
