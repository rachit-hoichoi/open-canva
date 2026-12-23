import { useState } from "react";
import { Link2, Lock, Unlock, Copy, Trash2, MoreHorizontal } from "lucide-react";
import { useEditor } from "@/store/editor";
import { useSelectedElements } from "@/store/hooks";
import { Popover } from "@open-canva/ui";
import { safeLink, type Box } from "@open-canva/core";

/**
 * The floating pill that sits ~56px above a selection.
 * Observed in Canva as: Link · Comment · Lock · More (32×32 each, 32px pitch).
 * There is nobody to comment to here, so that button is left out.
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

  return (
    <div
      className="absolute flex -translate-x-1/2 items-center gap-0.5 rounded-full bg-[var(--raised)] px-1.5 py-1 shadow-[var(--shadow-overlay)]"
      style={{ left, top }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <Popover trigger={<Btn label="Link" on={sel.some((e) => e.link)}><Link2 /></Btn>} width={300} align="center">
        {({ close }) => <LinkForm value={sel.find((e) => e.link)?.link ?? ""} onPick={(link) => { update({ link }); close(); }} />}
      </Popover>
      <Btn label={locked ? "Unlock" : "Lock"} onClick={() => update({ locked: !locked })}>
        {locked ? <Lock /> : <Unlock />}
      </Btn>
      <Btn label="Duplicate" onClick={dup}><Copy /></Btn>
      <Btn label="Delete" onClick={del}><Trash2 /></Btn>
      <Btn
        label="More"
        onClick={(e) => {
          // the same menu as a right-click, opened under the button
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: r.left, clientY: r.bottom + 4 }));
        }}
      >
        <MoreHorizontal />
      </Btn>
    </div>
  );
}

/** A web address, an email address, or a page of this design. Shared with the text toolbar. */
export function LinkForm({ value, onPick }: { value: string; onPick: (link: string | undefined) => void }) {
  const pages = useEditor((s) => s.doc.pages);
  const [text, setText] = useState(value.startsWith("page:") ? "" : value);
  const [bad, setBad] = useState(false);
  return (
    <form
      className="flex flex-col gap-2 p-1"
      onSubmit={(e) => {
        e.preventDefault();
        const raw = text.trim();
        if (!raw) return onPick(undefined);
        const guess = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : /^\S+@\S+$/.test(raw) ? `mailto:${raw}` : `https://${raw}`;
        const link = safeLink(guess);
        if (link) onPick(link); else setBad(true);
      }}
    >
      <label className="text-xs font-medium text-fg-muted" htmlFor="link-address">Link to</label>
      <input
        id="link-address" autoFocus value={text} placeholder="Web or email address" aria-invalid={bad}
        onChange={(e) => { setText(e.target.value); setBad(false); }}
        className="h-9 rounded-lg border border-[var(--border)] bg-transparent px-2.5 text-sm outline-none focus:border-[var(--brand)]"
      />
      {bad && <p role="alert" className="text-xs text-[#ff6b6b]">That address cannot be used as a link.</p>}
      <select
        aria-label="Page in this design" value={value.startsWith("page:") ? value : ""}
        onChange={(e) => e.target.value && onPick(e.target.value)}
        className="h-9 rounded-lg border border-[var(--border)] bg-[var(--raised)] px-2 text-sm"
      >
        <option value="">Or a page in this design</option>
        {pages.map((p, i) => <option key={p.id} value={`page:${i + 1}`}>{`Page ${i + 1}${p.name ? `: ${p.name}` : ""}`}</option>)}
      </select>
      <div className="flex justify-end gap-2">
        {value && <button type="button" onClick={() => onPick(undefined)} className="h-8 rounded-lg px-3 text-sm hover:bg-[var(--hover-layer)]">Remove</button>}
        <button type="submit" className="h-8 rounded-lg bg-[var(--brand)] px-3 text-sm font-medium text-white">Apply</button>
      </div>
    </form>
  );
}

// Defined at module scope: declared inside QuickActions it was a new component
// type every render, so the buttons remounted on every drag frame.
function Btn({
  label, onClick, on, children, ...rest
}: { label: string; on?: boolean; onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void; children: React.ReactNode }) {
  return (
    <button
      {...rest}
      type="button"
      title={label}
      aria-label={label}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClick}
      className={`grid size-8 place-items-center rounded-full transition-colors hover:bg-[var(--hover-layer)] hover:text-fg [&_svg]:size-[18px] ${on ? "text-[var(--brand)]" : "text-fg-muted"}`}
    >
      {children}
    </button>
  );
}
