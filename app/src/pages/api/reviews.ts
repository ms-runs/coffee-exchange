import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, parseJson, str, strList, unauth } from '../../lib/http';

export const prerender = false;

const SCALE = 10;
const PROFILE_KEYS = ['acidity', 'body', 'sweetness', 'bitterness', 'finish'];
const AGAIN = ['yes', 'maybe', 'no'];

interface Review {
	number: string; date: string; score: number; verdict: string; tasting: string[];
	profile: Record<string, number>; method: string[]; brew: Record<string, number | string>;
	recipe: string; again: string | null; notes: string;
}

/** Ported from v1 validate(). `by` is gone: the review is always the logged-in person's. */
export function validateReview(b: Record<string, unknown>): Review | { error: string } {
	const number = str(b.number, 3);
	if (!/^\d{1,3}$/.test(number)) return { error: 'Which coffee is this for?' };
	const score = Number(b.score);
	if (!Number.isInteger(score) || score < 1 || score > SCALE) return { error: `Score must be 1 to ${SCALE}.` };

	const profile: Record<string, number> = {};
	const rawProfile = (b.profile ?? {}) as Record<string, unknown>;
	for (const k of PROFILE_KEYS) {
		const v = Number(rawProfile[k]);
		if (Number.isInteger(v) && v >= 1 && v <= 5) profile[k] = v;
	}

	const num = (v: unknown, lo: number, hi: number): number | undefined => {
		const n = Math.round(Number(v) * 10) / 10;
		return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
	};
	const bw = (b.brew ?? {}) as Record<string, unknown>;
	const brew: Record<string, number | string> = {};
	const dose = num(bw.dose, 1, 100), water = num(bw.water, 1, 2000), temp = num(bw.temp, 40, 100);
	if (dose !== undefined) brew.dose = dose;
	if (water !== undefined) brew.water = water;
	if (temp !== undefined) brew.temp = temp;
	if (str(bw.grinder, 40)) brew.grinder = str(bw.grinder, 40);
	if (str(bw.setting, 20)) brew.setting = str(bw.setting, 20);
	if (/^\d{1,2}:\d{2}$/.test(str(bw.time, 5))) brew.time = str(bw.time, 5);

	return {
		number: number.padStart(2, '0'),
		score,
		profile,
		date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) ? String(b.date) : new Date().toISOString().slice(0, 10),
		tasting: strList(b.tasting, 40, 40),
		method: strList(b.method, 10, 30),
		recipe: str(b.recipe, 200),
		again: AGAIN.includes(b.again as string) ? (b.again as string) : null,
		notes: str(b.notes, 4000),
		verdict: str(b.verdict, 80),
		brew,
	};
}

export const POST: APIRoute = async ({ request, locals }) => {
	const body = await parseJson(request);
	if (!body) return json({ error: 'Send the review as JSON.' }, 400);
	const person = locals.person;
	if (!person) return unauth();

	const r = validateReview(body);
	if ('error' in r) return json({ error: r.error }, 400);

	const coffee = await env.DB.prepare('SELECT number FROM coffees WHERE number = ?1').bind(r.number).first();
	if (!coffee) return json({ error: `Coffee ${r.number} is not on the record.` }, 404);

	await env.DB
		.prepare(
			`INSERT INTO reviews (number, person_id, date, score, verdict, tasting, profile, method, brew, recipe, again, notes)
			 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
			 ON CONFLICT (number, person_id) DO UPDATE SET
			   date = excluded.date, score = excluded.score, verdict = excluded.verdict, tasting = excluded.tasting,
			   profile = excluded.profile, method = excluded.method, brew = excluded.brew, recipe = excluded.recipe,
			   again = excluded.again, notes = excluded.notes, updated_at = datetime('now')`,
		)
		.bind(
			r.number, person.id, r.date, r.score, r.verdict, JSON.stringify(r.tasting), JSON.stringify(r.profile),
			JSON.stringify(r.method), JSON.stringify(r.brew), r.recipe, r.again, r.notes,
		)
		.run();

	return json({ ok: true, review: { ...r, by: person.name } });
};
