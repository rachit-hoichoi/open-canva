import { Play } from "lucide-react";
import { DEFAULT_PAGE_SECONDS, TRANSITIONS } from "@open-canva/core";
import { useEditor } from "@/store/editor";
import { useCurrentPage } from "@/store/hooks";
import { Check, Heading, Slider, fieldClass, softButton, useTyping } from "@/ui/controls";
import { ColorField } from "@/ui/ColorField";

/** What belongs to the page rather than to anything on it. */
export function PagePanel() {
  const page = useCurrentPage();
  const index = useEditor((s) => s.pageIndex);
  const count = useEditor((s) => s.doc.pages.length);
  const video = useEditor((s) => s.doc.video);
  const update = useEditor((s) => s.updatePage);
  const typing = useTyping();
  const last = index === count - 1;
  const now = page.transition ?? "none";
  const preview = () => useEditor.setState((s) => ({ previewTransition: true, previewMotion: s.previewMotion + 1 }));

  return (
    <div className="space-y-5">
      <section className="flex items-center justify-between">
        <span className="text-[13px] text-fg">Background</span>
        <ColorField gradient value={page.background} onChange={(background, live) => update(index, { background }, live)} label="Page background" />
      </section>

      <label className="block">
        <Heading>Page title</Heading>
        <input
          className={fieldClass} value={page.name ?? ""} placeholder={`Page ${index + 1}`}
          onFocus={typing.onFocus}
          onChange={(e) => { typing.begin(); update(index, { name: e.target.value || undefined }, true); }}
        />
      </label>

      {/* on a video the timeline decides how long a scene lasts */}
      {!video && (
        <Slider
          label="Time on screen" min={1} max={30} step={0.5} value={page.duration ?? DEFAULT_PAGE_SECONDS}
          display={`${(page.duration ?? DEFAULT_PAGE_SECONDS).toFixed(1)} s`}
          onChange={(duration) => update(index, { duration }, true)}
          onReset={() => update(index, { duration: undefined })}
        />
      )}

      <section>
        <Heading>Change to the next page</Heading>
        {last ? (
          <p className="text-[13px] text-fg-subtle">This is the last page, so there is nothing to change to.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {TRANSITIONS.map((t) => (
                <button
                  key={t.id} aria-pressed={now === t.id}
                  onClick={() => { update(index, { transition: t.id === "none" ? undefined : t.id }); if (t.id !== "none") preview(); }}
                  className={`h-10 rounded-xl border px-2 text-[12px] font-medium transition-colors ${
                    now === t.id ? "border-[var(--brand)] bg-brand-soft text-brand-text" : "border-[var(--border)] text-fg hover:bg-[var(--hover-layer)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button className={softButton} disabled={now === "none"} onClick={preview}><Play /> Play</button>
              <button
                className={softButton}
                onClick={() => useEditor.getState().edit((d) => ({ ...d, pages: d.pages.map((p) => ({ ...p, transition: page.transition })) }))}
              >
                Use on every page
              </button>
            </div>
          </>
        )}
      </section>

      <Check label="Hide this page from the show and files" checked={!!page.hidden} onChange={(hidden) => update(index, { hidden: hidden || undefined })} />

      <label className="block">
        <Heading>Speaker notes</Heading>
        <textarea
          className={`${fieldClass} min-h-24 resize-y py-2`} value={page.notes ?? ""} placeholder="Only you see these while presenting"
          onFocus={typing.onFocus}
          onChange={(e) => { typing.begin(); update(index, { notes: e.target.value || undefined }, true); }}
        />
      </label>
    </div>
  );
}
