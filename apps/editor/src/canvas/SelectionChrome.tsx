import { handlePositions, CURSOR_FOR, type Box, type HandleId, type Pt } from "@open-canva/core";

/** Rotate handle distance below the selection, in screen px (observed). */
const ROTATE_OFFSET_PX = 46;
const SHADOW = "rgba(57,70,96,.14) 0 0 4px 1px, rgba(43,53,74,.3) 0 1px 2px";

/** The outline and handles around what is selected. */
export function SelectionChrome({ frame, ends, zoom, panX, panY, handles: withHandles, tint, onHandle, onEnd }: {
  frame: Box; ends: [Pt, Pt] | null; zoom: number; panX: number; panY: number; handles: boolean; tint: boolean;
  onHandle: (e: React.PointerEvent, h: HandleId) => void; onEnd: (e: React.PointerEvent, which: 0 | 1) => void;
}) {
  const at = handlePositions(frame, ROTATE_OFFSET_PX / zoom);
  const spot = (p: Pt) => ({ left: panX + p.x * zoom - 16, top: panY + p.y * zoom - 16, width: 32, height: 32 });

  // a line is held by its two ends
  if (ends) {
    return withHandles ? ends.map((p, i) => (
      <div
        key={i} onPointerDown={(e) => onEnd(e, i as 0 | 1)} aria-label={i ? "Move line end" : "Move line start"}
        className="absolute grid cursor-move place-items-center" style={spot(p)}
      >
        <span className="block size-3 rounded-full border border-[var(--brand)] bg-[var(--handle-fill)]" style={{ boxShadow: SHADOW }} />
      </div>
    )) : null;
  }

  return (
    <>
      <div
        className="pointer-events-none absolute border"
        style={{
          left: panX + frame.x * zoom, top: panY + frame.y * zoom, width: frame.w * zoom, height: frame.h * zoom,
          transform: frame.rotation ? `rotate(${frame.rotation}deg)` : undefined,
          borderColor: "var(--brand)", background: tint ? "color-mix(in srgb, var(--brand) 7%, transparent)" : undefined,
        }}
      />
      {withHandles && (
        <>
          {/* corner handles: 12px visual inside a 32px hit area (measured, E-09) */}
          {(["nw", "ne", "se", "sw"] as HandleId[]).map((h) => (
            <div
              key={h} onPointerDown={(e) => onHandle(e, h)} aria-label={`Resize from ${h}`}
              className="absolute grid place-items-center" style={{ ...spot(at[h]), cursor: CURSOR_FOR[h] }}
            >
              <span className="block size-3 rounded-full border border-[var(--handle)] bg-[var(--handle-fill)]" style={{ boxShadow: SHADOW }} />
            </div>
          ))}
          {/* side handles: 6x18 pills (measured on Canva, evidence E-09) */}
          {(["n", "e", "s", "w"] as HandleId[]).map((h) => {
            const tall = h === "e" || h === "w";
            return (
              <div
                key={h} onPointerDown={(e) => onHandle(e, h)} aria-label={`Resize ${h}`}
                className="absolute grid place-items-center" style={{ ...spot(at[h]), cursor: CURSOR_FOR[h] }}
              >
                <span
                  className="block border border-[var(--handle)] bg-[var(--handle-fill)]"
                  style={{
                    width: tall ? 6 : 18, height: tall ? 18 : 6, borderRadius: 3, boxShadow: SHADOW,
                    transform: frame.rotation ? `rotate(${frame.rotation}deg)` : undefined,
                  }}
                />
              </div>
            );
          })}
          {/* rotate handle, 46px below the box (observed) */}
          <div
            onPointerDown={(e) => onHandle(e, "rotate")} aria-label="Rotate selection"
            className="absolute grid cursor-grab place-items-center active:cursor-grabbing" style={spot(at.rotate)}
          >
            <span className="grid size-6 place-items-center rounded-full bg-[var(--handle-fill)] shadow-[0_1px_4px_rgba(0,0,0,.3)]">
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="var(--handle)" strokeWidth="2.4" strokeLinecap="round">
                <path d="M4 10a8 8 0 1 1 1.6 6" /><path d="M3 4v6h6" />
              </svg>
            </span>
          </div>
        </>
      )}
    </>
  );
}
