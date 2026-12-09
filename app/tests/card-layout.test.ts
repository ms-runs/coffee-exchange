import { describe, expect, it } from 'vitest';
import {
  H, M, W, layoutCard, lockupShapes, parsePath, qrPath, rateUrl, renderSvg, wrapText, type CardData, type Measure, type Op,
} from '../src/lib/card-layout';
import { WORD } from '../src/brand/mark';

/** Stub metrics: every character is half an em wide (bold a little wider). No fonts needed. */
const measure: Measure = (t, size, bold) => t.length * size * (bold ? 0.55 : 0.5);

const companion: CardData = {
  number: '02', name: 'Companion', roaster: 'Little Wolf Coffee', roasterCity: 'Ipswich, MA', pickedBy: 'Miguel', colour: '#008CFF',
  details: [['Origin', 'Colombia'], ['Process', '60% washed Colombia / 40% natural Colombia, Willow'], ['Roast', 'Light–medium']],
  tastingNotes: ['Berry', 'chocolate', 'creamy'], bagImage: { src: 'data:image/jpeg;base64,AAAA', iw: 300, ih: 600 },
};
const texts = (ops: Op[]) => ops.filter((o): o is Extract<Op, { t: 'text' }> => o.t === 'text');

describe('wrapText', () => {
  it('wraps on words to the width', () => {
    expect(wrapText('one two three four', 10, false, 60, measure)).toEqual(['one two', 'three four']);
  });
  it('keeps a word longer than the line whole', () => {
    expect(wrapText('extraordinarily short', 10, false, 40, measure)).toEqual(['extraordinarily', 'short']);
  });
  it('honours newlines and a per-line width', () => {
    expect(wrapText('a b\nc', 10, false, 1000, measure)).toEqual(['a b', 'c']);
    expect(wrapText('aa bb cc dd', 10, false, (i) => (i === 0 ? 40 : 20), measure)).toEqual(['aa bb cc', 'dd']);
  });
});

describe('layoutCard', () => {
  const { ops, warnings } = layoutCard(companion, measure, { origin: 'https://round.test' });
  it('puts the number top-left in the coffee colour, semibold 104 px', () => {
    const n = texts(ops).find((t) => t.text === '02')!;
    expect(n).toMatchObject({ x: M, size: 104, bold: true, color: '#008CFF', align: 'left' });
  });
  it('puts the lockup top-right, 22 px tall, disc in the coffee colour, rim in blue', () => {
    const l = ops.find((o) => o.t === 'lockup')!;
    expect(l).toMatchObject({ t: 'lockup', h: 22, y: M, color: '#1A3FA0', coffee: '#008CFF' });
    expect((l as Extract<Op, { t: 'lockup' }>).x + (22 * WORD.small.w) / 144).toBeCloseTo(W - M, 5);
    expect(texts(ops).find((t) => t.text === 'Picked by Miguel')).toMatchObject({ size: 13, align: 'right', x: W - M, color: '#46506A' });
  });
  it('wraps a long detail value to two lines inside the value column', () => {
    const lines = texts(ops).filter((t) => t.x === M + 96 && t.size === 14);
    expect(lines.length).toBeGreaterThan(3); // Colombia, Light–medium and at least two for Process
    lines.forEach((l) => expect(measure(l.text, 14, false)).toBeLessThanOrEqual(W - 2 * M - 96));
  });
  it('pins the photo row to the bottom: photo 96 x 120 contained, notes beside it', () => {
    const img = ops.find((o) => o.t === 'img') as Extract<Op, { t: 'img' }>;
    expect(img.h).toBeCloseTo(120); expect(img.w).toBeCloseTo(60);
    expect(img.y + img.h).toBeLessThanOrEqual(H - M + 0.001);
    const label = texts(ops).find((t) => t.text === 'Tasting notes')!;
    expect(label).toMatchObject({ size: 12, x: M + 96 + 16 });
    expect(texts(ops).filter((t) => t.size === 20).map((t) => t.text)).toEqual(['Berry,', 'chocolate,', 'creamy']);
  });
  it('has no warnings for a normal card', () => expect(warnings).toEqual([]));

  it('warns when the details run into the photo row', () => {
    const many = { ...companion, details: Array.from({ length: 9 }, (_, i) => [`Row ${i}`, 'A value that is long enough to wrap onto a second line of the table']) as [string, string][] };
    expect(layoutCard(many, measure).warnings.join(' ')).toMatch(/details run into the photo/);
  });
  it('warns when tasting notes run past the bottom', () => {
    const lots = { ...companion, tastingNotes: ['One', 'Two', 'Three', 'Four', 'Five'] };
    expect(layoutCard(lots, measure).warnings.join(' ')).toMatch(/Tasting notes run past/);
  });
  it('draws without a photo, picker or notes', () => {
    const bare = layoutCard({ ...companion, bagImage: null, pickedBy: '', tastingNotes: [] }, measure);
    expect(bare.ops.some((o) => o.t === 'img')).toBe(false);
    expect(texts(bare.ops).some((t) => t.text.startsWith('Picked by'))).toBe(false);
  });
  it('shows placeholders for an empty card', () => {
    const t = texts(layoutCard({ ...companion, number: '', name: '', details: [] }, measure).ops);
    expect(t.find((x) => x.text === '00')).toBeTruthy();
    expect(t.find((x) => x.text === 'Coffee name')?.color).toBe('#C5CEE2');
  });
});

