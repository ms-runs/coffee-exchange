/* Outbound fetch rules for the lookup and image routes: https only, no private, loopback or link-local hosts,
   redirects checked hop by hop. Pure parts first (tested), then safeFetch. On Cloudflare the
   global_fetch_strictly_public flag also stops a hostname that resolves to a private address. */

const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function privateV4(h: string): boolean | null {
  const m = V4.exec(h);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return true;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

/** True when the host name is a private, loopback, link-local or otherwise internal address. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || h.endsWith('.home.arpa')) return true;
  const v4 = privateV4(h);
  if (v4 !== null) return v4;
  if (h.includes(':')) { // IPv6
    if (h === '::' || h === '::1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
    if (mapped) return privateV4(mapped[1]!) ?? true;
    if (/^::ffff:/.test(h)) return true;
    return /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^fec/.test(h);
  }
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/.test(h)) return true; // 2130706433, 0x7f000001
  return !h.includes('.'); // single-label names ("intranet")
}

/** Parse a link for outbound use: https only, default port, no credentials, public host. Returns null otherwise. */
export function publicHttpsUrl(raw: unknown): URL | null {
  try {
    const u = new URL(String(raw ?? '').trim());
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    if (u.port && u.port !== '443') return null;
    if (isPrivateHost(u.hostname)) return null;
    u.hash = '';
    return u;
  } catch {
    return null;
  }
}

export class BlockedError extends Error {}

/** fetch() that follows up to 4 redirects itself and re-checks every hop. Throws BlockedError on a bad hop. */
export async function safeFetch(href: string, init: RequestInit = {}, timeoutMs = 9000): Promise<Response> {
  let current = publicHttpsUrl(href);
  if (!current) throw new BlockedError('That link is not allowed.');
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(current.href, { ...init, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    if (res.status >= 300 && res.status < 400 && res.headers.get('Location')) {
      const next = publicHttpsUrl(new URL(res.headers.get('Location')!, current).href);
      if (!next) throw new BlockedError('That link redirects somewhere that is not allowed.');
      current = next;
      continue;
    }
    return res;
  }
  throw new BlockedError('Too many redirects.');
}

/** Read a body into memory but stop (and return null) once it passes `max` bytes. */
export async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  if (Number(res.headers.get('Content-Length') || 0) > max) return null;
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}
