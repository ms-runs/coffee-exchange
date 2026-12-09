/* The coffee card, laid out once. Both the live preview (SVG) and the PDF draw the same list of ops,
   so what you see is what prints. Spec: docs/card-design-spec.md. Pure: text is measured by a function
   the caller passes in (jsPDF's Outfit metrics in the browser, a stub in tests). */
import { WORD } from '../brand/mark';
import { qrMatrix } from './qr';

/* ---------- constants (docs/card-design-spec.md) ---------- */
export const W = 397, H = 559, M = 40; // A6 in CSS px at 96 dpi, margin
export const INK = '#10162A', INK2 = '#46506A', RULE = '#C5CEE2', PLACEHOLDER = '#E9EEF8', BLUE = '#1A3FA0';
export const PX_MM = 25.4 / 96;
const CAP = 0.7, DIGIT = 0.714; // Outfit cap and figure height, in em

export interface BagPhoto { src: string; iw: number; ih: number }
export interface CardData {
  number: string; name: string; roaster: string; roasterCity: string; pickedBy: string; colour: string;
  details: [string, string][]; tastingNotes: string[]; bagImage?: BagPhoto | null;
}
export type Measure = (text: string, size: number, bold: boolean) => number;

export type PathCmd = { op: 'm' | 'l'; x: number; y: number } | { op: 'c'; x1: number; y1: number; x2: number; y2: number; x: number; y: number } | { op: 'h' };

