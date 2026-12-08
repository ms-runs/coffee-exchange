import type { APIRoute } from 'astro';
import { clearCookie, logout } from '../../lib/auth';
import { json } from '../../lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	await logout(request);
	return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
};
