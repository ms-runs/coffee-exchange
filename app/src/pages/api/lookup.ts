import type { APIRoute } from 'astro';
import { json, unauth } from '../../lib/http';
import { lookup } from '../../lib/lookup';
import { publicHttpsUrl } from '../../lib/netguard';

export const prerender = false;

/** Members only. A roaster's product link in, draft card fields out. Good lookups are cached for an hour (Cache API, when there is one). */
export const GET: APIRoute = async ({ locals, url }) => {
	if (!locals.person) return unauth();
	const target = publicHttpsUrl(url.searchParams.get('url'));
	if (!target) return json({ ok: false, error: 'Paste the full link, starting with https://' }, 400);

	const cache = typeof caches !== 'undefined' ? ((caches as unknown as { default?: Cache }).default ?? null) : null;
	const key = new Request(`https://lookup.round.invalid/?url=${encodeURIComponent(target.href)}`);
	try {
		const hit = await cache?.match(key);
		if (hit) return json(await hit.json(), 200, { 'Cache-Control': 'private, max-age=3600', 'X-Lookup-Cache': 'hit' });
	} catch { /* no cache: look it up */ }

	try {
		const result = await lookup(target.href);
		if (!result.ok) return json(result, 422);
		const res = json(result, 200, { 'Cache-Control': 'private, max-age=3600' });
		try { await cache?.put(key, new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=3600' } })); } catch { /* ignore */ }
		return res;
	} catch {
		return json({ ok: false, error: 'The lookup failed. Try again, or fill the card in by hand.' }, 500);
	}
};