export type Op =
  | { t: 'text'; text: string; x: number; y: number; size: number; bold: boolean; color: string; align: 'left' | 'right'; cs: number }
  | { t: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { t: 'lockup'; x: number; y: number; h: number; color: string; coffee: string }
  | { t: 'img'; src: string; x: number; y: number; w: number; h: number }
  | { t: 'qr'; x: number; y: number; size: number; modules: boolean[][]; color: string; url: string };

export interface CardLayout { ops: Op[]; warnings: string[] }

/* ---------- wrapping ---------- */
/** Greedy word wrap. `maxW` can be a function of the line number (0-based) for text that narrows beside the QR code. */
export function wrapText(text: string, size: number, bold: boolean, maxW: number | ((line: number) => number), measure: Measure, firstLine = 0): string[] {
  const out: string[] = [];
  const limit = (i: number) => (typeof maxW === 'number' ? maxW : maxW(firstLine + i));
  String(text || '').split('\n').forEach((para) => {
    let line = '';
    para.split(/\s+/).filter(Boolean).forEach((w) => {
      const t = line ? `${line} ${w}` : w;
      if (!line || measure(t, size, bold) <= limit(out.length)) line = t;
      else { out.push(line); line = w; }
    });
    if (line) out.push(line);
  });
  return out;
}

/* ---------- the lockup, as shapes ---------- */
/** SVG path data (absolute M L H V Q C Z) to move/line/cubic commands. Q becomes C so jsPDF can draw it. */
export function parsePath(d: string): PathCmd[] {
  const out: PathCmd[] = [];
  const tokens = d.match(/[MLHVQCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  let i = 0, cx = 0, cy = 0, sx = 0, sy = 0, cmd = '';
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/^[MLHVQCZ]$/i.test(tokens[i]!)) cmd = tokens[i++]!.toUpperCase();
    if (cmd === 'Z') { out.push({ op: 'h' }); cx = sx; cy = sy; continue; }
    if (cmd === 'M') { cx = num(); cy = num(); sx = cx; sy = cy; out.push({ op: 'm', x: cx, y: cy }); cmd = 'L'; }
    else if (cmd === 'L') { cx = num(); cy = num(); out.push({ op: 'l', x: cx, y: cy }); }
    else if (cmd === 'H') { cx = num(); out.push({ op: 'l', x: cx, y: cy }); }
    else if (cmd === 'V') { cy = num(); out.push({ op: 'l', x: cx, y: cy }); }
    else if (cmd === 'Q') {
      const qx = num(), qy = num(), x = num(), y = num();
      out.push({ op: 'c', x1: cx + (2 / 3) * (qx - cx), y1: cy + (2 / 3) * (qy - cy), x2: x + (2 / 3) * (qx - x), y2: y + (2 / 3) * (qy - y), x, y });
      cx = x; cy = y;
    } else if (cmd === 'C') {
      const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x = num(), y = num();
      out.push({ op: 'c', x1, y1, x2, y2, x, y }); cx = x; cy = y;
    } else break;
  }
  return out;
}

const SMALL = { ring: 26, gap: 14, hw: 32, hl: 24 }; // 'small' cut, 20 to 39 px tall (brand/mark.ts CUTS.small)
const WORD_PATH = parsePath(WORD.small.word);

export interface LockupShapes {
  handle: { x1: number; y1: number; x2: number; y2: number; w: number };
  ring: { cx: number; cy: number; r: number; w: number };
  disc: { cx: number; cy: number; r: number };
  word: PathCmd[];
}
/** Everything the Round lockup is made of (handle, rim, disc in the coffee colour, wordmark outlines), positioned for a lockup op. */
export function lockupShapes(o: { x: number; y: number; h: number }): LockupShapes {
  const k = o.h / 144, cx = o.x + 72 * k, cy = o.y + 72 * k;
  const pt = (x: number, y: number) => ({ x: cx + x * k, y: cy + y * k });
  const word = WORD_PATH.map((c): PathCmd =>
    c.op === 'h' ? c : c.op === 'c'
      ? { op: 'c', x1: cx + c.x1 * k, y1: cy + c.y1 * k, x2: cx + c.x2 * k, y2: cy + c.y2 * k, x: cx + c.x * k, y: cy + c.y * k }
      : { op: c.op, ...pt(c.x, c.y) });
  return {
    handle: { x1: cx + (72 - 4) * k, y1: cy, x2: cx + (72 + SMALL.hl) * k, y2: cy, w: SMALL.hw * k },
    ring: { cx, cy, r: (72 - SMALL.ring / 2) * k, w: SMALL.ring * k },
    disc: { cx, cy, r: (72 - SMALL.ring - SMALL.gap) * k },
    word,
  };
}
export const lockupWidth = (h: number): number => (h * WORD.small.w) / 144;

/* ---------- layout ---------- */
const NUM = 104, LOCKUP_H = 22, QR_MODULE = 2, QR_GAP = 12;

/** The page URL the QR code points at: <origin>/rate/NN/ */
export const rateUrl = (origin: string, number: string): string => `${origin.replace(/\/$/, '')}/rate/${String(number).trim().padStart(2, '0')}/`;

export interface LayoutOptions {
  /** Site origin, e.g. https://round.example. With it (and a number) the card carries a QR code to /rate/NN/. */
  origin?: string;
}

export function layoutCard(c: CardData, measure: Measure, opts: LayoutOptions = {}): CardLayout {
  const ops: Op[] = [];
  const warnings: string[] = [];
  const R = W - M, CW = W - 2 * M;
  const text = (t: string, x: number, y: number, size: number, o: { bold?: boolean; color?: string; align?: 'left' | 'right'; cs?: number } = {}) =>
    ops.push({ t: 'text', text: t, x, y, size, bold: !!o.bold, color: o.color ?? INK, align: o.align ?? 'left', cs: o.cs ?? 0 });
  const rule = (x: number, y: number, w: number, color: string) => ops.push({ t: 'rect', x, y, w, h: 1, color });
  const colour = c.colour || BLUE;

  // 1. Header: number top-left; the Round lockup (disc in the coffee colour) over "Picked by"
  text(c.number || '00', M, M + NUM * DIGIT, NUM, { bold: true, color: colour, cs: -0.04 * NUM });
  ops.push({ t: 'lockup', x: R - lockupWidth(LOCKUP_H), y: M, h: LOCKUP_H, color: BLUE, coffee: colour });
  if (c.pickedBy) text(`Picked by ${c.pickedBy}`, R, M + LOCKUP_H + 10 + 13 * CAP, 13, { color: INK2, align: 'right' });

  // 2. Name and roaster
  let y = M + NUM * 0.8 + 24;
  const nameLines = wrapText(c.name || 'Coffee name', 30, true, CW, measure);
  nameLines.forEach((l, i) => text(l, M, y + 30 * CAP + i * 33, 30, { bold: true, color: c.name ? INK : RULE }));
  let base = y + 30 * CAP + (nameLines.length - 1) * 33;
  const roasterText = [c.roaster, c.roasterCity].filter(Boolean).join(' · ');
  if (roasterText) {
    const rl = wrapText(roasterText, 15, false, CW, measure);
    rl.forEach((l, i) => text(l, M, base + 25 + i * 20, 15, { color: INK2 }));
    base += 25 + (rl.length - 1) * 20;
  }

  // 3. Details table
  y = base + 20;
  const rows = (c.details || []).filter((r) => (r[0] || '').trim() || (r[1] || '').trim());
  if (rows.length) {
    rule(M, y, CW, INK); y += 1;
    const LC = 96, VW = CW - LC, LH = 18;
    rows.forEach(([label, value]) => {
      const ll = wrapText(label, 14, false, LC - 8, measure), vl = wrapText(value || '—', 14, false, VW, measure);
      const n = Math.max(ll.length, vl.length);
      const first = y + 7 + (LH - 14) / 2 + 14 * CAP;
      ll.forEach((l, i) => text(l, M, first + i * LH, 14, { color: INK2 }));
      vl.forEach((l, i) => text(l, M + LC, first + i * LH, 14, { color: value ? INK : RULE }));
      y += 14 + n * LH;
      rule(M, y, CW, RULE); y += 1;
    });
  }

  // 4. Bottom row, pinned to the bottom: bag photo, tasting notes, QR code at the right
  const PW = 96, PH = 120, py = H - M - PH;
  let nx = M;
  if (c.bagImage?.src) {
    const { iw, ih } = c.bagImage, s = Math.min(PW / iw, PH / ih), w = iw * s, h = ih * s;
    ops.push({ t: 'img', src: c.bagImage.src, x: M + (PW - w) / 2, y: py + (PH - h) / 2, w, h });
    nx = M + PW + 16;
  }

  let qr: { modules: boolean[][]; size: number; x: number; y: number; url: string } | null = null;
  if (opts.origin && (c.number || '').trim()) {
    const url = rateUrl(opts.origin, c.number);
    const modules = qrMatrix(url), size = modules.length * QR_MODULE;
    qr = { modules, size, x: R - size, y: H - M - size, url };
  }

  const notes = (c.tastingNotes || []).filter(Boolean);
  if (notes.length) {
    text('Tasting notes', nx, py + 12 * CAP, 12, { color: INK2 });
    const lineY = (i: number) => py + 12 * CAP + 30 + i * 24;
    // lines that sit beside the QR code are narrower
    const widthFor = (i: number) => (qr && lineY(i) + 5 > qr.y - 8 ? qr.x - QR_GAP - nx : R - nx);
    const lines: string[] = [];
    notes.forEach((n, i) => wrapText(n + (i < notes.length - 1 ? ',' : ''), 20, false, widthFor, measure, lines.length).forEach((l) => lines.push(l)));
    lines.forEach((l, i) => text(l, nx, lineY(i), 20));
    if (lines.length > 4) warnings.push('Tasting notes run past the bottom of the card. Keep it to about four.');
  }
  if (qr) ops.push({ t: 'qr', x: qr.x, y: qr.y, size: qr.size, modules: qr.modules, color: INK, url: qr.url });
  if (y > py - 12) warnings.push('The details run into the photo and notes. Drop a row or shorten a value.');
  return { ops, warnings };
}

/* ---------- SVG preview ---------- */
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const f = (n: number) => String(Math.round(n * 100) / 100);
export const pathData = (cmds: PathCmd[]): string =>
  cmds.map((c) => (c.op === 'h' ? 'Z' : c.op === 'c' ? `C${f(c.x1)} ${f(c.y1)} ${f(c.x2)} ${f(c.y2)} ${f(c.x)} ${f(c.y)}` : `${c.op === 'm' ? 'M' : 'L'}${f(c.x)} ${f(c.y)}`)).join('');

/** One dark-module path for the whole QR code (rect per run of dark modules in a row). */
export function qrPath(o: { x: number; y: number; modules: boolean[][] }, module = QR_MODULE): string {
  let d = '';
  o.modules.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (!row[c]) continue;
      let e = c; while (e + 1 < row.length && row[e + 1]) e++;
      d += `M${f(o.x + c * module)} ${f(o.y + r * module)}h${(e - c + 1) * module}v${module}h${-(e - c + 1) * module}z`;
      c = e;
    }
  });
  return d;
}

