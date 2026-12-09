/* The brew line on a review: only the parts that are present, joined with " · ". Pure, so it runs in vitest. */
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
const text = (v: unknown): string => (v === undefined || v === null ? '' : String(v).trim());

export function brewParts(brew: Record<string, unknown> | null | undefined, recipe?: string | null): string[] {
  const b = brew ?? {};
  const dose = num(b.dose), water = num(b.water);
  const ratio = dose && water ? `${dose} g : ${water} g (1:${(water / dose).toFixed(1).replace(/\.0$/, '')})` : dose ? `${dose} g` : water ? `${water} g water` : '';
  const temp = num(b.temp);
  return [ratio, [text(b.grinder), text(b.setting)].filter(Boolean).join(' '), temp ? `${temp} °C` : '', text(b.time), text(recipe)].filter(Boolean);
}

export const brewLine = (brew: Record<string, unknown> | null | undefined, recipe?: string | null): string => brewParts(brew, recipe).join(' · ');
