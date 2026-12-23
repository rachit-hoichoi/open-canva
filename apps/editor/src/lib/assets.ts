import { BrowserDb } from "@open-canva/api";
import { uid } from "@open-canva/core";
import { blobToDataUrl, setAssetResolver } from "@open-canva/render";

/** Designs, files and the library all live in this one browser database. */
export const db = new BrowserDb();

// A design stores `asset:<id>`; everything that draws asks here for the file.
setAssetResolver(async (id) => (await db.get<Blob>("files", id)) ?? null);

/**
 * Keep a file and return the short address a design can store for it. Designs
 * used to carry each photo as text inside the document, so every save and every
 * undo step copied all of them.
 */
export async function putAsset(blob: Blob): Promise<string> {
  const id = uid("f");
  try {
    await db.put("files", id, blob);
    return `asset:${id}`;
  } catch (e) {
    // No database (a locked-down browser): carry small files in the document, as before.
    if (blob.size > 4e6) throw e;
    return blobToDataUrl(blob);
  }
}

export const dropAsset = (src: string) =>
  src.startsWith("asset:") ? db.remove("files", src.slice(6)) : Promise.resolve();
