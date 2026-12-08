import type { APIRoute } from 'astro';
import { currentTurn, listTurns } from '../../lib/db';

export const prerender = false;

export const GET: APIRoute = async () => {
  const [turns, current] = await Promise.all([listTurns(), currentTurn()]);
  return Response.json({ turns, current }, { headers: { 'Cache-Control': 'public, max-age=60' } });
};
