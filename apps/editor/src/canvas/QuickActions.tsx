import { Link2, MessageSquarePlus, Lock, Unlock, Copy, Trash2, MoreHorizontal } from "lucide-react";
import { useEditor } from "@/store/editor";
import { useSelectedElements } from "@/store/hooks";
import type { Box } from "@open-canva/core";

/**
 * The floating pill that sits ~56px above a selection.
 * Observed in Canva as: Link · Comment · Lock · More (32×32 each, 32px pitch).
 * Duplicate and Delete are added here because they are the two actions users
 * reach for most and Canva itself shows them for non-text elements.
 */
export function QuickActions({ box, zoom, panX, panY }: { box: Box; zoom: number; panX: number; panY: number }) {
  const sel = useSelectedElements();
  const update = useEditor((s) => s.updateSelected);
  const dup = useEditor((s) => s.duplicateSelected);
  const del = useEditor((s) => s.removeSelected);
  const locked = sel.length > 0 && sel.every((e) => e.locked);

  const left = panX + (box.x + box.w / 2) * zoom;
  const top = panY + box.y * zoom - 56;

  const Btn = ({ label, onClick, children }: { label: string; onClick?: () => void; children: React.ReactNode }) => (
    <button
      type="button"
      title={label}
      aria-label={label}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-full text-fg-muted transition-colors hover:bg-[var(--hover-layer)] hover:text-fg [&_svg]:size-[18px]"
    >
      {children}
    </button>
  );

  return (
    <div
      className="absolute flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-[var(--raised)] px-1.5 py-1 shadow-[var(--shadow-overlay)]"
      style={{ left, top }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Btn label="Link"><Link2 /></Btn>
      <Btn label="Comment"><MessageSquarePlus /></Btn>
      <Btn label={locked ? "Unlock" : "Lock"} onClick={() => update({ locked: !locked })}>
        {locked ? <Lock /> : <Unlock />}
      </Btn>
      <Btn label="Duplicate" onClick={dup}><Copy /></Btn>
      <Btn label="Delete" onClick={del}><Trash2 /></Btn>
      <Btn label="More"><MoreHorizontal /></Btn>
    </div>
  );
}
