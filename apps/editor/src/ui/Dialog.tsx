import { useEffect, useRef } from "react";
import { X } from "lucide-react";

/** A modal dialog: Escape, the backdrop and the cross all close it. */
export function Dialog({ title, onClose, children, width = 640 }: { title: string; onClose: () => void; children: React.ReactNode; width?: number }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onPointerDown={(e) => { if (e.target === ref.current) ref.current?.close(); }}
      className="m-auto max-h-[calc(100vh-48px)] rounded-2xl bg-[var(--raised)] p-0 text-fg shadow-[var(--shadow-overlay)] backdrop:bg-black/50"
      style={{ width: `min(${width}px, calc(100vw - 32px))` }}
    >
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          <button aria-label="Close" onClick={() => ref.current?.close()} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--hover-layer)]">
            <X className="size-[18px]" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
