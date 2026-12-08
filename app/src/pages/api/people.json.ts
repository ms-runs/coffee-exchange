import type { APIRoute } from 'astro';
import { listPeople, listSeats } from '../../lib/db';

export const prerender = false;

export const GET: APIRoute = async () => {
  const [people, seats] = await Promise.all([listPeople(), listSeats()]);
  return Response.json({ people, seats }, { headers: { 'Cache-Control': 'public, max-age=60' } });
};
