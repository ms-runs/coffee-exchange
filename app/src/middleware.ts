import { defineMiddleware } from 'astro:middleware';
import { sessionFor, tokenOf } from './lib/auth';
import { crossOrigin, json } from './lib/http';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const onRequest = defineMiddleware(async (context, next) => {
	context.locals.person = null;
	if (context.isPrerendered) return next();

	// Same origin only: a browser sending a write from another site is refused (replaces v1's CORS allow-list).
	if (UNSAFE.has(context.request.method) && crossOrigin(context.request)) {
		return json({ error: 'Cross-origin requests are not allowed.', code: 'origin' }, 403);
	}

	// Only look the person up when a session token is present.
	if (tokenOf(context.request)) context.locals.person = await sessionFor(context.request);
	return next();
});
