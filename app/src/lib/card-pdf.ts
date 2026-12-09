/* Draw card layouts into jsPDF (client side). Outfit is embedded from /vendor/Outfit-*.ttf. */
import type { jsPDF as JsPdf } from 'jspdf';
import { PX_MM, lockupShapes, type CardLayout, type Measure } from './card-layout';

export interface FontData { regular: string; bold: string }
type JsPdfCtor = typeof JsPdf;

const b64 = (buf: ArrayBuffer): string => {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function loadFontData(base = '/vendor'): Promise<FontData> {
  const [r, b] = await Promise.all(
    ['Outfit-Regular.ttf', 'Outfit-SemiBold.ttf'].map((f) => fetch(`${base}/${f}`).then((x) => { if (!x.ok) throw new Error(f); return x.arrayBuffer(); })),
  );
  return { regular: b64(r!), bold: b64(b!) };
}

export function addFonts(doc: JsPdf, fonts: FontData): JsPdf {
  doc.addFileToVFS('Outfit-Regular.ttf', fonts.regular); doc.addFont('Outfit-Regular.ttf', 'Outfit', 'normal');
  doc.addFileToVFS('Outfit-SemiBold.ttf', fonts.bold); doc.addFont('Outfit-SemiBold.ttf', 'Outfit', 'bold');
  return doc;
}

/** Text widths from jsPDF's own Outfit metrics, so the preview wraps exactly where the PDF does. */
export function pdfMeasure(JsPDF: JsPdfCtor, fonts: FontData): Measure {
  const meter = addFonts(new JsPDF({ unit: 'pt' }), fonts);
  return (text, size, bold) => { meter.setFont('Outfit', bold ? 'bold' : 'normal'); return meter.getStringUnitWidth(text) * size; };
}

/** Draw one card with its top-left corner at (ox, oy) mm. */
export function drawCard(doc: JsPdf, layout: CardLayout, ox: number, oy: number): void {
  const X = (v: number) => ox + v * PX_MM, Y = (v: number) => oy + v * PX_MM;
  for (const o of layout.ops) {
    if (o.t === 'text') {
      doc.setFont('Outfit', o.bold ? 'bold' : 'normal');
      doc.setFontSize(o.size * 0.75);
      doc.setTextColor(o.color);
      doc.text(o.text, X(o.x), Y(o.y), { align: o.align, charSpace: o.cs ? o.cs * PX_MM : 0 });
    } else if (o.t === 'lockup') {
      // outlines, so the wordmark prints the same whatever fonts the printer has
      const l = lockupShapes(o);
      doc.setDrawColor(o.color); doc.setLineCap('butt');
      doc.setLineWidth(l.handle.w * PX_MM); doc.line(X(l.handle.x1), Y(l.handle.y1), X(l.handle.x2), Y(l.handle.y2));
      doc.setLineWidth(l.ring.w * PX_MM); doc.circle(X(l.ring.cx), Y(l.ring.cy), l.ring.r * PX_MM, 'S');
      doc.setFillColor(o.coffee); doc.circle(X(l.disc.cx), Y(l.disc.cy), l.disc.r * PX_MM, 'F');
      doc.setFillColor(o.color);
      doc.path(l.word.map((c) =>
        c.op === 'h' ? { op: 'h', c: [] }
          : c.op === 'c' ? { op: 'c', c: [X(c.x1), Y(c.y1), X(c.x2), Y(c.y2), X(c.x), Y(c.y)] }
            : { op: c.op, c: [X(c.x), Y(c.y)] })).fill();
    } else if (o.t === 'rect') {
      doc.setFillColor(o.color);
      doc.rect(X(o.x), Y(o.y), o.w * PX_MM, Math.max(o.h * PX_MM, 0.2), 'F');
    } else if (o.t === 'img') {
      doc.addImage(o.src, 'JPEG', X(o.x), Y(o.y), o.w * PX_MM, o.h * PX_MM, `bag-${hash(o.src)}`, 'FAST');
    } else if (o.t === 'qr') {
      doc.setFillColor(o.color);
      const m = o.size / o.modules.length;
      o.modules.forEach((row, r) => {
        for (let c = 0; c < row.length; c++) {
          if (!row[c]) continue;
          let e = c; while (e + 1 < row.length && row[e + 1]) e++;
          doc.rect(X(o.x + c * m), Y(o.y + r * m), (e - c + 1) * m * PX_MM, m * PX_MM, 'F');
          c = e;
        }
      });
    }
  }
}

function hash(s: string): string { let h = 0; for (let i = 0; i < s.length; i += 97) h = (h * 31 + s.charCodeAt(i)) | 0; return `${(h >>> 0).toString(36)}${s.length}`; }

export function a6Pdf(JsPDF: JsPdfCtor, fonts: FontData, layout: CardLayout, title: string): JsPdf {
  const doc = addFonts(new JsPDF({ unit: 'mm', format: [105, 148], orientation: 'portrait' }), fonts);
  drawCard(doc, layout, 0, 0);
  doc.setProperties({ title });
  return doc;
}

/** A4 pages of four cards, two across, with faint dotted cut guides on the shared edges. */
export function a4Pdf(JsPDF: JsPdfCtor, fonts: FontData, layouts: CardLayout[]): JsPdf {
  const doc = addFonts(new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' }), fonts);
  for (let p = 0; p < layouts.length; p += 4) {
    if (p) doc.addPage();
    layouts.slice(p, p + 4).forEach((l, i) => drawCard(doc, l, (i % 2) * 105, Math.floor(i / 2) * 148));
    doc.setDrawColor('#C5CEE2'); doc.setLineWidth(0.15);
    doc.setLineDashPattern([0.6, 1.2], 0);
    doc.line(105, 0, 105, 296); doc.line(0, 148, 210, 148);
    doc.setLineDashPattern([], 0);
  }
  doc.setProperties({ title: 'Round cards' });
  return doc;
}
