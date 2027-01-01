/**
 * Extra shapes ported from the OpenCanvas editor engine: 130 custom-outline
 * shapes (banners, flowchart symbols, signs, soft and organic shapes, 3D
 * solids, more arrows and badges) that open-canva's 22 parametric shapes don't
 * cover. Each is a single filled path placed as a recolourable VectorElement.
 */
import raw from "./shapes.json";

export interface PortedShape {
  /** Unique id within the ported set, e.g. "banner-ribbon". */
  id: string;
  name: string;
  /** Extra search words. */
  kw: string;
  /** SVG path data, drawn in a `w`×`h` box. */
  d: string;
  w: number;
  h: number;
}
export interface PortedShapeSection {
  /** Matches an open-canva shape group title where one exists, to merge into it. */
  title: string;
  items: PortedShape[];
}

export const PORTED_SHAPE_SECTIONS = raw as PortedShapeSection[];
