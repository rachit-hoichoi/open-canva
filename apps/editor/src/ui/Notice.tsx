import { useEffect } from "react";
import { X } from "lucide-react";
import { useEditor } from "@/store/editor";

/** One line about something that just happened. It goes away on its own, or when dismissed. */
export function Notice() {
  const notice = useEditor((s) => s.notice);
  const set = useEditor((s) => s.set);
  useEffect(() => {
    if (!notice) return;
    // long enough to read: about four words a second, and never under five seconds
    const t = setTimeout(() => set({ notice: null }), Math.max(5000, notice.split(" ").length * 280));
    return () => clearTimeout(t);
  }, [notice, set]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-16 z-[95] flex justify-center px-4">
      {notice && (
        <div className="pointer-events-auto flex max-w-[640px] items-start gap-3 rounded-xl bg-[var(--chrome)] px-4 py-3 text-sm text-[var(--chrome-fg)] shadow-[var(--shadow-overlay)]">
          <span>{notice}</span>
          <button type="button" aria-label="Dismiss" onClick={() => set({ notice: null })} className="-mr-1 shrink-0 rounded p-0.5 opacity-70 hover:opacity-100">
            <X className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