describe('QR code', () => {
  const qr = (c: CardData, origin?: string) => layoutCard(c, measure, { origin }).ops.find((o) => o.t === 'qr') as Extract<Op, { t: 'qr' }> | undefined;
  it('is on the card when there is an origin and a number, linking to /rate/NN/', () => {
    const q = qr(companion, 'https://round.test')!;
    expect(q).toBeTruthy();
    expect(q.url).toBe('https://round.test/rate/02/');
    expect(q.color).toBe('#10162A');
  });
  it('is small, square, in the bottom-right corner and has finder patterns', () => {
    const q = qr(companion, 'https://round.test')!;
    expect(q.size).toBeLessThan(70);
    expect(q.x + q.size).toBeCloseTo(W - M); expect(q.y + q.size).toBeCloseTo(H - M);
    const n = q.modules.length;
    expect(q.modules.every((r) => r.length === n)).toBe(true);
    for (const [r, c] of [[0, 0], [0, n - 1], [n - 1, 0]] as const) expect(q.modules[r]![c]).toBe(true); // corners of the three finders
  });
  it('pads the number and strips a trailing slash from the origin', () => expect(rateUrl('https://round.test/', '7')).toBe('https://round.test/rate/07/'));
  it('is left out without an origin or a number', () => {
    expect(qr(companion)).toBeUndefined();
    expect(qr({ ...companion, number: '' }, 'https://round.test')).toBeUndefined();
  });
  it('keeps notes out of the QR corner', () => {
    const q = qr({ ...companion, tastingNotes: ['Cherry', 'toffee and dark chocolate', 'a long fifth note here'] }, 'https://round.test')!;
    const notes = layoutCard({ ...companion, tastingNotes: ['Cherry', 'toffee and dark chocolate', 'a long fifth note here'] }, measure, { origin: 'https://round.test' }).ops
      .filter((o): o is Extract<Op, { t: 'text' }> => o.t === 'text' && o.size === 20);
    for (const t of notes) if (t.y + 5 > q.y - 8) expect(t.x + measure(t.text, 20, false)).toBeLessThanOrEqual(q.x - 12 + 0.001);
  });
  it('renders into the preview SVG as one path', () => {
    const svg = renderSvg(layoutCard(companion, measure, { origin: 'https://round.test' }), 'Card');
    expect(svg).toMatch(/<path class="qr" d="M/);
    expect(qrPath(qr(companion, 'https://round.test')!).length).toBeGreaterThan(200);
  });
});

describe('lockup and SVG', () => {
  it('parsePath turns the wordmark into move, line and cubic commands', () => {
    const cmds = parsePath(WORD.small.word);
    expect(cmds[0]).toEqual({ op: 'm', x: 120, y: 54 });
    expect(cmds.filter((c) => c.op === 'h').length).toBe(WORD.small.word.split('Z').length - 1);
    expect(cmds.some((c) => c.op === 'c')).toBe(true);
    expect(parsePath('M0 0H10V5Q10 10 0 10Z')).toEqual([
      { op: 'm', x: 0, y: 0 }, { op: 'l', x: 10, y: 0 }, { op: 'l', x: 10, y: 5 },
      { op: 'c', x1: 10 + 0, y1: 5 + (2 / 3) * 5, x2: 0 + (2 / 3) * 10, y2: 10, x: 0, y: 10 }, { op: 'h' },
    ]);
  });
  it('lockupShapes centres the cup in the left 144 units', () => {
    const s = lockupShapes({ x: 100, y: 40, h: 144 });
    expect(s.ring.cx).toBe(172); expect(s.ring.cy).toBe(112);
    expect(s.disc.r).toBe(72 - 26 - 14);
    expect(s.word[0]).toMatchObject({ op: 'm', x: 172 + 120, y: 112 + 54 });
  });
  it('the preview is white, draws the lockup as outlines and uses Outfit', () => {
    const svg = renderSvg(layoutCard(companion, measure), 'Card for Companion');
    expect(svg).toContain('fill="#fff"');
    expect(svg).toContain("font-family=\"'Outfit'");
    expect(svg).not.toMatch(/>Round</); // outlines, not live text
    expect(svg).toContain('fill="#008CFF"'); // disc
    expect(svg).not.toContain('!');
  });
});
