import { useRef, useState } from "react";
import { Music, Plus, Trash2, AlertCircle, Loader2 } from "lucide-react";
import { useEditor } from "@/store/editor";
import { audioEngine } from "@/lib/audioEngine";
import { formatTime, type AudioAsset } from "@open-canva/core";
import { PanelSearch } from "./PanelChrome";

/**
 * Audio panel.
 *
 * Files are decoded once on import: the buffer goes to the engine for
 * playback, and a peak summary comes back for the waveform. Both the data URL
 * and the peaks are kept so a reload restores the waveform without re-reading
 * the file, which the user no longer has open.
 */
export function AudioPanel() {
  const assets = useEditor((s) => s.audioAssets);
  const addAsset = useEditor((s) => s.addAudioAsset);
  const removeAsset = useEditor((s) => s.removeAudioAsset);
  const addClip = useEditor((s) => s.addAudioClip);
  const video = useEditor((s) => s.doc.video);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const ingest = async (files: FileList | File[]) => {
    setError(null);
    for (const f of Array.from(files)) {
      if (!f.type.startsWith("audio/")) {
        setError(`${f.name} is not an audio file.`);
        continue;
      }
      setBusy((b) => [...b, f.name]);
      try {
        const { asset } = await audioEngine.decode(f);
        addAsset(asset);
      } catch {
        // A corrupt or unsupported file must say so: a silent no-op looks
        // like the upload button is broken.
        setError(`Could not decode ${f.name}. Try MP3, WAV, M4A or OGG.`);
      } finally {
        setBusy((b) => b.filter((n) => n !== f.name));
      }
    }
  };

  const list = assets.filter((a) => !q || a.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="flex h-full flex-col">
      <PanelSearch value={q} onChange={setQ} placeholder="Search your audio" />

      <div className="px-4 pb-3">
        <input
          ref={input}
          type="file"
          accept="audio/*"
          multiple
          hidden
          aria-label="Choose audio files"
          onChange={(e) => e.target.files && ingest(e.target.files)}
        />
        <button
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); ingest(e.dataTransfer.files); }}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white transition-opacity hover:opacity-90"
          style={{ background: "var(--brand-grad)" }}
        >
          <Music className="size-[18px]" /> Upload audio
        </button>
        <p className="mt-2 text-center text-[12px] text-fg-subtle">
          MP3, WAV, M4A or OGG — nothing leaves this browser
        </p>
      </div>

      {error && (
        <p role="alert" className="mx-4 mb-3 flex items-start gap-2 rounded-lg bg-[var(--danger-soft,#fee)] px-3 py-2 text-[12px] text-[#b4252d]">
          <AlertCircle className="mt-px size-3.5 shrink-0" /> {error}
        </p>
      )}

      {!video && (
        <p className="mx-4 mb-3 rounded-lg border border-[var(--border)] px-3 py-2 text-[12px] text-fg-subtle">
          This is a static design. Audio needs a timeline — resize to a video
          preset to use it.
        </p>
      )}

      <div
        className="scrollbar-slim flex-1 overflow-y-auto px-4 pb-6"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); ingest(e.dataTransfer.files); }}
      >
        {busy.map((n) => (
          <div key={n} className="mb-2 flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-3 text-[12px] text-fg-muted">
            <Loader2 className="size-3.5 animate-spin" /> Decoding {n}…
          </div>
        ))}

        {list.length === 0 && !busy.length ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center">
            <p className="text-[13px] font-medium text-fg">No audio yet</p>
            <p className="mt-1 text-[12px] text-fg-subtle">
              Add a track and it appears on the timeline's audio lane.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {list.map((a) => (
              <AssetRow
                key={a.id}
                asset={a}
                canPlace={video}
                onPlace={() => addClip(a)}
                onRemove={() => removeAsset(a.id)}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** One library entry: a miniature waveform, its length, and an add button. */
function AssetRow({
  asset, canPlace, onPlace, onRemove,
}: { asset: AudioAsset; canPlace: boolean; onPlace: () => void; onRemove: () => void }) {
  return (
    <li className="group flex items-center gap-2 rounded-xl border border-[var(--border)] px-2.5 py-2 transition-colors hover:bg-[var(--hover-layer)]">
      <MiniWave peaks={asset.peaks} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-fg">{asset.name}</span>
        <span className="block text-[11px] text-fg-subtle tabular-nums">
          {formatTime(asset.duration)} · {asset.channels === 1 ? "mono" : "stereo"}
        </span>
      </span>
      <button
        onClick={onPlace}
        disabled={!canPlace}
        aria-label={`Add ${asset.name} to the timeline`}
        title={canPlace ? "Add at the playhead" : "Needs a video document"}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-brand-soft hover:text-brand-text disabled:opacity-35 [&_svg]:size-4"
      >
        <Plus />
      </button>
      <button
        onClick={onRemove}
        aria-label={`Remove ${asset.name}`}
        className="grid size-8 shrink-0 place-items-center rounded-lg text-fg-subtle opacity-0 transition-opacity hover:text-fg group-hover:opacity-100 [&_svg]:size-3.5"
      >
        <Trash2 />
      </button>
    </li>
  );
}

/**
 * A 48-bin summary of the whole file, mirrored about the centre.
 *
 * Drawn with divs rather than a canvas: at this size the element count is
 * trivial and it inherits theme colours for free.
 */
function MiniWave({ peaks }: { peaks: number[] }) {
  const BINS = 28;
  const step = Math.max(1, Math.floor(peaks.length / BINS));
  const bars = Array.from({ length: BINS }, (_, i) => {
    let peak = 0;
    for (let j = i * step; j < Math.min(peaks.length, (i + 1) * step); j++) {
      if (peaks[j] > peak) peak = peaks[j];
    }
    return peak;
  });

  return (
    <span
      aria-hidden
      className="flex h-8 w-14 shrink-0 items-center justify-between gap-px rounded-md bg-brand-soft px-1"
    >
      {bars.map((v, i) => (
        <span
          key={i}
          className="w-px rounded-full bg-[var(--brand)]"
          style={{ height: `${Math.max(8, v * 100)}%`, opacity: 0.55 + v * 0.45 }}
        />
      ))}
    </span>
  );
}
