import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { json } from '../../lib/http';

export const prerender = false;

export const GET: APIRoute = async () => {
	const { results } = await env.DB.prepare('SELECT name FROM reviewers WHERE active = 1 ORDER BY id').all<{ name: string }>();
	return json({ members: results.map((r) => r.name) }, 200, { 'Cache-Control': 'public, max-age=300' });
};
