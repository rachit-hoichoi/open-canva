import { useMemo, useRef, useState } from "react";
import { CloudUpload, Loader2, Play, Trash2 } from "lucide-react";
import { formatTime } from "@open-canva/core";
import { useUrl } from "@/canvas/ElementView";
import { hasDrop, importFiles, placeUpload, UPLOAD_MIME } from "@/lib/importFiles";
import { useEditor, type Upload } from "@/store/editor";
import { ChipRow, PanelSearch } from "./PanelChrome";

/**
 * Uploads panel. Pictures and videos are kept as files in this browser, and a
 * design refers to them, so a large one is never copied into every save.
 */
export function UploadsPanel() {
  const uploads = useEditor((s) => s.uploads);
  const set = useEditor((s) => s.set);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const ingest = async (files: Iterable<File>) => {
    setBusy(true);
    try {
      const { problems } = await importFiles(files);
      if (problems.length) set({ notice: problems.join(" ") });
    } finally { setBusy(false); }
  };

  const list = useMemo(
    () => uploads.filter((u) => (!kind || (kind === "Videos") === (u.kind === "video")) && u.name.toLowerCase().includes(q.trim().toLowerCase())),
    [uploads, q, kind],
  );

  return (
    <div
      className={`flex h-full flex-col ${over ? "bg-brand-soft" : ""}`}
      onDragOver={(e) => { if (hasDrop(e.dataTransfer) && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); void ingest([...e.dataTransfer.files]); }}
    >
      <PanelSearch value={q} onChange={setQ} placeholder="Search your uploads" />

      <div className="px-4 pb-3">
        <input
          ref={input} type="file" accept="image/*,video/*,audio/*" multiple hidden
          onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void ingest(files); }}
        />
        <button
          onClick={() => input.current?.click()} disabled={busy}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-70"
          style={{ background: "var(--brand-grad)" }}
        >
          {busy ? <><Loader2 className="size-[18px] animate-spin" /> Reading files…</> : <><CloudUpload className="size-[18px]" /> Upload files</>}
        </button>
        <p className="mt-2 text-center text-[12px] text-fg-subtle">Images, videos and audio. You can also drop files here or on the page.</p>
      </div>

      {uploads.some((u) => u.kind === "video") && <ChipRow items={["Images", "Videos"]} value={kind} onChange={setKind} />}

      <div className="scrollbar-slim flex-1 overflow-y-auto px-4 pb-6">
        {list.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center">
            <p className="text-[13px] font-medium text-fg">{uploads.length ? "Nothing matches" : "Nothing uploaded yet"}</p>
            {!uploads.length && <p className="mt-1 text-[12px] text-fg-subtle">Files stay in this browser. Nothing is sent anywhere.</p>}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">{list.map((u) => <Tile key={u.id} u={u} />)}</div>
        )}
      </div>
    </div>
  );
}

function Tile({ u }: { u: Upload }) {
  const url = useUrl(u.poster ?? u.src);
  // Saved designs may still show it, so the file itself is left for the sweep at the next start.
  const remove = () => useEditor.setState((s) => ({ uploads: s.uploads.filter((x) => x.id !== u.id) }));
  return (
    <div className="group relative">
      <button
        onClick={() => placeUpload(u)} draggable title={`Add ${u.name}`}
        onDragStart={(e) => { e.dataTransfer.setData(UPLOAD_MIME, u.id); e.dataTransfer.effectAllowed = "copy"; }}
        className="block w-full overflow-hidden rounded-xl border border-[var(--border)] transition-transform hover:scale-[1.02]"
      >
        <span className="checker block h-24">{url && <img src={url} alt={u.name} className="block size-full object-cover" draggable={false} />}</span>
      </button>
      {u.kind === "video" && (
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] tabular-nums text-white [&_svg]:size-3">
          <Play fill="currentColor" /> {formatTime(u.duration ?? 0)}
        </span>
      )}
      <button
        onClick={remove} aria-label={`Remove ${u.name}`}
        className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [&_svg]:size-3.5"
      >
        <Trash2 />
      </button>
    </div>
  );
}
