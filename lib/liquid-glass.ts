// Liquid Glass optics, after the displacement-map method in kube.io's
// "Liquid Glass in the Browser": the pane is a lens whose rim has a convex
// squircle profile, rays refract by Snell's law, and the resulting lateral
// shift is baked into an 8-bit displacement map that feDisplacementMap reads
// (red = x, green = y, 128 = neutral).
const IOR = 1.5;
// The squircle profile reaches a vertical tangent at the rim, which would ask
// for an infinite bend. Real glass there saturates; clamp the incidence instead.
const MAX_SLOPE = Math.tan((72 * Math.PI) / 180);

export type LensInput = {
  /** CSS pixel size of the pane. */
  width: number;
  height: number;
  /** CSS corner radius. */
  radius: number;
  /** Width of the lens bezel, in CSS pixels. */
  bezel: number;
  /** Glass thickness, in CSS pixels: how far the ray travels before it lands. */
  thickness: number;
  /** Gentle background magnification; foreground text is never distorted. */
  magnification?: number;
  /** Longest side of the map in pixels. Balanced uses a coarser map. */
  resolution?: number;
};

/**
 * Slope of the convex squircle bezel at `t` (0 at the rim, 1 at the flat
 * interior): the surface tilt the ray meets. Derived from
 * y = (1 - (1 - t)^4)^(1/4).
 */
function slope(t: number) {
  const u = 1 - t;
  const inner = 1 - u ** 4;
  if (inner <= 1e-6) return MAX_SLOPE;
  return Math.min(MAX_SLOPE, u ** 3 / inner ** 0.75);
}

/**
 * Lateral displacement of a vertical ray at each step through the bezel.
 * Snell's law bends the ray toward the normal, then the run through the glass
 * turns that angle into a sideways offset. Values are normalised to [0, 1].
 */
export function lensCurve(bezel: number, thickness: number, samples = 192) {
  const shifts = new Float32Array(samples);
  let max = 0;
  for (let i = 0; i < samples; i++) {
    const incidence = Math.atan(slope(i / (samples - 1)));
    const refracted = Math.asin(Math.min(1, Math.sin(incidence) / IOR));
    const shift = thickness * Math.tan(incidence - refracted);
    shifts[i] = shift;
    if (shift > max) max = shift;
  }
  if (max > 0) for (let i = 0; i < samples; i++) shifts[i] /= max;
  return { shifts, max, bezel };
}

/** Signed distance to a rounded rectangle, negative inside. */
function roundRectDistance(x: number, y: number, w: number, h: number, r: number) {
  const hw = w / 2;
  const hh = h / 2;
  const qx = Math.abs(x - hw) - (hw - r);
  const qy = Math.abs(y - hh) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.min(Math.max(qx, qy), 0) + Math.sqrt(ax * ax + ay * ay) - r;
}

/**
 * Build the displacement map for one element. It is rendered at the element's
 * aspect ratio (capped in resolution) and stretched back over the pane, so the
 * bezel sits exactly on every edge. A gentle centre magnification is combined
 * with the curved rim, matching the clear-lens treatment in the reference.
 */
export function buildLensMap({ width, height, radius, bezel, thickness, magnification = 1.1, resolution = 900 }: LensInput) {
  const longestSide = Math.max(width, height);
  const ratio = Math.min(1, resolution / longestSide);
  const w = Math.max(8, Math.round(width * ratio));
  const h = Math.max(8, Math.round(height * ratio));
  const band = Math.max(2, bezel * ratio);
  const r = Math.max(0, Math.min(radius * ratio, Math.min(w, h) / 2));
  const { shifts, max } = lensCurve(bezel, thickness);
  // Bound the centre shift to 24 CSS pixels, even on a very long class table.
  const zoom = Math.max(1 / Math.max(1, Math.min(1.3, magnification)) - 1, -48 / longestSide);
  const maximumShift = max + longestSide * Math.abs(zoom) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(w, h);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 128;
    data[i + 1] = 128;
    data[i + 2] = 128;
    data[i + 3] = 255;
  }
  const distance = (x: number, y: number) => roundRectDistance(x, y, w, h, r);
  const last = shifts.length - 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inward = -distance(x + 0.5, y + 0.5);
      if (inward <= 0) continue;
      let dx = ((x + 0.5) / ratio - width / 2) * zoom;
      let dy = ((y + 0.5) / ratio - height / 2) * zoom;
      if (inward < band) {
        const gx = distance(x + 1.5, y + 0.5) - distance(x - 0.5, y + 0.5);
        const gy = distance(x + 0.5, y + 1.5) - distance(x + 0.5, y - 0.5);
        const length = Math.hypot(gx, gy) || 1;
        const shift = shifts[Math.round((inward / band) * last)] * max;
        dx -= gx / length * shift;
        dy -= gy / length * shift;
      }
      const px = (y * w + x) * 4;
      const encodingScale = 127 / (maximumShift || 1);
      data[px] = Math.max(0, Math.min(255, Math.round(128 + dx * encodingScale)));
      data[px + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * encodingScale)));
    }
  }
  context.putImageData(image, 0, 0);
  // feDisplacementMap samples scale * (channel / 255 - .5), hence the factor of 2.
  return { href: canvas.toDataURL("image/png"), scale: Math.round(maximumShift * 20) / 10 };
}
