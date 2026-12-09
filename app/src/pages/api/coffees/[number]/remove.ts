import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json, parseJson, unauth } from '../../../../lib/http';
import { coffeeNumber, planRemove } from '../../../../lib/remove';

export const prerender = false;

/** Members only. Same-origin is enforced for every write in middleware.ts. */
export const POST: APIRoute = async ({ request, params, locals }) => {
	if (!locals.person) return unauth();
	const number = coffeeNumber(params.number);
	if (!number) return json({ error: 'Which coffee?' }, 400);

	const body = (await parseJson(request)) ?? {};
	const withReviews = body.withReviews === true;

	const coffee = await env.DB.prepare('SELECT number, bag_image FROM coffees WHERE number = ?1').bind(number).first<{ bag_image: string | null }>();
	if (!coffee) return json({ error: `Coffee ${number} is not on the record.` }, 404);

	const bagKey = coffee.bag_image ? `bags/${coffee.bag_image.replace(/^\/+/, '').replace(/^bags\//, '')}` : null;
	const [reviews, shared] = await Promise.all([
		env.DB.prepare('SELECT COUNT(*) AS n FROM reviews WHERE number = ?1').bind(number).first<{ n: number }>(),
		bagKey
			? env.DB.prepare('SELECT COUNT(*) AS n FROM coffees WHERE number != ?1 AND (bag_image = ?2 OR bag_image = ?3)').bind(number, bagKey, bagKey.slice(5)).first<{ n: number }>()
			: Promise.resolve({ n: 0 }),
	]);

	const plan = planRemove(number, { reviews: reviews?.n ?? 0, bagKey, bagSharedWith: shared?.n ?? 0 }, withReviews);
	if (!plan.ok) return json(plan.body, plan.status);

	// One batch: D1 runs it as a single transaction, so a failure leaves everything as it was.
	await env.DB.batch(plan.statements.map(([sql, p]) => env.DB.prepare(sql).bind(...p)));

	// The photo may also sit in R2 when that is bound. Not part of the transaction; a leftover object is harmless.
	if (bagKey && env.BAGS && !shared?.n) await env.BAGS.delete(bagKey).catch(() => {});

	return json({ ok: true, number, removedReviews: plan.deletesReviews });
};
