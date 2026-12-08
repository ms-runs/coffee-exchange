import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, parseJson, unauth } from '../../../../lib/http';

export const prerender = false;

export const STATUSES = ['draft', 'planned', 'posted', 'tasting', 'tasted', 'archived'];

export const POST: APIRoute = async ({ request, params, locals }) => {
	if (!locals.person) return unauth();
	const raw = String(params.number ?? '');
	if (!/^\d{1,3}$/.test(raw)) return json({ error: 'Which coffee?' }, 400);
	const number = raw.padStart(2, '0');

	const body = await parseJson(request);
	if (!body) return json({ error: 'Send the status as JSON.' }, 400);
	const status = String(body.status ?? '');
	if (!STATUSES.includes(status)) return json({ error: `Status must be one of: ${STATUSES.join(', ')}.` }, 400);

	const r = await env.DB
		.prepare("UPDATE coffees SET status = ?1, updated_at = datetime('now') WHERE number = ?2")
		.bind(status, number)
		.run();
	if (!r.meta.changes) return json({ error: `Coffee ${number} is not on the record.` }, 404);
	return json({ ok: true, number, status });
};
