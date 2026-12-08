import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, parseJson, unauth } from '../../../../lib/http';

export const prerender = false;

/**
 * Set who picked a coffee and which turn it belongs to. Members only (same-origin is enforced by the middleware).
 * Body: { pickedBy?: personId | null, turnId?: number | null }. Fields left out stay as they are; null clears.
 * Putting a coffee in a turn without naming a picker makes the turn's picker its picker.
 */
export const POST: APIRoute = async ({ request, params, locals }) => {
	if (!locals.person) return unauth();
	const raw = String(params.number ?? '');
	if (!/^\d{1,3}$/.test(raw)) return json({ error: 'Which coffee?' }, 400);
	const number = raw.padStart(2, '0');

	const body = await parseJson(request);
	if (!body) return json({ error: 'Send the change as JSON.' }, 400);
	const hasPicker = 'pickedBy' in body;
	const hasTurn = 'turnId' in body;
	if (!hasPicker && !hasTurn) return json({ error: 'Send pickedBy, turnId or both.' }, 400);

	const current = await env.DB
		.prepare('SELECT picked_by, turn_id FROM coffees WHERE number = ?1')
		.bind(number)
		.first<{ picked_by: string | null; turn_id: number | null }>();
	if (!current) return json({ error: `Coffee ${number} is not on the record.` }, 404);

	let pickedBy = current.picked_by;
	let turnId = current.turn_id;

	if (hasTurn) {
		if (body.turnId === null || body.turnId === '') turnId = null;
		else {
			const id = Number(body.turnId);
			const t = Number.isInteger(id)
				? await env.DB.prepare('SELECT id, picker_id FROM turns WHERE id = ?1').bind(id).first<{ id: number; picker_id: string }>()
				: null;
			if (!t) return json({ error: 'That turn does not exist.' }, 400);
			turnId = t.id;
			if (!hasPicker) pickedBy = t.picker_id;
		}
	}
	if (hasPicker) {
		if (body.pickedBy === null || body.pickedBy === '') pickedBy = null;
		else {
			const id = String(body.pickedBy).trim().toLowerCase().slice(0, 40);
			const p = await env.DB.prepare('SELECT id FROM people WHERE active = 1 AND lower(id) = ?1').bind(id).first<{ id: string }>();
			if (!p) return json({ error: 'Nobody with that name is in the club.' }, 400);
			pickedBy = p.id;
		}
	}

	await env.DB
		.prepare("UPDATE coffees SET picked_by = ?1, turn_id = ?2, updated_at = datetime('now') WHERE number = ?3")
		.bind(pickedBy, turnId, number)
		.run();
	return json({ ok: true, number, pickedBy, turnId });
};
