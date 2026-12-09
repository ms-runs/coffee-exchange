import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { bagFile } from '../../lib/bags';

export const prerender = false;

const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** Bag photos from R2, falling back to the static files in public/bags/ (the seed photos). */
export const GET: APIRoute = async ({ params, request, url }) => {
	const file = bagFile(`bags/${String(params.key ?? '')}`);
	if (!/^[\w.-]+$/.test(file) || file.startsWith('.')) return new Response('Not found', { status: 404 });

	// With ?v= the URL changes whenever the photo does, so it can be cached for a year; without, a day.
	const cache = url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400';
	const type = TYPES[file.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
	const headers = (extra: Record<string, string> = {}) => ({ 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', ...extra });

	try {
		const obj = await env.BAGS.get(`bags/${file}`);
		if (obj) {
			if (request.headers.get('If-None-Match') === obj.httpEtag) return new Response(null, { status: 304, headers: headers({ ETag: obj.httpEtag }) });
			return new Response(obj.body, { headers: headers({ ETag: obj.httpEtag }) });
		}
	} catch {
		/* no bucket bound: use the static copy */
	}

	// Static fallback. (On Cloudflare a matching file in public/ is normally served before this route runs.)
	const res = await env.ASSETS.fetch(new Request(new URL(`/bags/${file}`, url), { headers: { Accept: 'image/*' } }));
	if (!res.ok || (res.headers.get('Content-Type') ?? '').startsWith('text/html')) return new Response('Not found', { status: 404 });
	return new Response(res.body, { headers: headers() });
};
