import { useCallback, useEffect, useState } from "react";
import type { DesignSummary } from "@open-canva/api";
import { useEditor } from "@/store/editor";
import { openDesign, saveCurrent, store, unpackPictures } from "./persistence";
import { copyOf, show } from "./transfer";

const say = (notice: string) => useEditor.setState({ notice });

/** The saved designs, newest first, and what can be done with them. */
export function useDesigns() {
  const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
  const current = useEditor((s) => s.doc.id);
  const dirty = useEditor((s) => s.dirty);

  const refresh = useCallback(async () => {
    try { setDesigns(await store.list()); }
    catch { setDesigns([]); say("The saved designs could not be read."); }
  }, []);
  // again once a save has gone through, so names and pictures keep up
  useEffect(() => { if (!dirty) void refresh(); }, [refresh, dirty, current]);

  const load = async (id: string) => {
    const doc = await openDesign(id).catch(() => null);
    if (!doc) say("That design could not be opened.");
    return doc;
  };

  return {
    designs,
    current,
    refresh,
    async open(id: string) {
      if (id === useEditor.getState().doc.id) { useEditor.setState({ view: "editor" }); return; }
      const kept = await saveCurrent();
      if (!kept.ok) return;
      const doc = await load(id);
      if (doc) show(await unpackPictures(doc));
    },
    async duplicate(id: string) {
      const doc = await load(id);
      if (!doc) return;
      const from = (await store.list()).find((d) => d.id === id);
      await store.save(copyOf(doc), from?.thumbnail).catch((e) => say(e instanceof Error ? e.message : "The copy could not be saved."));
      await refresh();
    },
    async rename(id: string, title: string) {
      const name = title.trim();
      if (!name) return;
      if (id === useEditor.getState().doc.id) { useEditor.getState().setTitle(name); await saveCurrent(); }
      else {
        const doc = await load(id);
        const from = (await store.list()).find((d) => d.id === id);
        if (doc) await store.save({ ...doc, title: name }, from?.thumbnail).catch(() => say("The new name could not be saved."));
      }
      await refresh();
    },
    async remove(id: string) {
      await store.remove(id).catch(() => say("That design could not be deleted."));
      useEditor.setState((s) => {
        const of = { ...s.folders.of };
        delete of[id];
        return { folders: { ...s.folders, of } };
      });
      if (id === useEditor.getState().doc.id) {
        // the open one is gone too: carry on with the next, or a blank page
        const next = (await store.list().catch(() => []))[0];
        const doc = next && (await load(next.id));
        const st = useEditor.getState();
        if (doc) { st.setDoc(doc); st.ensureTimeline(); st.requestFit(); } // not show(), which would save the deleted one again
        else st.newDoc("presentation");
        st.markSaved(null);
      }
      await refresh();
    },
    async create(preset: string, w?: number, h?: number) {
      const kept = await saveCurrent();
      if (!kept.ok) return;
      const st = useEditor.getState();
      st.newDoc(preset);
      if (w && h) useEditor.setState((s) => ({ doc: { ...s.doc, width: w, height: h } }));
      st.ensureTimeline();
      useEditor.setState({ view: "editor" });
      useEditor.getState().requestFit();
    },
  };
}

export type Designs = ReturnType<typeof useDesigns>;

/** "3 minutes ago", for as long as that is easier to read than a date. */
export function ago(t: number): string {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)} d ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
