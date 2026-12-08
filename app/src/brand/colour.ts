/* Round bag-colour logic, ported from cards/index.html and assets/theme.js. Pure, no DOM.
   Coffee colours: take the bag's main colours, merge near-identical shades, darken each
   just enough to reach 3:1 on white. Dark mode: lift in OKLab to 4.5:1 on Midnight. */

export type Rgb = [number, number, number];
export type Lab = [number, number, number];

export const MIDNIGHT = '#0B1124';

const clamp255 = (v: number) => Math.min(255, Math.max(0, v));

export function hexToRgb(hex: string): Rgb {
  let h = String(hex || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(rgb: readonly number[]): string {
  return '#' + rgb.map((v) => Math.round(clamp255(v)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const delin = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(lin) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colours (order does not matter). */
export function contrast(a: string, b: string): number {
  const x = relativeLuminance(a), y = relativeLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function toOklab([r, g, b]: readonly number[]): Lab {
  const R = lin(r!), G = lin(g!), B = lin(b!);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function fromOklab([L, a, b]: readonly number[]): Rgb {
  const l = (L! + 0.3963377774 * a! + 0.2158037573 * b!) ** 3;
  const m = (L! - 0.1055613458 * a! - 0.0638541728 * b!) ** 3;
  const s = (L! - 0.0894841775 * a! - 1.291485548 * b!) ** 3;
  return [
    delin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    delin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    delin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const dist = (p: Lab, q: Lab) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const chromaOf = (lab: Lab) => Math.hypot(lab[1], lab[2]);

/** Keep hue and chroma, lower lightness until contrast against `onHex` is at least `ratio`. */
export function darkenToContrast(hex: string, onHex = '#FFFFFF', ratio = 3): string {
  let lab = toOklab(hexToRgb(hex));
  let out = hex;
  for (let i = 0; i < 200 && contrast(out, onHex) < ratio; i++) {
    lab = [lab[0] - 0.005, lab[1] * 0.995, lab[2] * 0.995];
    out = rgbToHex(fromOklab(lab));
  }
  return out;
}

/** Dark mode: raise lightness in OKLab until the colour reaches 4.5:1 on Midnight. */
export function liftForDark(hex: string): string {
  let lab = toOklab(hexToRgb(hex));
  let out = hex;
  for (let i = 0; i < 120 && contrast(out, MIDNIGHT) < 4.5; i++) {
    lab = [lab[0] + 0.006, lab[1], lab[2]];
    out = rgbToHex(fromOklab(lab));
  }
  return out;
}

export interface DominantOptions {
  /** Longest side is not known here; callers should downsample first (about 96 px). */
  max?: number;            // colours to return (default 3)
  mergeDistance?: number;  // OKLab distance for merging raw clusters (default 0.1)
  finalMerge?: number;     // OKLab distance for merging after darkening (default 0.05)
  accentShare?: number;    // min share of the bag for the vivid accent (default 0.002)
  accentChroma?: number;   // min chroma for the accent (default 0.09)
}

interface Cluster { rgb: Rgb; lab: Lab; n: number }

/** Up to 3 bag colours from RGBA pixels, each darkened to 3:1 on white. White background is skipped. */
export function dominantColours(pixels: Uint8ClampedArray, opts: DominantOptions = {}): string[] {
  const { max = 3, mergeDistance = 0.1, finalMerge = 0.05, accentShare = 0.002, accentChroma = 0.09 } = opts;
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3]! < 128) continue;
    const rgb: Rgb = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
    const lab = toOklab(rgb);
    if (lab[0] > 0.93 && chromaOf(lab) < 0.035) continue; // white / background
    const key = ((rgb[0] >> 4) << 8) | ((rgb[1] >> 4) << 4) | (rgb[2] >> 4);
    const b = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    b.n++; b.r += rgb[0]; b.g += rgb[1]; b.b += rgb[2];
    bins.set(key, b);
  }
  const clusters: Cluster[] = [];
  [...bins.values()].sort((a, b) => b.n - a.n).forEach((b) => {
    const rgb: Rgb = [b.r / b.n, b.g / b.n, b.b / b.n];
    const lab = toOklab(rgb);
    const hit = clusters.find((c) => dist(c.lab, lab) < mergeDistance);
    if (hit) {
      const t = hit.n + b.n;
      hit.rgb = hit.rgb.map((v, i) => (v * hit.n + rgb[i]! * b.n) / t) as Rgb;
      hit.n = t;
      hit.lab = toOklab(hit.rgb);
    } else clusters.push({ rgb, lab, n: b.n });
  });
  clusters.sort((a, b) => b.n - a.n);
  // A bag's print colour can be a tiny share of the photo, so offer the most vivid colour first.
  const total = clusters.reduce((t, c) => t + c.n, 0);
  const accent = clusters
    .filter((c) => c.n / total >= accentShare && chromaOf(c.lab) >= accentChroma)
    .sort((a, b) => chromaOf(b.lab) - chromaOf(a.lab))[0];
  if (accent) clusters.splice(clusters.indexOf(accent), 1), clusters.unshift(accent);

  const out: string[] = [];
  for (const cl of clusters) {
    const hex = darkenToContrast(rgbToHex(cl.rgb));
    const lab = toOklab(hexToRgb(hex));
    if (!out.some((o) => dist(toOklab(hexToRgb(o)), lab) < finalMerge)) out.push(hex);
    if (out.length === max) break;
  }
  if (out.length === 1 && max > 1) { // one-colour bag: add a deeper shade
    const lab = toOklab(hexToRgb(out[0]!));
    out.push(rgbToHex(fromOklab([lab[0] - 0.14, lab[1], lab[2]])));
  }
  return out;
}

/** Default number colour: the most colourful, not the biggest area (ties go to the earlier one). */
export function pickDefault(colours: readonly string[]): string | undefined {
  const chroma = (h: string) => chromaOf(toOklab(hexToRgb(h)));
  const first = colours[0];
  if (first === undefined) return undefined;
  return colours.reduce((best, h) => (chroma(h) > chroma(best) + 0.02 ? h : best), first);
}
