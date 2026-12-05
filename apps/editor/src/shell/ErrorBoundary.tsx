import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Download, RotateCcw } from "lucide-react";
import { useEditor } from "@/store/editor";

/**
 * Last line of defence.
 *
 * React unmounts the whole tree when a render throws, so without this a single
 * bad element — a malformed path, an unexpected null in a restored document —
 * replaces the editor with a blank white page and takes the user's unsaved
 * work with it.
 *
 * The recovery that matters is not "try again": it is getting the document out
 * of the process before the user reloads. The store survives a render crash
 * (it is plain state outside React), so the design can still be serialised to
 * disk from here even though nothing can be drawn.
 */
interface State {
  error: Error | null;
  info: string | null;
  rescued: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, info: null, rescued: false };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep it in the console too — the on-screen copy is deliberately short.
    console.error("Open Canva crashed while rendering:", error, info.componentStack);
    this.setState({ info: info.componentStack ?? null });
  }

  /** Write the current document to a file, crash or no crash. */
  private rescue = () => {
    try {
      const doc = useEditor.getState().doc;
      const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${doc.title || "design"}-recovered.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      this.setState({ rescued: true });
    } catch (e) {
      console.error("Could not rescue the document:", e);
    }
  };

  /**
   * Drop the selection and clear the error. Most render crashes come from one
   * element's own props, so letting go of it is often enough to get the editor
   * back without losing the document.
   */
  private retry = () => {
    try {
      useEditor.getState().clearSelection();
      useEditor.getState().setSidePanel(null);
    } catch { /* the store itself may be the casualty; try the remount anyway */ }
    this.setState({ error: null, info: null });
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div role="alert" className="grid h-dvh place-items-center bg-[var(--bg)] p-6 text-fg">
        <div className="w-full max-w-[520px]">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-danger-soft text-danger">
              <AlertTriangle className="size-5" />
            </span>
            <div>
              <h1 className="text-lg font-semibold">Something broke while drawing the page</h1>
              <p className="text-sm text-fg-muted">Your design is still in memory. Save it before reloading.</p>
            </div>
          </div>

          <pre className="scrollbar-slim mb-4 max-h-[160px] overflow-auto rounded-xl bg-[var(--subtle)] p-3 text-xs text-fg-muted">
            {this.state.error.message || String(this.state.error)}
          </pre>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={this.rescue}
              className="flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white"
            >
              <Download className="size-4" />
              {this.state.rescued ? "Download again" : "Download a copy"}
            </button>
            <button
              onClick={this.retry}
              className="flex h-10 items-center gap-2 rounded-xl border border-[var(--border)] px-4 text-sm font-medium"
            >
              <RotateCcw className="size-4" /> Try again
            </button>
            <button
              onClick={() => window.location.reload()}
              className="flex h-10 items-center rounded-xl px-4 text-sm text-fg-muted hover:text-fg"
            >
              Reload the editor
            </button>
          </div>

          {this.state.info && (
            <details className="mt-4">
              <summary className="cursor-pointer text-xs text-fg-subtle">Technical detail</summary>
              <pre className="scrollbar-slim mt-2 max-h-[200px] overflow-auto rounded-xl bg-[var(--subtle)] p-3 text-[11px] leading-relaxed text-fg-subtle">
                {this.state.info}
              </pre>
            </details>
          )}
        </div>
      </div>
    );
  }
}
