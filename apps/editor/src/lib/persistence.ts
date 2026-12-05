import { LocalDesignStore, StoreError, type DesignStore } from "@open-canva/api";
import type { DesignDoc } from "@open-canva/core";
import { useEditor } from "@/store/editor";

/**
 * The app's one connection to persistence.
 *
 * Everything goes through the `DesignStore` interface, so swapping
 * localStorage for a server is a one-line change here rather than a hunt
 * through the UI.
 */
export const store: DesignStore = new LocalDesignStore();

/** Key the previous build used for its single autosaved document. */
const LEGACY_KEY = "open-canva:doc";

export type SaveResult = { ok: true } | { ok: false; message: string };

/**
 * Save the current design.
 *
 * Returns the failure rather than throwing: a full disk is an expected
 * condition, and the caller shows it. The previous version swallowed the
 * error entirely, which meant a user whose storage was full saw "All changes
 * saved" while losing their work.
 */
export async function saveCurrent(): Promise<SaveResult> {
  const doc = useEditor.getState().doc;
  try {
    await store.save(doc);
    // Reporting the outcome into the store, rather than returning it and
    // trusting each caller, is what stops a keyboard shortcut from quietly
    // swallowing a failure the menu would have shown.
    useEditor.getState().markSaved(null);
    return { ok: true };
  } catch (e) {
    const message = e instanceof StoreError ? e.message : "Could not save this design.";
    useEditor.getState().markSaved(message);
    return { ok: false, message };
  }
}

/**
 * Restore the most recent design on startup.
 *
 * Also migrates the single-document key the earlier build wrote, so an
 * existing user's work is not stranded by the move to an indexed store.
 */
export async function restoreLatest(): Promise<DesignDoc | null> {
  const legacy = localStorage.getItem(LEGACY_KEY);
  if (legacy) {
    try {
      const doc = JSON.parse(legacy) as DesignDoc;
      await store.save(doc);
      localStorage.removeItem(LEGACY_KEY);
      return doc;
    } catch {
      // An unreadable legacy blob is dropped rather than blocking startup.
      localStorage.removeItem(LEGACY_KEY);
    }
  }

  const [latest] = await store.list();
  if (!latest) return null;
  try {
    return await store.load(latest.id);
  } catch {
    return null;
  }
}
