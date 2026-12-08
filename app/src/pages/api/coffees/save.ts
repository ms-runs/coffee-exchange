import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, parseJson, str, strList, unauth } from '../../../lib/http';

export const prerender = false;

const STATUSES = ['draft', 'planned', 'posted', 'tasting', 'tasted', 'archived'];
const clean = (v: unknown, max: number): string => str(v, max * 2).replace(/\s+/g, ' ').slice(0, max);

export const POST: APIRoute = async ({ request, locals }) => {
	if (!locals.person) return unauth();
	if (Number(request.headers.get('Content-Length') || 0) > 1e6) return json({ error: 'That is too big to save.' }, 413);
	const body = await parseJson(request);
	if (!body) return json({ error: 'Send the coffee as JSON.' }, 400);
	const c = ((body.coffee as Record<string, unknown> | undefined) ?? body) as Record<string, unknown>;

	const num = clean(c.number, 3);
	if (!/^\d{1,3}$/.test(num) || Number(num) < 1) return json({ error: 'Give the coffee a number, like 03.' }, 400);
	const number = num.padStart(2, '0');
	const name = clean(c.name, 80);
	if (!name) return json({ error: "Add the coffee's name." }, 400);

	const status = c.status === undefined || c.status === '' ? null : String(c.status);
	if (status !== null && !STATUSES.includes(status)) return json({ error: `Status must be one of: ${STATUSES.join(', ')}.` }, 400);

	// picker: a person id or name, matched on people
	let pickedBy: string | null = null;
	const pickRaw = clean(c.pickedBy, 40).toLowerCase();
	if (pickRaw) {
		const p = await env.DB
			.prepare('SELECT id FROM people WHERE lower(id) = ?1 OR lower(name) = ?1')
			.bind(pickRaw)
			.first<{ id: string }>();
		if (!p) return json({ error: `Nobody called ${clean(c.pickedBy, 40)} is in the club.` }, 400);
		pickedBy = p.id;
	}

	let turnId: number | null = null;
	if (c.turnId !== undefined && c.turnId !== null && c.turnId !== '') {
		turnId = Number(c.turnId);
		if (!Number.isInteger(turnId) || !(await env.DB.prepare('SELECT id FROM turns WHERE id = ?1').bind(turnId).first())) {
			return json({ error: 'That turn does not exist.' }, 400);
		}
	}

	const details = (Array.isArray(c.details) ? c.details : [])
		.map((r) => (Array.isArray(r) ? [clean(r[0], 40), clean(r[1], 200)] : null))
		.filter((r): r is string[] => !!r && !!r[0] && !!r[1])
		.slice(0, 20);
	const link = clean(c.link, 500);
	const bagImage = clean(c.bagImage, 120);
	const colour = /^#[0-9a-f]{6}$/i.test(String(c.colour ?? '')) ? String(c.colour).toUpperCase() : '#1A3FA0';

	const existing = await env.DB.prepare('SELECT number, name FROM coffees WHERE number = ?1').bind(number).first<{ name: string }>();
	if (existing && !body.replace) {
		return json({ error: `Coffee ${number} is already on the record.`, exists: true, name: existing.name }, 409);
	}

	const values = [
		number, name, clean(c.roaster, 80), clean(c.roasterCity, 60), pickedBy, colour,
		JSON.stringify(strList(c.origins, 12, 60)), JSON.stringify(details), JSON.stringify(strList(c.tastingNotes, 20, 40)),
		bagImage && /^[\w./-]+$/.test(bagImage) ? bagImage : null, /^https?:\/\//i.test(link) ? link : null, turnId,
	];
	// New coffees start as drafts unless a status is given. On replace, an omitted status or turn keeps what is there.
	await env.DB
		.prepare(
			`INSERT INTO coffees (number, name, roaster, roaster_city, picked_by, colour, origins, details, tasting_notes, bag_image, link, turn_id, status)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, COALESCE(?13, 'draft'))
			 ON CONFLICT (number) DO UPDATE SET
			   name = excluded.name, roaster = excluded.roaster, roaster_city = excluded.roaster_city, picked_by = excluded.picked_by,
			   colour = excluded.colour, origins = excluded.origins, details = excluded.details, tasting_notes = excluded.tasting_notes,
			   bag_image = COALESCE(excluded.bag_image, coffees.bag_image), link = excluded.link,
			   turn_id = COALESCE(excluded.turn_id, coffees.turn_id), status = COALESCE(?13, coffees.status),
			   updated_at = datetime('now')`,
		)
		.bind(...values, status)
		.run();

	return json({ ok: true, replaced: !!existing, number, name });
};
