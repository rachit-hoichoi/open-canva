import type { DesignDoc } from "@open-canva/core";
import { StoreError, summarise, type DesignStore, type DesignSummary } from "./index.ts";

/**
 * IndexedDB storage.
 *
 * localStorage holds about 5 MB of text, writes it while the page waits, and
 * cannot hold a file. A design with a few photographs filled it. Here a design
 * is written in the background, and pictures, footage and fonts are kept as
 * files beside the designs that point at them.
 */

type StoreName = "docs" | "index" | "files" | "values";
const STORES: StoreName[] = ["docs", "index", "files", "values"];

export class BrowserDb {
  #db: Promise<IDBDatabase> | null = null;
  readonly name: string;

  constructor(name = "open-canva") { this.name = name; }

  #open(): Promise<IDBDatabase> {
    return (this.#db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.name, 1);
      req.onupgradeneeded = () => { for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s); };
      req.onsuccess = () => {
        // another tab may need to upgrade, and the browser may close this one: open again next time
        req.result.onversionchange = () => { req.result.close(); this.#db = null; };
        req.result.onclose = () => { this.#db = null; };
        resolve(req.result);
      };
      req.onerror = () => { this.#db = null; reject(req.error); };
    }));
  }

  /** Runs one transaction, and settles once it is safely on disk rather than merely asked for. */
  async run<T>(stores: StoreName[], mode: IDBTransactionMode, work: (at: (name: StoreName) => IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
    let db: IDBDatabase;
    try { db = await this.#open(); } catch (e) { throw new StoreError("This browser would not open its storage.", e); }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const req = work((name) => tx.objectStore(name));
      tx.oncomplete = () => resolve(req?.result);
      tx.onabort = tx.onerror = () => reject(new StoreError(
        tx.error?.name === "QuotaExceededError"
          ? "Could not save: browser storage is full. Export the design, or delete older ones."
          : "Could not save to this browser's storage.",
        tx.error,
      ));
    });
  }

  get<T>(store: StoreName, key: string) { return this.run<T>([store], "readonly", (at) => at(store).get(key)); }
  async put(store: StoreName, key: string, value: unknown) { await this.run([store], "readwrite", (at) => { at(store).put(value, key); }); }
  async remove(store: StoreName, key: string) { await this.run([store], "readwrite", (at) => { at(store).delete(key); }); }
}

export class IndexedDesignStore implements DesignStore {
  private readonly db: BrowserDb;
  constructor(db: BrowserDb = new BrowserDb()) { this.db = db; }

  async list(): Promise<DesignSummary[]> {
    const all = await this.db.run<DesignSummary[]>(["index"], "readonly", (at) => at("index").getAll());
    return (all ?? []).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async load(id: string): Promise<DesignDoc | null> {
    return (await this.db.get<DesignDoc>("docs", id)) ?? null;
  }

  async save(doc: DesignDoc, thumbnail?: string): Promise<void> {
    // one transaction, so a design and its entry in the list can never disagree
    await this.db.run(["docs", "index"], "readwrite", (at) => {
      at("docs").put(doc, doc.id);
      at("index").put(summarise(doc, thumbnail), doc.id);
    });
  }

  async remove(id: string): Promise<void> {
    await this.db.run(["docs", "index"], "readwrite", (at) => { at("docs").delete(id); at("index").delete(id); });
  }
}

/**
 * Copy every design from one store to another. A design is removed from the
 * old store only after the new one has it, so stopping half way loses nothing;
 * one that already exists in the new store is left alone if it is newer.
 */
export async function moveDesigns(from: DesignStore, to: DesignStore): Promise<number> {
  const [old, now] = [await from.list(), new Map((await to.list()).map((d) => [d.id, d.updatedAt]))];
  let moved = 0;
  for (const { id, thumbnail } of old) {
    let doc: DesignDoc | null;
    try { doc = await from.load(id); } catch { continue; } // unreadable: leave it where it is
    if (doc && !((now.get(id) ?? -1) >= doc.updatedAt)) { await to.save(doc, thumbnail); moved++; }
    await from.remove(id);
  }
  return moved;
}
