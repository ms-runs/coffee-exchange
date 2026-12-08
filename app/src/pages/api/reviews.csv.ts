import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { parseList } from '../../lib/http';

export const prerender = false;

const PROFILE_KEYS = ['acidity', 'body', 'sweetness', 'bitterness', 'finish'];

interface Row {
	number: string; by: string; city: string | null; date: string; score: number; verdict: string;
	tasting: string; profile: string; method: string; brew: string; recipe: string; again: string | null;
	notes: string; created_at: string; updated_at: string;
}

const cell = (v: unknown): string => {
	const s = v == null ? '' : String(v);
	// stop spreadsheets reading text as formulas
	const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
	return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
};

/** Same columns as v1. City is the person's seat. */
export const GET: APIRoute = async () => {
	const { results } = await env.DB
		.prepare(
			`SELECT r.number, p.name AS by, s.name AS city, r.date, r.score, r.verdict, r.tasting, r.profile, r.method, r.brew,
			        r.recipe, r.again, r.notes, r.created_at, r.updated_at
			 FROM reviews r JOIN people p ON p.id = r.person_id LEFT JOIN seats s ON s.id = p.seat_id
			 ORDER BY r.number, r.created_at`,
		)
		.all<Row>();

	const head = ['Coffee', 'Name', 'City', 'Date', 'Score', 'Verdict', 'Tasting notes', ...PROFILE_KEYS.map((k) => k[0].toUpperCase() + k.slice(1)),
		'Brew method', 'Coffee (g)', 'Water (g)', 'Ratio', 'Grinder', 'Setting', 'Water temp (C)', 'Brew time', 'Recipe', 'Buy a bag', 'Notes', 'Saved', 'Updated'];
	const lines = results.map((r) => {
		const profile = parseList(r.profile, {}) as Record<string, number>;
		const brew = parseList(r.brew, {}) as Record<string, number | string>;
		const tasting = parseList(r.tasting, []) as string[];
		const method = parseList(r.method, []) as string[];
		const dose = Number(brew.dose), water = Number(brew.water);
		return [
			'#' + r.number, r.by, r.city, r.date, r.score, r.verdict, tasting.join(', '),
			...PROFILE_KEYS.map((k) => profile[k] ?? ''),
			method.join(', '), brew.dose ?? '', brew.water ?? '', dose && water ? '1:' + (water / dose).toFixed(1) : '',
			brew.grinder ?? '', brew.setting ?? '', brew.temp ?? '', brew.time ?? '', r.recipe, r.again, r.notes, r.created_at, r.updated_at,
		].map(cell).join(',');
	});

	return new Response([head.map(cell).join(','), ...lines].join('\r\n') + '\r\n', {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Cache-Control': 'no-store',
			'Content-Disposition': 'inline; filename="round-reviews.csv"',
		},
	});
};
