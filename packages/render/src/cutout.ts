import { context2d, makeCanvas } from "./paint.ts";

/**
 * Removes a plain backdrop: everything reachable from the picture's edge whose
 * colour stays close to the edge's own. A subject in front of a busy scene
 * needs a segmentation model, which this is not.
 */
export async function cutout(picture: Blob, tolerance: number): Promise<Blob> {
  const src = await createImageBitmap(picture);
  const k = Math.min(1, 3000 / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
  const canvas = makeCanvas(w, h), ctx = context2d(canvas, { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, w, h);
  src.close();
  const data = ctx.getImageData(0, 0, w, h);
  clearBackdrop(data.data, w, h, tolerance);
  ctx.putImageData(data, 0, 0);
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/png" });
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not encode the image"))), "image/png"));
}

/** Clears alpha in place; `tolerance` is 0..100. Returns how many pixels went. */
export function clearBackdrop(px: Uint8ClampedArray, w: number, h: number, tolerance: number): number {
  const limit = (tolerance / 100) * 220, step = 6 + tolerance * 0.35;
  const seen = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;
  // The backdrop's colour is the middle value along the border.
  const mid = [0, 1, 2].map((c) => {
    const v: number[] = [];
    for (let x = 0; x < w; x++) v.push(px[x * 4 + c], px[((h - 1) * w + x) * 4 + c]);
    for (let y = 0; y < h; y++) v.push(px[y * w * 4 + c], px[(y * w + w - 1) * 4 + c]);
    return v.sort((a, b) => a - b)[v.length >> 1];
  });
  const away = (i: number) => Math.hypot(px[i * 4] - mid[0], px[i * 4 + 1] - mid[1], px[i * 4 + 2] - mid[2]);
  const push = (i: number) => { if (!seen[i] && away(i) <= limit) { seen[i] = 1; queue[tail++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (head < tail) {
    const i = queue[head++], x = i % w, y = (i / w) | 0;
    const near = (j: number) => {
      if (seen[j]) return;
      // A sharp step in colour is the subject's outline, however close the shade.
      const d = Math.hypot(px[i * 4] - px[j * 4], px[i * 4 + 1] - px[j * 4 + 1], px[i * 4 + 2] - px[j * 4 + 2]);
      if (d <= step) push(j);
    };
    if (x > 0) near(i - 1);
    if (x < w - 1) near(i + 1);
    if (y > 0) near(i - w);
    if (y < h - 1) near(i + w);
  }
  for (let i = 0; i < seen.length; i++) {
    if (seen[i]) { px[i * 4 + 3] = 0; continue; }
    // Soften the rim: pixels touching the hole are part backdrop already.
    const x = i % w, y = (i / w) | 0;
    let open = 0;
    if (x > 0 && seen[i - 1]) open++;
    if (x < w - 1 && seen[i + 1]) open++;
    if (y > 0 && seen[i - w]) open++;
    if (y < h - 1 && seen[i + w]) open++;
    if (open) px[i * 4 + 3] = Math.round(px[i * 4 + 3] * (1 - Math.min(0.75, open * 0.3)));
  }
  return tail;
}
