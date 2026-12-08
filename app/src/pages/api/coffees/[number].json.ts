import type { APIRoute } from 'astro';
import { isMember } from '../../../lib/auth';
import { getCoffee, reviewsFor, whoHasRated } from '../../../lib/db';

export const prerender = false;

export const GET: APIRoute = async ({ request, params }) => {
  const coffee = await getCoffee(params.number ?? '');
  // Drafts look the same as missing to the public.
  if (!coffee || (coffee.status === 'draft' && !(await isMember(request)))) {
    return Response.json({ error: 'Not found' }, { status: 404 });
  }
  const [reviews, ratedBy] = await Promise.all([reviewsFor(coffee.number), whoHasRated(coffee.number)]);
  return Response.json({ coffee, reviews, ratedBy }, { headers: { 'Cache-Control': coffee.status === 'draft' ? 'private, no-store' : 'public, max-age=60' } });
};
