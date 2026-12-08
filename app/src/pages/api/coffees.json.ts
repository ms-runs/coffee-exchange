import type { APIRoute } from 'astro';
import { isMember } from '../../lib/auth';
import { listCoffees, type CoffeeStatus } from '../../lib/db';

export const prerender = false;

const STATUSES: CoffeeStatus[] = ['draft', 'planned', 'posted', 'tasting', 'tasted', 'archived'];

export const GET: APIRoute = async ({ request, url }) => {
  const member = await isMember(request);
  const status = url.searchParams.get('status');
  if (status && !STATUSES.includes(status as CoffeeStatus)) {
    return Response.json({ error: 'Unknown status' }, { status: 400 });
  }
  if (status === 'draft' && !member) return Response.json({ coffees: [] }, { headers: { 'Cache-Control': 'private, no-store' } });
  const coffees = await listCoffees({ status: (status as CoffeeStatus) || undefined, includeDrafts: member });
  return Response.json({ coffees }, { headers: { 'Cache-Control': member ? 'private, no-store' : 'public, max-age=60' } });
};
