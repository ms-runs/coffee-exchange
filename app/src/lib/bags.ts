/* Bag photos. The database keeps the R2 key ('bags/02-companion.jpg'); pages always link /bags/<file>.
   Pure helpers, no Cloudflare imports, so they run in vitest. */

/** The file part of a stored key: 'bags/02-companion.jpg' and '/bags/02-companion.jpg' both give '02-companion.jpg'. */
export const bagFile = (key: string): string => key.replace(/^\/+/, '').replace(/^bags\//, '');

/** The URL for a stored bag key. Pass the coffee's updatedAt as `version` so a replaced photo is fetched fresh. */
export function bagUrl(key: string, version?: string | null): string {
  const base = `/bags/${bagFile(key)}`;
  return version ? `${base}?v=${encodeURIComponent(version)}` : base;
}

export const slugify = (s: string): string =>
  String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'coffee';

/** The R2 key for an uploaded photo: bags/NN-slug.jpg (or .png when a PNG is stored as sent). */
export const bagKey = (number: string, name: string, ext: 'jpg' | 'png' = 'jpg'): string =>
  `bags/${String(number).padStart(2, '0')}-${slugify(name)}.${ext}`;

export type ImageKind = 'jpg' | 'png';
/** Sniff the first bytes: JPEG or PNG, or null. */
export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  return null;
}
