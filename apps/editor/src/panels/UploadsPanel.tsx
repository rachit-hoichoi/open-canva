import { useRef, useState } from "react";
import { CloudUpload, Trash2 } from "lucide-react";
import { useEditor, type Upload } from "@/store/editor";
import { makeImage, uid } from "@open-canva/core";
import { PanelSearch } from "./PanelChrome";

/**
 * Uploads panel. Files are read as data: URLs and kept in the store, which
 * keeps export free of CORS problems (a remote URL would taint the canvas).
 */
export function UploadsPanel() {
  const uploads = useEditor((s) => s.uploads);
  const addUpload = useEditor((s) => s.addUpload);
  const add = useEditor((s) => s.addElement);
  const doc = useEditor((s) => s.doc);
  const set = useEditor((s) => s.set);
  const [q, setQ] = useState("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const ingest = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("image/")) continue;
      const src = await new Promise<string>((res) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.readAsDataURL(f);
      });
      const dims = await new Promise<{ w: number; h: number }>((res) => {
        const i = new Image();
        i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight });
        i.onerror = () => res({ w: 800, h: 600 });
        i.src = src;
      });
      addUpload({ id: uid("u"), name: f.name, src, w: dims.w, h: dims.h, kind: "image" });
    }
  };

  const place = (u: Upload) => {
    // Fit the image into ~60% of the page while preserving aspect.
    const maxW = doc.width * 0.6, maxH = doc.height * 0.6;
    const s = Math.min(maxW / u.w, maxH / u.h, 1);
    add(makeImage(u.src, doc.width / 2, doc.height / 2, Math.round(u.w * s), Math.round(u.h * s)));
  };

  const list = uploads.filter((u) => !q || u.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="flex h-full flex-col">
      <PanelSearch value={q} onChange={setQ} placeholder="Search your uploads" />

      <div className="px-4 pb-3">
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => e.target.files && ingest(e.target.files)}
        />
        <button
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); ingest(e.dataTransfer.files); }}
          className={`flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white transition-all ${
            over ? "scale-[1.02] opacity-90" : ""
          }`}
          style={{ background: "var(--brand-grad)" }}
        >
          <CloudUpload className="size-[18px]" /> Upload files
        </button>
        <p className="mt-2 text-center text-[12px] text-fg-subtle">or drop images anywhere in this panel</p>
      </div>

      <div
        className="scrollbar-slim flex-1 overflow-y-auto px-4 pb-6"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); ingest(e.dataTransfer.files); }}
      >
        {list.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center">
            <p className="text-[13px] font-medium text-fg">Nothing uploaded yet</p>
            <p className="mt-1 text-[12px] text-fg-subtle">Images stay in this browser — nothing is sent anywhere.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {list.map((u) => (
              <div key={u.id} className="group relative">
                <button
                  onClick={() => place(u)}
                  className="block w-full overflow-hidden rounded-xl border border-[var(--border)] transition-transform hover:scale-[1.02]"
                  title={`Add ${u.name}`}
                >
                  <img src={u.src} alt={u.name} className="checker block h-24 w-full object-cover" draggable={false} />
                </button>
                <button
                  onClick={() => set({ uploads: uploads.filter((x) => x.id !== u.id) })}
                  className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 [&_svg]:size-3.5"
                  aria-label={`Remove ${u.name}`}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
