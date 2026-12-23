import { makeImage, makeVideo, uid, type AnyElement, type ImageElement, type Pt } from "@open-canva/core";
import { loadBlob } from "@open-canva/render";
import { useEditor, type Upload } from "@/store/editor";
import { audioEngine } from "./audioEngine";
import { putAsset } from "./assets";

/** What an upload tile carries while it is dragged. */
export const UPLOAD_MIME = "text/oc-upload";
export const hasDrop = (dt: DataTransfer) => dt.types.includes("Files") || dt.types.includes(UPLOAD_MIME);

const nameOf = (f: File) => f.name || "Pasted picture";

async function readPicture(f: File): Promise<Upload> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    // an SVG may give no size of its own
    return { id: uid("u"), name: nameOf(f), src: await putAsset(f), w: img.naturalWidth || 800, h: img.naturalHeight || 800, kind: "image" };
  } finally { URL.revokeObjectURL(url); }
}

async function readFootage(f: File): Promise<Upload> {
  const url = URL.createObjectURL(f);
  const v = document.createElement("video");
  try {
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error("unreadable")); });
    if (!v.videoWidth) throw new Error("no picture");
    if (!Number.isFinite(v.duration)) {
      // recordings made in a browser carry no length until they are read to the end
      await new Promise<void>((res) => { v.ondurationchange = () => { if (Number.isFinite(v.duration)) res(); }; v.currentTime = 1e7; });
    }
    const duration = v.duration;
    await new Promise<void>((res) => { v.onseeked = () => res(); v.currentTime = Math.min(0.5, duration / 3); });
    const k = Math.min(1, 960 / v.videoWidth), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(v.videoWidth * k)); c.height = Math.max(1, Math.round(v.videoHeight * k));
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    const still = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.85));
    return {
      id: uid("u"), name: nameOf(f), src: await putAsset(f), w: v.videoWidth, h: v.videoHeight, kind: "video",
      duration, poster: still ? await putAsset(still) : undefined,
    };
  } finally { v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); }
}

/**
 * Add files to the uploads. Several are read at once. A file that cannot be
 * used is reported by name: an upload button that does nothing looks broken.
 */
export async function importFiles(files: Iterable<File>): Promise<{ added: Upload[]; problems: string[] }> {
  const problems: string[] = [];
  const read = await Promise.all([...files].map(async (f): Promise<Upload | null> => {
    try {
      if (f.type.startsWith("image/")) return await readPicture(f);
      if (f.type.startsWith("video/")) return await readFootage(f);
      if (f.type.startsWith("audio/")) {
        useEditor.getState().addAudioAsset((await audioEngine.decode(f)).asset);
        return null;
      }
      problems.push(`${f.name} is not a picture, video or sound.`);
    } catch {
      problems.push(`This browser could not read ${f.name}.`);
    }
    return null;
  }));
  const added = read.filter((u): u is Upload => !!u);
  for (const u of [...added].reverse()) useEditor.getState().addUpload(u);
  return { added, problems };
}

/** An element for an upload, sized to sit comfortably on the page. */
export function elementFor(u: Upload, at?: Pt): AnyElement {
  const { width, height } = useEditor.getState().doc;
  const k = Math.min((width * 0.6) / u.w, (height * 0.6) / u.h, 1);
  const x = at?.x ?? width / 2, y = at?.y ?? height / 2, w = Math.round(u.w * k), h = Math.round(u.h * k);
  return u.kind === "video" ? makeVideo(u.src, x, y, w, h, u.duration ?? 5, u.poster) : makeImage(u.src, x, y, w, h);
}

export function placeUpload(u: Upload, at?: Pt, frameId?: string | null) {
  const s = useEditor.getState(), el = elementFor(u, at);
  if (frameId && el.kind === "image") s.fillFrame(frameId, el);
  else s.addElements([el]);
}

/** Files or an upload tile let go over the page. */
export async function dropOnPage(dt: DataTransfer, at: Pt, frameId: string | null) {
  // the browser empties a DataTransfer as soon as the event is over, so read it first
  const id = dt.getData(UPLOAD_MIME), files = [...dt.files];
  const s = useEditor.getState();
  if (id) {
    const u = s.uploads.find((x) => x.id === id);
    if (u) placeUpload(u, at, frameId);
    return;
  }
  const { added, problems } = await importFiles(files);
  added.forEach((u, i) => placeUpload(u, { x: at.x + i * 24, y: at.y + i * 24 }, i ? null : frameId));
  if (problems.length) s.set({ notice: problems.join(" ") });
}

/** A picture's file, for tools that change its pixels. */
export const pictureFile = (el: ImageElement) => loadBlob(el.src);
