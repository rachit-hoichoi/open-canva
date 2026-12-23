/**
 * Rulers along the top and left edges, in design units.
 *
 * The tick ladder is the timeline's idea reused: pick a step that keeps labels
 * about 80px apart, so the rulers stay readable from 10% to 500% zoom.
 */
export function Rulers({
  width, height, zoom, panX, panY,
}: { width: number; height: number; zoom: number; panX: number; panY: number }) {
  const SIZE = 18;
  const ladder = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500];
  const step = ladder.find((v) => v * zoom >= 80) ?? ladder[ladder.length - 1];

  const ticks = (extent: number) => {
    const out: number[] = [];
    for (let v = 0; v <= extent; v += step) out.push(v);
    return out;
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30" aria-hidden>
      {/* top */}
      <div
        className="absolute left-0 top-0 w-full border-b border-[var(--border)] bg-[var(--raised)]"
        style={{ height: SIZE }}
      >
        {ticks(width).map((v) => (
          <span key={v} className="absolute top-0 h-full" style={{ left: panX + v * zoom }}>
            <span className="absolute bottom-0 h-1.5 w-px bg-[var(--track-strong)]" />
            <span className="absolute left-1 top-0.5 text-[9px] text-fg-subtle tabular-nums">{v}</span>
          </span>
        ))}
      </div>

      {/* left */}
      <div
        className="absolute left-0 top-0 h-full border-r border-[var(--border)] bg-[var(--raised)]"
        style={{ width: SIZE }}
      >
        {ticks(height).map((v) => (
          <span key={v} className="absolute left-0 w-full" style={{ top: panY + v * zoom }}>
            <span className="absolute right-0 h-px w-1.5 bg-[var(--track-strong)]" />
            <span
              className="absolute left-0.5 top-1 origin-top-left -rotate-90 text-[9px] text-fg-subtle tabular-nums"
              style={{ transformOrigin: "0 0", translate: "0 14px" }}
            >
              {v}
            </span>
          </span>
        ))}
      </div>

      {/* corner */}
      <div
        className="absolute left-0 top-0 border-b border-r border-[var(--border)] bg-[var(--raised)]"
        style={{ width: SIZE, height: SIZE }}
      />
    </div>
  );
}
