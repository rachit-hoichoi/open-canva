import { IndexedDesignStore, LocalDesignStore, StoreError, moveDesigns, type DesignStore } from "@open-canva/api";
import { sanitizeDoc, type DesignDoc, type Page } from "@open-canva/core";
import { blobToDataUrl, loadBlob, pageThumb } from "@open-canva/render";
import { useEditor } from "@/store/editor";
import { db, putAsset } from "./assets";

/**
 * The app's one connection to persistence.
 *
 * Everything goes through the `DesignStore` interface, so moving to a server
 * is a one-line change here rather than a hunt through the UI. Designs live in
 * IndexedDB; a browser that refuses it gets localStorage instead.
 */
export let store: DesignStore = new IndexedDesignStore(db);

/** Key an early build used for its single autosaved document. */
const LEGACY_KEY = "open-canva:doc";
/** Key the Projects panel used for a list of its own. */
const LEGACY_LIST = "open-canva:projects";

export type SaveResult = { ok: true } | { ok: false; message: string };

/** Pages are never changed in place, so a page that is the same object still looks the same. */
const covers = new WeakMap<Page, Promise<string | undefined>>();
function coverOf(doc: DesignDoc): Promise<string | undefined> {
  const page = doc.pages[0];
  let c = covers.get(page);
  if (!c) covers.set(page, (c = pageThumb(doc, page, 320).then(blobToDataUrl).catch(() => undefined)));
  return c;
}

/** Off until the last design is back, so the blank first page is never saved over the list. */
let ready = false;

/**
 * Save the current design.
 *
 * Returns the failure rather than throwing: a full disk is an expected
 * condition, and the caller shows it. The outcome is also reported into the
 * store, so a keyboard shortcut cannot quietly swallow a failure the menu
 * would have shown.
 */
export async function saveCurrent(): Promise<SaveResult> {
  if (!ready) return { ok: true };
  const doc = useEditor.getState().doc;
  try {
    await store.save(doc, await coverOf(doc));
    // Something may have changed while this was being written: then it is not all saved yet.
    if (useEditor.getState().doc === doc) useEditor.getState().markSaved(null);
    return { ok: true };
  } catch (e) {
    const message = e instanceof StoreError ? e.message : "Could not save this design.";
    useEditor.getState().markSaved(message);
    return { ok: false, message };
  }
}

/** Load a design that may have been written by any earlier build. */
export async function openDesign(id: string): Promise<DesignDoc | null> {
  const doc = await store.load(id);
  return doc && sanitizeDoc(doc);
}

/**
 * Restore the most recent design on startup, bringing along whatever earlier
 * builds left in localStorage.
 */
export async function restoreLatest(): Promise<DesignDoc | null> {
  const local = new LocalDesignStore();
  try {
    await store.list();
    try { await moveDesigns(local, store); } catch { /* still safe where it was; tried again next time */ }
  } catch {
    store = local;
  }

  const legacy = localStorage.getItem(LEGACY_KEY);
  if (legacy) {
    try {
      const doc = sanitizeDoc(JSON.parse(legacy));
      if (doc) await store.save(doc);
      localStorage.removeItem(LEGACY_KEY);
    } catch (e) {
      // An unreadable blob is dropped rather than blocking startup; one that would not save is kept.
      if (!(e instanceof StoreError)) localStorage.removeItem(LEGACY_KEY);
    }
  }

  const list = localStorage.getItem(LEGACY_LIST);
  if (list) {
    try {
      const known = new Set((await store.list()).map((d) => d.id));
      const old: unknown = JSON.parse(list);
      for (const raw of Array.isArray(old) ? old : []) {
        const doc = sanitizeDoc(raw);
        if (doc && !known.has(doc.id)) await store.save(doc);
      }
      localStorage.removeItem(LEGACY_LIST);
    } catch (e) {
      if (!(e instanceof StoreError)) localStorage.removeItem(LEGACY_LIST);
    }
  }

  try {
    // the newest that still opens
    for (const { id } of await store.list()) {
      const doc = await openDesign(id).catch(() => null);
      if (doc) return doc;
    }
  } catch { /* nothing to restore */ }
  finally { ready = true; }
  return null;
}

/** Every `asset:` address inside a value. */
function addresses(v: unknown, into: Set<string>) {
  if (typeof v === "string") { if (v.startsWith("asset:")) into.add(v.slice(6)); }
  else if (Array.isArray(v)) for (const x of v) addresses(x, into);
  else if (v && typeof v === "object" && !(v instanceof Blob)) for (const x of Object.values(v)) addresses(x, into);
}

/**
 * Delete files that nothing points at any more. Done once at startup, when
 * there is no undo history that could bring a deleted picture back, and only
 * when no other tab is open that might be holding one.
 */
export async function sweepFiles() {
  if (!navigator.locks) return;
  await navigator.locks.request("open-canva:tab", { ifAvailable: true }, async (alone) => {
    if (!alone) return;
    const ids = (await db.run<IDBValidKey[]>(["files"], "readonly", (at) => at("files").getAllKeys())) ?? [];
    if (!ids.length) return;
    const used = new Set<string>();
    for (const { id } of await store.list()) addresses(await store.load(id), used); // an error here stops the sweep
    addresses(await db.run(["values"], "readonly", (at) => at("values").getAll()), used);
    addresses(useEditor.getState().doc, used);
    for (const f of (useEditor.getState().fonts)) used.add(f.assetId);
    for (const id of ids) if (!used.has(String(id))) await db.remove("files", String(id));
  }).catch(() => { /* tidying up is never worth an error message */ });
  // held for as long as this tab is open
  void navigator.locks.request("open-canva:tab", { mode: "shared" }, () => new Promise(() => {}));
}

/** Move pictures carried inside a design out into files, which makes saving and undo cheap. */
export async function unpackPictures(doc: DesignDoc): Promise<DesignDoc> {
  const moved = new Map<string, string>();
  const visit = async (src: string) => {
    if (!src.startsWith("data:") || src.length < 20_000) return src;
    if (!moved.has(src)) moved.set(src, await loadBlob(src).then((b) => (b ? putAsset(b) : src)).catch(() => src));
    return moved.get(src)!;
  };
  const pages = await Promise.all(doc.pages.map(async (p) => {
    let changed = false;
    const elements = await Promise.all(p.elements.map(async (e) => {
      if (e.kind !== "image") return e;
      const src = await visit(e.src);
      if (src === e.src) return e;
      changed = true;
      return { ...e, src };
    }));
    return changed ? { ...p, elements } : p;
  }));
  return moved.size ? { ...doc, pages } : doc;
}
