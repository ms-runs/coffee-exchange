import type { APIRoute } from 'astro';
import { login, sessionCookie } from '../../lib/auth';
import { json, parseJson } from '../../lib/http';

export const prerender = false;

export const POST: APIRoute = async ({ request, clientAddress }) => {
	const body = (await parseJson(request)) ?? {};
	const ip = request.headers.get('CF-Connecting-IP') || clientAddress || 'unknown';
	const r = await login(body.name, body.passcode, ip);
	if (!r.ok) {
		return json({ ok: false, error: r.error, ...(r.code ? { code: r.code } : {}) }, r.status, r.status === 429 ? { 'Retry-After': '900' } : {});
	}
	return json({ ok: true, name: r.name, token: r.token, expires: r.expires }, 200, {
		'Set-Cookie': sessionCookie(r.token, r.expires),
	});
};
