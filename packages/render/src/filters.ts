import type { ImageFilters } from "@open-canva/core";

/**
 * The CSS filter functions as colour matrices, in the order `filterCss` lists
 * them. SVG files use them as `feColorMatrix`, and browsers whose canvas has no
 * `filter` run them over the pixels.
 */
export type FilterStep = { matrix: number[] } | { blur: number };

const diagonal = (k: number, add = 0) => [k, 0, 0, 0, add, 0, k, 0, 0, add, 0, 0, k, 0, add, 0, 0, 0, 1, 0];

function saturateMatrix(s: number): number[] {
  return [
    0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0, 0,
    0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0, 0,
    0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0, 0,
    0, 0, 0, 1, 0,
  ];
}
function sepiaMatrix(amount: number): number[] {
  const k = 1 - amount;
  return [
    0.393 + 0.607 * k, 0.769 - 0.769 * k, 0.189 - 0.189 * k, 0, 0,
    0.349 - 0.349 * k, 0.686 + 0.314 * k, 0.168 - 0.168 * k, 0, 0,
    0.272 - 0.272 * k, 0.534 - 0.534 * k, 0.131 + 0.869 * k, 0, 0,
    0, 0, 0, 1, 0,
  ];
}
function hueMatrix(deg: number): number[] {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0, 0,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283, 0, 0,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

export function filterSteps(f: ImageFilters): FilterStep[] {
  const out: FilterStep[] = [];
  if (f.brightness !== 100) out.push({ matrix: diagonal(f.brightness / 100) });
  if (f.contrast !== 100) out.push({ matrix: diagonal(f.contrast / 100, 0.5 - f.contrast / 200) });
  if (f.saturate !== 100) out.push({ matrix: saturateMatrix(f.saturate / 100) });
  if (f.blur) out.push({ blur: f.blur });
  if (f.grayscale) out.push({ matrix: saturateMatrix(1 - f.grayscale / 100) });
  if (f.sepia) out.push({ matrix: sepiaMatrix(f.sepia / 100) });
  if (f.hueRotate) out.push({ matrix: hueMatrix(f.hueRotate) });
  return out;
}

export function applyMatrix(px: Uint8ClampedArray, m: number[]) {
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    px[i] = m[0] * r + m[1] * g + m[2] * b + m[4] * 255;
    px[i + 1] = m[5] * r + m[6] * g + m[7] * b + m[9] * 255;
    px[i + 2] = m[10] * r + m[11] * g + m[12] * b + m[14] * 255;
  }
}

/** Three box blurs come within a few percent of a Gaussian. */
export function boxBlur(px: Uint8ClampedArray, w: number, h: number, sigma: number) {
  const radius = Math.max(1, Math.round(sigma * 0.94));
  const tmp = new Uint8ClampedArray(px.length);
  const pass = (src: Uint8ClampedArray, dst: Uint8ClampedArray, len: number, lanes: number, step: number, lane: number) => {
    const n = radius * 2 + 1;
    for (let l = 0; l < lanes; l++) {
      const base = l * lane;
      for (let ch = 0; ch < 4; ch++) {
        const at = (i: number) => src[base + Math.min(len - 1, Math.max(0, i)) * step + ch];
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += at(i);
        for (let i = 0; i < len; i++) {
          dst[base + i * step + ch] = sum / n;
          sum += at(i + radius + 1) - at(i - radius);
        }
      }
    }
  };
  for (let i = 0; i < 3; i++) {
    pass(px, tmp, w, h, 4, w * 4);
    pass(tmp, px, h, w, w * 4, 4);
  }
}
