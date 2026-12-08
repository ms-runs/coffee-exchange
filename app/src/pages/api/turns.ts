import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, parseJson, str, unauth } from '../../lib/http';

export const prerender = false;

const STATUSES = ['open', 'posted', 'tasting', 'done'];
const today = (): string => new Date().toISOString().slice(0, 10);

/** Start a turn: { picker } is a person id or name. */
export const POST: APIRoute = async ({ request, locals }) => {
	if (!locals.person) return unauth();
	const body = await parseJson(request);
	if (!body) return json({ error: 'Send the turn as JSON.' }, 400);
	const picker = str(body.picker, 40).toLowerCase();
	if (!picker) return json({ error: 'Whose turn is it?' }, 400);

	const p = await env.DB
		.prepare('SELECT id, name FROM people WHERE active = 1 AND (lower(id) = ?1 OR lower(name) = ?1)')
		.bind(picker)
		.first<{ id: string; name: string }>();
	if (!p) return json({ error: `Nobody called ${str(body.picker, 40)} is in the club.` }, 400);

	const r = await env.DB.prepare("INSERT INTO turns (picker_id, status) VALUES (?1, 'open')").bind(p.id).run();
	return json({ ok: true, turn: { id: r.meta.last_row_id, picker: p.id, name: p.name, status: 'open' } });
};

/** Change a turn's status: { id, status }. Posting stamps posted_on, finishing stamps closed_on. */
export const PATCH: APIRoute = async ({ request, locals }) => {
	if (!locals.person) return unauth();
	const body = await parseJson(request);
	if (!body) return json({ error: 'Send the change as JSON.' }, 400);
	const id = Number(body.id);
	const status = String(body.status ?? '');
	if (!Number.isInteger(id)) return json({ error: 'Which turn?' }, 400);
	if (!STATUSES.includes(status)) return json({ error: `Status must be one of: ${STATUSES.join(', ')}.` }, 400);

	const r = await env.DB
		.prepare(
			`UPDATE turns SET status = ?1,
			   posted_on = CASE WHEN ?1 = 'posted' AND posted_on IS NULL THEN ?2 ELSE posted_on END,
			   closed_on = CASE WHEN ?1 = 'done' THEN COALESCE(closed_on, ?2) ELSE NULL END
			 WHERE id = ?3`,
		)
		.bind(status, today(), id)
		.run();
	if (!r.meta.changes) return json({ error: 'That turn does not exist.' }, 404);
	return json({ ok: true, id, status });
};