/** The preview: an SVG string, white paper, the same ops the PDF draws. */
export function renderSvg(layout: CardLayout, label: string): string {
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(label)}"><rect width="${W}" height="${H}" fill="#fff"/>`;
  for (const o of layout.ops) {
    if (o.t === 'text') {
      s += `<text x="${f(o.x)}" y="${f(o.y)}" font-family="'Outfit', Arial, sans-serif" style="font-kerning:none" font-size="${o.size}" font-weight="${o.bold ? 600 : 400}" fill="${o.color}"${o.align === 'right' ? ' text-anchor="end"' : ''}${o.cs ? ` letter-spacing="${f(o.cs)}"` : ''}>${esc(o.text)}</text>`;
    } else if (o.t === 'lockup') {
      const l = lockupShapes(o);
      s += `<g><path d="M${f(l.handle.x1)} ${f(l.handle.y1)}L${f(l.handle.x2)} ${f(l.handle.y2)}" stroke="${o.color}" stroke-width="${f(l.handle.w)}" fill="none"/>` +
        `<circle cx="${f(l.ring.cx)}" cy="${f(l.ring.cy)}" r="${f(l.ring.r)}" fill="none" stroke="${o.color}" stroke-width="${f(l.ring.w)}"/>` +
        `<circle cx="${f(l.disc.cx)}" cy="${f(l.disc.cy)}" r="${f(l.disc.r)}" fill="${o.coffee}"/>` +
        `<path d="${pathData(l.word)}" fill="${o.color}"/></g>`;
    } else if (o.t === 'rect') {
      s += `<rect x="${f(o.x)}" y="${f(o.y)}" width="${f(o.w)}" height="${o.h}" fill="${o.color}"/>`;
    } else if (o.t === 'img') {
      s += `<image href="${esc(o.src)}" x="${f(o.x)}" y="${f(o.y)}" width="${f(o.w)}" height="${f(o.h)}"/>`;
    } else if (o.t === 'qr') {
      s += `<path class="qr" d="${qrPath(o)}" fill="${o.color}" shape-rendering="crispEdges"><title>${esc(o.url)}</title></path>`;
    }
  }
  return s + '</svg>';
}
