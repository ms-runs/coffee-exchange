import type { APIRoute } from 'astro';
import { json, unauth } from '../../lib/http';

export const prerender = false;

export const GET: APIRoute = ({ locals }) =>
	locals.person ? json({ ok: true, id: locals.person.id, name: locals.person.name }) : unauth();
