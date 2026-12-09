import type { APIRoute } from 'astro';
import { json, unauth } from '../../lib/http';
import { BlockedError, publicHttpsUrl, readCapped, safeFetch } from '../../lib/netguard';

export const prerender = false;

const MAX = 8 * 1024 * 1024;
// SVG is left out on purpose: served from our origin it could carry script.
const OK = /^image\/(jpeg|png|webp|gif|avif)\b/i;

/** Members only. A product photo passed through so the card maker can read its pixels (same origin, so the canvas stays clean). */
export const GET: APIRoute = async ({ locals, url }) => {
	if (!locals.person) return unauth();
	const target = publicHttpsUrl(url.searchParams.get('url'));
	if (!target) return json({ error: 'Bad image link. It must start with https://' }, 400);
	try {
		const r = await safeFetch(target.href, { headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*' } });
		const type = r.headers.get('Content-Type') || '';
		if (!r.ok || !OK.test(type)) return json({ error: 'That link is not an image.' }, 415);
		const body = await readCapped(r, MAX);
		if (!body) return json({ error: 'That image is too big.' }, 413);
		return new Response(body as unknown as BodyInit, {
			headers: {
				'Content-Type': type.split(';')[0]!, 'Cache-Control': 'private, max-age=86400',
				'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
			},
		});
	} catch (e) {
		if (e instanceof BlockedError) return json({ error: e.message }, 400);
		return json({ error: 'Could not fetch that image.' }, 502);
	}
};
